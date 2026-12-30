type SupabasePageResult<T> = {
  data: T[] | null;
  error: unknown;
};

const pageSize = 1000;
const concurrentPageCount = 4;

export async function fetchAllSupabaseRows<T>(
  loadPage: (from: number, to: number) => PromiseLike<SupabasePageResult<T>>,
) {
  const rows: T[] = [];
  const firstPage = await loadPage(0, pageSize - 1);

  if (firstPage.error) {
    return { data: rows, error: firstPage.error };
  }

  const firstPageRows = firstPage.data ?? [];

  rows.push(...firstPageRows);

  if (firstPageRows.length < pageSize) {
    return { data: rows, error: null };
  }

  let batchStart = pageSize;

  while (true) {
    const pages = await Promise.all(
      Array.from({ length: concurrentPageCount }, (_, pageIndex) => {
        const from = batchStart + pageIndex * pageSize;

        return loadPage(from, from + pageSize - 1);
      }),
    );

    for (const { data, error } of pages) {
      if (error) {
        return { data: rows, error };
      }

      const pageRows = data ?? [];

      rows.push(...pageRows);

      if (pageRows.length < pageSize) {
        return { data: rows, error: null };
      }
    }

    batchStart += concurrentPageCount * pageSize;
  }
}

/**
 * Lê todas as páginas e rebenta se alguma falhar. O Supabase devolve no máximo 1000 linhas por pedido,
 * mesmo com `.limit(30000)`: num mês cheio o app contava só as primeiras mil mensagens.
 * A consulta tem de trazer uma ordem estável (`.order("id")`).
 */
export async function lerTudo<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>,
) {
  const { data, error } = await fetchAllSupabaseRows<T>(async (de, ate) => {
    const r = await pagina(de, ate);
    return { data: (r.data ?? []) as T[], error: r.error };
  });

  if (error) {
    throw new Error("Não foi possível ler os dados.");
  }

  return data;
}
