create table public.sctop_attempt_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null,
  question_key text not null check(char_length(question_key) between 1 and 250),
  group_id text not null check(char_length(group_id) between 1 and 100),
  selected_answer text not null check(selected_answer ~ '^[A-F]$'),
  correct boolean not null,
  attempted_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key(user_id,event_id)
);
create index sctop_attempt_events_owner_time on public.sctop_attempt_events(user_id,attempted_at,event_id);
alter table public.sctop_attempt_events enable row level security;
revoke all on public.sctop_attempt_events from public, anon, authenticated;
grant select, insert on public.sctop_attempt_events to authenticated;
create policy "sctop_read_own_attempts" on public.sctop_attempt_events for select to authenticated using ((select auth.uid())=user_id);
create policy "sctop_insert_own_attempts" on public.sctop_attempt_events for insert to authenticated with check ((select auth.uid())=user_id);
comment on table public.sctop_attempt_events is 'Private SC-TOP learning progress events; no PDF, audio, answer-bank data, or credentials.';
