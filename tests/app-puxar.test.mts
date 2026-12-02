/**
 * 02/12 (Arthur): puxar para baixo no topo de qualquer tela do app atualiza (app/m/_c/puxar.tsx, no layout do /m).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const { decidePuxar, puxadoVisivel, DISTANCIA_PX } = await import("@/app/m/_c/puxar");

test("puxar: só atualiza ao puxar para baixo o bastante e mais na vertical do que para o lado", () => {
  assert.ok(decidePuxar(DISTANCIA_PX, 0));
  assert.ok(decidePuxar(120, 30));
  assert.ok(!decidePuxar(DISTANCIA_PX - 1, 0), "pouco: não atualiza");
  assert.ok(!decidePuxar(-100, 0), "para cima: é rolar, não atualizar");
  assert.ok(!decidePuxar(80, 70), "na diagonal / para o lado (gesto de voltar): não atualiza");
});

test("puxar: o círculo anda menos do que o dedo e tem teto", () => {
  assert.equal(puxadoVisivel(-20), 0);
  assert.ok(puxadoVisivel(40) < 40);
  assert.equal(puxadoVisivel(5000), puxadoVisivel(10_000));
});

test("puxar: está no layout do app, por isso vale em todas as telas /m", () => {
  const layout = readFileSync(new URL("../app/m/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /<PuxarParaAtualizar \/>/);
});
