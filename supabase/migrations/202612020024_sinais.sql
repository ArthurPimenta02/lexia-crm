-- Sinal antes de marcar (02/12/2026, Detail by Cordeiro; pedido do Martim e do Arthur).
--
-- O agente combina tudo com o cliente, mas só põe na agenda depois do sinal.
-- Cada pedido à espera de sinal é uma linha aqui:
--   aguarda    → o agente pediu o sinal (a vaga fica presa até guardada_ate, 2 h;
--                o cliente pode pagar até prazo_ate)
--   pago       → o Martim tocou "Sinal recebido" no app, ou chegou o comprovativo;
--                o agente (cron de 1 min) confere a vaga e marca
--   marcada    → está no Google (event_id)
--   ocupada    → pagou, mas a vaga já tinha sido ocupada: o agente oferece outra data
--   cancelado  → o Martim cancelou o pedido no app
--   expirado   → passou o prazo sem pagar
--   substituido→ o cliente pediu outra data/serviço e nasceu um pedido novo
--
-- Só um pedido vivo (aguarda/pago) por conversa. Só a service role lê e escreve
-- (o painel lê com a service role e filtra pela empresa da sessão), como as presenças.
-- Sem begin/commit: no SQL Editor do Supabase um bloco com begin/commit chegou a não gravar (20/11).


create table if not exists public.lexia_sinais (
  id uuid primary key default gen_random_uuid(),
  cliente_slug text not null references public.lexia_clientes (slug) on delete cascade,
  identificador_conversa text not null check (char_length(identificador_conversa) between 3 and 300),
  canal text not null default 'whatsapp',
  nome text,
  telefone text,
  viatura text,
  categoria text,                 -- categoria do carro (o agente usa-a para o preço ao marcar)
  idioma text check (idioma in ('pt', 'en')),
  servico text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  valor numeric,
  sinal numeric not null check (sinal >= 0),
  estado text not null default 'aguarda' check (estado in ('aguarda', 'pago', 'marcada', 'ocupada', 'cancelado', 'expirado', 'substituido')),
  guardada_ate timestamptz not null,
  prazo_ate timestamptz not null,
  pago_por text check (pago_por in ('comprovativo', 'app')),
  pago_em timestamptz,
  pago_user uuid references auth.users (id) on delete set null,
  comprovativo text,
  event_id text,
  marcada_em timestamptz,
  nota text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create unique index if not exists lexia_sinais_um_vivo_por_conversa
  on public.lexia_sinais (cliente_slug, identificador_conversa)
  where estado in ('aguarda', 'pago');

create index if not exists lexia_sinais_cliente_estado_idx
  on public.lexia_sinais (cliente_slug, estado, criado_em desc);

alter table public.lexia_sinais enable row level security;
revoke all on public.lexia_sinais from anon, authenticated;

comment on table public.lexia_sinais is
  'Pedidos à espera de sinal (Detail, 02/12). O agente cria e marca; o app só passa de aguarda para pago ou cancelado.';

-- Aviso no iPhone "À espera de sinal": tipo novo nas preferências (lista de lib/app/aparelhos.ts).
alter table public.lexia_app_preferencias drop constraint if exists lexia_app_preferencias_tipo_check;
alter table public.lexia_app_preferencias add constraint lexia_app_preferencias_tipo_check check (tipo in (
  'a_espera', 'pediu_pessoa', 'irritado',
  'agendamento_novo', 'agendamento_remarcado', 'agendamento_cancelado', 'agenda_manual',
  'resumo_manha', 'resumo_semana', 'meta_batida', 'confirmar_presenca', 'sinal_pendente',
  'todos_os_clientes', 'campanha'
));

