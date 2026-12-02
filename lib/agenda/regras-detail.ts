/**
 * As regras de agenda do Detail by Cordeiro, as MESMAS do agente em produção
 * (repo lexia-agentes, ramo detail: clientes/detail/nucleo/agenda.ts). Se
 * mudarem lá, mudam aqui.
 *
 * 02/12 (caça a bugs antes de o Martim usar o app no dia a dia): o app oferecia
 * horários em feriados (o 1.º era 08/12), começos às 12:30 (almoço), serviços
 * colados ao anterior (sem os 15 min de margem) e serviços que atravessam o
 * almoço com o fim 30 min mais cedo do que o agente conta.
 */
export const MARGEM_DETAIL_MIN = 15;
export const ALMOCO_DETAIL: [number, number] = [12 * 60 + 30, 13 * 60];

// Feriados nacionais de Portugal; a Páscoa é móvel (cálculo gregoriano).
// O Carnaval é tolerância de ponto, mas o estúdio conta-o como fechado.
const pascoa = (ano: number) => {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Date.UTC(ano, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
};
const FIXOS: Record<string, string> = { "1-1": "Ano Novo", "4-25": "25 de Abril", "5-1": "Dia do Trabalhador", "6-10": "Dia de Portugal", "8-15": "Assunção", "10-5": "Implantação da República", "11-1": "Todos os Santos", "12-1": "Restauração da Independência", "12-8": "Imaculada Conceição", "12-25": "Natal" };
const MOVEIS: [number, string][] = [[-47, "Carnaval"], [-2, "Sexta-feira Santa"], [0, "Páscoa"], [60, "Corpo de Deus"]];

/** "AAAA-MM-DD" → o nome do feriado de Portugal, ou null. */
export function feriadoPT(dia: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!m) return null;
  const [ano, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (FIXOS[`${mes}-${d}`]) return FIXOS[`${mes}-${d}`];
  const dias = Math.round((Date.UTC(ano, mes - 1, d) - pascoa(ano)) / 86_400_000);
  return MOVEIS.find(([x]) => x === dias)?.[1] ?? null;
}

/**
 * Minutos extra no fim por atravessar o almoço: um serviço que começa antes das
 * 12:30 e passaria delas pausa 30 min (menos nos dias que fecham às 13h).
 */
export function extraDoAlmoco(inicioMin: number, duracaoMin: number, fechoHora: number): number {
  return fechoHora > 13 && inicioMin < ALMOCO_DETAIL[0] && inicioMin + duracaoMin > ALMOCO_DETAIL[0] ? 30 : 0;
}

/** Começa dentro do almoço (12:30–13:00)? */
export const comecaNoAlmoco = (inicioMin: number) => inicioMin >= ALMOCO_DETAIL[0] && inicioMin < ALMOCO_DETAIL[1];

/**
 * Evento de dia inteiro que fecha a agenda ("Férias", "Fechado", "Cheio",
 * "Bloqueio"...). Aniversários e lembretes de dia inteiro não fecham nada.
 */
export const diaInteiroBloqueia = (titulo: string | null | undefined) =>
  /f[eé]rias|fechad|encerrad|cheio|bloque|folga|feriado/i.test(String(titulo ?? ""));
