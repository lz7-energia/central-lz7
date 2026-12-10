-- Avisos (10/12/2026): resumo diário por e-mail e avisos no celular/computador (web push, aplicativo instalável).
-- Cada pessoa escolhe em /perfil. O agendador do planner (15 min) manda o resumo na hora escolhida e os avisos novos do planner.

create table if not exists public.avisos_prefs (
  pessoa        uuid primary key references public.perfis (id) on delete cascade,
  email_diario  boolean not null default false,
  hora          smallint not null default 7 check (hora between 5 and 12),
  sabado        boolean not null default false,          -- também no sábado
  push_diario   boolean not null default true,           -- "Bom dia: N coisas no seu dia" no celular
  push_planner  boolean not null default true,           -- tarefa recebida / call / recusa / concluída
  ultimo_resumo date,                                    -- último dia em que o resumo saiu
  atualizado_em timestamptz not null default now()
);

create table if not exists public.push_inscricoes (
  id          bigint generated always as identity primary key,
  pessoa      uuid not null references public.perfis (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  aparelho    text,
  criado_em   timestamptz not null default now(),
  ultimo_ok   timestamptz,
  falhas      int not null default 0
);
create index if not exists push_inscricoes_pessoa on public.push_inscricoes (pessoa);

-- avisos do planner já mandados por push (não repete)
alter table public.planner_avisos add column if not exists push_em timestamptz;

alter table public.avisos_prefs enable row level security;
alter table public.push_inscricoes enable row level security;
drop policy if exists avisos_prefs_propria on public.avisos_prefs;
create policy avisos_prefs_propria on public.avisos_prefs for all to authenticated
  using (pessoa = (select auth.uid())) with check (pessoa = (select auth.uid()));
drop policy if exists push_inscricoes_propria on public.push_inscricoes;
create policy push_inscricoes_propria on public.push_inscricoes for all to authenticated
  using (pessoa = (select auth.uid())) with check (pessoa = (select auth.uid()));
