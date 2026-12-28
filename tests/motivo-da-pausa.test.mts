/**
 * Quem pausou o agente: o dono, ou o próprio agente ao entregar a conversa?
 *
 * Os dois gravam a mesma chave `:status:` com o mesmo valor `Desativado`. O
 * painel dizia "Atendimento humano em curso" nas duas, e isso era falso sempre
 * que a pausa tinha vindo de um handoff — foi exactamente o que o Arthur viu a
 * 21/10/2026 numa conversa em que ninguém da equipa tinha escrito nada.
 *
 * A única pista é o prazo. Um TTL nunca é maior do que o prazo com que a chave
 * foi gravada, por isso um TTL acima do prazo mais curto só pode ter vindo do
 * nó mais longo. Abaixo disso há empate, e a regra tem de admitir que não sabe
 * em vez de adivinhar — uma etiqueta errada aqui manda o dono ignorar um lead
 * que estava à espera dele.
 *
 * Os prazos reais estão em `clientConfigs` e vêm dos workflows activos. O teste
 * usa números próprios para provar a regra, e no fim confere que a configuração
 * do Detail e da Miranda continua a ser aquela contra a qual isto foi medido.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { classifyStatusLock } from "@/lib/redis/agent-locks";

// Miranda: handoff 24 h, intervenção humana 15 min.
const miranda = { statusTtlHandoff: 86400, statusTtlIntervencao: 900 };
// Detail: os dois gravam 24 h — não há pista nenhuma.
const detail = { statusTtlHandoff: 86400, statusTtlIntervencao: 86400 };
// Um cliente hipotético ao contrário, para a regra não ficar presa a um lado.
const invertido = { statusTtlHandoff: 600, statusTtlIntervencao: 7200 };

test("prazo acima do mais curto só pode ter vindo do nó mais longo", () => {
  assert.equal(classifyStatusLock(miranda, 70231), "handoff");
  assert.equal(classifyStatusLock(miranda, 901), "handoff");
  assert.equal(classifyStatusLock(invertido, 601), "intervencao");
});

test("dentro do prazo mais curto há empate, e o empate não se resolve", () => {
  assert.equal(classifyStatusLock(miranda, 900), "indeterminado");
  assert.equal(classifyStatusLock(miranda, 120), "indeterminado");
  assert.equal(classifyStatusLock(miranda, 0), "indeterminado");
  assert.equal(classifyStatusLock(invertido, 600), "indeterminado");
});

test("prazos iguais nunca dizem quem foi", () => {
  for (const ttl of [0, 900, 86400]) {
    assert.equal(classifyStatusLock(detail, ttl), "indeterminado");
  }
});

test("chave sem prazo não diz quem foi", () => {
  assert.equal(classifyStatusLock(miranda, null), "indeterminado");
  assert.equal(classifyStatusLock(detail, null), "indeterminado");
});

test("os prazos configurados são os que foram medidos nos workflows", async () => {
  const { getAgentLocksClientSlugs, getStatusTtls } = await import(
    "@/lib/redis/agent-locks"
  );

  assert.deepEqual(getAgentLocksClientSlugs().sort(), [
    "claudia_leite_spa",
    "detail_by_cordeiro",
    "jessica_beauty",
    "kglow_aesthetics",
    "miranda_skin_experts",
    "rosane_bird",
  ]);
  assert.deepEqual(getStatusTtls("detail_by_cordeiro"), detail);
  assert.deepEqual(getStatusTtls("miranda_skin_experts"), miranda);
  // Claudia (13/11): intervenção 1 h e handoff 24 h, como na Carla (producao/entrada.ts CONFIG).
  const claudia = getStatusTtls("claudia_leite_spa");
  assert.ok(claudia, "a Claudia tem prazos configurados");
  assert.deepEqual(Object.values(claudia!).sort((a, b) => Number(a) - Number(b)), [3600, 86400]);
  // Jessica (01/12): os mesmos prazos (CONFIG da Lexie).
  const jessica = getStatusTtls("jessica_beauty");
  assert.ok(jessica, "a Jessica tem prazos configurados");
  assert.deepEqual(Object.values(jessica!).sort((a, b) => Number(a) - Number(b)), [3600, 86400]);
  // Kelly e Rosane (28/12): idem (CONFIG da Anna de cada uma).
  for (const slug of ["kglow_aesthetics", "rosane_bird"]) {
    assert.deepEqual(getStatusTtls(slug), { statusTtlHandoff: 86400, statusTtlIntervencao: 3600 }, slug);
  }
});

test("Kelly e Rosane: a pausa manual é gravada, lida e retirada na chave que o agente delas lê", async (t) => {
  const { clearManualPause, getConversationLocks, setManualPause } = await import("@/lib/redis/agent-locks");
  const pedidos: { comando: string[]; token: string; url: string }[] = [];
  const guardado = new Map<string, string>();
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const corpo = JSON.parse(String(init?.body ?? "[]"));
    const responder = (comando: string[]) => {
      pedidos.push({ comando, token: new Headers(init?.headers).get("authorization") ?? "", url: String(url) });
      const [nome, chave, valor] = [String(comando[0]).toUpperCase(), comando[1], comando[2]];
      if (nome === "SET") { guardado.set(chave, valor); return { result: "OK" }; }
      if (nome === "GET") return { result: guardado.get(chave) ?? null };
      if (nome === "DEL") return { result: guardado.delete(chave) ? 1 : 0 };
      if (nome === "TTL") return { result: guardado.has(chave) ? 3600 : -2 };
      return { result: null };
    };
    return Response.json(Array.isArray(corpo[0]) ? corpo.map(responder) : responder(corpo));
  });
  for (const [slug, prefixo] of [["kglow_aesthetics", "KGLOW"], ["rosane_bird", "ROSANE"]]) {
    process.env[`${prefixo}_UPSTASH_REDIS_REST_URL`] = `https://redis.test/${slug}`;
    process.env[`${prefixo}_UPSTASH_REDIS_REST_TOKEN`] = `token-${slug}`;
    const conversa = "instagram:555";
    const chave = `lexia:${slug}:instagram:v1:pausa_manual:${conversa}`;
    assert.equal((await setManualPause(slug, conversa, "60", { role: "admin", userId: "u" })).ok, true);
    assert.deepEqual([...guardado.keys()], [chave]);
    assert.deepEqual((await getConversationLocks(slug, conversa)).locks.map((l) => l.kind), ["pausa_manual"]);
    assert.equal((await clearManualPause(slug, conversa)).ok, true);
    assert.equal(guardado.size, 0);
    assert.ok(pedidos.every((p) => p.url.includes(slug) && p.token === `Bearer token-${slug}`), "só o Redis da própria cliente");
    pedidos.length = 0;
  }
});
