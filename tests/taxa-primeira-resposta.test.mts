/**
 * Taxa de primeira resposta (21/12): das pessoas que nos escreveram, quantas
 * voltaram a escrever depois da primeira mensagem do agente.
 *
 * O que um teste tem de guardar:
 * - conversa que começa por nós (lembrete, follow-up) não conta;
 * - conversa da Área de testes não conta;
 * - conversa respondida só pela equipe, à mão, não conta (não mede o agente);
 * - a resposta da pessoa tem de vir DEPOIS da nossa primeira mensagem;
 * - um cliente nunca vê as conversas do outro, nem na conta nem na leitura
 *   da origem de anúncio (feita com a service role).
 */
import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { FakeSupabase } from "./helpers/fake-supabase.mjs";

mock.module("server-only", { namedExports: {} });

let base = new FakeSupabase();
mock.module("@/lib/supabase/admin", {
  namedExports: { createAdminClient: () => base },
});

const {
  calcularTaxaPrimeiraResposta,
  conversasDaTaxaPrimeiraResposta,
  somarTaxasPrimeiraResposta,
} = await import("@/lib/dashboard/taxa-primeira-resposta");
const { buscarConversasDeAnuncio } = await import(
  "@/lib/dashboard/taxa-primeira-resposta-dados"
);

const A = "empresa_a";
const B = "empresa_b";

let seq = 0;
function msg(
  cliente_slug: string,
  identificador_conversa: string,
  direccao: "recebida" | "enviada",
  minuto: number,
  origem: string | null = direccao === "enviada" ? "workflow" : null,
) {
  seq += 1;
  return {
    cliente_slug,
    criado_em: new Date(Date.UTC(2026, 11, 10, 12, minuto)).toISOString(),
    direccao,
    id: `m${String(seq).padStart(4, "0")}`,
    identificador_conversa,
    origem,
  };
}

test("conta quem voltou a escrever depois da nossa primeira mensagem", () => {
  const mensagens = [
    msg(A, "instagram:1", "recebida", 0),
    msg(A, "instagram:1", "enviada", 1),
    msg(A, "instagram:1", "recebida", 5),
    msg(A, "instagram:2", "recebida", 0),
    msg(A, "instagram:2", "enviada", 1),
    msg(A, "whatsapp:3", "recebida", 0),
    msg(A, "whatsapp:3", "enviada", 2),
    msg(A, "whatsapp:3", "recebida", 9),
  ];
  const taxa = calcularTaxaPrimeiraResposta(mensagens).get(A)!;

  assert.deepEqual(taxa.total, { responderam: 2, taxa: 66.7, total: 3 });
  assert.deepEqual(taxa.porCanal.instagram, { responderam: 1, taxa: 50, total: 2 });
  assert.deepEqual(taxa.porCanal.whatsapp, { responderam: 1, taxa: 100, total: 1 });
  assert.equal(taxa.porCanal.messenger.total, 0);
  assert.equal(taxa.porCanal.messenger.taxa, null);
});

test("a ordem de chegada no array não importa: ordena pela hora", () => {
  const mensagens = [
    msg(A, "instagram:1", "recebida", 5),
    msg(A, "instagram:1", "enviada", 1),
    msg(A, "instagram:1", "recebida", 0),
  ];
  assert.equal(calcularTaxaPrimeiraResposta(mensagens).get(A)!.total.responderam, 1);
});

test("conversa iniciada por nós não conta", () => {
  const mensagens = [
    msg(A, "whatsapp:9", "enviada", 0, "lembrete_agente"),
    msg(A, "whatsapp:9", "recebida", 3),
    msg(A, "whatsapp:9", "enviada", 4),
    msg(A, "whatsapp:9", "recebida", 8),
  ];
  assert.equal(calcularTaxaPrimeiraResposta(mensagens).has(A), false);
});

test("conversa da Área de testes não conta", () => {
  const mensagens = [
    msg(A, "teste:abc", "recebida", 0),
    msg(A, "teste:abc", "enviada", 1),
    msg(A, "teste:abc", "recebida", 2),
    msg(A, "teste-whatsapp:1", "recebida", 0),
    msg(A, "teste-whatsapp:1", "enviada", 1),
  ];
  assert.deepEqual(conversasDaTaxaPrimeiraResposta(mensagens), []);
});

test("conversa respondida só pela equipe (humano / recebida na pausa) não conta", () => {
  const mensagens = [
    msg(A, "whatsapp:1", "recebida", 0),
    msg(A, "whatsapp:1", "enviada", 1, "humano"),
    msg(A, "whatsapp:1", "recebida", 2),
    msg(A, "whatsapp:2", "recebida", 0),
    msg(A, "whatsapp:2", "enviada", 1, "recebida_na_pausa"),
    msg(A, "whatsapp:2", "recebida", 2),
  ];
  assert.equal(calcularTaxaPrimeiraResposta(mensagens).has(A), false);
});

test("a nossa primeira é a do agente, mesmo depois de a equipe escrever", () => {
  const mensagens = [
    msg(A, "whatsapp:1", "recebida", 0),
    msg(A, "whatsapp:1", "recebida", 1),
    msg(A, "whatsapp:1", "enviada", 2, "humano"),
    msg(A, "whatsapp:1", "enviada", 3, "workflow"),
  ];
  // A pessoa escreveu duas vezes, mas antes da nossa mensagem: não respondeu.
  const taxa = calcularTaxaPrimeiraResposta(mensagens).get(A)!;
  assert.deepEqual(taxa.total, { responderam: 0, taxa: 0, total: 1 });
});

test("separa vindas de anúncio das sem anúncio identificado", () => {
  const mensagens = [
    msg(A, "instagram:1", "recebida", 0),
    msg(A, "instagram:1", "enviada", 1),
    msg(A, "instagram:1", "recebida", 2),
    msg(A, "instagram:2", "recebida", 0),
    msg(A, "instagram:2", "enviada", 1),
  ];
  const taxa = calcularTaxaPrimeiraResposta(
    mensagens,
    new Set([`${A}:instagram:1`]),
  ).get(A)!;
  assert.deepEqual(taxa.anuncio, { responderam: 1, taxa: 100, total: 1 });
  assert.deepEqual(taxa.semAnuncio, { responderam: 0, taxa: 0, total: 1 });
});

test("isolamento: o mesmo identificador em dois clientes são duas conversas", () => {
  const mensagens = [
    msg(A, "whatsapp:351900000000", "recebida", 0),
    msg(A, "whatsapp:351900000000", "enviada", 1),
    msg(B, "whatsapp:351900000000", "recebida", 2),
    msg(B, "whatsapp:351900000000", "enviada", 3),
  ];
  const porCliente = calcularTaxaPrimeiraResposta(mensagens);
  // Se misturasse, a mensagem recebida de B (minuto 2) contava como resposta de A.
  assert.deepEqual(porCliente.get(A)!.total, { responderam: 0, taxa: 0, total: 1 });
  assert.deepEqual(porCliente.get(B)!.total, { responderam: 0, taxa: 0, total: 1 });
  const soma = somarTaxasPrimeiraResposta(porCliente.values());
  assert.deepEqual(soma.total, { responderam: 0, taxa: 0, total: 2 });
});

test("isolamento: a origem de anúncio só lê fichas do próprio cliente", async () => {
  base = new FakeSupabase({
    lexia_contactos: [
      { cliente_slug: A, identificador_conversa: "whatsapp:1", origem_tipo: "organico" },
      { cliente_slug: B, identificador_conversa: "whatsapp:1", origem_tipo: "ctwa" },
      { cliente_slug: A, identificador_conversa: "instagram:2", origem_tipo: "instagram_ad" },
      { cliente_slug: A, identificador_conversa: "instagram:3", origem_tipo: null },
    ],
  });
  const conversas = conversasDaTaxaPrimeiraResposta([
    msg(A, "whatsapp:1", "recebida", 0),
    msg(A, "whatsapp:1", "enviada", 1),
    msg(A, "instagram:2", "recebida", 0),
    msg(A, "instagram:2", "enviada", 1),
    msg(A, "instagram:3", "recebida", 0),
    msg(A, "instagram:3", "enviada", 1),
  ]);
  const resultado = await buscarConversasDeAnuncio([A], conversas);

  assert.equal(resultado.error, null);
  // A ficha de B com o mesmo número veio de anúncio, mas não é de A.
  assert.deepEqual([...resultado.data], [`${A}:instagram:2`]);

  for (const registo of base.registos.filter((r) => r.tabela === "lexia_contactos")) {
    const filtroCliente = registo.filtros.find((f) => f.coluna === "cliente_slug");
    assert.ok(filtroCliente, "consulta sem filtro de cliente");
    const valores = filtroCliente.valores ?? [filtroCliente.valor];
    assert.deepEqual(valores, [A]);
  }
});

test("isolamento: conversas de um cliente não pedido são ignoradas", async () => {
  base = new FakeSupabase({
    lexia_contactos: [
      { cliente_slug: B, identificador_conversa: "whatsapp:1", origem_tipo: "ctwa" },
    ],
  });
  const conversas = conversasDaTaxaPrimeiraResposta([
    msg(B, "whatsapp:1", "recebida", 0),
    msg(B, "whatsapp:1", "enviada", 1),
  ]);
  const resultado = await buscarConversasDeAnuncio([A], conversas);
  assert.equal(resultado.data.size, 0);
  assert.equal(base.registos.length, 0);
});

test("21/12: com conversasNovas, só contam as conversas iniciadas no período (a antiga que voltou fica fora)", () => {
  const mensagens = [
    msg(A, "instagram:nova", "recebida", 0),
    msg(A, "instagram:nova", "enviada", 1),
    msg(A, "instagram:antiga", "recebida", 0),
    msg(A, "instagram:antiga", "enviada", 1),
    msg(A, "instagram:antiga", "recebida", 3),
  ];
  const [nova] = conversasDaTaxaPrimeiraResposta(mensagens).filter((c) => c.identificador_conversa === "instagram:nova");
  const so = calcularTaxaPrimeiraResposta(mensagens, new Set(), new Set([nova.chave])).get(A)!;
  assert.deepEqual(so.total, { responderam: 0, taxa: 0, total: 1 });
  const todas = calcularTaxaPrimeiraResposta(mensagens).get(A)!;
  assert.equal(todas.total.total, 2);
});
