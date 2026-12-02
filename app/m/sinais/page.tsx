import Link from "next/link";
import { redirect } from "next/navigation";

import { ecraPermitido } from "@/lib/auth/ecras";
import { exigirContextoMovel } from "@/lib/movel/contexto";
import { moeda } from "@/lib/movel/formato";
import { temSinal } from "@/lib/sinais/config";
import { lerSinais, type PedidoSinal } from "@/lib/sinais/pedidos";
import { diaHoraCurto, tempoDoPedido } from "@/lib/sinais/tempo";

import { IcVoltar } from "../_c/icones";
import { VazioMascote } from "../_c/vazio";
import { ListaSinais, type ItemSinal } from "./lista";

export const dynamic = "force-dynamic";

/** À espera de sinal (02/12): um botão por pedido, mais nada. */
export default async function SinaisMovel() {
  const c = await exigirContextoMovel();
  const { t } = c;
  if (!temSinal(c.clienteSlug) || !ecraPermitido(c.clienteSlug, "/app/agenda")) redirect("/m");
  const agora = new Date();
  const { pendentes, resolvidos } = await lerSinais(c.clienteSlug, agora).catch(() => ({ pendentes: [] as PedidoSinal[], resolvidos: [] as PedidoSinal[] }));
  const euros = (v: number) => moeda(v, c.locale, "EUR");
  const quando = (iso: string) => diaHoraCurto(iso, c.locale, c.fuso);

  const itens: ItemSinal[] = pendentes.map((p) => {
    const tp = tempoDoPedido(p, agora, c.locale, c.fuso);
    return {
      conversa: p.identificador_conversa,
      estado: p.estado === "pago" ? "pago" : "aguarda",
      // 02/12 (caça a bugs): pago há mais de 10 min e ainda não marcado = algo correu mal; mostra-se, com a conversa.
      demorado: p.estado === "pago" && agora.getTime() - Date.parse(p.pago_em ?? p.atualizado_em) > 10 * 60_000,
      id: p.id,
      linha: [p.servico, quando(p.inicio)].join(" · "),
      nome: p.nome || t("Cliente"),
      sinal: t("Sinal {valor}", { valor: euros(p.sinal) }),
      tempo: tp.tipo === "guardada" ? t("Vaga guardada mais {tempo}", { tempo: tp.resto }) : tp.tipo === "prazo" ? t("Pode pagar até {quando}", { quando: tp.quando }) : t("Prazo terminou"),
    };
  });

  return (
    <main className="m-pagina m6 sn">
      <header className="m6-cab" style={{ alignItems: "center", display: "flex", gap: 10 }}>
        <Link aria-label={t("Voltar")} className="ag-x" href="/m"><IcVoltar tamanho={18} /></Link>
        <h1>{t("À espera de sinal")}</h1>
      </header>

      {itens.length ? (
        <ListaSinais
          itens={itens}
          textos={{
            cancelar: t("Cancelar pedido"),
            cancelarPergunta: t("Cancelar este pedido?"),
            cancelarTexto: t("A data fica livre. O cliente não recebe mensagem."),
            conversa: t("Abrir conversa"),
            manter: t("Manter"),
            demorado: t("Ainda não marcado — veja a conversa"),
            marcando: t("Sinal recebido. A marcar…"),
            semRede: t("Sem conexão. Tente de novo."),
            recebido: t("Sinal recebido"),
            simCancelar: t("Sim, cancelar"),
          }}
        />
      ) : <VazioMascote>{t("Nenhum pedido à espera de sinal.")}</VazioMascote>}

      {resolvidos.length ? (
        <section className="sn-feitos">
          <h2 className="m6-rotulo">{t("Resolvidos")}</h2>
          <ul>
            {resolvidos.map((p) => (
              <li key={p.id}>
                <Link href={`/m/conversas/${encodeURIComponent(p.identificador_conversa)}`}>
                  <span className="tx"><b>{p.nome || t("Cliente")}</b><small>{[p.servico, quando(p.inicio)].join(" · ")}</small></span>
                  <span className={`sn-res ${p.estado}`}>{p.estado === "marcada" ? t("Marcado ✓") : /data passou/.test(p.nota ?? "") ? t("Não marcado — fale com o cliente") : t("Data ocupada — o agente oferece outra")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
