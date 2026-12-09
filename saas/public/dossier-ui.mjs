import {proposalHtml} from './audit-proposal.mjs';
import {extractDocumentText} from './document-text.mjs';
const phases={CORE:'Socle du programme',CYBER:'Cybersécurité',LIFECYCLE:'Cycles de vie'},states={REQUESTED:'Envoi en cours',STARTED:'Analyse en cours',COMPLETED:'Préparation disponible',FAILED:'Analyse échouée'};
const labels={DOCUMENTED:'Déjà documenté',CLARIFY:'Clarifications',REQUEST_EVIDENCE:'Pièces à demander',PLAN_TEST:'Tests à conduire',POTENTIAL_GAP:'Écarts proposés',SCOPE_REVIEW:'Périmètre à valider'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function bindDossier({api,getControl=()=>null,controlLabel=value=>value,getReferenceIds=()=>new Set(),getMission,run,showTab,openControl}){
 const el=id=>document.getElementById(id);let selectedMission='',documents=[],jobs=[],job=null,timer=null;
 const mission=()=>{const m=getMission();if(!m)throw new Error('Ouvre d’abord la mission à préparer.');return m;};
 const current=m=>m===getMission();
 function clear(m){clearTimeout(timer);selectedMission=m;documents=[];jobs=[];job=null;el('dossierResults').replaceChildren();el('dossierDocuments').replaceChildren();}
 async function load(){const m=mission();clear(m);el('dossierHistory').replaceChildren();const [docs,loadedJobs,library]=await Promise.all([api(`/api/documents?mission_id=${m}&include_global=true`),api(`/api/dossier-reviews?mission_id=${m}`),api('/api/reference-library')]);if(!current(m))return;
  documents=docs.map(d=>({...d,catalogue:library.find(r=>r.id===d.id)?.catalogue}));el('dossierDocuments').innerHTML=docs.length?documents.map((d,i)=>`<div class="dossierDocument"><label><input type="checkbox" data-doc="${i}"><span>${esc(d.original_name)}${d.document_scope==='GLOBAL'?`<small class="referenceBadge">${esc(d.catalogue?.edition||'Version à renseigner')} · ${d.catalogue?.status==='VALIDATED'?'Source validée':'À identifier / valider dans Administration'}</small>`:''}</span></label><select data-role="${i}" aria-label="Rôle de ${esc(d.original_name)}"><option value="CLIENT">Document client</option><option value="REFERENCE" ${d.document_scope==='GLOBAL'?'selected':''}>Référentiel / critère</option></select></div>`).join(''):'Aucun document. Dépose les documents client et les référentiels dans Documents & IA.';
  jobs=loadedJobs;history();
  if(jobs.length){job=jobs[0];render();}
 }
 function history(){el('dossierHistory').innerHTML='<option value="">Choisir une préparation enregistrée</option>'+jobs.map(j=>`<option value="${esc(j.id)}">${esc(phases[j.phase]||j.phase)} — ${j.mode==='DOCUMENTARY'?'Analyse documentaire':'Approfondissement assisté'} — ${esc(states[j.status]||j.status)} — ${esc(j.created_at)}</option>`).join('');el('dossierHistory').value=job?.id||'';el('dossierHistory').onchange=()=>{job=jobs.find(j=>j.id===el('dossierHistory').value)||null;if(job)render();};}
 function citation(c){const d=job.documents.find(d=>d.id===c.document_id);const href=`/api/documents/${encodeURIComponent(c.document_id)}/content?mission_id=${encodeURIComponent(selectedMission)}#page=${c.page||1}`;
  return `<li><a href="${href}" target="_blank" rel="noopener">${esc(d?.original_name||c.document_id)}${c.page?` — ${/\.docx$/i.test(d?.original_name||'')?'paragraphe':'p.'} ${c.page}`:''}</a> ${esc(c.section)}<br><q>${esc(c.excerpt)}</q></li>`;}
 function render(){clearTimeout(timer);if(!job)return;const at=jobs.findIndex(j=>j.id===job.id);if(at<0)jobs.unshift(job);else jobs[at]=job;history();const r=job.result;
  if(job.status==='STARTED'){const id=job.id,m=selectedMission;timer=setTimeout(()=>{if(job?.id===id&&current(m))run(poll,'dossierStatus');},15000);}
  el('dossierResults').innerHTML=`<p><strong>${esc(phases[job.phase]||job.phase)} — ${esc(states[job.status]||job.status)}</strong></p>`+(job.error?`<p role="alert">${esc(job.error)}</p>`:'')+(r?`<p>${esc(r.engine==='diam-documentary-2'?'Ancienne préparation documentaire : relancer pour obtenir des propositions structurées.':r.summary)}</p><p>${esc(r.notice)}</p><p>Couverture du catalogue sélectionné : ${r.items.length} lignes. Cette mesure ne garantit pas l’exhaustivité normative.</p>${r.limitations.length?`<h3>Limites à traiter</h3><ul>${r.limitations.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>`:''}<label>Afficher <select id="dossierFilter"><option value="">Toutes les actions</option>${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v} (${r.items.filter(x=>x.status===k).length})</option>`).join('')}</select></label><div id="dossierCards"></div><h3>Exigences à rattacher au programme</h3>${r.additional_requirements.length?r.additional_requirements.map(x=>`<article><p>${esc(x.requirement)}</p><ul>${x.criteria.map(citation).join('')}</ul><p>Test : ${esc(x.test)}</p><p>Pièce : ${esc(x.evidence_request)}</p></article>`).join(''):(job.mode==='DOCUMENTARY'?'Extraction exhaustive d’exigences non effectuée par le repérage textuel ; vérifier la couverture normative.':'Aucune exigence supplémentaire signalée par cette analyse.')}`:'<p>Utilise « Actualiser le résultat » pour reprendre le traitement. La préparation reste conservée si tu fermes cet écran.</p>');
  if(r){el('dossierFilter').onchange=cards;cards();}
  el('retryDossier').hidden=!['FAILED','COMPLETED'].includes(job.status);el('retryDossier').textContent=job.status==='FAILED'?'Relancer l’analyse échouée':'Créer une nouvelle préparation du même dossier';
 }
 function manualReview(item) {
  const q = item.question_id && getControl(item.question_id);
  if (!q) return '';
  const decision = q.recorded_reponse_statut || q.reponse_statut || 'NOT_STARTED';
  if (decision === 'NOT_STARTED' && !q.analyse_auditeur && !q.constat_id) return '';
  return `<details><summary>Analyse et décision enregistrées par l’auditeur</summary>
    <p>Décision : ${esc(controlLabel(decision))}${q.constat_id ? ` · Qualification : ${esc(controlLabel(q.qualification_retenue))}` : ''}</p>
    ${q.analyse_auditeur ? `<p>${esc(q.analyse_auditeur)}</p>` : ''}
    ${q.synthese_constat ? `<p><strong>Constat :</strong> ${esc(q.synthese_constat)}</p>` : ''}
  </details>`;
 }
 function cards(){const filter=el('dossierFilter').value;el('dossierCards').innerHTML=job.result.items.map((x,i)=>filter&&x.status!==filter?'':`<article class="card" style="margin-top:12px"><h3>${esc(x.id)} — ${esc(x.title)}</h3><strong>${labels[x.status]}</strong>${proposalHtml(x,esc)}${manualReview(x)}<ul>${x.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul><details><summary>Sources client et critères</summary><h4>Documents examinés</h4><ul>${x.sources.map(citation).join('')}</ul><h4>Critères</h4><ul>${x.criteria.map(citation).join('')}</ul></details><p><strong>Pièce à demander :</strong> ${esc(x.evidence_request)}</p><p><strong>Test à conduire :</strong> ${esc(x.test)}</p><p><strong>Interlocuteur :</strong> ${esc(x.interlocutor)}</p>${x.question_id?`<button type="button" data-open-control="${i}">Ouvrir le contrôle ${esc(x.control)}</button>`:''}</article>`).join('');
  el('dossierCards').querySelectorAll('[data-open-control]').forEach(b=>b.onclick=()=>{if(selectedMission!==getMission())return;openControl(job.result.items[Number(b.dataset.openControl)],job);});
 }
 async function start(retry=false){const m=mission();if(m!==selectedMission)throw new Error('Actualise le dossier après le changement de mission.');
  const selection=retry?job.documents.map(({id,role})=>({id,role})):Array.from(el('dossierDocuments').querySelectorAll('input:checked')).map(c=>({id:documents[Number(c.dataset.doc)].id,role:el('dossierDocuments').querySelector(`[data-role="${c.dataset.doc}"]`).value}));
  el('startDossier').disabled=true;el('retryDossier').disabled=true;el('dossierStatus').textContent='Préparation du dossier en cours…';
  try{const mode=retry?(job.mode||'AI'):el('dossierMode').value;let extractions;
   if(mode==='DOCUMENTARY'){extractions=[];for(const selected of selection){if(!current(m))throw new Error('Mission changée : préparation interrompue.');const doc=documents.find(d=>d.id===selected.id);if(!doc)throw new Error('Document indisponible : recharge le dossier.');extractions.push(await extractDocumentText(doc,m,(n,total)=>{el('dossierStatus').textContent=`Lecture du dossier : ${doc.original_name}, page ${n}/${total}`;}));}}
   if(!current(m))throw new Error('Mission changée : préparation interrompue.');
   const out=await api('/api/dossier-reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mission_id:m,mode,extractions,phase:retry?job.phase:el('dossierPhase').value,documents:selection,...(retry?{retry_of:job.id}:{})})});if(current(m)){job=out;render();el('dossierStatus').textContent=out.status==='COMPLETED'?'Préparation disponible ci-dessous.':'Préparation enregistrée. Le résultat s’actualise automatiquement.';}}finally{el('startDossier').disabled=false;el('retryDossier').disabled=false;}
 }
 el('openDossier').onclick=()=>{showTab('dossier');run(load,'dossierStatus');};
 el('dossierSelectMission').onclick=()=>{const refs=getReferenceIds();for(const c of el('dossierDocuments').querySelectorAll('[data-doc]')){const d=documents[Number(c.dataset.doc)];c.checked=!/\.zip$/i.test(d.original_name||'')&&(d.document_scope!=='GLOBAL'||refs.has(d.id));}el('dossierStatus').textContent='Pièces de la mission et référentiels rattachés sélectionnés. Vérifie les sources avant de lancer.';};
 el('reloadDossier').onclick=()=>run(load,'dossierStatus');
 el('startDossier').onclick=()=>run(()=>start(),'dossierStatus');
 el('retryDossier').onclick=()=>run(()=>start(true),'dossierStatus');
 async function poll(){const m=mission();if(!job||m!==selectedMission)throw new Error('Sélectionne une préparation de cette mission.');const id=job.id,out=await api(`/api/dossier-reviews/${id}?mission_id=${m}`);if(current(m)&&job?.id===id){job=out;render();}}
 el('pollDossier').onclick=()=>run(poll,'dossierStatus');
 el('exportDossier').onclick=()=>run(()=>{if(!job?.result||mission()!==selectedMission)throw new Error('Aucun résultat terminé pour cette mission.');const blob=new Blob([JSON.stringify({mission_id:selectedMission,...job},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`DIAM-preparation-${job.phase}-${job.id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'dossierStatus');
 return {open:async(ids=[])=>{showTab('dossier');await load();if(!current(selectedMission))return;el('dossierMode').value='DOCUMENTARY';for(const checkbox of el('dossierDocuments').querySelectorAll('[data-doc]')){const d=documents[Number(checkbox.dataset.doc)];checkbox.checked=!/\.zip$/i.test(d.original_name||'')&&(ids.includes(d.id)||(d.document_scope==='GLOBAL'&&d.catalogue?.status==='VALIDATED'&&getReferenceIds().has(d.id)));}el('dossierStatus').textContent='Vérifie les documents sélectionnés et les référentiels applicables, puis lance la préparation documentaire.';}};

}
