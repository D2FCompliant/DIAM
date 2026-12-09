import {PA_REFERENCE_EDITIONS} from './pa-reference-editions.mjs';
import {STATUSES, TESTS, TEST_FIELDS, LIFECYCLE_FILE, assessLifecycle} from './lifecycle.mjs';
import {esc, lifecycleCaseProgress} from './report-template.mjs';
import {bindDocumentPicker,documentPicker,proofCheckboxes,versionHistory} from './matrix-evidence-ui.mjs';
export function downloadFile(name,content,type='application/json') {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function lifecycleCampaignSummary(assessment) {
  const prepared = assessment.tests.filter(test=>test.initial_state?.trim()).length;
  const undeclared = assessment.statuses.filter(status=>status.implemented === "UNKNOWN").length;
  const exclusions = assessment.excluded ? ` · ${assessment.excluded} exclusions justifiées` : "";
  return `${prepared}/${assessment.total} scénarios préparés · ${assessment.passed}/${assessment.total} cas démontrés · ${undeclared}/${assessment.statuses.length} statuts à confirmer${exclusions}`;
}

const planningFields = new Set(["initial_state","transition_rule"]);
const paymentFields = new Set(["payment_date","invoice_amount","payment_amount","balance","currency"]);
export function bindLifecycle({api,getMission,defaultAuditor=()=>"",run,showTab,refresh,openAuditControl}) {
  const $=id=>document.getElementById(id);
  let current=null,missionId='',selected='CDV-200',dirty=false;
  const drafts=new Map();
  const status=message=>{$('lifecycleStatus').textContent=message;};
  const opt=(value,label,selectedValue)=>`<option value="${esc(value)}" ${value===selectedValue?'selected':''}>${esc(label)}</option>`;
  function capture() {
    if(!current?.dossier) return;
    for(const key of ['mode','reference_version','reference_locator','scope','reviewer','reviewed_at']) current.dossier[key]=$(`lc-${key}`).value;
    for(const row of current.dossier.statuses) {row.implemented=$(`lc-status-${row.code}`).value;row.justification=$(`lc-why-${row.code}`).value;}
    const t=current.dossier.tests.find(t=>t.id===selected);
    for(const key of Object.keys(TEST_FIELDS)) t[key]=$(`lc-test-${key}`).value;
    t.result=$('lc-test-result').value;
    t.evidence_ids=[...document.querySelectorAll('#lc-proof-list input:checked')].map(x=>x.value);
    t.payload_evidence_id=$('lc-payload').value;
  }
  function renderCampaign() {
    const assessment = assessLifecycle(current.dossier,current.proofs);
    $("lc-campaign-summary").textContent = lifecycleCampaignSummary(assessment);
    $("lc-campaign-rows").innerHTML = assessment.tests.map(test => `<tr>
      <td><button class="secondary" type="button" data-case="${esc(test.id)}" aria-pressed="${test.id===selected}">${esc(test.id)} — ${esc(test.title)}</button></td>
      <td>${esc(lifecycleCaseProgress(test))}</td><td>${test.evidence_ids.length}</td></tr>`).join("");
    for (const button of $("lc-campaign-rows").querySelectorAll("button[data-case]")) {
      button.onclick = () => {
        selectCase(button.dataset.case);
        $("lc-test-editor").scrollIntoView({block:"start"});
      };
    }
  }
  function selectCase(id) {
    capture();
    selected = id;
    $("lc-test-select").value = id;
    renderTest();
    renderCampaign();
  }
  function renderTest() {
    const t=current.dossier.tests.find(t=>t.id===selected), def=TESTS.find(t=>t.id===selected);
    const proofs=current.proofs.filter(p=>p.original_name!==LIFECYCLE_FILE);
    const validation=current.validations?.find(event=>event.details.test_id===selected);
    const target=selected, id=missionId;
    const assessment = assessLifecycle(current.dossier,current.proofs).tests.find(test=>test.id===target);
    const field = ([key,label]) => `<label>${esc(label)}<textarea id="lc-test-${key}" rows="2">${esc(t[key])}</textarea></label>`;
    const fields = Object.entries(TEST_FIELDS);
    const payment = def.id==="CDV-212" || def.id==="PAY-212";
    $("lc-test-editor").innerHTML=`<h3>${esc(def.title)}</h3><p><strong>${esc(lifecycleCaseProgress(assessment))}</strong></p>
    <h4>Préparation du scénario</h4><p>${esc(def.expected)}</p><div class="lcFields">${fields.filter(([key])=>planningFields.has(key)).map(field).join("")}</div>
    <details ${t.result!=="NOT_STARTED" || fields.some(([key])=>!planningFields.has(key)&&t[key]?.trim()) ? 'open' : ''}><summary>Saisir l’exécution et la conclusion du test</summary>
    <p>Renseigne les champs à partir des traces produites lors de l’essai.</p>
    <label>Résultat déclaré<select id="lc-test-result">${[["NOT_STARTED","En attente de résultat"],["PASS","Démontré"],["FAIL","Échec"],["NOT_APPLICABLE","Non applicable — justification requise"]].map(([v,l])=>opt(v,l,t.result)).join("")}</select></label>
    <div class="lcFields">${fields.filter(([key])=>!planningFields.has(key)&&!paymentFields.has(key)).map(field).join("")}</div>
    <div class="lcFields" ${payment || fields.some(([key])=>paymentFields.has(key)&&t[key]?.trim())?"":"hidden"}>${fields.filter(([key])=>paymentFields.has(key)).map(field).join("")}</div></details>
    <h4>Pièces sources de la mission</h4><div id="lc-proof-list">${proofCheckboxes(proofs,t.evidence_ids,missionId)}</div>${documentPicker(current.documents,proofs)}
    <label>Pièce contenant le payload du statut<select id="lc-payload">${opt('','À sélectionner',t.payload_evidence_id)}${proofs.map(e=>opt(e.id,`${e.number} — ${e.original_name}`,t.payload_evidence_id)).join('')}</select></label>
    ${validation ? `<p>Revue validée pour cette version par ${esc(validation.actor)} le ${esc(validation.created_at)}.</p>` : ''}
    <div class="actions"><button type="button" id="validateLifecycleCase">Valider la revue de ce cas</button><button type="button" class="secondary" id="openLifecycleFinding">Ouvrir DGFiP-3.9 et son constat</button></div>`;
    $('validateLifecycleCase').onclick=()=>run(()=>save(target),'lifecycleStatus');
    $('openLifecycleFinding').onclick=()=>run(()=>openAuditControl('DGFiP-3.9'),'lifecycleStatus');
    bindDocumentPicker($('lc-test-editor'),{api,run,statusId:'lifecycleStatus',missionId:id,capture,
      isCurrent:()=>getMission()===id&&missionId===id&&selected===target,onProof:proof=>{
        current.proofs=[...current.proofs.filter(item=>item.id!==proof.id),proof];
        t.evidence_ids=[...new Set([...t.evidence_ids,proof.id])];dirty=true;renderTest();
        status('Pièce sélectionnée. Enregistre ou valide la revue pour conserver le lien.');
      }});
  }
  function render() {
    const d=current.dossier;
    if(!d) {$('lifecycleEditor').innerHTML='<p>La dernière matrice est inexploitable. Les pièces sont conservées ; corriger le dossier avant de poursuivre.</p>';return;}
    const published = `<div><h3>Éditions publiées pour le cadrage PA</h3>
      <ul>${PA_REFERENCE_EDITIONS.editions.map(({reference,edition,source})=>`<li><a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${esc(reference)} — ${esc(edition)}</a></li>`).join('')}</ul>
      <p>Catalogue vérifié le ${esc(PA_REFERENCE_EDITIONS.checkedOn)}. Indique la version appliquée à la mission lorsqu’elle est confirmée.</p></div>`;
    $('lifecycleEditor').innerHTML=`${versionHistory(current.versions,missionId)}${published}<div class="lcFields"><label>Nature du dossier<select id="lc-mode">${opt('REAL','Audit réel',d.mode)}${opt('DEMO','Démonstration fictive',d.mode)}</select></label>${[['reference_version','Version XP Z12-012 / spécifications confirmées pour la mission'],['reference_locator','Document et section de référence'],['scope','Périmètre et cas applicables'],['reviewer','Auditeur ayant effectué la revue'],['reviewed_at','Date de revue ISO 8601']].map(([k,l])=>`<label>${l}<textarea id="lc-${k}">${esc(d[k])}</textarea></label>`).join('')}</div><h3>Matrice des statuts</h3><p>Les quatre capacités obligatoires doivent être testées sur des scénarios adaptés. Un statut facultatif non proposé doit être justifié.</p><table><thead><tr><th>Code / statut</th><th>Nature</th><th>Prise en charge</th><th>Justification</th></tr></thead><tbody>${STATUSES.map(s=>{const v=d.statuses.find(x=>x.code===s.code);return `<tr><td>${s.code} — ${esc(s.label)}</td><td>${s.mandatory?'Obligatoire selon événement':'Facultatif'}</td><td><select id="lc-status-${s.code}" aria-label="Prise en charge ${s.code}">${[['UNKNOWN','À déclarer'],['YES','Oui'],['NO','Non proposé']].map(([x,l])=>opt(x,l,v.implemented)).join('')}</select></td><td><input id="lc-why-${s.code}" aria-label="Justification ${s.code}" value="${esc(v.justification)}"></td></tr>`;}).join('')}</tbody></table><h3>Campagne de tests</h3>
    <p id="lc-campaign-summary"></p>
    <details><summary>Voir et ouvrir les 53 cas</summary><div class="lcCampaignList"><table>
    <thead><tr><th>Cas</th><th>Avancement</th><th>Pièces rattachées</th></tr></thead><tbody id="lc-campaign-rows"></tbody></table></div></details>
    <label>Cas à documenter<select id="lc-test-select">${TESTS.map(t=>opt(t.id,`${t.id} — ${t.title}`,selected)).join('')}</select></label><div id="lc-test-editor"></div>`;
    $('lc-reviewer').placeholder=defaultAuditor();
    renderTest();
    renderCampaign();
    $('lc-test-select').onchange=()=>selectCase($('lc-test-select').value);
    $('lifecycleEditor').oninput=()=>{dirty=true;status('Modifications non enregistrées.');};
    $('lifecycleEditor').onchange=()=>{dirty=true;};
  }
  async function load() {
    const id=getMission();if(!id) throw new Error('Ouvre une mission PA avant de préparer les cycles de vie.');
    if(dirty && missionId===id) {showTab('lifecycle');return;}
    if(dirty && current?.dossier) {capture();drafts.set(missionId,structuredClone(current));}
    const data=await api(`/api/lifecycle?mission_id=${encodeURIComponent(id)}`);
    if(getMission()!==id) return;
    current=drafts.get(id)||data;missionId=id;dirty=drafts.has(id);selected='CDV-200';render();showTab('lifecycle');
    status(`${data.evidence?'Version '+data.evidence.number+' · ':''}${lifecycleCampaignSummary(data.assessment)}`);
  }
  $('openLifecycle').onclick=()=>{showTab('lifecycle');run(load,'lifecycleStatus');};
  $('openLifecycleReport').onclick=$('openLifecycle').onclick;
  async function save(testId) {
    if(!current?.dossier||getMission()!==missionId) throw new Error('Recharge la matrice de la mission active.');
    capture();
    if(testId&&!current.dossier.reviewer.trim()) current.dossier.reviewer=defaultAuditor();
    const out=await api('/api/lifecycle',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mission_id:missionId,base_evidence_id:current.evidence?.id||null,dossier:current.dossier,validate_test_id:testId})});
    current={...current,...out};dirty=false;drafts.delete(missionId);
    renderCampaign();
    status(`Version ${out.evidence.number} enregistrée. ${testId?'Revue validée. ':''}${lifecycleCampaignSummary(out.assessment)}`);
    await refresh();
  }
  $('saveLifecycle').onclick=()=>run(()=>save(),'lifecycleStatus');
  $('exportLifecycle').onclick=()=>run(async()=>{if(!current?.dossier||missionId!==getMission()) throw new Error('Ouvre la matrice de la mission active.');capture();downloadFile(LIFECYCLE_FILE,JSON.stringify(current.dossier,null,2));},'lifecycleStatus');
  $('importLifecycle').onchange=()=>run(async()=>{
    if(!current||missionId!==getMission()) throw new Error('Ouvre la matrice de la mission active.');
    const file=$('importLifecycle').files[0];if(!file)return;if(file.size>1024*1024) throw new Error('Matrice limitée à 1 Mo.');
    const {normalizeLifecycle}=await import('./lifecycle.mjs');
    current.dossier=normalizeLifecycle(JSON.parse(await file.text()),missionId,current.proofs);dirty=true;render();status('Matrice importée en brouillon. Enregistre pour créer une version probante.');
    $('importLifecycle').value='';
  },'lifecycleStatus');
  window.addEventListener('beforeunload',e=>{if(dirty||drafts.size){e.preventDefault();e.returnValue='';}});
}
