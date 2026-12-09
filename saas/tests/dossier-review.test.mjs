import test from 'node:test';import assert from 'node:assert/strict';
import {reviewTargets,validateReview,selectReviewDocuments,fingerprintReview,launchReview,openAIRequest,loadAuditorDecisions,reviewPrompt} from '../worker/dossier-review.mjs';
import {dossierJobs} from '../worker/dossier-jobs.mjs';
import {sha256} from '../worker/lifecycle-store.mjs';
import worker from '../worker/index.mjs';
const tenant='00000000-0000-4000-a000-000000000001',mid='00000000-0000-4000-a000-000000000002';
const questions=[{id:'q',reference:'DGFiP-3.9',title:'Cycles de vie',requirement:'Critère exact',source:'Source contrôlée'}];
const targets=reviewTargets('CORE',questions);
const bytes=new TextEncoder().encode('fixture only');
const docs=[{id:'d1',role:'CLIENT',original_name:'client.pdf',tenant_id:tenant,mission_id:mid,sha256:await sha256(bytes),storage_path:`${tenant}/client.pdf`,file_size:bytes.byteLength},{id:'d2',role:'REFERENCE',original_name:'reference.pdf',tenant_id:tenant,document_scope:'GLOBAL',sha256:await sha256(bytes),storage_path:`${tenant}/reference.pdf`,file_size:bytes.byteLength}];
const raw=()=>({summary:'Synthèse de test',limitations:[],items:[{id:'DGFiP-3.9',status:'DOCUMENTED',finding:'Déclaration',sources:[{document_id:'d1',page:2,section:'§ 1',excerpt:'Texte'}],criteria:[{document_id:'d2',page:3,section:'§ 2',excerpt:'Critère'}],test:'Rejouer le message',evidence_request:'Journal daté',interlocutor:'Responsable technique'}],additional_requirements:[]});
test('catalogues preserve exact terminology and scope',()=>{assert.equal(targets[0].title,questions[0].title);assert.equal(reviewTargets('LIFECYCLE',questions).length,53);assert.equal(reviewTargets('CYBER',questions).length,17);assert.throws(()=>reviewTargets('CYBER',[]));assert.throws(()=>reviewTargets('unknown',questions));});
test('coverage rejects omitted, duplicate and invented control IDs',()=>{for(const mutate of [r=>r.items=[],r=>r.items.push(r.items[0]),r=>r.items[0].id='invented']){const r=raw();mutate(r);assert.throws(()=>validateReview(r,targets,docs));}});
test('client sources and criteria cannot escape selected role or document set',()=>{for(const mutate of [r=>r.items[0].sources[0].document_id='foreign',r=>r.items[0].sources[0].document_id='d2',r=>r.items[0].criteria[0].document_id='d1',r=>r.items[0].sources[0].page=-1]){const r=raw();mutate(r);assert.throws(()=>validateReview(r,targets,docs));}});
test('unsupported conclusion is downgraded, not a conformity decision',()=>{const r=raw();r.items[0].sources=[];assert.equal(validateReview(r,targets,docs).items[0].status,'CLARIFY');r.items[0].status='COMPLIANT';assert.throws(()=>validateReview(r,targets,docs));});
test('source identity and selected target terminology override model fields',()=>{const r=raw();r.items[0].title='renamed';const out=validateReview(r,targets,docs);assert.equal(out.items[0].title,'Cycles de vie');assert.equal(out.items[0].question_id,'q');});
test('document selection rejects tenant/mission leaks, absent criteria, duplicates and oversized batches',()=>{const selection=docs.map(({id,role})=>({id,role}));assert.equal(selectReviewDocuments(docs,selection,tenant,mid).length,2);for(const all of [[{...docs[0],tenant_id:'other'},docs[1]],[{...docs[0],mission_id:'other'},docs[1]],[{...docs[0],storage_path:'other/file'},docs[1]],[{...docs[0],file_size:46*1024*1024},docs[1]]])assert.throws(()=>selectReviewDocuments(all,selection,tenant,mid));assert.throws(()=>selectReviewDocuments(docs,[selection[0],selection[0]],tenant,mid));assert.throws(()=>selectReviewDocuments(docs,selection.map(x=>({...x,role:'CLIENT'})),tenant,mid));});
test('fingerprint changes when period, source content or criteria role changes',async()=>{const args=[{id:mid,audit_period:'[2026-09-01,2026-10-01)'},'CORE',targets,docs,'gpt-5'];const first=await fingerprintReview(...args);assert.equal(first,await fingerprintReview(...args));assert.notEqual(first,await fingerprintReview({...args[0],audit_period:'[2026-10-01,2026-11-01)'},...args.slice(1)));assert.notEqual(first,await fingerprintReview(args[0],args[1],targets,[{...docs[0],sha256:'a'.repeat(64)},docs[1]],'gpt-5'));});
test('missing API configuration is an error, never a successful fake analysis',async()=>{await assert.rejects(()=>openAIRequest({},'responses'),/clé API absente/);});
test('source tampering is rejected before upload',async()=>{let called=false;const old=globalThis.fetch;globalThis.fetch=async()=>{called=true;};try{await assert.rejects(()=>launchReview({OPENAI_API_KEY:'fixture'},{downloadFromBucket:async()=>new Uint8Array([0])},{},targets,docs),/Intégrité/);assert.equal(called,false);}finally{globalThis.fetch=old;}});
test('public preparation and document endpoints require authentication',async()=>{for(const path of ['/api/dossier-reviews',`/api/documents/${mid}/content?mission_id=${mid}`,`/api/evidences/${mid}/content?mission_id=${mid}`]){const r=await worker.fetch(new Request('https://diam.test'+path),{});assert.ok([401,503].includes(r.status));}});
function harness(referenceStatus='VALIDATED'){const events=[];let access=true,launches=0;const db={select:async(table,q)=>table==='diam_questions'?questions:table==='diam_documents'?docs:['diam_answers','diam_findings'].includes(table)?[]:q.includes('object_type=eq.REFERENCE_LIBRARY')?[{object_id:'d2',details:{status:referenceStatus,sha256:docs[1].sha256,title:'Référentiel de test',edition:'Édition de test',origin:'Source de test',scope:'Test',program:'PA_DGFIP'}}]:events.filter(e=>!q.includes('object_id=eq.')||q.includes(`object_id=eq.${e.object_id}`)).slice().reverse(),downloadFromBucket:async()=>bytes,insert:async(table,row)=>{assert.equal(table,'diam_audit_events');if(events.some(e=>e.id===row.id&&row.id))throw new Error('duplicate');const e={id:`e${events.length}`,created_at:new Date().toISOString(),...row};events.push(e);return e;}};
 const env={OPENAI_API_KEY:'fixture'};
 const call=async(method,path,body)=>{const url=new URL('https://diam.test'+path);return dossierJobs({request:new Request(url,{method,...(body?{body:JSON.stringify(body)}:{})}),url,path:url.pathname,db,env,tenant:{id:tenant},currentUser:{},who:'fixture-auditor',ensureMissionAccess:async()=>{if(!access)throw new Error('Denied');return {id:mid};},json:(v,status=200)=>new Response(JSON.stringify(v),{status})});};
 const provider=async(url,options)=>{if(url.includes('/files'))return new Response(JSON.stringify({id:'file-fixture'}));if(options?.method==='POST'){launches++;return new Response(JSON.stringify({id:'response-fixture'}));}return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(raw())}]}]}));};
 return {events,call,provider,setAccess:v=>access=v,get launches(){return launches;}};
}
test('whole-dossier jobs are durable, idempotent, scoped and do not mutate audit answers/findings',async()=>{const h=harness(),old=globalThis.fetch;globalThis.fetch=h.provider;try{const body={mission_id:mid,phase:'CORE',documents:docs.map(({id,role})=>({id,role}))};const a=await(await h.call('POST','/api/dossier-reviews',body)).json();assert.equal(a.status,'STARTED');assert.equal(a.response_id,undefined);const retry=await(await h.call('POST','/api/dossier-reviews',body)).json();assert.equal(retry.id,a.id);assert.equal(h.launches,1);const path=`/api/dossier-reviews/${a.id}?mission_id=${mid}`;const b=await(await h.call('GET',path)).json();assert.equal(b.status,'COMPLETED');assert.equal(b.result.items.length,1);assert.match(b.result_sha256,/^[a-f0-9]{64}$/);await h.call('GET',path);assert.equal(h.events.length,3);h.setAccess(false);await assert.rejects(()=>h.call('GET',path),/Denied/);}finally{globalThis.fetch=old;}});
test('quota failure is durably recorded and explicit retry uses a new job',async()=>{const h=harness(),old=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'insufficient_quota'}}),{status:429});try{const body={mission_id:mid,phase:'CORE',documents:docs.map(({id,role})=>({id,role}))};assert.equal((await h.call('POST','/api/dossier-reviews',body)).status,502);assert.match(h.events.at(-1).details.error,/crédits API insuffisants/);const failed=h.events.at(-1);globalThis.fetch=h.provider;const retry=await(await h.call('POST','/api/dossier-reviews',{...body,retry_of:failed.object_id})).json();assert.notEqual(retry.id,failed.object_id);assert.equal(retry.status,'STARTED');}finally{globalThis.fetch=old;}});

import {nextAuditControl} from '../public/audit-guide.mjs';
import {validateReference,referenceLibrary} from '../worker/reference-library.mjs';
test('the task queue includes unresolved findings, evidence gates and unanswered requirements', () => {
 const list = [
  {reference: 'ISO-1', reponse_statut: 'COMPLIANT'},
  {reference: 'PA-1', reponse_statut: 'COMPLIANT', report_limitation: 'Pièce manquante'},
  {reference: 'SC-1', reponse_statut: 'NON_COMPLIANT', constat: 'CST', statut_constat: 'IN_REVIEW'},
  {reference: 'CUSTOM-1', reponse_statut: 'NOT_STARTED', documentary_preparation: 'COMPLETED'}
 ];
 assert.equal(nextAuditControl(list), 1);
 assert.equal(nextAuditControl(list, 1), 2);
 assert.equal(nextAuditControl(list, 2), 3);
 assert.equal(nextAuditControl(list, 3), 1);
 assert.equal(nextAuditControl(list.slice(0, 1)), -1);
});
test('reference catalogue requires an explicit edition, scope and review state',()=>{const r={document_id:mid,program:'CUSTOM_CDC',title:'ISO — source de test',edition:'Édition de test',origin:'Émetteur de test',scope:'Périmètre de test',status:'DRAFT'};assert.equal(validateReference(r).status,'DRAFT');for(const change of [{edition:''},{scope:''},{status:'AUTO_APPROVED'},{program:'unknown'},{document_id:'x&tenant_id=other'}])assert.throws(()=>validateReference({...r,...change}));});
test('reference administration cannot be written by an ordinary assigned auditor',async()=>{let dbCalled=false;await assert.rejects(()=>referenceLibrary({request:new Request('https://diam.test/api/reference-library',{method:'POST',body:'{}'}),path:'/api/reference-library',db:{select:()=>{dbCalled=true;}},tenant:{id:tenant},currentUser:{},who:'fixture',requireAdminUser:()=>{throw new Error('Admin required');},json:()=>{}}),/Admin required/);assert.equal(dbCalled,false);});
test('public deployment cannot disable authentication via a development flag',async()=>{const res=await worker.fetch(new Request('https://diam.test/api/missions'),{DIAM_AUTH_DISABLED:'true'});assert.ok([401,503].includes(res.status));assert.equal(res.headers.get('x-frame-options'),'DENY');assert.equal(res.headers.get('x-content-type-options'),'nosniff');assert.match(res.headers.get('strict-transport-security'),/max-age=/);assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);});
test('security headers also protect the HTML application',async()=>{const res=await worker.fetch(new Request('https://diam.test/'),{ASSETS:{fetch:async()=>new Response('<!doctype html><title>Fixture</title>',{headers:{'content-type':'text/html'}})}});assert.equal(res.status,200);assert.equal(res.headers.get('referrer-policy'),'no-referrer');assert.match(res.headers.get('content-security-policy'),/script-src 'self'/);});

import {createHmac} from 'node:crypto';
test('single-document API rejects cross-mission and replaced files; absent key never marks analyzed',async()=>{
 const old=globalThis.fetch,doc={...docs[0],id:'00000000-0000-4000-a000-000000000003'},patches=[];let foreign=true;
 globalThis.fetch=async(url,opts={})=>{const u=new URL(url);if(u.pathname.includes('/storage/'))return new Response(bytes);const table=u.pathname.split('/').at(-1);let data=[];
 if(table==='diam_tenants')data=[{id:tenant}];if(table==='diam_users')data=[{id:'user',role:'AUDITOR',status:'ACTIVE'}];if(table==='diam_mission_auditors')data=[{id:'assignment'}];if(table==='diam_missions')data=[{id:mid}];if(table==='diam_questions')data=questions;
 if(table==='diam_documents'){data=[{...doc,mission_id:foreign?'different-mission':mid}];if(opts.method==='PATCH')patches.push(JSON.parse(opts.body));}return new Response(JSON.stringify(data));};
 const env={DIAM_ADMIN_EMAIL:'owner@example.invalid',DIAM_ADMIN_PASSWORD:'fixture-password',DIAM_SESSION_SECRET:'fixture-secret',SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'};
 const payload=Buffer.from(JSON.stringify({email:'auditor@example.invalid',exp:Math.floor(Date.now()/1000)+300})).toString('base64url');const cookie=`diam_session=${payload}.${createHmac('sha256',env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
 const call=file=>{const form=new FormData();form.set('mission_id',mid);if(file)form.set('file',file);return worker.fetch(new Request(`https://diam.test/api/documents/${doc.id}/analyze`,{method:'POST',headers:{cookie},body:form}),env);};
 try{assert.equal((await call()).status,403);foreign=false;assert.equal((await call(new File(['replaced'],'client.pdf'))).status,400);assert.equal((await call()).status,503);assert.deepEqual(patches,[{analysis_status:'FAILED'}]);}finally{globalThis.fetch=old;}
});

test('unvalidated and retired reference documents block AI launch without changing history',async()=>{for(const status of ['DRAFT','RETIRED']){const h=harness(status);const r=await h.call('POST','/api/dossier-reviews',{mission_id:mid,phase:'CORE',documents:docs.map(({id,role})=>({id,role}))});assert.equal(r.status,409);assert.equal(h.events.length,0);assert.equal(h.launches,0);}});
test('simultaneous launch clicks produce one provider request',async()=>{const h=harness(),old=globalThis.fetch;globalThis.fetch=h.provider;try{const body={mission_id:mid,phase:'CORE',documents:docs.map(({id,role})=>({id,role}))};const responses=await Promise.all([h.call('POST','/api/dossier-reviews',body),h.call('POST','/api/dossier-reviews',body)]);assert.ok(responses.every(r=>r.ok));assert.equal(h.launches,1);}finally{globalThis.fetch=old;}});

test('control proof reuse keeps one stored original, scopes access and preserves the coverage decision', async () => {
  const evidenceId = '00000000-0000-4000-a000-000000000008';
  const questionId = '00000000-0000-4000-a000-000000000009';
  const originalQuestionId = '00000000-0000-4000-a000-000000000010';
  const proof = {
    id: evidenceId, question_id: originalQuestionId, tenant_id: tenant, mission_id: mid,
    sha256: await sha256(bytes), storage_path: `${tenant}/${mid}/fixture.txt`, original_name: 'fixture.txt'
  };
  const env = {
    DIAM_ADMIN_EMAIL: 'owner@example.invalid', DIAM_ADMIN_PASSWORD: 'fixture',
    DIAM_SESSION_SECRET: 'fixture-secret', SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture'
  };
  const payload = Buffer.from(JSON.stringify({email: 'auditor@example.invalid', exp: Math.floor(Date.now() / 1000) + 300})).toString('base64url');
  const cookie = `diam_session=${payload}.${createHmac('sha256', env.DIAM_SESSION_SECRET).update(payload).digest('hex')}`;
  const oldFetch = globalThis.fetch;
  const writes = [];
  let assignment = true, verified = true, linked = null, event = null, failEvent = true, storageReads = 0;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.includes('/storage/')) {
      assert.notEqual(options.method, 'POST');
      storageReads++;
      return new Response(verified ? bytes : 'changed');
    }
    const table = url.pathname.split('/').at(-1);
    const query = url.searchParams;
    if (table === "diam_tenants") return Response.json([{id: tenant}]);
    if (options.method === 'POST') {
      const row = JSON.parse(options.body);
      if (table === 'diam_audit_events') {
        if (failEvent) {
          failEvent = false;
          return new Response('Journal indisponible', {status: 500});
        }
        if (event) return Response.json([]);
        event = row;
      }
      if (table === 'diam_rubric_evidence_coverage') linked = {...row, id: 'coverage-id'};
      writes.push({table, row});
      return Response.json([table === 'diam_rubric_evidence_coverage' ? linked : row]);
    }
    if (table === 'diam_mission_auditors') return Response.json(assignment ? [{id: 'assigned'}] : []);
    if (table === 'diam_evidences') {
      assert.equal(query.get('tenant_id'), `eq.${tenant}`);
      assert.equal(query.get('mission_id'), `eq.${mid}`);
      const id = query.get('id');
      if (id && id !== `eq.${evidenceId}`) return Response.json([]);
    }
    return Response.json({
      diam_tenants: [{id: tenant}],
      diam_users: [{id: 'user', role: 'AUDITOR', status: 'ACTIVE'}],
      diam_missions: [{id: mid}],
      diam_questions: [questionId, originalQuestionId]
        .filter(id => !query.has('id') || query.get('id') === `eq.${id}`)
        .map((id, i) => ({id, mission_id: mid, reference: `§${i + 1}`})),
      diam_evidences: [proof],
      diam_rubric_obligations: [{id: 'obligation', rubric_id: 'rubric'}],
      diam_rubric_evidence_coverage: linked ? [linked] : []
    }[table] || []);
  };
  const request = (path, options) => worker.fetch(new Request('https://diam.test' + path, {headers: {cookie}, ...options}), env);
  const content = `/api/evidences/${evidenceId}/content?mission_id=${mid}`;
  const attach = () => {
    const form = new FormData();
    form.set('file', new File([bytes], 'fixture.txt'));
    form.set('mission_id', mid);
    form.set('question_id', questionId);
    return request('/api/evidences', {method: 'POST', body: form});
  };
  const reuse = (id = evidenceId) => worker.fetch(new Request(`https://diam.test/api/evidences/${id}/controls`, {
    method: 'POST',
    headers: {cookie, 'content-type': 'application/json'},
    body: JSON.stringify({question_id: questionId})
  }), env);
  try {
    const foreign = await reuse('00000000-0000-4000-a000-000000000099');
    assert.equal(foreign.status, 404);
    assert.equal(writes.length, 0);
    const failed = await reuse();
    assert.equal(failed.status, 500);
    assert.match((await failed.json()).error, /Journal indisponible/);
    const retried = await reuse();
    assert.equal(retried.status, 200, await retried.clone().text());
    assert.deepEqual(await retried.json(), {evidence_id: evidenceId, question_id: questionId, attached: false});
    assert.equal((await reuse()).status, 200);
    const duplicateUpload = await attach();
    assert.equal(duplicateUpload.status, 200);
    assert.equal((await duplicateUpload.json()).id, evidenceId);
    assert.deepEqual(writes.map(x => x.table), ['diam_rubric_evidence_coverage', 'diam_audit_events']);
    assert.equal(writes[0].row.question_id, questionId);
    assert.equal(writes[1].row.details.coverage_state, 'UNCHANGED');
    assert.equal(storageReads, 0);
    const response = await request(`/api/audit-chain?mission_id=${mid}`);
    assert.equal(response.status, 200, await response.clone().text());
    const {chain} = await response.json();
    assert.equal(chain.length, 2);
    for (const control of chain) {
      assert.deepEqual(control.evidence_ids, [evidenceId]);
      assert.equal(control.preuves[0].sha256, proof.sha256);
    }
    const direct = await request(content);
    assert.equal(direct.status, 200);
    assert.equal(direct.headers.get('content-type'), 'application/octet-stream');
    assert.equal(await direct.text(), new TextDecoder().decode(bytes));
    verified = false;
    assert.equal((await request(content)).status, 409);
    assignment = false;
    assert.equal((await request(content)).status, 403);
    assert.equal((await reuse()).status, 403);
    assert.equal(storageReads, 2);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('AI preparation includes recorded human decisions and qualifies divergence as a review item', async () => {
  const decisions = await loadAuditorDecisions({select: async (table, query) => {
    assert.match(query, /tenant_id=eq.*&question_id=in.\(q\)/);
    return table === 'diam_answers'
      ? [{question_id: 'q', compliance_status: 'COMPLIANT', auditor_analysis: 'Confidential free text stays in DIAM'}]
      : [{question_id: 'q', retained_qualification: 'LOW'}];
  }}, tenant, ['q']);
  const contextual = targets.map(t => ({...t, auditor_decision: decisions.get(t.question_id)}));
  assert.match(reviewPrompt({}, contextual, docs), /auditor_decision.*COMPLIANT/);
  assert.deepEqual(contextual[0].auditor_decision, {compliance_status: 'COMPLIANT', retained_qualification: 'LOW'});
  const r = raw();
  r.items[0].status = 'POTENTIAL_GAP';
  const out = validateReview(r, contextual, docs);
  assert.equal(out.items[0].status, 'POTENTIAL_GAP');
  assert.match(out.items[0].warnings.join(' '), /décision.*auditeur/i);
  assert.doesNotMatch(JSON.stringify(contextual), /Confidential/);
});

test('an auditor qualification survives AI promotion and a text-only edit', async () => {
  const oldFetch = globalThis.fetch;
  const writes = [];
  const finding = {id: 'finding', question_id: 'q', retained_qualification: 'LOW', summary: 'Analyse manuelle'};
  globalThis.fetch = async (url, options = {}) => {
    const table = new URL(url).pathname.split('/').at(-1);
    if (['diam_findings', 'diam_ai_gap_suggestions'].includes(table) && ['POST', 'PATCH'].includes(options.method)) {
      const body = JSON.parse(options.body);
      writes.push({table, body});
      if (table === 'diam_findings') Object.assign(finding, body);
    }
    return Response.json({
      diam_tenants: [{id: tenant}],
      diam_missions: [{id: mid}],
      diam_questions: [{...questions[0], mission_id: mid, base_qualification: 'HIGH'}],
      diam_ai_gap_suggestions: [{id: 'suggestion', mission_id: mid, question_id: 'q',
        suggested_qualification: 'HIGH', potential_gap: 'Projet IA', status: 'PROPOSED'}],
      diam_findings: [finding]
    }[table] || []);
  };
  try {
    const env = {DIAM_AUTH_DISABLED: 'true', SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture'};
    const resp = await worker.fetch(new Request('http://localhost/api/ai-suggestions/suggestion/promote', {method: 'POST', body: '{}'}), env);
    assert.equal(resp.status, 409, await resp.clone().text());
    assert.deepEqual(writes, []);

    const save = body => worker.fetch(new Request('http://localhost/api/findings', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({question_id: 'q', ...body})
    }), env);
    const edited = await save({summary: 'Observation revue'});
    assert.equal(edited.status, 201);
    assert.equal((await edited.json()).retained_qualification, 'LOW');
    assert.equal(writes.at(-1).body.retained_qualification, undefined);
    const qualified = await save({summary: 'Observation revue', retained_qualification: 'MEDIUM'});
    assert.equal((await qualified.json()).retained_qualification, 'MEDIUM');
    assert.equal(finding.id, 'finding');
  } finally {
    globalThis.fetch = oldFetch;
  }
});
