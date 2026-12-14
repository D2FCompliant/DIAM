begin;

set local lock_timeout = '5s';

-- Direct Data API clients have no access to the normative workspace.
-- The Worker checks tenant and mission access before using service_role.
alter table public.diam_audit_rubrics enable row level security;
alter table public.diam_rubric_obligations enable row level security;
alter table public.diam_rubric_attestations enable row level security;
alter table public.diam_rubric_evidence_coverage enable row level security;
alter table public.diam_obligation_relations enable row level security;

revoke all privileges on table
  public.diam_audit_rubrics,
  public.diam_rubric_obligations,
  public.diam_rubric_attestations,
  public.diam_rubric_evidence_coverage,
  public.diam_obligation_relations
from public, anon, authenticated;

grant select, insert, update on table
  public.diam_audit_rubrics,
  public.diam_rubric_obligations,
  public.diam_rubric_attestations,
  public.diam_rubric_evidence_coverage,
  public.diam_obligation_relations
to service_role;

-- The function uses schema-qualified relations and PostgreSQL built-ins.
alter function public.diam_save_rubric_attestation(uuid, uuid, uuid, text, jsonb, jsonb)
  set search_path to pg_catalog, pg_temp;

-- Reassert the server-only RPC boundary on databases with historical grants.
revoke execute on function public.diam_save_rubric_attestation(uuid, uuid, uuid, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.diam_save_rubric_attestation(uuid, uuid, uuid, text, jsonb, jsonb)
  to service_role;

insert into public.diam_schema_versions(id, version, product_version, label, notes)
values ('current', '202612140001_normative_rls', '1.24.2', 'Sécurité des rubriques normatives',
        'RLS active et accès direct refusé aux rôles clients sur les cinq tables normatives.')
on conflict (id) do update
set version = excluded.version, product_version = excluded.product_version,
    label = excluded.label, notes = excluded.notes, applied_at = now()
where diam_schema_versions.version = '202611100001_normative_rubric_model';

commit;
