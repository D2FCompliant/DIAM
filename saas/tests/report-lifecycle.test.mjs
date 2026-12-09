import {assessCyber,blankCyber} from '../public/cyber.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {blankLifecycle,normalizeLifecycle,assessLifecycle,STATUSES,TESTS,LIFECYCLE_FILE} from '../public/lifecycle.mjs';
import {readLifecycle,sha256,applyLifecycleGate,applyEvidenceGates} from '../worker/lifecycle-store.mjs';
import {structuredReportHtml,reportSummary,standaloneReport} from '../public/report-template.mjs';
import worker from '../worker/index.mjs';
import {createHmac} from 'node:crypto';
const proof={id:'p1',mission_id:'m1',tenant_id:'tenant',question_id:'q1',original_name:'payload.json',number:'EVD-1',sha256:'a'.repeat(64)};
function complete() {
  const d=blankLifecycle('m1');
  Object.assign(d,{reference_version:'XP Z12-012 — édition auditée',reference_locator:'Document contrôlé § cycle',scope:'Scénarios de test du périmètre PA',reviewer:'Auditeur de test',reviewed_at:'2026-10-03T12:00:00Z'});
  d.statuses.forEach(s=>s.implemented='YES');
  d.tests.forEach(t=>Object.assign(t,{result:'PASS',initial_state:'État établi',actor:'Acteur habilité',trigger:'Déclencheur observé',previous_status:'État initial documenté',next_status:'État autorisé documenté',transition_rule:'Règle applicable vérifiée',invoice_id:'TEST-INVOICE',correlation_id:'TEST-CORR',message_id:'TEST-MESSAGE',timestamp:'2026-10-03T11:00:00Z',journal_reference:'TEST-JOURNAL',observed:'Résultat de la fixture uniquement',reception:'Vérifiée dans fixture',si_restitution:'Vérifiée dans fixture',replay:'Idempotent',out_of_order:'Rejet contrôlé',payment_date:'2026-10-03',invoice_amount:'1200.00',payment_amount:'600.00',balance:'600.00',currency:'EUR',evidence_ids:['p1'],payload_evidence_id:'p1'}));
  return d;
}
test('a real blank dossier contains 14 statuses and 53 unevaluated cases, no invented facts',()=>{
 const d=blankLifecycle('m1');assert.equal(d.statuses.length,14);assert.equal(d.tests.length,53);assert.equal(d.mode,'REAL');
 assert.ok(d.tests.every(t=>t.result==='NOT_STARTED'&&!t.timestamp&&!t.message_id&&!t.observed&&!t.evidence_ids.length));assert.equal(assessLifecycle(d).status,'NOT_STARTED');
 assert.deepEqual(STATUSES.filter(s=>s.mandatory).map(s=>s.code),[200,210,212,213]);
});
test('complete documented fixture can be assessed without auto executing tests',()=>{const d=normalizeLifecycle(complete(),'m1',[proof]);const a=assessLifecycle(d,[proof]);assert.equal(a.status,'COMPLIANT');assert.equal(a.passed,53);});
test('cannot omit, duplicate or add a template test',()=>{for(const mutation of [d=>d.tests.pop(),d=>d.tests[0]=d.tests[1],d=>d.tests.push(d.tests[0])]){const d=complete();mutation(d);assert.throws(()=>normalizeLifecycle(d,'m1',[proof]),/campagne/);}});
test('cannot omit or duplicate a status',()=>{const d=complete();d.statuses[0]=d.statuses[1];assert.throws(()=>normalizeLifecycle(d,'m1',[proof]),/14 statuts/);});
test('rejects foreign mission dossier and proof ids',()=>{
 assert.throws(()=>normalizeLifecycle(complete(),'m2',[proof]),/mission incorrect/);
 assert.throws(()=>normalizeLifecycle(complete(),'m1',[{...proof,mission_id:'m2'}]),/extérieure/);
});
test('payload must belong to the selected proof list',()=>{const d=complete();d.tests[0].payload_evidence_id='missing';assert.throws(()=>normalizeLifecycle(d,'m1',[proof]),/Payload/);});
test('pass without observed traces is not demonstrated',()=>{const d=complete();d.tests[0].message_id='';assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('pass without source evidence is not demonstrated',()=>{const d=complete();d.tests[0].evidence_ids=[];assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('a dossier cannot prove itself or use an invalid source hash',()=>{for(const p of [{...proof,original_name:LIFECYCLE_FILE},{...proof,sha256:'invented'}])assert.equal(assessLifecycle(complete(),[p]).status,'NOT_STARTED');});
test('optional unsupported status is excluded with a reason, never marked passed',()=>{const d=complete();const s=d.statuses.find(s=>s.code===201);s.implemented='NO';s.justification='Fonction non proposée, revue du périmètre';const a=assessLifecycle(d,[proof]);assert.equal(a.status,'COMPLIANT');assert.equal(a.tests.find(t=>t.id==='CDV-201').effective,'NOT_APPLICABLE');assert.equal(a.passed,52);});
test('optional implemented status cannot be skipped',()=>{const d=complete();Object.assign(d.tests.find(t=>t.id==='CDV-201'),{result:'NOT_APPLICABLE',justification:'Excuse non suffisante'});assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('mandatory capability cannot be excluded because event does not occur on every invoice',()=>{const d=complete();Object.assign(d.tests.find(t=>t.id==='CDV-210'),{result:'NOT_APPLICABLE',justification:'Pas de refus sur cet échantillon'});assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('undeclared optional scope or unreasoned exclusion blocks completeness',()=>{for(const implemented of ['UNKNOWN','NO']){const d=complete();d.statuses[1].implemented=implemented;assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');}});
test('payment reconciliation is exact to cents and rejects altered totals',()=>{const d=complete();d.tests.find(t=>t.id==='PAY-212').balance='599.99';assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('failure is kept even with incomplete evidence',()=>{const d=blankLifecycle('m1');d.tests[0].result='FAIL';assert.equal(assessLifecycle(d,[]).status,'NON_COMPLIANT');});
test('synthetic dossier cannot support real conformity',()=>{const d=complete();d.mode='DEMO';assert.equal(assessLifecycle(d,[proof]).status,'NOT_STARTED');});
test('missing dossier downgrades reported compliance without mutating stored answer',()=>{const chain=[{reference:'DGFiP-3.9',reponse_statut:'COMPLIANT'}];const result=applyLifecycleGate(chain,{assessment:assessLifecycle(null)});assert.equal(result[0].reponse_statut,'NOT_STARTED');assert.equal(result[0].recorded_reponse_statut,'COMPLIANT');assert.equal(chain[0].reponse_statut,'COMPLIANT');});
test('failed lifecycle never hides an existing nonconformity',()=>{const chain=[{reference:'DGFiP-3.9',reponse_statut:'NON_COMPLIANT'}];assert.equal(applyLifecycleGate(chain,{assessment:assessLifecycle(null)})[0].reponse_statut,'NON_COMPLIANT');});
test('read verifies the bytes of the latest snapshot and retains evidence identity',async()=>{
 const bytes=new TextEncoder().encode(JSON.stringify(complete()));const e={...proof,id:'matrix',original_name:LIFECYCLE_FILE,storage_path:'tenant/m1/matrix',sha256:await sha256(bytes)};
 const d=await readLifecycle({downloadFromBucket:async()=>bytes},'tenant','m1','q1',[e,proof]);assert.equal(d.assessment.status,'COMPLIANT');assert.equal(d.evidence.id,'matrix');assert.match(d.integrity,/vérifié/);
});
test('corrupt latest snapshot fails closed rather than falling back to old PASS',async()=>{
 const e={...proof,id:'matrix',original_name:LIFECYCLE_FILE,storage_path:'tenant/m1/matrix'};
 const d=await readLifecycle({downloadFromBucket:async()=>new Uint8Array([1,2])},'tenant','m1','q1',[e,proof]);assert.equal(d.assessment.status,'NOT_STARTED');assert.equal(d.dossier,null);assert.match(d.integrity,/ÉCHEC/);
});
test('snapshot read never follows a different tenant storage path',async()=>{let called=false;const e={...proof,original_name:LIFECYCLE_FILE,storage_path:'other/m1/matrix'};const d=await readLifecycle({downloadFromBucket:async()=>{called=true;}},'tenant','m1','q1',[e]);assert.equal(called,false);assert.equal(d.dossier,null);});
test('PA report has ordered 9 chapters and four annexes, real counts and full hashes',()=>{
 const d=complete(), out={template:{id:'D2F-PA-STRUCTURED'},mission:{id:'m1',title:'Audit réel'},client:{name:'Client réel'},chain:[{reference:'DGFiP-3.9',reponse_statut:'COMPLIANT',evidence_ids:['p1']}],evidences:[proof],lifecycle:{dossier:d,assessment:assessLifecycle(d,[proof])},result:{opinion:'CONFORME'}};
 const html=structuredReportHtml(out);let at=-1;for(const title of ['1. Synthèse','2. Périmètre','3. Méthode','4. Résultats','5. Audit','6. Cybersécurité','7. Constats','8. Contrôle','9. Conclusion','Annexe A','Annexe B','Annexe C','Annexe D']){const next=html.indexOf(title);assert.ok(next>at,title);at=next;}
 assert.ok(html.includes(proof.sha256));assert.ok(html.includes('53/53'));assert.equal(reportSummary(out.chain).find(r=>r[0]==='Conforme')[1],1);
 assert.ok(standaloneReport(out).startsWith('<!doctype html>'));
});
test('untrusted client, observation and proof names are escaped in all report fields',()=>{const html=structuredReportHtml({client:{name:'<script>alert(1)</script>'},evidences:[{...proof,original_name:'<img src=x onerror=alert(1)>'}]});assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;script&gt;'));});
test('synthetic mission is visibly labelled and not presented as anonymized real audit',()=>{const html=structuredReportHtml({mission:{title:'[DEMO FICTIVE] exemple'}});assert.match(html,/DÉMONSTRATION FICTIVE — NON OPPOSABLE/);});
test('new lifecycle and report retrieval endpoints require authentication',async()=>{
 for(const path of ['/api/lifecycle?mission_id=m1','/api/reports?mission_id=m1']){const response=await worker.fetch(new Request(`https://diam.test${path}`),{});assert.ok([401,503].includes(response.status));}
});

test('API lifecycle snapshots are append-only, mission scoped, retry safe and detect stale edits',async()=>{
 const originalFetch=globalThis.fetch, rows=[], events=[], objects=new Map();let allow=true;
 globalThis.fetch=async(url,options={})=>{
   const u=new URL(url), name=u.pathname.split('/').at(-1), body=options.body && typeof options.body==='string'?JSON.parse(options.body):null;
   if(u.pathname.includes('/storage/')) {
     const key=u.pathname.split('/diam-evidence/')[1];
     if(options.method==='POST'){objects.set(key,options.body);return new Response('{}');}
     return new Response(objects.get(key));
   }
   let data=[];
   if(name==='diam_tenants') data=[{id:'tenant'}];
   if(name==='diam_users') data=[{id:'auditor',role:'AUDITOR',status:'ACTIVE'}];
   if(name==='diam_mission_auditors') data=allow?[{id:'assignment'}]:[];
   if(name==='diam_missions') data=[{id:'m1'}];
   if(name==='diam_questions') data=[{id:'q1',reference:'DGFiP-3.9',mission_id:'m1'}];
   if(name==='diam_evidences') {
     if(options.method==='POST'){const e={...body,id:`e${rows.length}`,uploaded_at:new Date().toISOString()};rows.unshift(e);data=[e];}
     else if(options.method==='PATCH'){Object.assign(rows[0],body);data=[rows[0]];}
     else data=rows;
   }
   if(name==='diam_audit_events'&&options.method==='POST'){events.push(body);data=[{id:'event',...body}];}
   if(name==='diam_archive_events') data=[{id:'archive',...body}];
   return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
 };
 const env={DIAM_ADMIN_EMAIL:'owner@example.invalid',DIAM_ADMIN_PASSWORD:'fixture-password',DIAM_SESSION_SECRET:'fixture-secret',SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',SAE_ENABLED:'false'};
 const payload=Buffer.from(JSON.stringify({email:'auditor@example.invalid',exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
 const cookie=`diam_session=${payload}.${createHmac('sha256',env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
 const call=(method,body)=>worker.fetch(new Request('https://diam.test/api/lifecycle?mission_id=m1',{method,headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 try {
   allow=false;assert.equal((await call('GET')).status,403);assert.equal(rows.length,0);
   allow=true;const first=await (await call('GET')).json();assert.equal(first.evidence,null);
   const input={mission_id:'m1',base_evidence_id:null,dossier:blankLifecycle('m1')};
   const savedResponse=await call('POST',input);assert.equal(savedResponse.status,201);const saved=await savedResponse.json();
   assert.equal(rows.length,1);assert.equal(events.length,1);assert.equal(rows[0].question_id,'q1');assert.equal(rows[0].tenant_id,'tenant');
   const reopened=await (await call('GET')).json();assert.equal(reopened.evidence.id,saved.evidence.id);assert.match(reopened.integrity,/vérifié/);
   input.base_evidence_id=saved.evidence.id;
   const retry=await (await call('POST',input)).json();assert.equal(retry.unchanged,true);assert.equal(rows.length,1);
   input.dossier.scope='Nouveau périmètre';assert.equal((await call('POST',input)).status,201);assert.equal(rows.length,2);
   assert.equal((await call('POST',input)).status,200);assert.equal(rows.length,2);
   input.dossier.scope='Modification concurrente';assert.equal((await call('POST',input)).status,409);assert.equal(rows.length,2);
   assert.equal(events.length,2);assert.equal(events[1].details.previous_evidence_id,saved.evidence.id);
 } finally {globalThis.fetch=originalFetch;}
});

test('PA evidence gate blocks unsupported compliance and unjustified exclusion',()=>{
 const rows=[{reference:'DGFiP-1.1',reponse_statut:'COMPLIANT',analyse_auditeur:'Analyse',evidence_ids:[]},{reference:'DGFiP-A9',reponse_statut:'NOT_APPLICABLE',analyse_auditeur:''}];
 assert.ok(applyEvidenceGates(rows,[proof]).every(r=>r.reponse_statut==='NOT_STARTED'));
 rows[0].evidence_ids=['p1'];assert.equal(applyEvidenceGates(rows,[proof])[0].reponse_statut,'COMPLIANT');
});

test('report readiness gates never mutate the auditor recorded statuses',()=>{const chain=[{reference:'§1',reponse_statut:'COMPLIANT',analyse_auditeur:'',evidence_ids:[]}],before=structuredClone(chain);const readiness=applyEvidenceGates(chain,[]);assert.equal(readiness[0].reponse_statut,'NOT_STARTED');assert.deepEqual(chain,before);});

test('audit period validates real dates and roundtrips PostgreSQL exclusive end dates',async()=>{
 const {auditPeriod,periodDates,periodLabel}=await import('../public/audit-period.mjs');
 assert.equal(auditPeriod('2026-09-01','2026-09-30'),'[2026-09-01,2026-09-30]');
 assert.deepEqual(periodDates('[2026-09-01,2026-10-01)'),{start:'2026-09-01',end:'2026-09-30'});
 assert.equal(periodLabel('[2026-09-01,2026-10-01)'),'2026-09-01 au 2026-09-30');
 for(const dates of [['2026-02-30','2026-03-01'],['2026-10-03','2026-09-30'],['2026-09-01','']])assert.throws(()=>auditPeriod(...dates),/invalide/);
 assert.equal(auditPeriod('',''),null);
});
test('new matrices never presume a platform implements a status',()=>{assert.ok(blankLifecycle('m1').statuses.every(s=>s.implemented==='UNKNOWN'));});

test('API Cyber snapshots are append-only, mission scoped, retry safe and detect stale edits',async()=>{
 const originalFetch=globalThis.fetch, rows=[], events=[], objects=new Map();let allow=true;
 globalThis.fetch=async(url,options={})=>{
   const u=new URL(url), name=u.pathname.split('/').at(-1), body=options.body && typeof options.body==='string'?JSON.parse(options.body):null;
   if(u.pathname.includes('/storage/')) {
     const key=u.pathname.split('/diam-evidence/')[1];
     if(options.method==='POST'){objects.set(key,options.body);return new Response('{}');}
     return new Response(objects.get(key));
   }
   let data=[];
   if(name==='diam_tenants') data=[{id:'tenant'}];
   if(name==='diam_users') data=[{id:'auditor',role:'AUDITOR',status:'ACTIVE'}];
   if(name==='diam_mission_auditors') data=allow?[{id:'assignment'}]:[];
   if(name==='diam_missions') data=[{id:'m1'}];
   if(name==='diam_questions') data=[{id:'q1',reference:'DGFiP-7.3',mission_id:'m1'}];
   if(name==='diam_evidences') {
     if(options.method==='POST'){const e={...body,id:`e${rows.length}`,uploaded_at:new Date().toISOString()};rows.unshift(e);data=[e];}
     else if(options.method==='PATCH'){Object.assign(rows[0],body);data=[rows[0]];}
     else data=rows;
   }
   if(name==='diam_audit_events'&&options.method==='POST'){events.push(body);data=[{id:'event',...body}];}
   if(name==='diam_archive_events') data=[{id:'archive',...body}];
   return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
 };
 const env={DIAM_ADMIN_EMAIL:'owner@example.invalid',DIAM_ADMIN_PASSWORD:'fixture-password',DIAM_SESSION_SECRET:'fixture-secret',SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',SAE_ENABLED:'false'};
 const payload=Buffer.from(JSON.stringify({email:'auditor@example.invalid',exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
 const cookie=`diam_session=${payload}.${createHmac('sha256',env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
 const call=(method,body)=>worker.fetch(new Request('https://diam.test/api/cyber?mission_id=m1',{method,headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 try {
   allow=false;assert.equal((await call('GET')).status,403);assert.equal(rows.length,0);
   allow=true;const first=await (await call('GET')).json();assert.equal(first.evidence,null);
   const input={mission_id:'m1',base_evidence_id:null,dossier:blankCyber('m1')};
   const savedResponse=await call('POST',input);assert.equal(savedResponse.status,201);const saved=await savedResponse.json();
   assert.equal(rows.length,1);assert.equal(events.length,1);assert.equal(rows[0].question_id,'q1');assert.equal(rows[0].tenant_id,'tenant');
   const reopened=await (await call('GET')).json();assert.equal(reopened.evidence.id,saved.evidence.id);assert.match(reopened.integrity,/vérifié/);
   input.base_evidence_id=saved.evidence.id;
   const retry=await (await call('POST',input)).json();assert.equal(retry.unchanged,true);assert.equal(rows.length,1);
   input.dossier.tests[0].scope='Nouveau périmètre';assert.equal((await call('POST',input)).status,201);assert.equal(rows.length,2);
   assert.equal((await call('POST',input)).status,200);assert.equal(rows.length,2);
   input.dossier.tests[0].scope='Modification concurrente';assert.equal((await call('POST',input)).status,409);assert.equal(rows.length,2);
   assert.equal(events.length,2);assert.equal(events[1].details.previous_evidence_id,saved.evidence.id);
 } finally {globalThis.fetch=originalFetch;}
});

test('the new PA model links each chapter and annex and preserves previous report templates', () => {
  const data = {
    preparation: { letter: { lead_auditor: 'Auditeur de recette' } },
    chain: [{ reference: 'DGFiP-1.1', constat: 'CST-TEST', constat_id: 'f1', statut_constat: 'CLOSED', reponse_statut: 'COMPLIANT' }],
    client_replies: [{ finding_id: 'f1', message: 'Reply', message_language: 'en', translation_validated: false }],
    finding_reviews: [{ actor: 'Auditeur', details: {
      reference: 'DGFiP-1.1', observation: 'Contre-test documenté', outcome: 'CORRECTED',
      baseline: { number: 'CST-TEST', summary: 'Constat initial', evidence: [{ number: 'EVD-INIT', original_name: 'initial.pdf' }] },
      evidence: [{ number: 'EVD-REVUE', original_name: 'revue.pdf' }]
    } }]
  };
  const html = structuredReportHtml(data);
  const anchors = [...html.matchAll(/href="#(pa-[^"]+)"/g)].map(match => match[1]);
  assert.equal(anchors.length, 14);
  for (const anchor of anchors) assert.ok(html.includes(`id="${anchor}"`), anchor);
  const annex = html.split('id="pa-annex-5"')[1];
  for (const value of ['CST-TEST', 'Reply', 'À valider', 'Constat initial', 'Contre-test documenté', 'EVD-INIT', 'EVD-REVUE']) {
    assert.ok(annex.includes(value), value);
  }
  assert.match(html, /Auditeur de recette/);
  assert.doesNotMatch(structuredReportHtml({ ...data, template: { id: 'D2F-PA-STRUCTURED', version: '1.1.0' } }), /id="pa-annex-5"/);
});

test('the PA report distinguishes documented work from a missing assessment without changing the opinion', () => {
  const cyber = blankCyber('m1');
  cyber.tests[0].observed = 'Revue documentaire terminée';
  const dossier = blankLifecycle('m1');
  dossier.tests[0].initial_state = 'Préparation du scénario';
  const data = {
    result: { opinion: 'AUDIT INCOMPLET' },
    chain: [
      { reference: 'DGFiP-1.1', reponse_statut: 'NOT_STARTED', analyse_auditeur: 'Analyse saisie' },
      { reference: 'DGFiP-1.2', reponse_statut: 'NOT_STARTED', report_limitation: 'Contre-test requis' },
      { reference: 'DGFiP-1.3', reponse_statut: 'NOT_STARTED' },
      { reference: 'DGFiP-2.1', reponse_statut: 'PARTIALLY_COMPLIANT' }
    ],
    lifecycle: { dossier, assessment: assessLifecycle(dossier) },
    cyber: { assessment: assessCyber(cyber) }
  };
  const html = structuredReportHtml(data);
  for (const result of ['Analyse documentée — décision à prendre', 'À compléter — éléments justificatifs requis',
    'Non évalué', 'Partiellement conforme', 'Analyse documentée — preuve source à joindre',
    '1/17 domaines avec observations documentées', 'La démonstration opérationnelle reste à établir', 'AUDIT INCOMPLET']) {
    assert.ok(html.includes(result), result);
  }
  const historical = structuredReportHtml({ ...data, template: { id: 'D2F-PA-STRUCTURED', version: '1.2.0' } });
  assert.match(historical, /Annexe E/);
  assert.doesNotMatch(historical, /Analyse documentée —/);
});

test('audit type correction updates only the intended mission, preserves audit work, and records the prior lifecycle', async () => {
  const previousFetch = globalThis.fetch;
  const id = '00000000-0000-4000-8000-000000000002';
  const tenant = '00000000-0000-4000-8000-000000000003';
  const events = [];
  const mission = {id, status:'IN_PROGRESS', audit_type:'SURVEILLANCE', title:'Mission de recette',
    audit_period:'[2026-01-01,2026-02-01)', parent_mission_id:'parent', initial_mission_id:'initial',
    surveillance_year:1, label_valid_from:'2025-01-01', label_valid_until:'2028-01-01',
    whats_new_required:true, lifecycle_notes:'Ancienne note', updated_at:'2026-01-01T00:00:00Z'};
  let writes = 0;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const table = url.pathname.split('/').at(-1);
    let rows = [];
    if (table === 'diam_tenants') rows = [{id:tenant}];
    if (table === 'diam_users') rows = [{id:'auditor',role:'AUDITOR',status:'ACTIVE'}];
    if (table === 'diam_missions') {
      assert.equal(url.searchParams.get('tenant_id'),`eq.${tenant}`);
      assert.equal(url.searchParams.get('id'),`eq.${id}`);
      if (options.method === 'PATCH') {
        assert.equal(url.searchParams.get('audit_type'),'eq.SURVEILLANCE');
        assert.equal(url.searchParams.get('updated_at'),'eq.2026-01-01T00:00:00Z');
        Object.assign(mission,JSON.parse(options.body));
        writes++;
      }
      rows = [mission];
    }
    if (table === 'diam_audit_events' && options.method === 'POST') rows = [events[events.push(JSON.parse(options.body))-1]];
    return Response.json(rows);
  };
  const env={DIAM_ADMIN_EMAIL:'owner@example.invalid',DIAM_ADMIN_PASSWORD:'fixture-password',DIAM_SESSION_SECRET:'fixture-secret',SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'};
  const call=email=>{
    const payload=Buffer.from(JSON.stringify({email,exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
    const cookie=`diam_session=${payload}.${createHmac('sha256',env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
    return worker.fetch(new Request(`https://diam.test/api/missions/${id}/initial-audit`,{method:'POST',headers:{cookie}}),env);
  };
  try {
    assert.equal((await call('auditor@example.invalid')).status,403);
    assert.equal(writes,0);
    const response=await call('owner@example.invalid');
    assert.equal(response.status,200);
    assert.equal((await response.json()).lifecycle.audit_type,'INITIAL');
    assert.equal(mission.parent_mission_id,null);
    assert.equal(mission.label_valid_from,null);
    assert.equal(mission.whats_new_required,false);
    assert.equal(mission.title,'Mission de recette');
    assert.equal(mission.audit_period,'[2026-01-01,2026-02-01)');
    assert.equal(events[0].details.previous.audit_type,'SURVEILLANCE');
    assert.equal(events[0].details.requested.audit_type,'INITIAL');
    const repeated=await call('owner@example.invalid');
    assert.equal((await repeated.json()).unchanged,true);
    assert.equal(writes,1);
    assert.equal(events.length,1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('the PA report snapshots official editions separately from the version confirmed for the mission', () => {
  const dossier = blankLifecycle('mission-fixture');
  const snapshot = {checkedOn:'Date de consultation',editions:[{
    reference:'XP Z12-012',edition:'Édition publiée de recette',subject:'Formats et statuts',source:'https://example.invalid/afnor'
  }]};
  const payload = {official_reference_editions:snapshot,lifecycle:{dossier,assessment:assessLifecycle(dossier)}};
  const first = structuredReportHtml(payload);
  assert.match(first,/Édition publiée de recette/);
  assert.match(first,/Application par la plateforme à confirmer/);
  const confirmed = structuredReportHtml({...payload,lifecycle:{...payload.lifecycle,dossier:{...dossier,reference_version:'Édition confirmée par les pièces'}}});
  assert.match(confirmed,/Édition publiée de recette/);
  assert.match(confirmed,/Édition confirmée par les pièces/);
  assert.equal(dossier.reference_version,'');
});

test('the compact PA report keeps full analysis, recommendations and all findings in the annexes', () => {
  const chain=Array.from({length:9},(_,index)=>({
    reference:`DGFiP-1.${index+1}`,constat:`CST-${index+1}`,constat_id:`finding-${index+1}`,statut_constat:'OPEN',
    qualification_retenue:'CRITICAL',reponse_statut:'NOT_STARTED',analyse_auditeur:`Analyse complète ${index+1}`,
    synthese_constat:`Constat détaillé ${index+1}`,recommandation:`Vérification complète ${index+1}`
  }));
  const html=structuredReportHtml({chain});
  const annexes=html.split('id="pa-annex-1"')[1];
  assert.doesNotMatch(html.split('id="pa-annex-1"')[0],/CST-9/);
  assert.match(annexes,/Analyse complète 9/);
  assert.match(annexes,/CST-9/);
  assert.match(annexes,/Vérification complète 9/);
});

test('the PA lifecycle summary groups pending work and keeps the official editions distinct', () => {
  const dossier = blankLifecycle('m1');
  for(const scenario of dossier.tests) scenario.initial_state = 'Scénario documenté';
  for(const status of dossier.statuses.filter(s=>[200,202,203].includes(s.code))) status.implemented='YES';
  const data = {lifecycle:{dossier,assessment:assessLifecycle(dossier)},
    official_reference_editions:{checkedOn:'9 décembre 2026',editions:[]}};
  const pages=structuredReportHtml(data);
  const summary=pages.split('id="pa-chapter-1"')[1].split('id="pa-chapter-2"')[0];
  const chapter=pages.split('id="pa-chapter-5"')[1].split('id="pa-chapter-6"')[0];
  assert.match(summary,/53 scénarios sont documentés/);
  assert.match(summary,/La démonstration opérationnelle reste à établir/);
  assert.doesNotMatch(summary,/0\/53|À renseigner : version du référentiel|Périmètre du statut/);
  assert.match(chapter,/11 des 14 statuts/);
  assert.match(chapter,/Rapprocher la version mise en œuvre/);
  assert.match(chapter,/Consigner la revue datée/);
  assert.doesNotMatch(chapter,/À renseigner : version du référentiel|Périmètre du statut 20/);
});

test('the PA working report preserves its opinion and keeps generation diagnostics in the technical dossier', () => {
  const payload = {
    template: {id:'D2F-PA-STRUCTURED',version:'1.6.0'},
    mission:{audit_type:'INITIAL'},
    preparation:{letter:{lead_auditor:'Patrice Example'},default_auditor:'Eric Example'},
    report:{report_number:'RAP-FIXTURE',generated_at:'2026-12-09T08:30:00Z',generated_by:'internal-account'},
    release:{version:'1.17.6',buildCommit:'internal-build'},
    result:{opinion:'AUDIT INCOMPLET',reason:'Diagnostic interne de préparation'},
    evidences:[{id:'e1',number:'EVD-FIXTURE',original_name:'controle.pdf',uploaded_by:'internal-account',archive_status:'FAILED'}]
  };
  const report = structuredReportHtml(payload);
  for (const value of [/Audit initial/, /Patrice Example/, /Eric Example/, /9 décembre 2026/, /AUDIT INCOMPLET/, /VALIDATION ET SIGNATURE REQUISES/, /EVD-FIXTURE/]) {
    assert.match(report,value);
  }
  assert.doesNotMatch(report,/internal-account|internal-build|Diagnostic interne de préparation|FAILED/);
  assert.match(structuredReportHtml(payload,'technical'),/Diagnostic interne de préparation/);
  const prior = structuredReportHtml({...payload,template:{...payload.template,version:'1.5.0'}});
  assert.match(prior,/internal-account/);
});

test('report history returns scoped metadata and allows reading a prior snapshot', async () => {
  const previousFetch = globalThis.fetch;
  const oldId = '00000000-0000-4000-8000-000000000001';
  const newId = '00000000-0000-4000-8000-000000000002';
  const reports = [
    {id:newId,report_number:'RAP-NEW',generated_at:'2026-12-09',generated_by:'internal',payload:{result:{opinion:'NEW'}}},
    {id:oldId,report_number:'RAP-OLD',generated_at:'2026-12-08',generated_by:'internal',payload:{result:{opinion:'OLD'}}}
  ];
  let assigned = true;
  globalThis.fetch = async url => {
    const {pathname,searchParams:q} = new URL(url);
    const table = pathname.split('/').at(-1);
    let rows = [];
    if (table === 'diam_tenants') rows = [{id:'tenant'}];
    if (table === 'diam_missions') rows = [{id:'m1'}];
    if (table === 'diam_users') rows = [{id:'auditor',role:'AUDITOR',status:'ACTIVE'}];
    if (table === 'diam_mission_auditors' && assigned) rows = [{id:'assignment'}];
    if (table === 'diam_reports') {
      assert.equal(q.get('tenant_id'),'eq.tenant');
      assert.equal(q.get('mission_id'),'eq.m1');
      rows = reports.filter(row => !q.has('id') || q.get('id') === `eq.${row.id}`).slice(0,Number(q.get('limit')));
      if (q.has('select')) {
        assert.equal(q.get('select'),'id,report_number,generated_at');
        rows = rows.map(({id,report_number,generated_at}) => ({id,report_number,generated_at}));
      }
    }
    return new Response(JSON.stringify(rows));
  };
  const env = {DIAM_ADMIN_EMAIL:'owner@example.invalid',DIAM_ADMIN_PASSWORD:'fixture-password',DIAM_SESSION_SECRET:'fixture-secret',SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'};
  const payload = Buffer.from(JSON.stringify({email:'auditor@example.invalid',exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
  const cookie = `diam_session=${payload}.${createHmac('sha256',env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
  const read = filter => worker.fetch(new Request(`https://diam.test/api/reports?mission_id=m1${filter}`,{headers:{cookie}}),env);
  try {
    const list = await read('&versions=1');
    assert.equal(list.status,200);
    const versions = await list.json();
    assert.deepEqual(versions.map(v=>v.report_number),['RAP-NEW','RAP-OLD']);
    assert.deepEqual(Object.keys(versions[0]).sort(),['generated_at','id','report_number']);
    assert.equal((await (await read('')).json()).report.id,newId);
    assert.equal((await (await read(`&report_id=${oldId}`)).json()).result.opinion,'OLD');
    assert.equal((await read('&report_id=bad-filter')).status,400);
    assigned = false;
    assert.equal((await read('&versions=1')).status,403);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
