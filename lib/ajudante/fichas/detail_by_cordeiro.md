# Como funciona o agente do Detail by Cordeiro

Versão de 30/11/2026. Horas no fuso de Lisboa.

## Canais e idiomas
- Atende no WhatsApp, no Instagram e no Messenger.
- Entende áudio e fotos (carro, comprovante do sinal).
- Português de Portugal (por "tu") ou inglês, conforme o cliente.
- WhatsApp: ignora quem está salvo no celular do Martim (também a meio da conversa). Lembretes e confirmações saem; follow-up não.

## Agenda
- Fonte: agenda Google do Martim.
- Martim: seg–sex 9h–18h, sábado 9h–13h. Fechado aos domingos e feriados nacionais.
- Almoço 12h30–13h00; 15 min de margem no fim de cada serviço.
- Marca de amanhã até 60 dias à frente. Pedido para hoje passa para o Martim.
- Avaliações: 15 min, só com o Martim; não impedem serviços.
- Serviço que passa do fecho: sem vaga no próprio dia para o pedido (ou se quiser essa hora), fica pronto no dia seguinte, com aviso, se o estúdio abrir e houver espaço.
- Respeita o que o cliente disse que não pode.

## Preço e sinal
- O preço sai da tabela do Martim, pela categoria do carro. A IA nunca o calcula.
- Diz "a partir de". O valor máximo só se o cliente perguntar. Nunca dá desconto. Não repete preço já dito.
- Se recomenda um serviço, não pergunta "qual dos dois". Um "ok" não é escolha.
- Sinal de 40% para fechar a marcação. IBAN e MB WAY vão na confirmação, escrita pelo sistema.
- **Sinal antes de marcar (02/12, a pedido do Martim)**: interruptor `SINAL_ANTES`. **Desligado na produção**, ligado só na Área de testes. Ligado: todos os serviços pagam 40% (a avaliação nunca); o "sim" ao resumo cria um **pedido à espera do sinal** (tabela `lexia_sinais` do CRM), não a marcação. A vaga fica guardada 2 h para as outras conversas; paga até 48 h depois ou até 1 h antes do serviço, com o estúdio aberto. Marca sozinho quando o comprovante confere (valor, não agendado) ou quando o Martim toca "Sinal recebido" no app (em até 1 minuto). Se a vaga foi ocupada entretanto, o sinal fica válido para outra data. Pedido sem pagamento no prazo expira sem mensagem.

## Marcação e confirmação
- Pede sempre o carro. Com horário, serviço, carro, nome e telefone, faz um resumo: "Então sexta-feira, 18/12 às 09:30, … a partir de 85€, certo?".
- Só o "sim" do cliente cria a marcação.
- Se o cliente não responde ao resumo, 15 minutos depois sai uma pergunta de confirmação. **Nunca marca sozinho.**
- Ao marcar: cria o evento, avisa o Martim (e a Lexia) e manda a confirmação com o sinal (em linhas, com 📋🚗📅👤; de 27/11 a 02/12 a confirmação com sinal saiu numa linha só, sem os ícones — corrigido a 02/12).
- Quando chega o comprovante, avisa o Martim.
- Depois de marcar, continua a responder.

## Lembretes
- **Lembrete da marcação**: um por marcação, cerca de 48 h antes (entre 48 h e 2 h antes). Só sai das 8h às 20h, por WhatsApp.
  - Leva dia, hora, serviço com valor e estado do sinal.
  - Se o Martim mudar a hora, sai um lembrete novo com a hora certa.
  - Quem disse nos últimos dias que não pode vir não recebe o lembrete.
- **Lembrete do sinal**: sinal por pagar 24 h depois de pedido → uma mensagem (8h–20h), sem valores nem IBAN. Não sai a quem recusou o sinal.
- **Aviso ao Martim, às 9h**: marcações dos próximos dias sem celular (ficam sem lembrete).
- **Vigia da agenda (de hora a hora)**: avisa se uma marcação do agente fica sobre outra.

## Remarcar e cancelar
- **Remarcar**: cria a nova, depois apaga a antiga.
- **Cancelar**: pergunta uma vez e apaga com o sim (sem data nova, cancela logo). Avisa o Martim. Hoje: é com o Martim.
- Só nas que o agente marcou e seguem no horário dele; feitas ou movidas pelo Martim vão para ele.

## Follow-up (quem parou de responder)
- Nunca há follow-up de 1 h. WhatsApp: 20 h, 3 dias e 7 dias (os longos pela temperatura, com o interruptor "follow-ups longos"; frio só o de 20 h). Os longos: até 10/dia, seg–sáb, 10h–18h.
- Instagram e Messenger: só o de ~20 h (janela de 24 h da Meta); depois o Martim recebe aviso.
- Na dúvida não sai. Não sai a quem: tem marcação na agenda, está com o Martim, disse que não quer, disse que ia pensar ou dizia depois sem data, disse que fica longe/não dá, mostrou-se farto, fechou com "ok, obrigado", ou já levou 3 seguidos.
- Deu data ("semana que vem aviso"): uma mensagem nessa data e mais nenhuma.
- Nunca propõe dia ou hora nem repete nada da conversa.

## Escrita
- Uma língua por mensagem; duração da tabela; no Instagram dá o WhatsApp (+351 911 702 463) se pedirem.
- Não repete a abertura, a pergunta das vagas nem o emoji. Sem o carro, dá a faixa de preço (citadino e carro grande).

## Áudios
- Às vezes responde em áudio na voz clonada do Martim (1.ª pessoa, 15% mais rápida), só o áudio (diz preços e horários). Conversa (WhatsApp/Instagram): só respostas longas, nunca a 1.ª nem dados (marcação, sinal, morada), máx. 1 por conversa a cada 24 h, 1 em cada 2. Follow-up: só o de 3 dias e o da data pedida. Falha → texto.

## Pausas
- Ao passar ao Martim, fica calado 24 h (escolha do Martim).
- Não pausa por marcar nem por mandar lembrete.
- Se o Martim entrou na conversa, o resto não sai.

## Passa para o Martim (lista fechada)
- O cliente pediu o Martim; reclamação; cancelamento; não é cliente (ex.: fornecedor).
- Pedido para hoje ou à porta; negociação de preço; recolha do carro.

Fora da lista responde ele próprio; se diz que passa ao Martim, o Martim é avisado.

## Lista de espera
- Ligada.
- Quem queria um dia cheio é avisado se abrir vaga: um de cada vez, 2 h para responder, sem reserva.

## O que nunca faz
- Dá desconto, diz um preço fora da tabela ou oferece horas que a agenda não deu.
- Diz "marcado" antes de a marcação existir.
- Escreve como se fosse o Martim (só os áudios são na voz dele), promete "vou confirmar e te digo" ou recebe pagamentos.
