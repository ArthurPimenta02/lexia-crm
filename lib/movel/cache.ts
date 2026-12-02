import "server-only";

import { unstable_cache } from "next/cache";

import { listarConversas } from "./conversas";
import { dadosHoje } from "./hoje";
import { dadosMais } from "./mais";
import { dadosResultados, type Intervalo } from "./resultados";

/**
 * Cópias curtas dos dados mais pesados do app, para as telas abrirem logo.
 * A chave leva sempre a empresa (`clienteSlug`): nunca se serve a uma empresa
 * o que foi lido para outra. Os tempos são curtos de propósito — o dono quer
 * ver o que acabou de acontecer.
 */
// 02/12 (Arthur: "abro 3, 4 vezes até aparecer o atual"; conversas de 8 dias como "à espera"): o
// `unstable_cache` com `revalidate` SERVE A CÓPIA VELHA quando ela vence e só refaz em segundo plano — e na
// Vercel esse refazer muitas vezes não chega ao fim, por isso a cópia podia ter dias. Agora a chave leva a
// janela de tempo (`janela`): uma cópia só serve dentro da sua janela; passada ela, a chave é outra e os
// dados são lidos na hora. Nunca mais velho do que a janela.
export const janela = (segundos: number, agora = Date.now()) => Math.floor(agora / (segundos * 1000));

const hojeCache = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a janela só existe para mudar a chave da cópia
  async (clienteSlug: string, fuso: string, _janela: number) => dadosHoje(clienteSlug, fuso, new Date()),
  ["m-hoje-v3"],
  { revalidate: 20 },
);
export const hojeRapido = (clienteSlug: string, fuso: string) => hojeCache(clienteSlug, fuso, janela(20));

const resultadosCache = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a janela só existe para mudar a chave da cópia
  async (clienteSlug: string, fuso: string, intervalo: Intervalo, _janela: number) => dadosResultados(clienteSlug, fuso, intervalo, new Date()),
  ["m-resultados-v3"],
  { revalidate: 60 },
);
export const resultadosRapido = (clienteSlug: string, fuso: string, intervalo: Intervalo) => resultadosCache(clienteSlug, fuso, intervalo, janela(60));

const maisCache = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a janela só existe para mudar a chave da cópia
  async (clienteSlug: string, fuso: string, _janela: number) => dadosMais(clienteSlug, fuso, new Date()),
  ["m-mais-v3"],
  { revalidate: 60 },
);
export const maisRapido = (clienteSlug: string, fuso: string) => maisCache(clienteSlug, fuso, janela(60));

// A lista de conversas: no máximo 10 s (o chat em si atualiza-se sozinho a cada 3 s).
const conversasCache = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a janela só existe para mudar a chave da cópia
  async (clienteSlug: string, _janela: number) => listarConversas(clienteSlug, new Date()),
  ["m-conversas-v3"],
  { revalidate: 10 },
);
export const conversasRapido = (clienteSlug: string) => conversasCache(clienteSlug, janela(10));
