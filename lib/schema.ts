// Generated copy of db/schema.sql (kept identical by tests/schema.test.ts).
// Embedded so serverless functions never need to read files at runtime.
export const SCHEMA_SQL = `-- Glowleaf Deal Desk schema. Idempotent: safe to run many times.

create table if not exists batches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  mode text not null default 'close_fast' check (mode in ('close_fast','save_money')),
  uploader_email text,
  target_slots int,
  deadline_at timestamptz not null,
  reminder_after_seconds int not null,
  give_up_after_seconds int not null,
  status text not null default 'RUNNING' check (status in ('RUNNING','DONE')),
  summary_sent_at timestamptz,
  source_filename text
);

create table if not exists invites (
  uid uuid primary key default gen_random_uuid(),
  batch_id uuid not null references batches(id) on delete cascade,
  invite_id text not null,
  creator_id text not null,
  creator_name text not null,
  creator_email text not null,
  niche text,
  standard_fee numeric(12,2) not null,
  max_fee numeric(12,2) not null,
  campaign text not null,
  deliverables text not null,
  post_deadline text not null,
  manager_email text not null,
  state text not null default 'PENDING'
    check (state in ('PENDING','INVITED','NEGOTIATING','CLARIFYING',
                     'CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')),
  current_offer numeric(12,2),
  final_fee numeric(12,2),
  rounds int not null default 0,
  clarify_count int not null default 0,
  reminder_count int not null default 0,
  max_offered boolean not null default false,
  mid_counter_used boolean not null default false,
  highest_ask numeric(12,2),
  opted_out boolean not null default false,
  reason text,
  invited_at timestamptz, first_reply_at timestamptz,
  last_outbound_at timestamptz, last_inbound_at timestamptz,
  reminder_sent_at timestamptz, closed_at timestamptz,
  unique (batch_id, invite_id),
  constraint final_fee_within_max check (final_fee is null or final_fee <= max_fee),
  constraint offer_within_max check (current_offer is null or current_offer <= max_fee)
);
create index if not exists invites_email_idx on invites (creator_email);
create index if not exists invites_state_idx on invites (state);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  invite_uid uuid references invites(uid) on delete cascade,
  batch_id uuid references batches(id) on delete cascade,
  direction text not null check (direction in ('OUT','IN')),
  kind text not null,
  to_email text, from_email text, subject text,
  body_text text, body_html text,
  message_id_header text, provider_id text,
  delivery text,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists messages_batch_idx on messages (batch_id, created_at);
create index if not exists messages_msgid_idx on messages (message_id_header);

create table if not exists decisions (
  id uuid primary key default gen_random_uuid(),
  invite_uid uuid references invites(uid) on delete cascade,
  at timestamptz not null default now(),
  trigger text not null,
  rule text not null,
  classifier jsonb,
  action text not null,
  from_state text, to_state text,
  explanation text
);
create index if not exists decisions_invite_idx on decisions (invite_uid, at);

create table if not exists events (
  id bigserial primary key,
  type text not null,
  payload jsonb not null,
  status text not null default 'PENDING',
  attempts int not null default 0,
  locked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists events_status_idx on events (status, created_at);

create table if not exists processed_webhooks (
  provider_id text primary key,
  at timestamptz default now()
);

create table if not exists creator_history (
  email text primary key,
  invites_total int default 0, replies_total int default 0,
  reply_seconds_total bigint default 0, confirmed_total int default 0,
  declined_total int default 0, escalated_total int default 0,
  ask_ratio_sum numeric default 0, ask_count int default 0
);

create table if not exists unmatched_inbound (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  from_email text,
  subject text,
  reason text
);
`;
