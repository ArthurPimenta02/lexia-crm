/**
 * Agenda do app com as regras do agente do Detail (02/12, caça a bugs antes de o Martim usar o app no dia a dia).
 * Regras = as do agente em produção (repo-detail clientes/detail/nucleo/agenda.ts): feriados nacionais fechados,
 * almoço 12:30–13:00 (não se começa dentro; quem o atravessa ganha +30 min), 15 min de margem no fim de cada serviço,
 * dias inteiros de férias/fechado bloqueiam. E o app: botão travado depois de marcar, sem rede não derruba a tela.
 */

import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { FakeSupabase, type Linha } from "./helpers/fake-supabase.mjs";

process.env.LEXIA_CONEXOES_CHAVE = Buffer.alloc(32, 3).toString("base64");
const { cifrar } = await import("@/lib/conexoes/cifra");

const DETAIL = "detail_by_cordeiro";
const CAL = "detailbycordeiro@gmail.com";

let agendamentos: Linha[] = [];
let base = new FakeSupabase({});
const novaBase = () => {
  base = new FakeSupabase({
    lexia_agendamentos: agendamentos,
    lexia_conexoes: [{ campos: { client_id: "x" }, cliente_slug: null, id: "g", segredos: cifrar({ client_secret: "s", refresh_token: "r" }), tipo: "google_conta" }],
  });
};

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => base } });

let eventosGoogle: unknown[] = [];
let criados = 0;
globalThis.fetch = (async (entrada: string, init: RequestInit = {}) => {
  const url = String(entrada);
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  if (url.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "tok", expires_in: 3600 });
  if (init.method === "POST") { criados++; return json({ htmlLink: "https://calendar.google.com/x", id: `ev${criados}` }); }
  return json({ items: eventosGoogle });
}) as typeof fetch;

const { horariosLivres } = await import("@/lib/agenda/agendar-app");
const { marcarNaAgenda } = await import("@/lib/agenda/marcar");

const ev = (inicio: string, fim: string, extra: Linha = {}): Linha => ({
  calendario_id: CAL, cliente_slug: DETAIL, dia_inteiro: false, estado: "confirmado", executor: "martim", fim, inicio, origem: "agente", ...extra,
});

test("feriado: 08/12/2027 (Imaculada Conceição, quarta) não devia ter horários livres no Detail", async () => {
  agendamentos = [];
  novaBase();
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-08", duracaoMinutos: 60, executor: "martim" });
  assert.deepEqual(livres, [], `ofereceu ${livres.length} horários num feriado: ${livres.slice(0, 4).join(", ")}…`);
});

test("feriado: 25/12/2026 (Natal, sexta) não devia ter horários livres", async () => {
  agendamentos = [];
  novaBase();
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2026-12-25", duracaoMinutos: 60, executor: "martim" });
  assert.deepEqual(livres, []);
});

test("almoço: 12:30 não devia ser oferecido como início (Martim almoça 12:30–13:00)", async () => {
  agendamentos = [];
  novaBase();
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-09", duracaoMinutos: 60, executor: "martim" });
  assert.ok(!livres.includes("12:30"), `ofereceu 12:30: ${livres.join(", ")}`);
});

test("margem: depois de um serviço que acaba às 11:00 o próximo início livre é 11:30 (15 min de margem do Martim)", async () => {
  // 2027-12-09 é inverno: Lisboa = UTC.
  agendamentos = [ev("2027-12-09T09:00:00.000Z", "2027-12-09T11:00:00.000Z")];
  novaBase();
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-09", duracaoMinutos: 60, executor: "martim" });
  assert.ok(!livres.includes("11:00"), `ofereceu 11:00 colado ao serviço anterior: ${livres.join(", ")}`);
});

test("fecho com almoço: serviço de 5 h às 13:00... ok, mas às 12:00 atravessa o almoço e acaba 17:30, e às 12:30 não se começa", async () => {
  agendamentos = [];
  novaBase();
  // 8 h de serviço: só cabe 09:00 → 17:00 + 30 min de almoço = 17:30 ≤ 18:00. 09:30 → 18:00 também cabe; 10:00 → 18:30 NÃO cabe.
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-09", duracaoMinutos: 480, executor: "martim" });
  assert.ok(!livres.includes("10:00"), `ofereceu 10:00 para 8 h: acaba às 18:30 com o almoço, depois do fecho: ${livres.join(", ")}`);
});

test("remarcar: o próprio agendamento tapa os horários vizinhos (mudar 30 min para a frente não aparece nos livres)", async () => {
  // A marcação 10:00–12:00 que se quer remarcar para 10:30.
  agendamentos = [ev("2027-12-09T10:00:00.000Z", "2027-12-09T12:00:00.000Z", { id: "a1" })];
  novaBase();
  // O FormRemarcar passa o id do próprio agendamento (excluirId).
  const livres = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-09", duracaoMinutos: 120, excluirId: "a1", executor: "martim" });
  const outro = await horariosLivres({ clienteSlug: DETAIL, dia: "2027-12-09", duracaoMinutos: 120, executor: "martim" });
  assert.ok(!outro.includes("10:30"), "para um agendamento novo, o das 10:00 continua a tapar");
  assert.ok(livres.includes("10:30"), `10:30 não aparece porque o próprio evento o ocupa: ${livres.join(", ")}`);
});

test("dia inteiro: 'Férias' de dia inteiro no Google não trava a marcação (o agente do Detail trata férias como bloqueio)", async () => {
  agendamentos = [];
  novaBase();
  eventosGoogle = [{ end: { date: "2027-12-10" }, id: "f", start: { date: "2027-12-09" }, status: "confirmed", summary: "Férias" }];
  criados = 0;
  const r = await marcarNaAgenda({
    clienteSlug: DETAIL,
    ignorarConflito: false,
    marcacao: {
      duracaoMinutos: 60, executorChave: "martim", executorNome: "Martim", fimIso: "2027-12-09T11:00:00.000Z", inicioIso: "2027-12-09T10:00:00.000Z",
      nomeCliente: "Ana", observacoes: null, servicoNome: "Lavagem Express", telefone: "351912345678", titulo: "Lavagem Express — Ana", valor: 30, viatura: null,
    },
  });
  assert.equal(r.ok, false, "marcou por cima de férias de dia inteiro sem aviso nenhum");
  eventosGoogle = [];
});

test("duração: 16 h (Polimento Técnico, 960 min) e outras longas entram no seletor (antes mostrava 0,5 h)", async () => {
  // A mesma conta de app/m/agendar/form.tsx: a lista de 0,5 h a 10 h mais a duração do serviço escolhido.
  const DURACOES = Array.from({ length: 20 }, (_, i) => (i + 1) * 30);
  const opcoes = (duracao: number) => [...new Set([...DURACOES, duracao])].sort((a, b) => a - b);
  for (const min of [345, 960, 1440]) assert.ok(opcoes(min).includes(min), `${min} min sem <option>`);
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../app/m/agendar/form.tsx", import.meta.url), "utf8"), /\[\.\.\.new Set\(\[\.\.\.DURACOES, duracao\]\)\]/, "o formulário usa esta lista");
});

test("dia inteiro: só os que fecham a agenda bloqueiam (férias, fechado, cheio, bloqueio); aniversários não", async () => {
  const { diaInteiroBloqueia } = await import("@/lib/agenda/regras-detail");
  for (const t of ["Férias", "ferias Martim", "FECHADO", "Cheio", "Bloqueio", "Folga", "Encerrado"]) assert.ok(diaInteiroBloqueia(t), t);
  for (const t of ["Aniversário da Ana", "Kids with Andy", "", null]) assert.ok(!diaInteiroBloqueia(t), String(t));
});

test("feriados: fixos e móveis (Páscoa 2027 = 28/03 → Sexta Santa 26/03, Corpo de Deus 27/05, Carnaval 09/02)", async () => {
  const { feriadoPT } = await import("@/lib/agenda/regras-detail");
  for (const d of ["2026-12-08", "2026-12-25", "2027-01-01", "2027-03-26", "2027-03-28", "2027-05-27", "2027-02-09", "2026-12-01"]) assert.ok(feriadoPT(d), d);
  for (const d of ["2026-12-09", "2027-03-27", "2027-05-26", "lixo"]) assert.equal(feriadoPT(d), null, d);
});

test("app: depois de marcar o botão fica travado; sem rede as acções devolvem erro em vez de derrubar a tela", async () => {
  const { readFileSync } = await import("node:fs");
  const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const form = ler("app/m/agendar/form.tsx");
  assert.match(form, /disabled=\{pendente \|\| feito !== null/);
  assert.match(form, /if \(feito \|\| pendente\) return;/);
  for (const [f, chamada] of [["app/m/agendar/form.tsx", "agendarMovel"], ["app/m/agenda/[id]/remarcar/form.tsx", "remarcarMovel"], ["app/m/agenda/[id]/acoes-ui.tsx", "presencaMovel"], ["app/m/agenda/[id]/acoes-ui.tsx", "cancelarMovel"], ["app/m/_c/confirmar.tsx", "presencaMovel"], ["app/m/agenda/bloquear/form.tsx", "bloquearMovel"]] as const)
    assert.match(ler(f), new RegExp(`await ${chamada}\\([^\\n]*\\)\\.catch\\(\\(\\) => \\(\\{[^\\n]*erroDeRede`), `${f}: ${chamada} sem .catch`);
});
