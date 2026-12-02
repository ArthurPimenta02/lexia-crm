/**
 * 02/12 (Arthur: "abro 3, 4 vezes até aparecer o atual"; na lista do Martim, conversas de 8 dias como "à espera"):
 * o `unstable_cache` com `revalidate` serve a cópia VENCIDA e só refaz em segundo plano. As telas do app agora
 * passam a janela de tempo na chave: dentro da janela a cópia serve; passada ela, a chave muda e lê-se na hora.
 */
import assert from "node:assert/strict";
import test, { mock } from "node:test";

mock.module("server-only", { namedExports: {} });
// Um unstable_cache que se comporta como o da Vercel: a mesma chave devolve SEMPRE a 1.ª cópia (o pior caso,
// em que o refazer em segundo plano nunca acaba).
const guardado = new Map<string, unknown>();
mock.module("next/cache", {
  namedExports: {
    unstable_cache: (fn: (...a: unknown[]) => Promise<unknown>, partes: string[]) => async (...args: unknown[]) => {
      const k = JSON.stringify([partes, args]);
      if (!guardado.has(k)) guardado.set(k, await fn(...args));
      return guardado.get(k);
    },
  },
});
let leituras = 0;
mock.module("@/lib/movel/conversas", { namedExports: { listarConversas: async () => ({ leitura: ++leituras }) } });
mock.module("@/lib/movel/hoje", { namedExports: { dadosHoje: async () => ({ leitura: ++leituras }) } });
mock.module("@/lib/movel/mais", { namedExports: { dadosMais: async () => ({ leitura: ++leituras }) } });
mock.module("@/lib/movel/resultados", { namedExports: { dadosResultados: async () => ({ leitura: ++leituras }) } });

const { conversasRapido, hojeRapido, janela } = await import("@/lib/movel/cache");
const ler = async (p: Promise<unknown>) => (await p) as { leitura: number };

test("janela: o mesmo número dentro dos mesmos N segundos, outro depois", () => {
  const t = Date.parse("2026-12-02T19:00:00Z");
  assert.equal(janela(10, t), janela(10, t + 9_999));
  assert.notEqual(janela(10, t), janela(10, t + 10_000));
});

test("cache do app: passada a janela, a lista de conversas é lida de novo (nunca a cópia de dias atrás)", async (c) => {
  const t0 = Date.parse("2026-11-24T10:00:00Z");
  c.mock.timers.enable({ apis: ["Date"], now: t0 });
  const a = await ler(conversasRapido("detail_by_cordeiro"));
  const b = await ler(conversasRapido("detail_by_cordeiro"));
  assert.equal(a.leitura, b.leitura, "dentro da janela: a mesma cópia (abre logo)");
  c.mock.timers.setTime(t0 + 8 * 86_400_000); // 8 dias depois
  const d = await ler(conversasRapido("detail_by_cordeiro"));
  assert.notEqual(d.leitura, a.leitura, "8 dias depois: leitura nova logo na 1.ª vez que se abre");
  const h1 = await ler(hojeRapido("detail_by_cordeiro", "Europe/Lisbon"));
  c.mock.timers.setTime(t0 + 8 * 86_400_000 + 21_000);
  const h2 = await ler(hojeRapido("detail_by_cordeiro", "Europe/Lisbon"));
  assert.notEqual(h1.leitura, h2.leitura, "Hoje: 21 s depois já não serve a cópia de 20 s");
});
