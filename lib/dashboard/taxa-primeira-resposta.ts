/**
 * Taxa de primeira resposta (21/12, pedido do Arthur e do sócio).
 *
 * A pergunta: das pessoas que nos escreveram, quantas voltaram a escrever
 * depois da primeira mensagem do agente? É o que diz se a primeira resposta
 * prende a conversa ou a deixa morrer.
 *
 * A regra, conversa a conversa, olhando só para as mensagens do período:
 * - conversas da Área de testes (identificador começa por `teste`) não contam;
 * - só contam as conversas em que a PRIMEIRA mensagem do período é da pessoa
 *   (`recebida`). As que começam por nós (lembrete, follow-up, a equipe a
 *   escrever primeiro) ficam de fora;
 * - tem de existir uma primeira mensagem NOSSA: `enviada` com origem que não
 *   seja `humano` nem `recebida_na_pausa`. Uma conversa respondida só pela
 *   equipe, à mão, não mede o agente e fica de fora;
 * - respondeu = existe uma mensagem `recebida` DEPOIS dessa nossa primeira.
 *
 * Taxa = responderam ÷ total, quebrada por canal (prefixo do identificador) e
 * por origem (anúncio identificado ou não).
 *
 * 21/12 (Arthur): só conversas NOVAS — a pessoa nunca tinha escrito antes do
 * período (as mesmas de "conversas iniciadas", `findStartedConversationKeys`).
 * Conversa antiga que voltou no período não mede a reação ao primeiro contato.
 * Quem chama passa essas chaves em `conversasNovas`; sem elas, contam todas.
 */
import {
  getConversationKey,
  type DashboardMessageMetricRow,
} from "@/lib/dashboard/operational-metrics";

export type CanalDaTaxa = "whatsapp" | "instagram" | "messenger" | "outro";

export type ContagemPrimeiraResposta = {
  responderam: number;
  /** Percentagem com uma casa decimal; null quando não há conversas. */
  taxa: number | null;
  total: number;
};

export type TaxaPrimeiraResposta = {
  anuncio: ContagemPrimeiraResposta;
  porCanal: Record<CanalDaTaxa, ContagemPrimeiraResposta>;
  semAnuncio: ContagemPrimeiraResposta;
  total: ContagemPrimeiraResposta;
};

export type ConversaDaTaxa = {
  canal: CanalDaTaxa;
  chave: string;
  cliente_slug: string;
  identificador_conversa: string;
  respondeu: boolean;
};

/** Origens de mensagens enviadas que NÃO são a resposta do agente. */
const ORIGENS_QUE_NAO_SAO_NOSSAS = new Set(["humano", "recebida_na_pausa"]);

export function canalDoIdentificador(identificador: string): CanalDaTaxa {
  const prefixo = identificador.split(":")[0]?.toLowerCase() ?? "";

  return prefixo === "whatsapp" || prefixo === "instagram" || prefixo === "messenger"
    ? prefixo
    : "outro";
}

function tempo(mensagem: DashboardMessageMetricRow) {
  return mensagem.criado_em ? new Date(mensagem.criado_em).getTime() : Number.NaN;
}

/** As conversas que entram na taxa, cada uma com o resultado. */
export function conversasDaTaxaPrimeiraResposta(
  mensagens: DashboardMessageMetricRow[],
): ConversaDaTaxa[] {
  const porConversa = new Map<string, DashboardMessageMetricRow[]>();

  for (const mensagem of mensagens) {
    if (
      !mensagem.criado_em ||
      Number.isNaN(tempo(mensagem)) ||
      mensagem.identificador_conversa.startsWith("teste")
    ) {
      continue;
    }

    const chave = getConversationKey(mensagem);
    const lista = porConversa.get(chave);

    if (lista) {
      lista.push(mensagem);
    } else {
      porConversa.set(chave, [mensagem]);
    }
  }

  const conversas: ConversaDaTaxa[] = [];

  for (const [chave, lista] of porConversa) {
    const ordenadas = [...lista].sort(
      (a, b) => tempo(a) - tempo(b) || (a.id ?? "").localeCompare(b.id ?? ""),
    );

    if (ordenadas[0].direccao !== "recebida") {
      continue;
    }

    const indiceNossa = ordenadas.findIndex(
      (mensagem) =>
        mensagem.direccao === "enviada" &&
        !ORIGENS_QUE_NAO_SAO_NOSSAS.has(mensagem.origem ?? ""),
    );

    if (indiceNossa === -1) {
      continue;
    }

    conversas.push({
      canal: canalDoIdentificador(ordenadas[0].identificador_conversa),
      chave,
      cliente_slug: ordenadas[0].cliente_slug,
      identificador_conversa: ordenadas[0].identificador_conversa,
      respondeu: ordenadas
        .slice(indiceNossa + 1)
        .some((mensagem) => mensagem.direccao === "recebida"),
    });
  }

  return conversas;
}

function contagemVazia(): ContagemPrimeiraResposta {
  return { responderam: 0, taxa: null, total: 0 };
}

function taxaVazia(): TaxaPrimeiraResposta {
  return {
    anuncio: contagemVazia(),
    porCanal: {
      instagram: contagemVazia(),
      messenger: contagemVazia(),
      outro: contagemVazia(),
      whatsapp: contagemVazia(),
    },
    semAnuncio: contagemVazia(),
    total: contagemVazia(),
  };
}

function somar(contagem: ContagemPrimeiraResposta, respondeu: boolean) {
  contagem.total += 1;

  if (respondeu) {
    contagem.responderam += 1;
  }

  contagem.taxa = Math.round((contagem.responderam / contagem.total) * 1000) / 10;
}

/**
 * A taxa de cada cliente. Um cliente sem conversas que contem não aparece no
 * mapa; quem mostra usa `taxaPrimeiraRespostaVazia()`.
 *
 * @param conversasDeAnuncio Chaves `cliente_slug:identificador` das conversas
 *   que vieram de anúncio (ver `buscarConversasDeAnuncio`).
 * @param conversasNovas Chaves das conversas iniciadas no período
 *   (`findStartedConversationKeys`); só essas contam.
 */
export function calcularTaxaPrimeiraResposta(
  mensagens: DashboardMessageMetricRow[],
  conversasDeAnuncio: ReadonlySet<string> = new Set(),
  conversasNovas?: ReadonlySet<string>,
): Map<string, TaxaPrimeiraResposta> {
  const porCliente = new Map<string, TaxaPrimeiraResposta>();

  for (const conversa of conversasDaTaxaPrimeiraResposta(mensagens)) {
    if (conversasNovas && !conversasNovas.has(conversa.chave)) {
      continue;
    }

    let taxa = porCliente.get(conversa.cliente_slug);

    if (!taxa) {
      taxa = taxaVazia();
      porCliente.set(conversa.cliente_slug, taxa);
    }

    somar(taxa.total, conversa.respondeu);
    somar(taxa.porCanal[conversa.canal], conversa.respondeu);
    somar(
      conversasDeAnuncio.has(conversa.chave) ? taxa.anuncio : taxa.semAnuncio,
      conversa.respondeu,
    );
  }

  return porCliente;
}

export const taxaPrimeiraRespostaVazia = taxaVazia;

/** Soma as taxas de vários clientes (o total do admin). */
export function somarTaxasPrimeiraResposta(
  taxas: Iterable<TaxaPrimeiraResposta>,
): TaxaPrimeiraResposta {
  const soma = taxaVazia();
  const juntar = (destino: ContagemPrimeiraResposta, origem: ContagemPrimeiraResposta) => {
    destino.total += origem.total;
    destino.responderam += origem.responderam;
    destino.taxa =
      destino.total > 0
        ? Math.round((destino.responderam / destino.total) * 1000) / 10
        : null;
  };

  for (const taxa of taxas) {
    juntar(soma.total, taxa.total);
    juntar(soma.anuncio, taxa.anuncio);
    juntar(soma.semAnuncio, taxa.semAnuncio);

    for (const canal of Object.keys(soma.porCanal) as CanalDaTaxa[]) {
      juntar(soma.porCanal[canal], taxa.porCanal[canal]);
    }
  }

  return soma;
}
