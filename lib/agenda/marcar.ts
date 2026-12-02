import "server-only";

import { normalizarTelefone, pareceTelefone } from "@/lib/clientes/telefone";
import { agendaDe, criarEvento, ocupadoEntre } from "@/lib/agenda/google";
import { extraDoAlmoco, feriadoPT } from "@/lib/agenda/regras-detail";
import { getClientTimezone, instanteNoFuso } from "@/lib/clientes/timezone";
import { getMoedaDoCliente } from "@/lib/servicos/config";
import {
  getServicosAgendaveis,
  type ServicoAgendavel,
} from "@/lib/servicos/read";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Marcar pela aba Agenda.
 *
 * Quatro coisas medidas a 2026-10-19 que explicam a forma deste ficheiro.
 *
 * 1. O evento é criado no Google PRIMEIRO e só depois se escreve o espelho.
 *    (Até 25/11/2026 era pelo n8n; agora é direto, em `lib/agenda/google.ts`.) A ordem não é estética: a `lexia_agendamentos` é uma cópia da
 *    agenda do Google refrescada a cada 15 minutos. Uma linha escrita só aqui
 *    desaparecia na sincronização seguinte, e entretanto o painel mostrava uma
 *    marcação que não existe na agenda de ninguém.
 *
 * 2. O espelho fica com `origem: 'painel'`, e isso sobrevive à sincronização.
 *    A `Normalizar Agendamentos` marca `manual` tudo o que não encontra na
 *    tabela de marcações do cliente, e um evento criado aqui vai lá estar —
 *    por isso o normal é passar a `agente`. O rebaixamento para `manual` é
 *    impedido pelo gatilho `lexia_agendamentos_antes_de_escrever_trg`, que foi
 *    executado contra a tabela real: inserido `painel`, o upsert com `manual`
 *    devolve `painel` e o com `agente` devolve `agente`.
 *
 * 3. (Histórico, era o workflow do n8n.) Quem cria o evento não é o `criar_marcacao`
 *    do agente. O `Validar Pedido` desse workflow tem regras que existem para
 *    travar a IA e que não se devem aplicar ao dono: não marca hoje, não marca
 *    ao domingo, exige grade de 30 minutos, exige nome com dois nomes, e força
 *    `tipo = avaliacao` nos 4 serviços com `exige_avaliacao`. Medido no
 *    catálogo real: isso deixava 8 dos 14 serviços impossíveis de marcar pelo
 *    painel, incluindo os 4 mais caros (225 €, 500 €, 200 €, 180 €), porque
 *    duram mais do que um dia de trabalho e caem no "termina depois do fecho".
 *    Pôr um atalho dentro do workflow do agente era mexer no caminho que está
 *    em produção para um cliente a pagar.
 *
 * 4. O nome, o telefone e a viatura vêm da ficha lida aqui e nunca do
 *    formulário — a mesma regra do `registarServicoDeCliente`, pela mesma
 *    razão. É o telefone que liga a marcação ao histórico e ao total gasto;
 *    um número vindo do navegador escrevia a venda na ficha de outra pessoa.
 */

/** O que o formulário manda, tal como o navegador o escreveu. */
export type CamposNovaMarcacao = {
  contactoId: string;
  dataBruto: string;
  duracaoBruto: string;
  executorBruto: string;
  horaBruto: string;
  observacoesBruto: string;
  servicoIdBruto: string;
  tituloBruto: string;
  valorBruto: string;
  viaturaBruto: string;
};

/** Uma marcação já validada, pronta a ir para o Google. */
export type MarcacaoPreparada = {
  duracaoMinutos: number;
  executorChave: string;
  executorNome: string;
  fimIso: string;
  /** Idioma da cliente (25/11): vai na descrição ("Idioma: pt") para os lembretes do agente e da plataforma. */
  idioma?: "pt" | "en" | "es" | null;
  inicioIso: string;
  nomeCliente: string;
  observacoes: string | null;
  servicoNome: string;
  telefone: string;
  titulo: string;
  valor: number | null;
  viatura: string | null;
};

/**
 * Um aviso é uma coisa que o dono devia saber e não uma coisa que o trave.
 *
 * A diferença entre isto e um erro é a decisão que o Arthur tomou: a agenda é
 * do Martim, e um painel que lhe responda "não" ao domingo é um painel que ele
 * deixa de abrir. O que o agente recusa, aqui avisa-se.
 */
export type AvisoDaMarcacao = {
  texto: string;
  /**
   * O mesmo aviso como chave do dicionário e variáveis, para o painel o
   * mostrar no idioma de quem está a ver. O `texto` continua a existir, em
   * pt-BR e já preenchido, porque é o que os testes e os logs leem.
   */
  frase?: FraseParaTraduzir;
};

/** Um texto com variáveis, para o painel traduzir com `t(chave, variaveis)`. */
export type FraseParaTraduzir = {
  chave: string;
  variaveis?: Record<string, string | number>;
};

export type PreparacaoDaMarcacao = {
  avisos: AvisoDaMarcacao[];
  erro: string | null;
  /** Só quando o erro tem variáveis; sem isto, o `erro` já é a chave. */
  erroFrase?: FraseParaTraduzir;
  marcacao: MarcacaoPreparada | null;
};

function recusar(
  mensagem: string,
  erroFrase?: FraseParaTraduzir,
): PreparacaoDaMarcacao {
  return { avisos: [], erro: mensagem, erroFrase, marcacao: null };
}

const limiteDuracaoMinutos = 60 * 24 * 14;

/**
 * As horas em que cada um trabalha, só para avisar.
 *
 * O Detail está copiado do `janelaTrabalho` do `Validar Pedido` (lido pela API
 * do n8n a 2026-10-19): Martim de segunda a sexta 9–18 e sábado 9–13, Roberto
 * de segunda a sexta 9–17, nenhum dos dois ao domingo.
 *
 * A Miranda não tem janela escrita em workflow nenhum, e a declarada não bate
 * com a praticada. O `info_clinica_miranda` diz "segunda a sábado 10:00–20:00,
 * domingo fechado" — mas das 172 marcações reais dela há 10 a começar às 9h e
 * 8 a acabar depois das 21h. Com a janela declarada, uma em cada três
 * marcações normais levava aviso, e um aviso que aparece sempre deixa de ser
 * lido. Aqui está a janela praticada, 9–22, e o domingo fica a avisar porque
 * são 4 de 172.
 *
 * É só o que gera a frase do aviso, e não o que decide se a marcação passa.
 * Quem decide é o dono. Um cliente que não esteja aqui não leva aviso de
 * horário nenhum: inventar que alguém "não trabalha neste dia" sem saber o
 * horário dele era pior do que ficar calado.
 */
type JanelaDeTrabalho = (diaDaSemana: number) => number[] | null;

export const horarioPorCliente: Record<
  string,
  Record<string, JanelaDeTrabalho | undefined> | undefined
> = {
  detail_by_cordeiro: {
    martim: (dia) =>
      dia >= 1 && dia <= 5 ? [9, 18] : dia === 6 ? [9, 13] : null,
    roberto: (dia) => (dia >= 1 && dia <= 5 ? [9, 17] : null),
  },
  miranda_skin_experts: {
    Bruna: (dia) => (dia >= 1 && dia <= 6 ? [9, 22] : null),
    Samuel: (dia) => (dia >= 1 && dia <= 6 ? [9, 22] : null),
  },
};

/**
 * Em que dia da semana e a que horas é que este instante cai, no fuso do
 * cliente. 1 é segunda-feira, 7 é domingo — como no Luxon do n8n, para o aviso
 * e a regra do workflow falarem da mesma coisa.
 */
function diaEHoraNoFuso(iso: string, timeZone: string) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    timeZone,
    weekday: "short",
  }).formatToParts(new Date(iso));

  const valor = (tipo: string) =>
    partes.find((parte) => parte.type === tipo)?.value ?? "";

  const semana = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return {
    diaDaSemana: semana.indexOf(valor("weekday")) + 1,
    horaDecimal: (Number(valor("hour")) % 24) + Number(valor("minute")) / 60,
  };
}

/**
 * Valida tudo antes de alguém escrever em sítio nenhum.
 *
 * Corre inteiro antes do Google de propósito. São três sistemas sem transacção
 * entre eles — Google, a base do cliente e o espelho — e tudo o que possa ser
 * recusado tem de ser recusado enquanto ainda não existe nada. Um id de
 * serviço mal escrito a chegar depois do evento criado deixava um buraco na
 * agenda do Martim que ninguém sabia porque é que lá estava.
 */
export async function prepararNovaMarcacao({
  campos,
  clienteSlug,
}: {
  campos: CamposNovaMarcacao;
  clienteSlug: string;
}): Promise<PreparacaoDaMarcacao> {
  const servicoId = campos.servicoIdBruto.trim();
  const contactoId = campos.contactoId.trim();
  const dia = campos.dataBruto.trim();
  const hora = campos.horaBruto.trim();

  if (!contactoId) {
    return recusar("Escolha o cliente.");
  }

  if (!servicoId) {
    return recusar("Escolha o serviço.");
  }

  if (!dia || !hora) {
    return recusar("Escolha o dia e a hora.");
  }

  // A leitura por `cliente_slug` e `id` é, ao mesmo tempo, a autorização sobre
  // o `contactoId` que veio do navegador: uma ficha de outra empresa não
  // aparece aqui.
  const admin = createAdminClient();
  const { data: contacto, error: erroContacto } = await admin
    .from("lexia_contactos")
    .select("id, nome, telefone, viatura")
    .eq("cliente_slug", clienteSlug)
    .eq("id", contactoId)
    .maybeSingle();

  if (erroContacto) {
    console.error("[agenda] falha a ler a ficha antes de marcar", erroContacto);

    return recusar("Não foi possível ler a ficha do cliente.");
  }

  if (!contacto) {
    return recusar("Cliente não encontrado na base.");
  }

  const nomeCliente = (contacto.nome ?? "").trim();
  const telefone = normalizarTelefone(contacto.telefone);

  if (!nomeCliente) {
    return recusar("Esta ficha não tem nome. Coloque o nome primeiro.");
  }

  // Sem número não há ponte. A marcação ficava na agenda sem nunca aparecer na
  // ficha do cliente nem no total gasto, que é a razão de ser disto tudo.
  if (!pareceTelefone(telefone)) {
    return recusar(
      "Esta ficha não tem um número de telefone válido, e é o número que liga o agendamento ao histórico. Coloque o número primeiro.",
    );
  }

  const servicos = await getServicosAgendaveis(clienteSlug);

  if (servicos.length === 0) {
    return recusar(
      "Não há serviços agendáveis configurados para este cliente, então não há nada para agendar.",
    );
  }

  // A lista vem da tabela de agendamento do cliente, por isso é ela a
  // autorização sobre o `servicoId`: um id que não seja desta empresa não
  // aparece aqui. É também de onde sai o nome, porque a marcação guarda o
  // nome e não o id.
  const servico: ServicoAgendavel | undefined = servicos.find(
    (linha) => linha.id === servicoId,
  );

  if (!servico) {
    return recusar("Serviço desconhecido.");
  }

  const executor = servico.executores.find(
    (linha) => linha.chave === campos.executorBruto.trim(),
  );

  if (!executor) {
    const nomes = servico.executores.map((linha) => linha.nome);

    return recusar(
      `Escolha quem faz o serviço. "${servico.nome}" é feito por ${nomes.join(" ou ")}.`,
      {
        chave:
          'Escolha quem faz o serviço. "{servico}" é feito por {executores}.',
        variaveis: { executores: nomes.join(" / "), servico: servico.nome },
      },
    );
  }

  const timeZone = getClientTimezone(clienteSlug);
  const inicioIso = instanteNoFuso(dia, hora, timeZone);

  if (!inicioIso) {
    return recusar("Essa data e hora não existem.");
  }

  const duracaoBruto = campos.duracaoBruto.trim();
  const duracaoMinutos =
    duracaoBruto === ""
      ? executor.duracaoMinutos
      : Math.round(Number(duracaoBruto));

  if (
    !Number.isFinite(duracaoMinutos) ||
    duracaoMinutos <= 0 ||
    duracaoMinutos > limiteDuracaoMinutos
  ) {
    return recusar("A duração precisa ser um número de minutos acima de zero.");
  }

  // 02/12: no Detail, um serviço que atravessa o almoço (12:30–13:00) acaba 30 min depois — a mesma conta do agente.
  const extraAlmoco = (() => {
    if (clienteSlug !== "detail_by_cordeiro") return 0;
    const { diaDaSemana: d, horaDecimal: h } = diaEHoraNoFuso(inicioIso, timeZone);
    const j = horarioPorCliente[clienteSlug]?.[executor.chave]?.(d);
    return j ? extraDoAlmoco(Math.round(h * 60), duracaoMinutos, j[1]) : 0;
  })();
  const fimIso = new Date(
    new Date(inicioIso).getTime() + (duracaoMinutos + extraAlmoco) * 60_000,
  ).toISOString();

  let valor: number | null = null;
  const valorBruto = campos.valorBruto.trim();

  if (valorBruto !== "") {
    const numero = Number(valorBruto.replace(",", "."));

    if (!Number.isFinite(numero) || numero < 0 || numero > 1_000_000) {
      return recusar("O valor precisa ser um número igual ou maior que zero.");
    }

    valor = Math.round(numero * 100) / 100;
  }

  const titulo = campos.tituloBruto.trim().slice(0, 500);

  if (titulo === "") {
    return recusar("Escreva o nome do evento.");
  }

  const observacoes = campos.observacoesBruto.trim().slice(0, 4000);
  // A viatura pode vir escrita no formulário porque hoje nenhuma ficha a tem:
  // medido a 2026-10-19, 0 dos 352 contactos do Detail têm a coluna
  // preenchida. Vem da ficha quando lá estiver, e do que o dono escrever
  // enquanto não estiver.
  const viatura =
    campos.viaturaBruto.trim().slice(0, 160) ||
    contacto.viatura?.trim() ||
    null;

  const avisos: AvisoDaMarcacao[] = [];
  const { diaDaSemana, horaDecimal } = diaEHoraNoFuso(inicioIso, timeZone);
  const horario = horarioPorCliente[clienteSlug]?.[executor.chave] ?? null;
  // 02/12: feriado de Portugal = o Martim não trabalha (o app oferecia o 08/12).
  const janela = clienteSlug === "detail_by_cordeiro" && feriadoPT(dia) ? null : horario?.(diaDaSemana) ?? null;
  const fimDecimal = horaDecimal + (duracaoMinutos + extraAlmoco) / 60;

  if (new Date(inicioIso).getTime() < Date.now()) {
    avisos.push({
      frase: { chave: "Esta hora já passou." },
      texto: "Esta hora já passou.",
    });
  }

  if (horario && !janela) {
    avisos.push({
      frase: {
        chave: "{executor} não trabalha neste dia da semana.",
        variaveis: { executor: executor.nome },
      },
      texto: `${executor.nome} não trabalha neste dia da semana.`,
    });
  } else if (janela && (horaDecimal < janela[0] || fimDecimal > janela[1])) {
    avisos.push({
      frase: {
        chave: "Fica fora do horário de {executor} ({inicio}h–{fim}h).",
        variaveis: {
          executor: executor.nome,
          fim: janela[1],
          inicio: janela[0],
        },
      },
      texto: `Fica fora do horário de ${executor.nome} (${janela[0]}h–${janela[1]}h).`,
    });
  }

  if (duracaoMinutos > 8 * 60) {
    const horasSeguidas = Math.round((duracaoMinutos / 60) * 10) / 10;

    avisos.push({
      frase: {
        chave:
          "São {horas} horas seguidas — este serviço costuma ser feito em mais de um dia.",
        variaveis: { horas: horasSeguidas },
      },
      texto: `São ${(duracaoMinutos / 60).toFixed(1)} horas seguidas — este serviço costuma ser feito em mais de um dia.`,
    });
  }

  return {
    avisos,
    erro: null,
    marcacao: {
      duracaoMinutos,
      executorChave: executor.chave,
      executorNome: executor.nome,
      fimIso,
      inicioIso,
      nomeCliente,
      observacoes: observacoes || null,
      servicoNome: servico.nome,
      telefone,
      titulo,
      valor,
      viatura,
    },
  };
}

/** Um evento que já está naquela hora, na agenda daquele executor. */
export type ConflitoNaAgenda = {
  fim: string | null;
  inicio: string | null;
  titulo: string | null;
};

export type ResultadoDaMarcacao = {
  /** Preenchido quando o executor já tem trabalho àquela hora. */
  conflitos: ConflitoNaAgenda[];
  erro: string | null;
  /** O id do evento no Google (25/11: chave da confirmação pelo WhatsApp). */
  eventId?: string | null;
  linkGoogle: string | null;
  ok: boolean;
};

/**
 * Se o painel consegue marcar. Desde 25/11 fala direto com o Google, com a
 * conta da Lexia guardada em `lexia_conexoes`; basta a chave do cofre.
 */
export function marcarEstaLigado() {
  return Boolean(process.env.LEXIA_CONEXOES_CHAVE?.trim());
}

function precoEscrito(valor: number, clienteSlug: string) {
  const moeda = getMoedaDoCliente(clienteSlug) ?? "EUR";
  const numero = Number.isInteger(valor) ? String(valor) : valor.toFixed(2);

  return moeda === "EUR" ? `${numero}€` : `$${numero}`;
}

/**
 * A descrição do evento, no mesmo formato que o agente escreve.
 *
 * O agente e os lembretes reconhecem o cliente pelo **telefone escrito na
 * descrição** (é assim que o Detail sabe das marcações feitas à mão), por
 * isso o telefone vai numa linha própria, como nas marcações do agente.
 */
export function descricaoDoEvento(
  marcacao: MarcacaoPreparada,
  clienteSlug: string,
) {
  // 1.ª linha = "Serviço — preço" (25/11): o lembrete do Detail lê o serviço da 1.ª linha que não seja
  // telefone/preço/"criada pelo agente" (nó "Montar Lembretes"); com o cabeçalho em 1.º, o lembrete dizia
  // "Marcação criada pela plataforma LEXIA." no lugar do serviço.
  return [
    marcacao.valor !== null
      ? `${marcacao.servicoNome} — ${precoEscrito(marcacao.valor, clienteSlug)}`
      : marcacao.servicoNome,
    "Marcação criada pela plataforma LEXIA.",
    `Cliente: ${marcacao.nomeCliente}`,
    `Telefone: ${marcacao.telefone}`,
    marcacao.viatura ? `Viatura: ${marcacao.viatura}` : null,
    `Serviço: ${marcacao.servicoNome}`,
    marcacao.valor !== null
      ? `Preço: ${precoEscrito(marcacao.valor, clienteSlug)}`
      : null,
    marcacao.idioma ? `Idioma: ${marcacao.idioma}` : null,
    marcacao.observacoes ? `Observações: ${marcacao.observacoes}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Cria o evento no Google e só depois o espelho.
 *
 * Desde 25/11/2026 sem n8n: o painel fala direto com o Google (ver
 * `lib/agenda/google.ts`).
 *
 * O que mudou de propósito em relação ao workflow antigo: **já não se escreve
 * na tabela de marcações do agente** (`marcacoes` do Detail,
 * `agendamentos_miranda_skin` da Miranda). Essas tabelas são o registo do que
 * o AGENTE marcou — a sincronização usa-as para dizer "marcado pelo agente", e
 * isso acendia o aviso "Nova marcação" no iPhone do dono por uma marcação que
 * ele próprio acabou de fazer, e somava-a aos resultados do agente. O que liga
 * a marcação ao cliente é o telefone na descrição e o espelho com
 * `origem: 'painel'`, que o gatilho da `lexia_agendamentos` protege.
 *
 * Se a escrita do espelho falhar, a marcação **não** se desfaz: o evento
 * existe no Google, que é a fonte, e a próxima sincronização apanha-o.
 */
export async function marcarNaAgenda({
  clienteSlug,
  ignorarConflito,
  marcacao,
}: {
  clienteSlug: string;
  ignorarConflito: boolean;
  marcacao: MarcacaoPreparada;
}): Promise<ResultadoDaMarcacao> {
  const calendarioId = agendaDe(clienteSlug, marcacao.executorChave);

  if (!calendarioId) {
    return {
      conflitos: [],
      erro: "Este profissional ainda não tem agenda do Google ligada à Lexia.",
      linkGoogle: null,
      ok: false,
    };
  }

  const fuso = getClientTimezone(clienteSlug);
  let criado: { eventId: string; link: string | null };

  try {
    if (!ignorarConflito) {
      const conflitos = await ocupadoEntre(
        calendarioId,
        marcacao.inicioIso,
        marcacao.fimIso,
      );

      if (conflitos.length > 0) {
        return { conflitos, erro: null, linkGoogle: null, ok: false };
      }
    }

    criado = await criarEvento(calendarioId, {
      descricao: descricaoDoEvento(marcacao, clienteSlug),
      fimIso: marcacao.fimIso,
      fuso,
      inicioIso: marcacao.inicioIso,
      titulo: marcacao.titulo,
    });
  } catch (erro) {
    console.error("[agenda] o Google não aceitou a marcação", erro);

    return {
      conflitos: [],
      erro: "A agenda não respondeu a tempo. Confirma no Google se o agendamento entrou antes de tentar de novo.",
      linkGoogle: null,
      ok: false,
    };
  }

  const admin = createAdminClient();
  const { error } = await admin.from("lexia_agendamentos").upsert(
    {
      calendario_id: calendarioId,
      cliente_slug: clienteSlug,
      dados: {
        observacoes_cliente: marcacao.observacoes,
        viatura: marcacao.viatura,
      },
      descricao: descricaoDoEvento(marcacao, clienteSlug),
      dia_inteiro: false,
      estado: "confirmado",
      event_id: criado.eventId,
      executor: marcacao.executorChave,
      fim: marcacao.fimIso,
      fuso,
      inicio: marcacao.inicioIso,
      link_google: criado.link,
      nome_cliente: marcacao.nomeCliente,
      origem: "painel",
      referencia_cliente: null,
      servico: marcacao.servicoNome,
      telefone: marcacao.telefone,
      titulo: marcacao.titulo,
      valor_previsto: marcacao.valor,
    },
    { onConflict: "cliente_slug,calendario_id,event_id" },
  );

  if (error) {
    // Não é um erro para o dono: o que ele pediu aconteceu. Fica no log para
    // se ver se acontece outra vez.
    console.error("[agenda] a marcação entrou mas o espelho falhou", error);
  }

  return { conflitos: [], erro: null, eventId: criado.eventId, linkGoogle: criado.link, ok: true };
}
