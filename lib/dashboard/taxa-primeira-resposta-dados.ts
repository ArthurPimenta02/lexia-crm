import "server-only";

import { getConversationKey } from "@/lib/dashboard/operational-metrics";
import type { ConversaDaTaxa } from "@/lib/dashboard/taxa-primeira-resposta";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";

type FichaComOrigem = {
  cliente_slug: string;
  identificador_conversa: string;
  origem_tipo: string | null;
};

const tamanhoDoLote = 100;

/**
 * Quais destas conversas vieram de anúncio. A regra é a mesma do resto da
 * plataforma (app do iPhone, ajudante): a ficha tem `origem_tipo` preenchida e
 * diferente de `organico`. Quem grava isto é a base central (atribuição padrão
 * de 19/11), a partir do id do anúncio ou da frase pronta.
 *
 * Lê com a service role, por isso cada consulta vai amarrada aos clientes
 * pedidos E aos identificadores destas conversas; o resultado é filtrado outra
 * vez, para que uma linha de outro cliente nunca entre no mapa.
 */
export async function buscarConversasDeAnuncio(
  clientes: string[],
  conversas: Pick<ConversaDaTaxa, "chave" | "cliente_slug" | "identificador_conversa">[],
) {
  const permitidos = new Set(clientes);
  const daTaxa = conversas.filter((conversa) => permitidos.has(conversa.cliente_slug));
  const chaves = new Set(daTaxa.map((conversa) => conversa.chave));
  const identificadores = Array.from(
    new Set(daTaxa.map((conversa) => conversa.identificador_conversa)),
  );
  const slugs = Array.from(new Set(daTaxa.map((conversa) => conversa.cliente_slug)));

  if (identificadores.length === 0) {
    return { data: new Set<string>(), error: null };
  }

  const supabase = createAdminClient();
  const lotes: string[][] = [];

  for (let i = 0; i < identificadores.length; i += tamanhoDoLote) {
    lotes.push(identificadores.slice(i, i + tamanhoDoLote));
  }

  const resultados = await Promise.all(
    lotes.map((lote) =>
      fetchAllSupabaseRows<FichaComOrigem>(async (from, to) => {
        let consulta = supabase
          .from("lexia_contactos")
          .select("cliente_slug, identificador_conversa, origem_tipo")
          .in("identificador_conversa", lote)
          .not("origem_tipo", "is", null)
          .neq("origem_tipo", "organico");

        consulta =
          slugs.length === 1
            ? consulta.eq("cliente_slug", slugs[0])
            : consulta.in("cliente_slug", slugs);

        const pagina = await consulta
          .order("identificador_conversa", { ascending: true })
          .range(from, to);

        return {
          data: (pagina.data ?? []) as FichaComOrigem[],
          error: pagina.error,
        };
      }),
    ),
  );
  const falha = resultados.find((resultado) => resultado.error);

  if (falha?.error) {
    return { data: new Set<string>(), error: falha.error };
  }

  const deAnuncio = new Set<string>();

  for (const ficha of resultados.flatMap((resultado) => resultado.data)) {
    const chave = getConversationKey(ficha);

    if (
      permitidos.has(ficha.cliente_slug) &&
      chaves.has(chave) &&
      ficha.origem_tipo &&
      ficha.origem_tipo !== "organico"
    ) {
      deAnuncio.add(chave);
    }
  }

  return { data: deAnuncio, error: null };
}
