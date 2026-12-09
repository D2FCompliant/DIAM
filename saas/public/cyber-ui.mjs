import {CYBER_CONTROLS,CYBER_FIELDS,CYBER_FILE,normalizeCyber} from './cyber.mjs';
import {esc,resultLabel} from './report-template.mjs';
import {downloadFile} from './lifecycle-ui.mjs';
import {bindDocumentPicker,documentPicker,proofCheckboxes,versionHistory} from './matrix-evidence-ui.mjs';
export function bindCyber({api,getMission,run,showTab,refresh,openAuditControl}) {
 const $=id=>document.getElementById(id);let current,missionId,selected='CYB-01',dirty=false;
 const opt=(v,l,s)=>`<option value="${esc(v)}" ${v===s?'selected':''}>${esc(l)}</option>`;
 const status=s=>{$('cyberStatus').textContent=s;};
 function capture(){if(!current?.dossier)return;current.dossier.mode=$('cy-mode').value;const t=current.dossier.tests.find(t=>t.id===selected);t.applicability=$('cy-applicability').value;t.result=$('cy-result').value;for(const k of Object.keys(CYBER_FIELDS))t[k]=$('cy-'+k).value;t.evidence_ids=[...document.querySelectorAll('#cy-proofs input:checked')].map(x=>x.value);}
 function renderTest(){const t=current.dossier.tests.find(t=>t.id===selected),c=CYBER_CONTROLS.find(t=>t.id===selected);
 const proofs=current.proofs.filter(p=>p.original_name!==CYBER_FILE),validation=current.validations?.find(event=>event.details.test_id===selected);
 const target=selected, id=missionId;$('cy-test').innerHTML=`<h3>${esc(c.title)}</h3><p>${esc(c.references)} — Références du modèle : applicabilité et source à vérifier pour la mission.</p><p>Preuves attendues : ${esc(c.expected)}</p><label>Applicabilité<select id="cy-applicability">${[['UNKNOWN','À déterminer'],['YES','Applicable'],['NO','Non applicable']].map(([v,l])=>opt(v,l,t.applicability)).join('')}</select></label><label>Conclusion déclarée<select id="cy-result">${['NOT_STARTED','COMPLIANT','PARTIALLY_COMPLIANT','NON_COMPLIANT','NOT_APPLICABLE'].map(v=>opt(v,resultLabel(v),t.result)).join('')}</select></label><div class="lcFields">${Object.entries(CYBER_FIELDS).map(([k,l])=>`<label>${esc(l)}<textarea id="cy-${k}">${esc(t[k])}</textarea></label>`).join('')}</div><h4>Pièces sources</h4><div id="cy-proofs">${proofCheckboxes(proofs,t.evidence_ids,missionId)}</div>${documentPicker(current.documents,proofs)}
 ${validation ? `<p>Revue validée pour cette version par ${esc(validation.actor)} le ${esc(validation.created_at)}.</p>` : ''}
 <div class="actions"><button type="button" id="validateCyberDomain">Valider la revue de ce domaine</button><button type="button" class="secondary" id="openCyberFinding">Ouvrir le contrôle ${esc(c.control)} et son constat</button></div>`;
 $('validateCyberDomain').onclick=()=>run(()=>save(target),'cyberStatus');
 $('openCyberFinding').onclick=()=>run(()=>openAuditControl(c.control),'cyberStatus');
 bindDocumentPicker($('cy-test'),{api,run,statusId:'cyberStatus',missionId:id,capture,
   isCurrent:()=>getMission()===id&&missionId===id&&selected===target,onProof:proof=>{
     current.proofs=[...current.proofs.filter(item=>item.id!==proof.id),proof];
     t.evidence_ids=[...new Set([...t.evidence_ids,proof.id])];dirty=true;renderTest();
     status('Pièce sélectionnée. Enregistre ou valide la revue pour conserver le lien.');
   }});
 }
 function render(){if(!current.dossier){$('cyberEditor').textContent='Dernière matrice inexploitable : examiner les pièces conservées.';return;}$('cyberEditor').innerHTML=`${versionHistory(current.versions,missionId)}<label>Nature du dossier<select id="cy-mode">${opt('REAL','Audit réel',current.dossier.mode)}${opt('DEMO','Dossier exemple',current.dossier.mode)}</select></label><table><thead><tr><th>Domaine</th><th>Conclusion retenue</th><th>Éléments à solder</th></tr></thead><tbody>${current.assessment.tests.map(t=>`<tr><td>${esc(t.title)}</td><td>${esc(resultLabel(t.effective))}</td><td>${esc(t.missing.join(' '))}</td></tr>`).join('')}</tbody></table><label>Domaine à documenter<select id="cy-selected">${CYBER_CONTROLS.map(c=>opt(c.id,c.title,selected)).join('')}</select></label><div id="cy-test"></div>`;renderTest();$('cy-selected').onchange=()=>{capture();selected=$('cy-selected').value;renderTest();};$('cyberEditor').oninput=()=>{dirty=true;status('Modifications non enregistrées.');};$('cyberEditor').onchange=()=>{dirty=true;};}
 $('openCyber').onclick=()=>run(async()=>{const id=getMission();if(!id)throw new Error('Ouvre une mission PA.');if(dirty){if(id!==missionId)throw new Error('Enregistre ou exporte la matrice Cyber avant de changer de mission.');showTab('cyber');return;}current=await api('/api/cyber?mission_id='+encodeURIComponent(id));missionId=id;selected='CYB-01';render();showTab('cyber');status(current.assessment.issues.join(' ')||'Matrice complète à revoir.');},'cyberStatus');
 async function save(testId) {if(!current?.dossier||getMission()!==missionId)throw new Error('Ouvre la matrice de la mission active.');capture();const out=await api('/api/cyber',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mission_id:missionId,base_evidence_id:current.evidence?.id||null,dossier:current.dossier,validate_test_id:testId})});current={...current,...out};dirty=false;render();
 status(`Version ${out.evidence.number} enregistrée. ${testId?'Revue validée. ':''}${out.assessment.issues.join(' ')}`);await refresh();}
 $('saveCyber').onclick=()=>run(()=>save(),'cyberStatus');
 $('exportCyber').onclick=()=>run(async()=>{if(!current?.dossier)throw new Error('Ouvre la matrice.');capture();downloadFile(CYBER_FILE,JSON.stringify(current.dossier,null,2));},'cyberStatus');
 $('importCyber').onchange=()=>run(async()=>{if(!current||getMission()!==missionId)throw new Error('Ouvre la matrice de la mission active.');const f=$('importCyber').files[0];if(!f)return;if(f.size>1024*1024)throw new Error('Matrice limitée à 1 Mo.');current.dossier=normalizeCyber(JSON.parse(await f.text()),missionId,current.proofs);dirty=true;render();status('Importée en brouillon. Enregistre la nouvelle version.');$('importCyber').value='';},'cyberStatus');
 $('openMatrixFindings').onclick=()=>run(async()=>{if(dirty)throw new Error('Enregistre la matrice avant d’ouvrir les écarts.');const out=await api('/api/matrix-findings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mission_id:getMission()})});status(`${out.changed} constats créés ou complétés ; ${out.unchanged} déjà documentés. Aucun constat clôturé automatiquement.`);await refresh();},'cyberStatus');
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
}
