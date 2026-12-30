/**
 * Eventos da agenda do Google que não são atendimentos (contas a pagar, feriados, folgas). Só interessa ao
 * que foi escrito à mão: o que vem do Pabau, do Vagaro ou do Moxie (`dados.fonte`) já é só atendimento.
 * Mesma lista do aviso do app na plataforma (avisos/aviso.ts).
 */
const NAO_ATENDIMENTO =
  /presta[cç][aã]o|vence|\bpagar\b|pagamento|thanksgiving|feriado|almo[cç]o|folga|pessoal|m[eé]dic|dentista|anivers|banco|bloque|f[eé]rias|natal|christmas|holiday|day off/i;

export function ehAtendimento(linha: { dados?: unknown; origem?: unknown; titulo?: unknown }) {
  if (linha.origem === "agente") return true;
  const dados = linha.dados as { bloqueio?: boolean; fonte?: string } | null | undefined;
  if (dados?.bloqueio) return false;
  if (dados?.fonte) return true;
  return !NAO_ATENDIMENTO.test(String(linha.titulo ?? ""));
}
