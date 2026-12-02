/**
 * Clientes com "sinal antes de marcar" (02/12/2026): o agente só põe na
 * agenda depois do sinal, e o app mostra os pedidos à espera (/m/sinais).
 * Para ligar outro cliente, o agente dele tem de criar as linhas em
 * lexia_sinais — só depois entra aqui.
 */
export const CLIENTES_COM_SINAL: ReadonlySet<string> = new Set(["detail_by_cordeiro"]);

export const temSinal = (clienteSlug: string | null | undefined) => !!clienteSlug && CLIENTES_COM_SINAL.has(clienteSlug);
