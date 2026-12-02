"use server";

import { contextoMovel } from "@/lib/movel/contexto";
import { cancelarPedidoSinal, sinalRecebido } from "@/lib/sinais/pedidos";

type R = { erro: string | null; ok: boolean };

/** "Sinal recebido": a empresa e o utilizador vêm da sessão, nunca do telemóvel. */
export async function sinalRecebidoMovel(id: string): Promise<R> {
  const c = await contextoMovel();
  if (!c) return { erro: "Sessão inválida.", ok: false };
  const r = await sinalRecebido({ clienteSlug: c.clienteSlug, id, userId: c.userId });
  return { erro: r.erro ? c.t(r.erro) : null, ok: r.ok };
}

export async function cancelarPedidoSinalMovel(id: string): Promise<R> {
  const c = await contextoMovel();
  if (!c) return { erro: "Sessão inválida.", ok: false };
  const r = await cancelarPedidoSinal({ clienteSlug: c.clienteSlug, id });
  return { erro: r.erro ? c.t(r.erro) : null, ok: r.ok };
}
