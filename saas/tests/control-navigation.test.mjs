import {auditControlReason,auditProgress,nextAuditControl} from '../public/audit-guide.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const source=(await readFile(new URL('../public/app.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/^init\(\)\.catch.*;$/m,'');
function fixture(){const fields=new Map();const $=id=>{if(!fields.has(id))fields.set(id,{value:'',textContent:'',innerHTML:'',style:{},files:[],classList:{add(){},remove(){},toggle(){}},replaceChildren(){},closest(){return {};}});return fields.get(id);};let accepted=false;const context=vm.createContext({document:{getElementById:$,querySelector:()=>null,querySelectorAll:()=>[]},window:{addEventListener(){},scrollTo(){}},confirm:()=>accepted,console,auditControlReason,auditProgress,nextAuditControl,FormData});vm.runInContext(source+`\nconst realRenderNavigation=renderControlNavigation;renderChain=()=>{};renderControlNavigation=()=>{};globalThis.h={state,realRenderNavigation,setBusy:v=>controlBusy=v,setConsolidation:v=>consolidationPanel=v,selectQuestion,saveAndNextControl,openConduct,uploadEvidence,reuseControlEvidence,saveAnswer,saveFinding,updateFindingStatus,showTab,controlDirty,setApi:f=>api=f};`,context);const h=context.h;h.state.missionId='m';h.state.missions=[{id:'m',referential_version:'Audit personnalisé NF525'}];let rows=[1,2,3].map(n=>({question_id:'q'+n,reference:'§6.1.1.'+n,question:'Exigence '+n,attendu_dgfip:'Texte '+n,checklist:[],reponse_statut:'NOT_STARTED',reponse_client:'',analyse_auditeur:'',synthese_constat:'',qualification_retenue:'HIGH',recommandation:'',statut_constat:'OPEN'}));h.state.chain=structuredClone(rows);const posts=[];h.setApi(async(path,opts)=>{if(opts){const body=JSON.parse(opts.body);posts.push({path,body});if(path==='/api/answers'){const q=rows.find(x=>x.question_id===body.question_id);Object.assign(q,{reponse_statut:body.compliance_status,reponse_client:body.client_answer,analyse_auditeur:body.auditor_analysis});}if(path==='/api/findings'){const q=rows.find(x=>x.question_id===body.question_id);Object.assign(q,{constat_id:'finding-1',synthese_constat:body.summary,qualification_retenue:body.retained_qualification,recommandation:body.recommendation});}return {};}return {chain:structuredClone(rows),result:{opinion:'AUDIT INCOMPLET',reason:'Fixture'}};});h.selectQuestion(0);return {...h,$,posts,rows,accept:v=>accepted=v};}
test('save and next persists the current control, opens the next and retains data when returning',async()=>{const h=fixture();h.$('clientAnswer').value='Réponse1';h.$('answerStatus').value='COMPLIANT';await h.saveAndNextControl();assert.equal(h.state.selected.question_id,'q2');assert.equal(h.posts[0].body.question_id,'q1');h.selectQuestion(0);assert.equal(h.$('clientAnswer').value,'Réponse1');assert.equal(h.$('answerStatus').value,'COMPLIANT');assert.equal(h.posts.length,1);});
test('failed saves leave the selected control and unsaved text intact',async()=>{const h=fixture();h.$('clientAnswer').value='À conserver';h.setApi(async()=>{throw Error('Serveur indisponible');});await assert.rejects(()=>h.saveAndNextControl(),/Serveur indisponible/);assert.equal(h.state.selected.question_id,'q1');assert.equal(h.$('clientAnswer').value,'À conserver');assert.equal(h.controlDirty(),true);});
test('previous, next, direct selection and leaving the workspace cannot discard edits without confirmation',()=>{const h=fixture();h.$('auditorAnalysis').value='Non sauvegardé';h.selectQuestion(1);assert.equal(h.state.selected.question_id,'q1');assert.equal(h.showTab('audit'),false);h.accept(true);h.selectQuestion(2);assert.equal(h.state.selected.question_id,'q3');assert.equal(h.$('auditorAnalysis').value,'');});
test('last control stays open after save and no empty finding is created',async()=>{const h=fixture();h.rows.slice(0,2).forEach(q=>q.reponse_statut='COMPLIANT');h.selectQuestion(2);await h.saveAndNextControl();assert.equal(h.state.selected.question_id,'q3');assert.equal(h.posts.length,1);assert.equal(h.posts[0].path,'/api/answers');assert.match(h.$('actionStatus').textContent,/Contrôle enregistré/);});
test('selected evidence blocks progression until it has been uploaded',async()=>{const h=fixture();h.$('evidenceFile').files=[{name:'preuve.pdf'}];await assert.rejects(()=>h.saveAndNextControl(),/Verse la preuve/);assert.equal(h.posts.length,0);});

test('saving a finding refreshes its identity before its treatment is updated',async()=>{const h=fixture();h.$('findingSummary').value='Écart de test';await h.saveFinding();assert.equal(h.state.selected.constat_id,'finding-1');h.$('findingStatus').value='IN_REVIEW';await h.updateFindingStatus();assert.equal(h.posts.at(-1).path,'/api/findings/finding-1/status');assert.equal(h.posts.at(-1).body.status,'IN_REVIEW');});

test('proposal and attachment actions are visibly disabled while a control is being saved',()=>{const h=fixture();h.setBusy(true);h.realRenderNavigation();for(const id of ['draftControlAnalysis','draftFinding','attachControlDocument','existingControlDocument'])assert.equal(h.$(id).disabled,true);h.setBusy(false);h.realRenderNavigation();assert.equal(h.$('attachControlDocument').disabled,false);});


test('the active custom mission resumes at the first outstanding control', () => {
  const h = fixture();
  h.state.selected = null;
  h.state.chain[0].reponse_statut = 'COMPLIANT';
  h.openConduct();
  assert.equal(h.state.selected.question_id, 'q2');
  assert.equal(h.state.activeTab, 'detail');
});

test('upload attaches multiple proofs to a control without creating a finding and reports individual failures', async () => {
  const h = fixture();
  const attempts = [];
  h.$('evidenceFile').files = [new File(['un'], 'a.txt'), new File(['deux'], 'b.txt')];
  h.setApi(async (path, opts) => {
    if (!opts) return {chain: h.rows, result: {opinion: 'AUDIT INCOMPLET', reason: 'Fixture'}};
    assert.equal(path, '/api/evidences');
    assert.equal(opts.body.get('question_id'), 'q1');
    assert.equal(opts.body.get('finding_id'), null);
    const name = opts.body.get('file').name;
    attempts.push(name);
    if (name === 'b.txt') throw Error('preuve rejetée');
  });
  await assert.rejects(() => h.uploadEvidence(), /1\/2.*b.txt.*preuve rejetée/);
  assert.deepEqual(attempts, ['a.txt', 'b.txt']);
});

test('a saved qualification survives updating the treatment and reopening the control', async () => {
  const h = fixture();
  h.$('findingSummary').value = 'Écart de test';
  await h.saveFinding();
  const finding = h.rows[0];
  h.setApi(async (path, options) => {
    if (options?.method === 'PATCH') {
      assert.equal(path, '/api/findings/finding-1/status');
      const body = JSON.parse(options.body);
      finding.statut_constat = body.status;
      finding.qualification_retenue = body.retained_qualification;
      return {};
    }
    return {chain: structuredClone(h.rows), result: {opinion: 'AUDIT INCOMPLET', reason: 'Fixture'}};
  });
  h.$('findingStatus').value = 'IN_REVIEW';
  h.$('retainedQualification').value = 'LOW';
  await h.updateFindingStatus();
  assert.equal(h.controlDirty(), false);
  h.selectQuestion(1);
  h.selectQuestion(0);
  assert.equal(h.$('retainedQualification').value, 'LOW');
});

test('a reporting limitation cannot replace the auditor decision when saving the control', async () => {
  const h = fixture();
  const limitation = 'Aucune pièce probante avec empreinte rattachée.';
  Object.assign(h.state.chain[1], {
    reponse_statut: 'NOT_STARTED',
    recorded_reponse_statut: 'COMPLIANT',
    report_limitation: limitation
  });
  h.selectQuestion(1);
  assert.equal(h.$('answerStatus').value, 'COMPLIANT');
  assert.equal(h.$('controlDecisionLimitation').textContent, limitation);
  await h.saveAnswer();
  assert.equal(h.posts.at(-1).body.compliance_status, 'COMPLIANT');
});

test('saved audit work counts toward progress while the control still awaits a decision', async () => {
  const h = fixture();
  h.rows[1].reponse_statut = 'COMPLIANT';
  h.$('auditorAnalysis').value = 'Revue documentaire faite, test opérationnel à conduire.';
  h.realRenderNavigation();
  assert.match(h.$('controlProgress').textContent, /0 contrôles entamés sur 3/);
  await h.saveAnswer();
  h.realRenderNavigation();
  assert.equal(h.$('controlProgress').textContent, '2 contrôles entamés sur 3 · 1 en attente de décision');
  assert.equal(h.state.selected.reponse_statut, 'NOT_STARTED');
  assert.match(auditControlReason(h.state.selected, true), /Travaux enregistrés/);
});

test('audit progress counts saved proof and findings once and retains decisions under reporting limits', () => {
  const chain = [
    {reponse_statut:'NOT_STARTED', reponse_client:'   '},
    {reponse_statut:'NOT_STARTED', preuves:[{id:'proof'}]},
    {reponse_statut:'NOT_STARTED', constat_id:'finding', analyse_auditeur:'Observation'},
    {reponse_statut:'NOT_STARTED', recorded_reponse_statut:'COMPLIANT', report_limitation:'Preuve manquante'},
    {reponse_statut:'NOT_APPLICABLE'}
  ];
  assert.deepEqual(auditProgress(chain), {started:4, awaitingDecision:2});
  assert.equal(nextAuditControl(chain, 2), 3);
});

test('a proof already used elsewhere is offered once and attached by ID from the control', async () => {
  const h = fixture();
  const shared = {id:'existing', original_name:'Original & annexes.pdf', number:'EVD-1'};
  const current = {id:'linked', original_name:'Déjà lié.pdf', number:'EVD-2'};
  h.rows[0].preuves = [current];
  h.rows[1].preuves = [shared, current];
  h.rows[2].preuves = [shared];
  h.state.chain = structuredClone(h.rows);
  h.selectQuestion(0);
  assert.equal((h.$('existingControlEvidence').innerHTML.match(/value="existing"/g) || []).length, 1);
  assert.match(h.$('existingControlEvidence').innerHTML, /Original &amp; annexes.pdf/);
  assert.doesNotMatch(h.$('existingControlEvidence').innerHTML, /value="linked"/);

  h.setApi(async (path, options) => {
    if (options) {
      assert.equal(path, '/api/evidences/existing/controls');
      assert.deepEqual(JSON.parse(options.body), {question_id:'q1'});
      h.rows[0].preuves.push(shared);
      return {attached:true};
    }
    return {chain: structuredClone(h.rows), result: {opinion:'AUDIT INCOMPLET', reason:'Fixture'}};
  });
  h.$('existingControlEvidence').value = shared.id;
  await h.reuseControlEvidence();
  assert.match(h.$('linkedControlEvidence').innerHTML, /EVD-1/);
  assert.doesNotMatch(h.$('existingControlEvidence').innerHTML, /value="existing"/);
  assert.equal(h.controlDirty(), false);
});

test('the control lists uncited dossier documents and unassigned proofs and attaches a document without a file', async () => {
  const h = fixture();
  const pieces = {
    proofs: [{id:'unassigned', original_name:'Preuve sans contrôle.pdf', number:'EVD-1', sha256:'same'}],
    documents: [{id:'copy', original_name:'Copie du registre.pdf', sha256:'same'},
      {id:'dossier-only', original_name:'Journal du dossier.pdf', sha256:'different'}]
  };
  h.state.pieces = pieces;
  h.selectQuestion(0);
  const choices = h.$('existingControlEvidence').innerHTML;
  assert.match(choices, /Preuve sans contrôle/);
  assert.match(choices, /document:dossier-only/);
  assert.doesNotMatch(choices, /Copie du registre/);
  h.setApi(async (path, options) => {
    if (!options) return {chain:h.rows, pieces, result:{opinion:'Fixture', reason:''}};
    assert.equal(path, '/api/documents/dossier-only/controls');
    assert.deepEqual(JSON.parse(options.body), {question_id:'q1'});
    return {attached:true};
  });
  h.$('existingControlEvidence').value = 'document:dossier-only';
  await h.reuseControlEvidence();
});


test('an unsaved consolidation blocks navigation and save-next until explicitly discarded or saved',async()=>{
  const h=fixture();let closed=0;
  h.setConsolidation({hasUnsaved:()=>true,isSaving:()=>false,close(){closed++;}});
  h.selectQuestion(1);
  assert.equal(h.state.selected.question_id,'q1');
  await assert.rejects(()=>h.saveAndNextControl(),/proposition de consolidation/);
  assert.equal(h.posts.length,0);
  assert.equal(h.showTab('audit'),false);
  h.accept(true);h.selectQuestion(1);
  assert.equal(h.state.selected.question_id,'q2');
  assert.ok(closed>=1);
});
test('in-flight consolidation cannot be discarded even with confirmation',()=>{
  const h=fixture();h.accept(true);
  h.setConsolidation({hasUnsaved:()=>true,isSaving:()=>true,close(){throw Error('in-flight operation closed');}});
  h.selectQuestion(1);
  assert.equal(h.state.selected.question_id,'q1');
  assert.equal(h.showTab('audit'),false);
});
