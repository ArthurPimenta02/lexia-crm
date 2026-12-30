import { ehAtendimento } from "@/lib/agenda/atendimento";
import { getClientTimezone } from "@/lib/clientes/timezone";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";

/**
 * Agendamentos do período, iguais para TODAS as empresas (30/12/2026).
 *
 * Antes havia uma configuração por cliente: quem não estava na lista (Jessica, Kelly, Rosane) aparecia sem
 * agendamentos, e Miranda e Detail liam a tabela do próprio agente, que continua "confirmada" depois de o
 * evento ser apagado da agenda. Agora a fonte é uma só, `lexia_agendamentos`, a mesma do app, da agenda e do
 * pipeline: o espelho do Google, do Pabau, do Moxie e do Vagaro que o serviço da plataforma mantém.
 *
 * O número principal continua a ser o do AGENTE (é ele que se divide pelas conversas); o que a equipe marcou
 * e o que foi cancelado vêm à parte.
 */
export type ExternalClientMetrics = {
  /** Quando cada agendamento do período foi criado (para o gráfico por dia). */
  appointmentDates: string[];
  appointmentWeekdays: { label: string; value: number }[];
  /** Marcados pelo agente no período e não cancelados. `null` = não sabemos (nunca confundir com zero). */
  appointments: number | null;
  /** Marcados pelo agente no período e depois cancelados. */
  cancelledAppointments: number;
  isConfigured: boolean;
  services: { label: string; value: number }[];
  /** Marcados pela equipe no período e não cancelados. */
  teamAppointments: number;
};

type MetricsRange = {
  end: Date;
  start: Date;
};

type LinhaAgenda = {
  criado_no_google: string;
  dados: unknown;
  estado: string;
  inicio: string;
  origem: string;
  servico: string | null;
  titulo: string | null;
};

const emptyAppointmentWeekdays = [
  "Seg",
  "Ter",
  "Qua",
  "Qui",
  "Sex",
  "Sáb",
  "Dom",
].map((label) => ({ label, value: 0 }));

function emptyExternalMetrics(isConfigured: boolean): ExternalClientMetrics {
  return {
    appointmentDates: [],
    appointmentWeekdays: emptyAppointmentWeekdays,
    appointments: null,
    cancelledAppointments: 0,
    isConfigured,
    services: [],
    teamAppointments: 0,
  };
}

function buildServiceRanking(rows: LinhaAgenda[]) {
  const counts = new Map<string, number>();

  for (const row of rows) {
    const service = row.servico?.trim();

    if (service) {
      counts.set(service, (counts.get(service) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
}

function buildWeekdayCounts(rows: LinhaAgenda[], timeZone: string) {
  const counts = emptyAppointmentWeekdays.map((dia) => ({ ...dia }));
  const ordem = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const formato = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" });

  for (const row of rows) {
    const indice = ordem.indexOf(formato.format(new Date(row.inicio)));

    if (indice >= 0) {
      counts[indice].value += 1;
    }
  }

  return counts;
}

export async function getExternalClientMetrics(
  clienteSlug: string,
  range: MetricsRange,
): Promise<ExternalClientMetrics> {
  // Service role: ignora o RLS. O filtro por `cliente_slug` é a única barreira entre empresas.
  const supabase = createAdminClient();
  const { data, error } = await fetchAllSupabaseRows<LinhaAgenda>(
    async (from, to) => {
      const result = await supabase
        .from("lexia_agendamentos")
        .select("criado_no_google, dados, estado, inicio, origem, servico, titulo")
        .eq("cliente_slug", clienteSlug)
        .eq("dia_inteiro", false)
        .gte("criado_no_google", range.start.toISOString())
        .lt("criado_no_google", range.end.toISOString())
        .order("criado_no_google", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);

      return { data: (result.data ?? []) as LinhaAgenda[], error: result.error };
    },
  );

  if (error) {
    console.error("Erro ao listar agendamentos", error);

    return emptyExternalMetrics(true);
  }

  if (!data.length) {
    // Período vazio numa empresa com agenda é zero; empresa sem agenda nenhuma é "não se aplica".
    const { data: alguma } = await supabase
      .from("lexia_agendamentos")
      .select("id")
      .eq("cliente_slug", clienteSlug)
      .limit(1);

    return alguma?.length
      ? { ...emptyExternalMetrics(true), appointments: 0 }
      : emptyExternalMetrics(false);
  }

  const doAgente = data.filter((row) => row.origem === "agente");
  const validos = doAgente.filter((row) => row.estado !== "cancelado");

  return {
    appointmentDates: validos.map((row) => row.criado_no_google),
    appointmentWeekdays: buildWeekdayCounts(validos, getClientTimezone(clienteSlug)),
    appointments: validos.length,
    cancelledAppointments: doAgente.length - validos.length,
    isConfigured: true,
    services: buildServiceRanking(validos),
    teamAppointments: data.filter(
      (row) => row.origem !== "agente" && row.estado !== "cancelado" && ehAtendimento(row),
    ).length,
  };
}
