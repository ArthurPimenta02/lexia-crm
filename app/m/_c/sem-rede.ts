/**
 * 02/12 (caça a bugs antes de o Martim usar o app no dia a dia): sem rede, ou com o servidor a falhar, uma acção do app
 * lançava erro dentro da transição e o React levava a tela INTEIRA para "Não foi possível abrir esta tela". Agora a
 * acção devolve este erro e a tela fica onde estava, com a mensagem por cima.
 * `confirmar`: a acção pode ter chegado ao servidor antes de a rede cair (marcar, remarcar, bloquear) — manda ver a agenda.
 */
export function erroDeRede(confirmar = false): string {
  const lang = typeof document !== "undefined" ? document.documentElement.lang.toLowerCase() : "pt-br";
  if (lang.startsWith("en")) return confirmar ? "No connection. Check the calendar before trying again." : "No connection. Try again.";
  if (lang.startsWith("es")) return confirmar ? "Sin conexión. Revisa la agenda antes de intentarlo de nuevo." : "Sin conexión. Inténtalo de nuevo.";
  if (lang === "pt-pt") return confirmar ? "Sem ligação. Confira a agenda antes de tentar de novo." : "Sem ligação. Tente de novo.";
  return confirmar ? "Sem conexão. Confira a agenda antes de tentar de novo." : "Sem conexão. Tente de novo.";
}
