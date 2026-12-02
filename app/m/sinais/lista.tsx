"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { IcCheck, IcConversa } from "../_c/icones";
import { cancelarPedidoSinalMovel, sinalRecebidoMovel } from "./acoes";

export type ItemSinal = {
  id: string;
  conversa: string;
  nome: string;
  linha: string;
  sinal: string;
  tempo: string;
  estado: "aguarda" | "pago";
  demorado?: boolean;
};

type Textos = { recebido: string; marcando: string; demorado: string; semRede: string; cancelar: string; conversa: string; cancelarPergunta: string; cancelarTexto: string; simCancelar: string; manter: string };

/**
 * Pedidos à espera de sinal (02/12). Um toque em "Sinal recebido" e o agente
 * marca e confirma ao cliente. O item passa logo a "A marcar…"; se a gravação
 * falhar (também sem rede: a tela nunca cai), volta e diz porquê. A tela recarrega
 * sozinha: de 20 em 20 s enquanto houver algum a marcar, de minuto a minuto no resto.
 */
export function ListaSinais({ itens, textos: t }: { itens: ItemSinal[]; textos: Textos }) {
  const router = useRouter();
  const [pagos, setPagos] = useState<Set<string>>(new Set());
  const [cancelados, setCancelados] = useState<Set<string>>(new Set());
  const [perguntar, setPerguntar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, inicia] = useTransition();
  const aMarcar = itens.some((i) => i.estado === "pago" || pagos.has(i.id));

  const temItens = itens.length > 0;
  useEffect(() => {
    if (!temItens) return;
    const x = setInterval(() => router.refresh(), aMarcar ? 20_000 : 60_000);
    const voltou = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", voltou);
    return () => { clearInterval(x); document.removeEventListener("visibilitychange", voltou); };
  }, [aMarcar, temItens, router]);

  const receber = (id: string) => {
    setPagos((s) => new Set(s).add(id));
    setErro(null);
    inicia(async () => {
      const r = await sinalRecebidoMovel(id).catch(() => ({ erro: t.semRede, ok: false as const }));
      if (!r.ok) {
        setPagos((s) => { const n = new Set(s); n.delete(id); return n; });
        setErro(r.erro);
      }
      try { router.refresh(); } catch { /* sem rede: a próxima recarga trata */ }
    });
  };
  const cancelar = (id: string) => {
    setPerguntar(null);
    setCancelados((s) => new Set(s).add(id));
    setErro(null);
    inicia(async () => {
      const r = await cancelarPedidoSinalMovel(id).catch(() => ({ erro: t.semRede, ok: false as const }));
      if (!r.ok) {
        setCancelados((s) => { const n = new Set(s); n.delete(id); return n; });
        setErro(r.erro);
      }
      router.refresh();
    });
  };

  const visiveis = itens.filter((i) => !cancelados.has(i.id));
  return (
    <>
      {erro ? <p className="ag-erro" role="alert" style={{ margin: 0 }}>{erro}</p> : null}
      <ul className="sn-lista">
        {visiveis.map((i) => {
          const pago = i.estado === "pago" || pagos.has(i.id);
          return (
            <li className="sn-item" key={i.id}>
              <div className="sn-l1">
                <b>{i.nome}</b>
                <span className="sn-valor">{i.sinal}</span>
              </div>
              <p className="sn-l2">{i.linha}</p>
              {pago ? (
                <>
                  {i.demorado ? <p className="sn-tempo">{t.demorado}</p> : <p className="sn-marcando"><span className="sn-bola" aria-hidden="true" />{t.marcando}</p>}
                  <div className="sn-sec">
                    <Link href={`/m/conversas/${encodeURIComponent(i.conversa)}`}><IcConversa tamanho={15} />{t.conversa}</Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="sn-tempo">{i.tempo}</p>
                  <button className="m-botao verde sn-recebido" disabled={pendente && pagos.has(i.id)} onClick={() => receber(i.id)} type="button"><IcCheck tamanho={18} />{t.recebido}</button>
                  <div className="sn-sec">
                    <Link href={`/m/conversas/${encodeURIComponent(i.conversa)}`}><IcConversa tamanho={15} />{t.conversa}</Link>
                    <button onClick={() => setPerguntar(i.id)} type="button">{t.cancelar}</button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {perguntar ? (
        <>
          <div className="m-veu" onClick={() => setPerguntar(null)} />
          <div aria-label={t.cancelarPergunta} className="m-folha" role="dialog">
            <div className="m-pega" />
            <h3>{t.cancelarPergunta}</h3>
            <p className="d">{t.cancelarTexto}</p>
            <button className="m-botao ag-perigo" onClick={() => cancelar(perguntar)} type="button">{t.simCancelar}</button>
            <button className="m-botao" onClick={() => setPerguntar(null)} style={{ background: "var(--m-sup)", color: "var(--m-texto)", marginTop: 8 }} type="button">{t.manter}</button>
          </div>
        </>
      ) : null}
    </>
  );
}
