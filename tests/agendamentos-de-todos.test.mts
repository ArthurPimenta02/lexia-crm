/**
 * Agendamentos no painel, para TODAS as empresas (30/12/2026).
 *
 * O defeito: só três clientes tinham configuração; a Jessica, a Kelly e a Rosane apareciam sem agendamentos.
 * Lê com service role, por isso o filtro por empresa também é guardado aqui.
 */
import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { FakeSupabase } from "./helpers/fake-supabase.mjs";

let base = new FakeSupabase({});
mock.module("server-only", { namedExports: {} });
mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => base } });

const { getExternalClientMetrics } = await import("@/lib/metrics/external-client-metrics");
const { ehAtendimento } = await import("@/lib/agenda/atendimento");
const { dadosResultados } = await import("@/lib/movel/resultados");

const DEZEMBRO = { end: new Date("2027-01-01T05:00:00.000Z"), start: new Date("2026-12-01T05:00:00.000Z") };
let n = 0;
const ag = (slug: string, o: Record<string, unknown> = {}) => ({
  cliente_slug: slug, criado_no_google: "2026-12-10T12:00:00.000Z", dados: {}, dia_inteiro: false, estado: "confirmado",
  fim: "2026-12-14T16:00:00.000Z", id: String(++n).padStart(6, "0"), inicio: "2026-12-14T15:00:00.000Z", origem: "agente", servico: "Lips", telefone_digitos: null, titulo: "Ana", valor_previsto: null, ...o,
});
const TODAS = ["jessica_beauty", "kglow_aesthetics", "rosane_bird", "claudia_leite_spa", "miranda_skin_experts", "detail_by_cordeiro", "cliente_novo_qualquer"];

test("toda empresa com agenda mostra os seus agendamentos, sem configuração por cliente", async () => {
  base = new FakeSupabase({ lexia_agendamentos: TODAS.flatMap((s, i) => Array.from({ length: i + 1 }, () => ag(s))) });
  for (const [i, slug] of TODAS.entries()) {
    const m = await getExternalClientMetrics(slug, DEZEMBRO);
    assert.equal(m.isConfigured, true, slug);
    assert.equal(m.appointments, i + 1, `${slug}: só os seus`);
    assert.equal(m.appointmentWeekdays[0].value, i + 1, "14/12/2026 é segunda");
  }
});

test("agente, equipe e cancelados separados; bloqueio, conta a pagar e outro mês fora", async () => {
  const s = "jessica_beauty";
  base = new FakeSupabase({
    lexia_agendamentos: [
      ag(s), ag(s, { servico: "Botox" }), ag(s, { estado: "provisorio" }), ag(s, { estado: "cancelado" }),
      ag(s, { dados: { fonte: "pabau" }, origem: "manual", titulo: "Natália Banco" }), ag(s, { origem: "painel" }), ag(s, { origem: "manual", estado: "cancelado" }),
      ag(s, { origem: "manual", titulo: "Pagar contábil" }), ag(s, { dados: { bloqueio: true }, origem: "painel" }),
      ag(s, { criado_no_google: "2026-11-30T12:00:00.000Z" }), ag(s, { criado_no_google: null }), ag(s, { dia_inteiro: true }),
    ],
  });
  const m = await getExternalClientMetrics(s, DEZEMBRO);
  assert.deepEqual([m.appointments, m.cancelledAppointments, m.teamAppointments], [3, 1, 2]);
  assert.equal(m.appointmentDates.length, 3);
  assert.deepEqual(m.services[0], { label: "Lips", value: 2 });
});

test("mês sem agendamentos é zero; empresa sem agenda nenhuma fica sem número", async () => {
  base = new FakeSupabase({ lexia_agendamentos: [ag("rosane_bird", { criado_no_google: "2026-10-10T12:00:00.000Z" })] });
  const zero = await getExternalClientMetrics("rosane_bird", DEZEMBRO);
  assert.deepEqual([zero.appointments, zero.isConfigured], [0, true]);
  const loja = await getExternalClientMetrics("asteric", DEZEMBRO);
  assert.deepEqual([loja.appointments, loja.isConfigured], [null, false]);
});

test("ehAtendimento: nunca descarta o que o agente marcou", () => {
  assert.equal(ehAtendimento({ origem: "agente", titulo: "Natal Pereira" }), true);
  assert.equal(ehAtendimento({ origem: "manual", titulo: "Feriado" }), false);
});

test("Resultados do app: conta mais de mil mensagens e bate com o painel", async () => {
  const s = "miranda_skin_experts";
  base = new FakeSupabase({
    lexia_agendamentos: [ag(s), ag(s, { origem: "manual" }), ag(s, { estado: "cancelado" })],
    lexia_anuncios: [], lexia_campanha_custos: [], lexia_contactos: [],
    lexia_mensagens: Array.from({ length: 2300 }, (_, i) => ({ cliente_slug: s, criado_em: "2026-12-15T12:00:00.000Z", direccao: "recebida", id: String(i).padStart(6, "0"), identificador_conversa: `whatsapp:${i}` })),
  });
  const r = await dadosResultados(s, "America/New_York", { ate: "2026-12-31", chave: "personalizado", de: "2026-12-01" }, new Date("2026-12-31T12:00:00.000Z"));
  assert.equal(r.atual.conversas, 2300);
  assert.deepEqual([r.atual.doAgente, r.atual.aMao], [1, 1]);
  assert.equal(r.atual.doAgente, (await getExternalClientMetrics(s, DEZEMBRO)).appointments);
});
