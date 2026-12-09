import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';
import {blankCyber, CYBER_FILE} from '../public/cyber.mjs';
import {blankLifecycle} from '../public/lifecycle.mjs';
import {sha256} from '../worker/lifecycle-store.mjs';
import {technicalDossierHtml} from '../public/audit-report.mjs';

const id = n => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;
const [tenant, mission, questionId, findingId, proofId, documentId, matrixQuestionId] = [1, 2, 3, 4, 5, 6, 7].map(id);
const sourceBytes = new TextEncoder().encode('Fichier fictif');
const originalHash = await sha256(new TextEncoder().encode('Preuve initiale'));
const sourceHash = await sha256(sourceBytes);

async function fixture(check) {
  const original = {id: proofId, tenant_id: tenant, mission_id: mission, question_id: questionId,
    original_name: 'Preuve initiale.pdf', number: 'EVD-INITIALE', sha256: originalHash};
  const finding = {id: findingId, tenant_id: tenant, question_id: questionId, number: 'CST-INITIAL',
    retained_qualification: 'HIGH', summary: 'Observation initiale', status: 'OPEN'};
  const tables = {
    diam_tenants: [{id: tenant}],
    diam_missions: [{id: mission, tenant_id: tenant}],
    diam_questions: [
      {id: questionId, tenant_id: tenant, mission_id: mission, reference: 'DGFiP-3.3', title: 'Signatures'},
      {id: matrixQuestionId, tenant_id: tenant, mission_id: mission, reference: 'DGFiP-7.3', title: 'Cyber'}
    ],
    diam_documents: [{id: documentId, tenant_id: tenant, mission_id: mission, document_scope: 'MISSION',
      original_name: 'Pièce du dossier.pdf', storage_path: `${tenant}/source`, sha256: sourceHash}],
    diam_evidences: [original],
    diam_findings: [finding],
    diam_rubric_obligations: [{id: id(8), tenant_id: tenant, question_id: questionId, relation_type: 'PRIMARY', rubric_id: id(9)}],
    diam_audit_events: []
  };
  const storage = new Map([[`/storage/v1/object/diam-documents/${tenant}/source`, sourceBytes]]);
  const uploads = [];
  const oldFetch = globalThis.fetch;
  let nextId = 200;
  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/storage/')) {
      if (options.method === 'POST') {
        uploads.push(parsed.pathname);
        storage.set(parsed.pathname, options.body);
      }
      return new Response(storage.get(parsed.pathname) || '');
    }
    const table = parsed.pathname.split('/').at(-1);
    const rows = tables[table] ||= [];
    const matching = rows.filter(row => [...parsed.searchParams].every(([key, value]) =>
      value.startsWith('eq.') ? row[key] === value.slice(3) : true
    ));
    if (table === 'diam_tenants') return Response.json(rows);
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      const conflict = parsed.searchParams.get('on_conflict');
      if (conflict && rows.some(row => conflict.split(',').every(key => row[key] === body[key]))) {
        return Response.json([]);
      }
      const row = {id: id(nextId++), created_at: new Date(Date.now() + nextId).toISOString(),
        uploaded_at: new Date(Date.now() + nextId).toISOString(), ...body};
      if (table === 'diam_evidences') row.archive_status = 'PENDING';
      rows.unshift(row);
      return Response.json([row]);
    }
    if (options.method === 'PATCH') {
      for (const row of matching) Object.assign(row, JSON.parse(options.body));
    }
    return Response.json(matching);
  };
  const call = (path, body) => worker.fetch(new Request('http://localhost' + path, body ? {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body)
  } : {}), {DIAM_AUTH_DISABLED:'true', SUPABASE_URL:'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY:'fixture'});
  try {
    await check({call, tables, uploads, finding});
  } finally {
    globalThis.fetch = oldFetch;
  }
}

test('a document filed in the dossier appears in the control catalogue and attaches by ID', async () => fixture(async ({call, tables, uploads}) => {
  const before = await (await call(`/api/audit-chain?mission_id=${mission}`)).json();
  assert.equal(before.pieces.documents[0].id, documentId);
  assert.equal(before.pieces.proofs[0].id, proofId);
  const path = `/api/documents/${documentId}/controls`;
  const denied = await call(`/api/documents/${id(99)}/controls`, {question_id: questionId});
  assert.equal(denied.status, 404);
  assert.equal(uploads.length, 0);
  const response = await call(path, {question_id: questionId});
  assert.equal(response.status, 201, await response.clone().text());
  const out = await response.json();
  const retry = await call(path, {question_id: questionId});
  assert.equal((await retry.json()).attached, false);
  assert.equal(uploads.length, 1);
  assert.equal(tables.diam_documents.length, 1);
  assert.equal(tables.diam_evidences.length, 2);
  assert.equal(tables.diam_evidences.find(proof => proof.id === out.evidence_id).sha256, sourceHash);
  const after = await (await call(`/api/audit-chain?mission_id=${mission}`)).json();
  assert.ok(after.chain.find(control => control.question_id === questionId).evidence_ids.includes(out.evidence_id));
}));

test('two counter-audits retain the original observation and evidence and keep the finding open', async () => fixture(async ({call, tables, finding}) => {
  const path = `/api/findings/${findingId}/reviews`;
  const first = {request_id: id(20), outcome: 'MAINTAINED', observation: 'Revue un', evidence_ids: [proofId]};
  const second = {request_id: id(21), outcome: 'CORRECTED', observation: 'Revue deux', evidence_ids: [proofId]};
  assert.equal((await call(path, {...second, evidence_ids:[]})).status, 400);
  assert.equal((await call(path, {...second, evidence_ids:[id(99)]})).status, 400);
  const response = await call(path, first);
  assert.equal(response.status, 201, await response.clone().text());
  assert.equal((await call(path, first)).status, 200);
  assert.equal((await call(path, second)).status, 201);
  const reviews = await (await call(path)).json();
  assert.equal(reviews.length, 2);
  for (const review of reviews) {
    assert.equal(review.details.baseline.summary, 'Observation initiale');
    assert.equal(review.details.baseline.evidence[0].sha256, originalHash);
    assert.equal(review.details.evidence[0].id, proofId);
  }
  assert.equal(finding.summary, 'Observation initiale');
  assert.equal(finding.status, 'OPEN');
  assert.equal(tables.diam_findings.length, 1);
  assert.match(technicalDossierHtml({finding_reviews:reviews}), /Revue deux.*Observation initiale/s);
}));

test('Cyber validation rejects a blank review and records an explicit result against an immutable version', async () => fixture(async ({call, tables, uploads}) => {
  const matrix = blankCyber(mission);
  const first = {mission_id: mission, dossier: matrix, validate_test_id:'CYB-01'};
  assert.equal((await call('/api/cyber', first)).status, 409);
  assert.equal(uploads.length, 0);
  Object.assign(matrix.tests[0], {
    applicability:'YES', applicability_reason:'Périmètre de recette', source:'§1', scope:'Cas fictif',
    procedure:'Revue simulée', observed:'Écart documenté', reviewer:'Auditeur', reviewed_at:'2026-12-09',
    result:'NON_COMPLIANT', evidence_ids:[proofId]
  });
  const response = await call('/api/cyber', first);
  assert.equal(response.status, 201, await response.clone().text());
  const out = await response.json();
  assert.equal(out.validations[0].details.result, 'NON_COMPLIANT');
  assert.equal(out.validations[0].object_id, out.evidence.id);
  assert.equal(out.versions[0].original_name, CYBER_FILE);
  matrix.tests[0].observed = 'Deuxième revue';
  const next = await call('/api/cyber', {...first, base_evidence_id:out.evidence.id});
  assert.equal(next.status, 201, await next.clone().text());
  assert.equal((await next.json()).versions.length, 2);
  assert.equal(tables.diam_audit_events.filter(event => event.event_type === 'CYBER_REVIEW_VALIDATED').length, 2);
}));

test('Cycles de vie validates an evidenced test failure without rewriting its earlier version', async () => fixture(async ({call, tables}) => {
  tables.diam_questions.push({id:id(19), tenant_id:tenant, mission_id:mission, reference:'DGFiP-3.9', title:'Cycles'});
  const matrix = blankLifecycle(mission);
  const initial = await call('/api/lifecycle', {mission_id:mission, dossier:matrix});
  assert.equal(initial.status, 201, await initial.clone().text());
  const initialVersion = (await initial.json()).evidence;

  Object.assign(matrix, {reviewer:'Auditeur', reviewed_at:'2026-12-09', reference_version:'Recette', reference_locator:'§1', scope:'Témoin'});
  const rejection = matrix.tests.find(item => item.id === 'REJ-1');
  Object.assign(rejection, {result:'FAIL', actor:'PA', invoice_id:'TEST', message_id:'TEST-1', correlation_id:'CORR-1',
    timestamp:'2026-12-09T09:00:00Z', journal_reference:'Journal témoin', observed:'Rejet non observé', evidence_ids:[proofId]});
  const response = await call('/api/lifecycle', {
    mission_id:mission, dossier:matrix, base_evidence_id:initialVersion.id, validate_test_id:'REJ-1'
  });
  assert.equal(response.status, 201, await response.clone().text());
  const out = await response.json();
  assert.equal(out.validations[0].details.result, 'FAIL');
  assert.equal(out.assessment.status, 'NON_COMPLIANT');
  assert.equal(out.versions[1].id, initialVersion.id);
  assert.notEqual(out.evidence.sha256, initialVersion.sha256);
}));

test('Cyber work saves while non-evaluated and can restore earlier content as a new version', async () => fixture(async ({call}) => {
  const matrix = blankCyber(mission);
  matrix.tests[0].observed = 'Revue documentaire enregistrée.';
  const path = '/api/cyber';
  const first = await call(path, {mission_id:mission, dossier:matrix});
  assert.equal(first.status, 201, await first.clone().text());
  const a = (await first.json()).evidence;
  const reopened = await (await call(`${path}?mission_id=${mission}`)).json();
  assert.equal(reopened.dossier.tests[0].result, 'NOT_STARTED');
  assert.equal(reopened.dossier.tests[0].observed, 'Revue documentaire enregistrée.');
  matrix.tests[0].observed = 'Revue modifiée.';
  const b = (await (await call(path, {mission_id:mission, base_evidence_id:a.id, dossier:matrix})).json()).evidence;
  matrix.tests[0].observed = 'Revue documentaire enregistrée.';
  const again = await call(path, {mission_id:mission, base_evidence_id:b.id, dossier:matrix});
  assert.equal(again.status, 201, await again.clone().text());
  const c = await again.json();
  assert.equal(c.versions.length, 3);
  assert.notEqual(c.evidence.sha256, a.sha256);
  const retried = await (await call(path, {mission_id:mission, base_evidence_id:b.id, dossier:matrix})).json();
  assert.equal(retried.unchanged, true);
  assert.equal(retried.evidence.id, c.evidence.id);
}));
