import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { temSinal } from "./config";
import { contaPendentes, idValido } from "./tempo";

/**
 * Pedidos à espera de sinal (lexia_sinais, 02/12/2026). O agente cria e marca;
 * o app só faz duas coisas, sempre condicionais (estado = 'aguarda' e empresa
 * da sessão): "Sinal recebido" (→ pago; o agente marca em ≤ 1 min) e
 * "Cancelar pedido" (→ cancelado). Se nada mudou, o pedido já não estava à
 * espera (pago por comprovativo, expirado, marcado…) e diz-se isso.
 *
 * O `clienteSlug` vem SEMPRE do contexto da sessão, nunca do pedido.
 */

export type PedidoSinal = {
  id: string;
  identificador_conversa: string;
  canal: string;
  nome: string | null;
  servico: string;
  viatura: string | null;
  inicio: string;
  sinal: number;
  estado: string;
  guardada_ate: string;
  prazo_ate: string;
  pago_por: string | null;
  pago_em: string | null;
  nota: string | null;
  comprovativo: string | null;
  atualizado_em: string;
  criado_em: string;
};

const COLUNAS = "id, identificador_conversa, canal, nome, servico, viatura, inicio, sinal, estado, guardada_ate, prazo_ate, pago_por, pago_em, comprovativo, nota, atualizado_em, criado_em";

/** À espera (dentro do prazo) e pagos a marcar; resolvidos (marcada/ocupada) das últimas 48 h. Sem tabela: vazio. */
export async function lerSinais(clienteSlug: string, agora = new Date()): Promise<{ pendentes: PedidoSinal[]; resolvidos: PedidoSinal[] }> {
  if (!temSinal(clienteSlug)) return { pendentes: [], resolvidos: [] };
  const base = createAdminClient();
  const desde = new Date(agora.getTime() - 48 * 3600_000).toISOString();
  const [vivos, feitos] = await Promise.all([
    base.from("lexia_sinais").select(COLUNAS).eq("cliente_slug", clienteSlug).in("estado", ["aguarda", "pago"]).order("criado_em", { ascending: false }).limit(100),
    base.from("lexia_sinais").select(COLUNAS).eq("cliente_slug", clienteSlug).in("estado", ["marcada", "ocupada"]).gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(30),
  ]);
  if (vivos.error) console.error("[sinais] ler", vivos.error.message);
  const norm = (l: Record<string, unknown>) => ({ ...l, sinal: Number(l.sinal ?? 0) }) as PedidoSinal;
  const pendentes = (vivos.data ?? []).map(norm).filter((l) => l.estado === "pago" || Date.parse(l.prazo_ate) > agora.getTime());
  return { pendentes, resolvidos: (feitos.data ?? []).map(norm) };
}

/** Só o número, para o cartão da tela Hoje. Qualquer erro = 0 (o cartão não aparece). */
export async function contarSinais(clienteSlug: string, agora = new Date()): Promise<number> {
  if (!temSinal(clienteSlug)) return 0;
  const { data, error } = await createAdminClient().from("lexia_sinais").select("estado, prazo_ate").eq("cliente_slug", clienteSlug).in("estado", ["aguarda", "pago"]).limit(200);
  if (error) return 0;
  return contaPendentes((data ?? []) as { estado: string; prazo_ate: string }[], agora);
}

type Resultado = { erro: string | null; ok: boolean };

async function mudar(clienteSlug: string, id: string, campos: Record<string, unknown>): Promise<Resultado> {
  if (!temSinal(clienteSlug)) return { erro: "Esta empresa não usa sinal.", ok: false };
  if (!idValido(id)) return { erro: "Pedido não encontrado.", ok: false };
  const { data, error } = await createAdminClient()
    .from("lexia_sinais")
    .update({ ...campos, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .eq("cliente_slug", clienteSlug)
    .eq("estado", "aguarda")
    .select("id");
  if (error) {
    console.error("[sinais] gravar", error.message);
    return { erro: "Não foi possível guardar.", ok: false };
  }
  if (!data?.length) return { erro: "Este pedido já não está à espera de sinal.", ok: false };
  return { erro: null, ok: true };
}

export function sinalRecebido({ clienteSlug, id, userId }: { clienteSlug: string; id: string; userId: string }) {
  return mudar(clienteSlug, id, { estado: "pago", pago_em: new Date().toISOString(), pago_por: "app", pago_user: userId });
}

export function cancelarPedidoSinal({ clienteSlug, id }: { clienteSlug: string; id: string }) {
  return mudar(clienteSlug, id, { estado: "cancelado" });
}
