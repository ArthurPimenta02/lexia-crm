"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/**
 * Puxar para atualizar (02/12, Arthur: "escorregar o dedo para baixo no topo da tela e ela atualiza, em todas as telas").
 *
 * Vale em todas as telas do app (/m), porque está no layout. O gesto só começa com a página no topo
 * e com o dedo fora de uma caixa que ainda pode subir (o chat, uma folha aberta). Puxar para baixo mais
 * de `DISTANCIA_PX` e soltar → `router.refresh()`: as telas voltam a ser lidas no servidor (com a
 * janela de tempo do lib/movel/cache.ts, nunca uma cópia vencida). O círculo fica a rodar até chegarem.
 */
export const DISTANCIA_PX = 70;
const MAXIMO_PX = 110;

/** O dedo andou para baixo, mais na vertical do que na horizontal, o suficiente para atualizar. */
export function decidePuxar(dy: number, dx: number) {
  return dy >= DISTANCIA_PX && Math.abs(dx) < dy * 0.6;
}

/** Resistência de elástico: o círculo anda menos do que o dedo e para em `MAXIMO_PX`. */
export function puxadoVisivel(dy: number) {
  return dy <= 0 ? 0 : Math.min(MAXIMO_PX, dy * 0.55);
}

/** Uma caixa por cima do dedo que ainda pode rolar para cima (chat, folha) fica com o gesto. */
function caixaQueRola(alvo: EventTarget | null): boolean {
  let el = alvo instanceof Element ? alvo : null;
  while (el && el !== document.body) {
    if (el.classList.contains("m-folha")) return true;
    const estilo = getComputedStyle(el);
    if (/(auto|scroll)/.test(estilo.overflowY) && el.scrollHeight > el.clientHeight && el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return false;
}

export function PuxarParaAtualizar() {
  const router = useRouter();
  const [puxado, setPuxado] = useState(0);
  const [aCarregar, iniciar] = useTransition();
  const [aRodar, setARodar] = useState(false);
  const toque = useRef<{ x: number; y: number; activo: boolean } | null>(null);

  useEffect(() => {
    const noTopo = () => (window.scrollY || document.documentElement.scrollTop) <= 0;
    const inicio = (e: TouchEvent) => {
      const t = e.touches[0];
      toque.current = t && e.touches.length === 1 && noTopo() && !caixaQueRola(e.target) ? { activo: true, x: t.clientX, y: t.clientY } : null;
    };
    const mover = (e: TouchEvent) => {
      const c = toque.current, t = e.touches[0];
      if (!c?.activo || !t) return;
      const dy = t.clientY - c.y, dx = t.clientX - c.x;
      // subiu, andou para o lado (gesto de voltar) ou a página deixou o topo: não é para atualizar
      if (dy < -4 || Math.abs(dx) > Math.max(30, dy) || !noTopo()) { c.activo = false; setPuxado(0); return; }
      setPuxado(puxadoVisivel(dy));
    };
    const fim = (e: TouchEvent) => {
      const c = toque.current, t = e.changedTouches[0];
      toque.current = null;
      setPuxado(0);
      if (!c?.activo || !t || !decidePuxar(t.clientY - c.y, t.clientX - c.x)) return;
      setARodar(true);
      iniciar(() => router.refresh());
      // pelo menos meio segundo a rodar, para se ver que atualizou
      window.setTimeout(() => setARodar(false), 500);
    };
    document.addEventListener("touchstart", inicio, { passive: true });
    document.addEventListener("touchmove", mover, { passive: true });
    document.addEventListener("touchend", fim, { passive: true });
    document.addEventListener("touchcancel", fim, { passive: true });
    return () => {
      document.removeEventListener("touchstart", inicio);
      document.removeEventListener("touchmove", mover);
      document.removeEventListener("touchend", fim);
      document.removeEventListener("touchcancel", fim);
    };
  }, [router]);

  const carregando = aCarregar || aRodar;
  if (!puxado && !carregando) return null;
  const pronto = carregando || puxado >= puxadoVisivel(DISTANCIA_PX);
  const y = carregando ? 56 : puxado;

  return (
    <div aria-hidden="true" className={`m-puxar${pronto ? " pronto" : ""}${carregando ? " roda" : ""}`} style={{ transform: `translate(-50%, ${y}px)` }}>
      <svg height="22" style={{ transform: carregando ? undefined : `rotate(${puxado * 3}deg)` }} viewBox="0 0 24 24" width="22">
        <path d="M21 12a9 9 0 1 1-2.64-6.36" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" />
        <path d="M21 4v5h-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
      </svg>
    </div>
  );
}
