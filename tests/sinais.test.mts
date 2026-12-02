/**
 * À espera de sinal (02/12/2026, Detail).
 *
 * O que pode partir em silêncio:
 * - o app marcar como pago um pedido de OUTRA empresa (o id vem do telemóvel);
 * - "Sinal recebido" a passar por cima de um pedido já pago pelo comprovativo,
 *   já marcado, expirado ou cancelado (o agente marcava duas vezes);
 * - uma empresa sem sinal a ver/mexer na tabela;
 * - o cartão da tela Hoje a contar pedidos fora do prazo;
 * - o tempo ("vaga guardada mais 1 h 20" / "pode pagar até …") errado no fuso.
 */

import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { FakeSupabase, type Linha } from "./helpers/fake-supabase.mjs";

const D = "detail_by_cordeiro";
const M = "miranda_skin_experts";
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AGORA = new Date("2026-12-02T10:00:00.000Z");

function pedido(extra: Linha): Linha {
  return {
    atualizado_em: "2026-12-02T09:00:00.000Z", canal: "whatsapp", cliente_slug: D, comprovativo: null, criado_em: "2026-12-02T09:00:00.000Z",
    estado: "aguarda", fim: "2026-12-12T12:00:00.000Z", guardada_ate: "2026-12-02T11:20:00.000Z", identificador_conversa: "whatsapp:351910000001",
    inicio: "2026-12-12T10:00:00.000Z", nome: "João", pago_por: null, prazo_ate: "2026-12-04T09:00:00.000Z", servico: "Polimento", sinal: 32, viatura: "BMW",
    ...extra,
  };
}

function estado(): Record<string, Linha[]> {
  return {
    lexia_sinais: [
      pedido({ id: ID(1) }),
      pedido({ estado: "pago", id: ID(2), identificador_conversa: "whatsapp:2", pago_por: "comprovativo" }),
      pedido({ id: ID(3), identificador_conversa: "whatsapp:3", prazo_ate: "2026-12-02T09:30:00.000Z" }),   // fora do prazo
      pedido({ estado: "marcada", id: ID(4), identificador_conversa: "whatsapp:4", atualizado_em: "2026-12-01T20:00:00.000Z" }),
      pedido({ estado: "ocupada", id: ID(5), identificador_conversa: "whatsapp:5", atualizado_em: "2026-11-28T20:00:00.000Z" }),   // há mais de 48 h
      pedido({ estado: "cancelado", id: ID(6), identificador_conversa: "whatsapp:6" }),
      pedido({ cliente_slug: M, id: ID(7), identificador_conversa: "whatsapp:7" }),
    ],
  };
}

let base = new FakeSupabase(estado());
mock.module("server-only", { namedExports: {} });
mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => base } });

const { lerSinais, contarSinais, sinalRecebido, cancelarPedidoSinal } = await import("@/lib/sinais/pedidos");
const { tempoDoPedido, duracaoCurtaMin, diaHoraCurto, contaPendentes, idValido } = await import("@/lib/sinais/tempo");
const { temSinal } = await import("@/lib/sinais/config");

test("só o Detail tem sinal por agora", () => {
  assert.equal(temSinal(D), true);
  assert.equal(temSinal(M), false);
  assert.equal(temSinal(null), false);
});

test("lista: à espera dentro do prazo e pagos; resolvidos só das últimas 48 h; nada de outra empresa", async () => {
  base = new FakeSupabase(estado());
  const { pendentes, resolvidos } = await lerSinais(D, AGORA);
  assert.deepEqual(pendentes.map((p) => p.id).sort(), [ID(1), ID(2)]);
  assert.deepEqual(resolvidos.map((p) => p.id), [ID(4)]);
  assert.equal(typeof pendentes[0].sinal, "number");
  assert.deepEqual(await lerSinais(M, AGORA), { pendentes: [], resolvidos: [] }, "empresa sem sinal não lê nada");
});

test("cartão da tela Hoje: conta à espera no prazo + pagos; sem pendentes = 0", async () => {
  base = new FakeSupabase(estado());
  assert.equal(await contarSinais(D, AGORA), 2);
  assert.equal(await contarSinais(M, AGORA), 0);
  base = new FakeSupabase({ lexia_sinais: [pedido({ estado: "marcada", id: ID(9) })] });
  assert.equal(await contarSinais(D, AGORA), 0);
  base.falharEm("select", "lexia_sinais", "relation does not exist");
  assert.equal(await contarSinais(D, AGORA), 0, "sem tabela (antes do SQL) o cartão não aparece");
});

test("Sinal recebido: passa a pago com quem e quando; segunda vez é recusada", async () => {
  base = new FakeSupabase(estado());
  const r = await sinalRecebido({ clienteSlug: D, id: ID(1), userId: "martim" });
  assert.deepEqual(r, { erro: null, ok: true });
  const l = base.linhasDe("lexia_sinais").find((x) => x.id === ID(1))!;
  assert.equal(l.estado, "pago");
  assert.equal(l.pago_por, "app");
  assert.equal(l.pago_user, "martim");
  assert.ok(l.pago_em && l.atualizado_em);
  const de_novo = await sinalRecebido({ clienteSlug: D, id: ID(1), userId: "martim" });
  assert.equal(de_novo.ok, false);
  assert.match(String(de_novo.erro), /já não está à espera/);
});

test("Sinal recebido não mexe em pago por comprovativo, marcado, cancelado nem noutra empresa", async () => {
  base = new FakeSupabase(estado());
  for (const id of [ID(2), ID(4), ID(6)]) {
    const antes = { ...base.linhasDe("lexia_sinais").find((x) => x.id === id)! };
    assert.equal((await sinalRecebido({ clienteSlug: D, id, userId: "u" })).ok, false);
    assert.deepEqual(base.linhasDe("lexia_sinais").find((x) => x.id === id), antes);
  }
  // O dono do Detail com o id de um pedido da Miranda: nada muda.
  assert.equal((await sinalRecebido({ clienteSlug: D, id: ID(7), userId: "u" })).ok, false);
  assert.equal(base.linhasDe("lexia_sinais").find((x) => x.id === ID(7))!.estado, "aguarda");
  // Empresa sem sinal, mesmo com o id certo da própria linha.
  assert.equal((await sinalRecebido({ clienteSlug: M, id: ID(7), userId: "u" })).ok, false);
  assert.equal(base.linhasDe("lexia_sinais").find((x) => x.id === ID(7))!.estado, "aguarda");
  // Id inventado.
  assert.equal((await sinalRecebido({ clienteSlug: D, id: "1 or 1=1", userId: "u" })).ok, false);
});

test("Cancelar pedido: só de aguarda para cancelado; erro de gravação diz-se", async () => {
  base = new FakeSupabase(estado());
  assert.equal((await cancelarPedidoSinal({ clienteSlug: D, id: ID(1) })).ok, true);
  assert.equal(base.linhasDe("lexia_sinais").find((x) => x.id === ID(1))!.estado, "cancelado");
  assert.equal((await cancelarPedidoSinal({ clienteSlug: D, id: ID(2) })).ok, false, "pago já não se cancela no app");
  base = new FakeSupabase(estado());
  base.falharEm("update", "lexia_sinais", "boom");
  assert.deepEqual(await cancelarPedidoSinal({ clienteSlug: D, id: ID(1) }), { erro: "Não foi possível guardar.", ok: false });
});

test("tempo: vaga guardada, depois prazo no fuso de Lisboa, depois fora do prazo", () => {
  const p = { guardada_ate: "2026-12-02T11:20:00.000Z", prazo_ate: "2026-12-04T18:00:00.000Z" };
  assert.deepEqual(tempoDoPedido(p, AGORA, "pt-PT", "Europe/Lisbon"), { resto: "1 h 20", tipo: "guardada" });
  assert.deepEqual(tempoDoPedido(p, new Date("2026-12-02T11:00:30.000Z"), "pt-PT", "Europe/Lisbon"), { resto: "20 min", tipo: "guardada" });
  assert.deepEqual(tempoDoPedido(p, new Date("2026-12-02T12:00:00.000Z"), "pt-PT", "Europe/Lisbon"), { quando: "sex 04/12 18:00", tipo: "prazo" });
  assert.deepEqual(tempoDoPedido(p, new Date("2026-12-05T00:00:00.000Z"), "pt-PT", "Europe/Lisbon"), { tipo: "fora_do_prazo" });
  assert.equal(duracaoCurtaMin(120), "2 h");
  assert.equal(duracaoCurtaMin(65), "1 h 05");
  assert.equal(duracaoCurtaMin(0), "1 min");
  assert.equal(diaHoraCurto("2026-12-04T18:00:00.000Z", "pt-BR", "America/Sao_Paulo"), "sex 04/12 15:00");
  assert.equal(diaHoraCurto("2026-12-05T10:00:00.000Z", "pt-PT", "Europe/Lisbon"), "sáb 05/12 10:00");
  assert.equal(diaHoraCurto("2026-12-05T10:00:00.000Z", "en", "Europe/Lisbon"), "sat 05/12 10:00");
});

test("contaPendentes e idValido", () => {
  assert.equal(contaPendentes([{ estado: "aguarda", prazo_ate: "2026-12-03T00:00:00Z" }, { estado: "aguarda", prazo_ate: "2026-12-01T00:00:00Z" }, { estado: "pago", prazo_ate: "2026-12-01T00:00:00Z" }, { estado: "marcada", prazo_ate: "2026-12-09T00:00:00Z" }], AGORA), 2);
  assert.equal(idValido(ID(1)), true);
  assert.equal(idValido("abc"), false);
  assert.equal(idValido(undefined), false);
});

// 02/12 (caça a bugs da tela de sinais): sem rede a tela não cai; pago preso mostra a conversa; recarga sempre.
test("tela de sinais: sem rede devolve erro em vez de derrubar a tela; pago demorado mostra a conversa; recarrega sozinha", async () => {
  const { readFileSync } = await import("node:fs");
  const lista = readFileSync(new URL("../app/m/sinais/lista.tsx", import.meta.url), "utf8");
  const pagina = readFileSync(new URL("../app/m/sinais/page.tsx", import.meta.url), "utf8");
  assert.match(lista, /await sinalRecebidoMovel\(id\)\.catch\(\(\) => \(\{ erro: t\.semRede/);
  assert.match(lista, /await cancelarPedidoSinalMovel\(id\)\.catch\(\(\) => \(\{ erro: t\.semRede/);
  assert.match(lista, /i\.demorado \? <p className="sn-tempo">\{t\.demorado\}/);
  assert.match(lista, /aMarcar \? 20_000 : 60_000/);
  assert.match(pagina, /demorado: p\.estado === "pago" && agora\.getTime\(\) - Date\.parse\(p\.pago_em \?\? p\.atualizado_em\) > 10 \* 60_000/);
});
