begin;

create table if not exists public.diam_client_replies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.diam_tenants(id) on delete cascade,
  mission_id uuid not null references public.diam_missions(id) on delete cascade,
  finding_id uuid not null references public.diam_findings(id) on delete cascade,
  message text not null,
  evidence_id uuid references public.diam_evidences(id) on delete set null,
  submitted_by text,
  submitted_at timestamptz not null default now()
);

create index if not exists idx_diam_client_replies_finding
  on public.diam_client_replies(finding_id);

-- DIAM tables are accessed by the Worker, with tenant and mission checks applied there.
alter table public.diam_client_replies enable row level security;

revoke all privileges on table
  public.diam_client_replies
from public, anon, authenticated;

grant select, insert, update on table
  public.diam_client_replies
to service_role;

commit;
