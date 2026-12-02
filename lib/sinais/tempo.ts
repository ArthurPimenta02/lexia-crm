/**
 * O "quanto falta" de um pedido à espera de sinal, sem dependências (testável).
 * - enquanto a vaga está guardada: "1 h 20" / "45 min" / "1 h";
 * - depois: a data limite para pagar ("qui 04/12 18:00").
 */
export type EstadoSinal = "aguarda" | "pago" | "marcada" | "ocupada" | "cancelado" | "expirado" | "substituido";

export type TempoDoPedido =
  | { tipo: "guardada"; resto: string }
  | { tipo: "prazo"; quando: string }
  | { tipo: "fora_do_prazo" };

/** Minutos que faltam até `ateIso` (arredondado para cima; 0 se já passou). */
export function minutosAte(ateIso: string, agora: Date): number {
  const ms = Date.parse(ateIso) - agora.getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 60_000) : 0;
}

export function duracaoCurtaMin(min: number): string {
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/** "sex 04/12 18:00" no fuso e na língua do aparelho. */
export function diaHoraCurto(iso: string, locale: string, fuso: string): string {
  const d = new Date(iso);
  const dia = new Intl.DateTimeFormat(locale, { timeZone: fuso, weekday: "short" }).format(d).replace(/\./g, "").toLowerCase().slice(0, 3);   // "sex", "sáb", "fri" (pt-PT dava "sexta")
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { day: "2-digit", hour: "2-digit", hourCycle: "h23", minute: "2-digit", month: "2-digit", timeZone: fuso }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${dia} ${p.day}/${p.month} ${p.hour}:${p.minute}`;
}

export function tempoDoPedido(p: { guardada_ate: string; prazo_ate: string }, agora: Date, locale: string, fuso: string): TempoDoPedido {
  const guardada = minutosAte(p.guardada_ate, agora);
  if (guardada > 0) return { resto: duracaoCurtaMin(guardada), tipo: "guardada" };
  if (minutosAte(p.prazo_ate, agora) > 0) return { quando: diaHoraCurto(p.prazo_ate, locale, fuso), tipo: "prazo" };
  return { tipo: "fora_do_prazo" };
}

/** Conta para o cartão da tela Hoje: à espera (dentro do prazo) ou já pagos à espera de marcar. */
export function contaPendentes(linhas: { estado: string; prazo_ate: string }[], agora: Date): number {
  return linhas.filter((l) => l.estado === "pago" || (l.estado === "aguarda" && Date.parse(l.prazo_ate) > agora.getTime())).length;
}

/** Id de pedido válido (vem do telemóvel: nunca confiar). */
export const idValido = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
