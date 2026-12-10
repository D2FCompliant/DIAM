import {reportVersionRows} from "./report-version.mjs";
import {clientIdentityRows} from "./report-identity.mjs";
import {reportEvidenceIndex} from "./report-evidence.mjs";
import {COVERAGE_REFERENCE,coverageRows,coverageSummary} from "./audit-coverage.mjs";
import { technicalMatrices } from "./report-client.mjs";
import {periodLabel} from "./audit-period.mjs";
export const AUDIT_REPORT_TEMPLATE={id:'D2F-AUDIT-STRUCTURED',version:'2.1.0',language:'fr'};
export const TECHNICAL_DOSSIER_TEMPLATE={id:'D2F-AUDIT-TECHNICAL',version:'1.2.0',language:'fr'};

const operator = actor => /^diam_admin_password$/i.test(actor || "") ? "Opérateur DIAM (identité professionnelle non enregistrée)" : actor;
const documentOrigin = file => file.origin_label || (/^(?:DIAM-(?:CYBER|CYCLE-VIE)|RAP-)/.test(file.original_name || "")
  ? "Document de travail DIAM" : "Pièce reçue ou importée");
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={COMPLIANT:'Conforme',NON_COMPLIANT:'Non conforme',PARTIALLY_COMPLIANT:'Partiellement conforme',NOT_APPLICABLE:'Non applicable',NOT_STARTED:'Non évalué',UNDETERMINED:'Indéterminé',APPLICABLE:'Applicable',CONDITIONAL:'Conditionnelle',EXAMINED:'Examiné',MORE_CHECKS:'Vérifications complémentaires',COMPLETED:'Terminé',NOT_COVERED:'Non couverte',PARTIAL:'Partielle',COVERED:'Couverte'};
const value=v=>v===0?'0':v||'Non enregistré';
const p=v=>`<p>${esc(value(v))}</p>`;
const table=(heads,rows,klass='')=>`<table${klass?` class="${klass}"`:''}><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(r=>`<tr>${r.map(v=>`<td>${esc(value(v))}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${heads.length}">Aucun élément enregistré.</td></tr>`}</tbody></table>`;
const chapter=(title,body,klass='')=>`<section class="reportSection reportChapter ${klass}"><h2>${esc(title)}</h2>${body}</section>`;
const unique=rows=>[...new Set(rows.filter(Boolean))];
const status=q=>Object.prototype.hasOwnProperty.call(q,'recorded_reponse_statut')
  ? q.recorded_reponse_statut||'NOT_STARTED'
  : q.reponse_statut||'NOT_STARTED';
const placeholderFinding=/^(?:-|NA|C|RAS|Constat à compléter|Aucun constat)$/i;
const generatedPreparation=/^Exigence examinée\s*:/i;
const preparationHeadings=['Observation / analyse','Analyse','Limites','Risque / action','Réponse / contradictoire','Preuves / contre-test','Conclusion proposée'];
const preparationSections=text=>{
  const sections={};let current='';
  for(const raw of String(text||'').split('\n')){
    const line=raw.trim(),heading=preparationHeadings.find(h=>line===`${h} :`||line===`${h}:`);
    if(heading){current=heading;sections[current]=[];continue;}
    if(current)sections[current].push(raw);
  }
  return Object.fromEntries(Object.entries(sections).map(([key,lines])=>[key,lines.join('\n').trim()]));
};
const meaningfulFinding=q=>{
  const summary=String(q.synthese_constat||'').trim();
  return Boolean(q.constat_id&&summary&&!placeholderFinding.test(summary)&&!generatedPreparation.test(summary));
};
const evidenceName=(id,resolve)=>{const e=resolve(id);return e?`${e.number||'Pièce'} - ${e.original_name} - SHA-256 ${e.sha256||'non enregistré'}`:`Pièce introuvable : ${id}`;};
const proofList=(q,evidences)=>{const resolve=reportEvidenceIndex(evidences);return (q.evidence_ids||[]).map(id=>evidenceName(id,resolve)).join('\n')||q.preuves_associees||'';};
const programOf=out=>out.program_label||out.mission?.referential_version?.replace(/^Audit personnalisé\s*—\s*/,'').replace(/\s*—\s*[a-f0-9]{64}$/i,'')||'Programme de la mission';
const domain=q=>{const context=(q.attendu_dgfip||'').match(/Contexte source\s*:\s*([^\]]+)/)?.[1]?.trim();return context?.split('›')[0]?.trim()||q.chapter||'Programme audité';};
const criterionSource=q=>String(q.source||q.chapter||'').split(/\s+—\s+Infocert\s+—/i)[0].trim();
const concisePreparationObservation=sections=>{
  const observation=sections['Observation / analyse']||'';
  if(/^Aucun fait documentaire pertinent/i.test(observation))return observation.split(/\n\s*\n/)[0];
  const sources=unique([...observation.matchAll(/\[([^\]\n]+—\s*repère\s*\d+)\]/gi)].map(match=>match[1].trim()));
  return sources.length?`Déclarations documentaires localisées : ${sources.join(' ; ')}. Leur portée et leur effectivité restent à valider par l’auditeur.`:'Proposition documentaire enregistrée ; aucune observation factuelle distincte de l’auditeur n’est enregistrée.';
};
const reportIdentity=(out,title,template)=>{const {mission={},client={},preparation={},report={},release={}}=out,scope=client.scope||{},letter=preparation.letter||{};return `<section class="reportCover"><p class="reportBrand">D2F COMPLIANT</p><h1>${esc(title)}</h1><p class="reportSubtitle">${esc(programOf(out))}</p>${table(['Identification','Dossier'],[['Entité auditée',client.name],...clientIdentityRows(out),['Mission',mission.number],['Rapport',report.report_number||'Aperçu'],...reportVersionRows(out),['Périmètre',letter.scope||scope.declared_scope],...(out.interim ? [['Période prévisionnelle de la mission',periodLabel(mission.audit_period)],['Période effectivement auditée',out.interim.audited_period ? periodLabel(out.interim.audited_period) : 'À confirmer']] : [['Période',mission.audit_period]]),['Responsable de l’audit',letter.lead_auditor],...(out.interim && preparation.default_auditor ? [['Auditeur par défaut',preparation.default_auditor]] : []),['Référentiel / version',programOf(out)],['Modèle',`${template.id} v${template.version}`],['Généré le / par',`${out.generated_at||report.generated_at||''} / ${out.generated_by||report.generated_by||''}`],['Version DIAM',release.version ? `${release.version}${release.buildCommit ? ' · '+release.buildCommit : ''}` : 'Non enregistrée']])}<p class="reportNotice">Le rapport présente le jugement enregistré de l’auditeur. Le dossier technique associé conserve l’exhaustivité des travaux et des preuves. La génération ne modifie aucun résultat, constat ou statut.</p></section>`;};

function reportFacts(out){const chain=out.chain||[],evidences=out.evidences||[],domains=unique(chain.map(domain));const counts=['COMPLIANT','PARTIALLY_COMPLIANT','NON_COMPLIANT','NOT_APPLICABLE','NOT_STARTED'].map(k=>[k,chain.filter(q=>status(q)===k).length]);const significant=chain.filter(q=>status(q)==='NON_COMPLIANT'||status(q)==='PARTIALLY_COMPLIANT'||q.statut_constat!=='CLOSED'&&meaningfulFinding(q));const pending=chain.filter(q=>status(q)==='NOT_STARTED');return {chain,evidences,domains,counts,significant,pending};}
const rubricSummaryRows=out=>(out.rubrics||[]).map(r=>[r.reference,r.title||'Rubrique normative',labels[r.applicability_state]||r.applicability_state,labels[r.examination_state]||r.examination_state,labels[r.compliance_result]||r.compliance_result,r.obligations?.length||0,r.contradictions?.join(' ')||r.conclusion||'']);
function rubricCoverage(out, recoverControlNotes) {
  const controls = new Map((out.chain||[]).map(control=>[control.question_id,control]));
  return (out.rubrics||[]).flatMap(r=>(r.obligations||[]).map(o=>{
    const control = recoverControlNotes && o.question_id ? controls.get(o.question_id) : null;
    const observation = o.observation?.trim() || (control?.analyse_auditeur?.trim()
      ? `Analyse du contrôle ${control.reference} — ${control.analyse_auditeur.trim()}`
      : control?.synthese_constat?.trim() ? `Constat du contrôle ${control.reference} — ${control.synthese_constat.trim()}` : '');
    const pending = control && ['NOT_STARTED','PARTIALLY_COMPLIANT','NON_COMPLIANT'].includes(control.reponse_statut || 'NOT_STARTED');
    const checks = pending ? unique([control.report_limitation?.trim(),control.recommandation?.trim()]) : [];
    if (pending && !checks.length && control.preuves_attendues?.trim()) {
      checks.push(`Preuves attendues par le référentiel : ${control.preuves_attendues.trim()}`);
    }
    const verification = o.verification_remaining?.trim() || (checks.length
      ? `Contrôle ${control.reference} — ${checks.join('\n\n')}` : '');
    const result = o.individual_result || o.legacy_result;
    const resultText = recoverControlNotes && (control?.analyse_auditeur?.trim() || control?.synthese_constat?.trim()) && result === 'NOT_STARTED'
      ? 'Analyse documentée — décision à prendre' : labels[result] || result;
    return [r.reference,o.reference,o.title,o.obligation_nature,labels[o.applicability_state]||o.applicability_state,
      labels[o.coverage_state]||o.coverage_state,resultText,(o.coverage_links||[]).map(l=>
        `${l.evidence?.number||l.evidence_id} — ${l.evidence?.original_name||''} — ${l.justification}`).join('\n'),
      observation,verification];
  }));
}
const rubricHasDecision=r=>(r.applicability_state||'CONDITIONAL')!=='CONDITIONAL'||(r.examination_state||'NOT_STARTED')!=='NOT_STARTED'||(r.compliance_result||'UNDETERMINED')!=='UNDETERMINED'||Boolean(r.attestations?.length||r.contradictions?.length||String(r.conclusion||r.consolidation_justification||'').trim());
const rubricReportSummary=out=>{const all=out.rubrics||[],decided=all.filter(rubricHasDecision),remaining=all.length-decided.length;return table(['Indicateur','Valeur'],[['Rubriques structurées',all.length],['Rubriques avec décision, attestation ou contradiction',decided.length],['Rubriques restant à consolider',remaining]])+`<h3>Rubriques significatives ou examinées</h3>`+(decided.length?table(['Rubrique','Intitulé','Applicabilité','Examen','Conclusion','Obligations','Limite / contradiction'],rubricSummaryRows({rubrics:decided}),'rubricSummary'):p('Aucune décision de rubrique enregistrée. La matrice exhaustive des rubriques et obligations reste disponible dans le dossier technique.'));};

function findingCard(q,out,index){const replies=(out.client_replies||[]).filter(r=>r.finding_id===q.constat_id);const closed=q.statut_constat==='CLOSED',closure=closed&&!q.commentaire_cloture?'Clôture enregistrée sans justification de clôture.':q.commentaire_cloture;const generated=generatedPreparation.test(String(q.synthese_constat||'').trim())||String(q.analyse_auditeur||'').includes('\nExigence examinée :');const sections=generated?preparationSections(q.synthese_constat||q.analyse_auditeur):{};const action=generated?String(q.recommandation||q.actions_correctives||'').split(/\n\s*Contre-test\s*:/i)[0].trim():q.recommandation||q.actions_correctives;return `<article class="findingCard"><header><span>Constat ${index+1}</span><h3>${esc(q.constat||q.constat_id||q.reference)} - ${esc(q.reference)}</h3></header>${table(['Rubrique','Éléments enregistrés'],[
  ['Exigence résumée / objet du contrôle',q.question],
  ['Observation factuelle de l’auditeur',generated?concisePreparationObservation(sections):q.synthese_constat],
  ['Preuves examinées et références vérifiables',proofList(q,out.evidences||[])],
  ['Analyse de conformité',generated?sections.Analyse:q.analyse_auditeur],
  ['Criticité de l’exigence',q.qualification_base],['Gravité de l’écart',q.qualification_ecart || (!out.report_contract?.client_interim ? q.qualification_retenue : '')],
  ['Réponse contradictoire',replies.map(r=>`${r.submitted_at||''} - ${r.message_language==='fr'?r.message:r.french_translation||'Traduction française non enregistrée'}`).join('\n')],
  ['Action corrective / complément demandé',action],
  ['Statut du constat',q.statut_constat],
  ['Décision de l’auditeur / clôture',closure]
], 'findingTable')}<p class="criterionRef"><strong>Référence exacte :</strong> ${esc(criterionSource(q)||programOf(out))} - ${esc(q.reference)}</p></article>`;}

export function auditReportHtml(out){const {chain,evidences,domains,counts,significant,pending}=reportFacts(out);const {mission={},client={},preparation={},documents=[],documentary_reviews=[]}=out,scope=client.scope||{},letter=preparation.letter||{};const refs=unique(chain.map(criterionSource));const proofed=chain.filter(q=>q.evidence_ids?.length).length;const domainRows=domains.map(d=>{const rows=chain.filter(q=>domain(q)===d);return [d,rows.length,rows.filter(q=>status(q)==='COMPLIANT').length,rows.filter(q=>status(q)==='PARTIALLY_COMPLIANT').length,rows.filter(q=>status(q)==='NON_COMPLIANT').length,rows.filter(q=>status(q)==='NOT_STARTED').length];});const remaining=domains.map(d=>{const rows=pending.filter(q=>domain(q)===d);return rows.length?[d,rows.length,`${rows[0].reference}${rows.length>1?` à ${rows.at(-1).reference}`:''} — liste exhaustive au dossier technique`]:null;}).filter(Boolean);const limits=unique([!mission.audit_period?'Période auditée non renseignée.':'',!letter.scope&&!scope.declared_scope?'Périmètre détaillé non renseigné.':'',!preparation.approval?'Revue finale et approbation non enregistrées.':'',...chain.map(q=>q.report_limitation),...documentary_reviews.flatMap(j=>j.result?.limitations||[])]);
 return `<article class="d2fReport auditReport">${reportIdentity(out,'Rapport d’audit',AUDIT_REPORT_TEMPLATE)}
 ${chapter('1. Synthèse exécutive',`<p class="reportOpinion">Opinion enregistrée : ${esc(out.result?.opinion||'AUDIT INCOMPLET')}</p>${p(out.result?.reason||'Travaux à compléter.')}<div class="summaryGrid">${counts.map(([key,n])=>`<div><strong>${n}</strong><span>${esc(labels[key])}</span></div>`).join('')}</div>${table(['Indicateur','Valeur'],[['Contrôles du programme',chain.length],['Contrôles avec pièce rattachée',proofed],['Pièces au bordereau',evidences.length],['Constats significatifs',significant.length],['Contrôles restant à évaluer',pending.length]])}<p>Les contrôles non évalués ne constituent ni une conformité implicite ni une non-conformité démontrée. Une déclaration documentaire ne démontre pas, à elle seule, l’effectivité d’un contrôle.</p>`) }
 ${chapter('2. Périmètre et référentiels',table(['Champ','Valeur'],[['Entité auditée',client.name],['Commanditaire',letter.contracting_party],['Produit / périmètre',letter.scope||scope.declared_scope],['Période auditée',mission.audit_period],['Objectifs',letter.objectives],['Exclusions et limites',letter.exclusions],['Méthode / organisme',preparation.method_profile?.name]])+`<h3>Référentiels retenus</h3><ul class="compactList">${refs.map(r=>`<li>${esc(r)}</li>`).join('')||'<li>Non enregistré</li>'}</ul>`) }
 ${chapter('3. Méthode et chaîne probatoire',p(letter.method||'Cadrage, collecte, examen documentaire, tests, observation, constat, contradictoire, contre-test et décision auditeur.')+table(['Élément','Traçabilité'],[['Contrôles',`${chain.length} contrôles conservés dans le dossier technique`],['Documents reçus',`${documents.length} documents avec empreinte enregistrée`],['Pièces rattachées',`${evidences.length} pièces au bordereau`],['Préparations documentaires',`${documentary_reviews.length} préparations historisées`],['Décisions','Statuts et validations humaines reproduits sans recalcul']])+p('L’empreinte identifie les octets conservés. Elle ne démontre pas la véracité d’une déclaration, l’exécution d’un test ou l’authenticité métier d’une signature.'))}
 ${chapter('4. Résultats par domaine',table(['Domaine','Contrôles','Conformes','Partiels','Non conformes','Non évalués'],domainRows,'domainTable')+`<h3>Consolidation par rubrique normative</h3>`+rubricReportSummary(out)+p('Une attestation d’examen ne transforme pas les obligations élémentaires en conformités. Le détail exhaustif figure dans le dossier technique.'))}
 ${chapter('5. Constats significatifs',significant.length?significant.map((q,i)=>findingCard(q,out,i)).join(''):p('Aucun constat significatif enregistré. Cette absence ne vaut pas opinion favorable lorsque des contrôles restent non évalués.'),'findingsChapter')}
 ${chapter('6. Travaux restant à réaliser',table(['Domaine','Contrôles non évalués','Références'],remaining,'remainingTable')+`<h3>Limites de la mission et de la revue</h3><ul class="compactList">${limits.map(l=>`<li>${esc(l)}</li>`).join('')||'<li>Aucune limite enregistrée.</li>'}</ul>`)}
 ${chapter('7. Preuves et traçabilité',table(['Indicateur','État'],[['Contrôles avec preuve',`${proofed}/${chain.length}`],['Pièces rattachées',evidences.length],['Documents reçus',documents.length],['Dossier technique',`${TECHNICAL_DOSSIER_TEMPLATE.id} v${TECHNICAL_DOSSIER_TEMPLATE.version}`]])+p('Chaque preuve est retrouvable dans le dossier technique par son identifiant, son fichier, son contrôle de rattachement et son SHA-256 complet.'))}
 ${chapter('8. Conclusion et validation',`<p class="reportOpinion">${esc(out.result?.opinion||'AUDIT INCOMPLET')}</p>${p(out.result?.reason||'Travaux à compléter.')}<p>La décision reste limitée au périmètre, à la période, aux contrôles et aux pièces effectivement examinés. Le statut d’un constat est distinct du résultat du contrôle. Un constat fermé sans décision de clôture enregistrée n’est pas présenté comme résolu.</p>${table(['Validation','État'],[['Responsable de l’audit',letter.lead_auditor],['Approbation',preparation.approval?JSON.stringify(preparation.approval):'Non enregistrée'],['Signature','À effectuer selon le circuit de revue applicable']])}`)}
 <footer>D2F COMPLIANT - ${esc(out.report?.report_number||'Aperçu')} - ${esc(mission.number)} - Rapport ${AUDIT_REPORT_TEMPLATE.version}</footer></article>`;
}

export function technicalDossierHtml(out){
const template = {...TECHNICAL_DOSSIER_TEMPLATE,version:out.report_contract?.technical_dossier?.version||'1.1.0'};
const recoverControlNotes = template.version === TECHNICAL_DOSSIER_TEMPLATE.version;
const {chain,evidences}=reportFacts(out),{mission={},documents=[],documentary_reviews=out.documentary_review_history||[],audit_history=[],finding_reviews=[]}=out;const resolve=reportEvidenceIndex(evidences);const evidenceRows=evidences.map(e=>[`${e.number||''} - ${e.original_name}\n${documentOrigin(e)}`,chain.filter(q=>q.evidence_ids?.some(ref=>resolve(ref)===e)).map(q=>q.reference).join(', '),`${e.uploaded_at||''}\n${operator(e.uploaded_by)||''}`,`${e.sha256||''}\n${e.archive_status||''} ${e.archive_id||''}`]);return `<article class="d2fReport technicalDossier">${reportIdentity(out,'Dossier technique d’audit',template)}
 ${chapter('A. Index et contrôle de cohérence',table(['Élément','Nombre'],[['Contrôles',chain.length],['Documents reçus',documents.length],['Pièces rattachées',evidences.length],['Préparations documentaires',documentary_reviews.length],['Événements de traçabilité',audit_history.length]])+p('Le présent dossier conserve les textes complets enregistrés. Il ne remplace pas le rapport de jugement destiné à la lecture de synthèse.')+(out.template?.id==='D2F-PA-STRUCTURED'&&['1.6.0','1.7.0','1.8.0'].includes(out.template.version)&&out.result?.reason ? '<h3>Diagnostic de préparation du rapport</h3>'+p(out.result.reason) : ''))}
 ${out.interim?.coverage ? chapter('Couverture temporelle et représentativité',p(COVERAGE_REFERENCE)+p(coverageSummary(out.interim))+table(['Élément','Information'],coverageRows(out.interim))) : ''}
 ${chapter('B. Matrice normative et couverture',table(['Rubrique','Obligation','Intitulé','Nature','Applicabilité','Couverture','Résultat','Preuves mutualisées et justification','Observation','Reste à vérifier'],rubricCoverage(out,recoverControlNotes),'normativeCoverage')+`<h3>Attestations d’examen</h3>`+table(['Rubrique','Date / auditeur','Travaux','Portée','Limites / exceptions','Conclusion','Décision et contradictions'],(out.rubrics||[]).flatMap(r=>(r.attestations||[]).map(a=>[r.reference,`${a.examined_at} / ${a.auditor_identity}`,a.work_performed,a.examination_scope,`${a.limits||''}\n${a.exceptions||''}`,a.conclusion,`${labels[a.applicability_state]||a.applicability_state} / ${labels[a.examination_state]||a.examination_state} / ${labels[a.compliance_result]||a.compliance_result}\n${(a.contradictions||[]).join(' ')}`])),'normativeAttestations'),recoverControlNotes?'wideAuditAnnex':'')}
 ${chapter('C. Matrice exhaustive des contrôles historiques',chain.map(q=>`<article class="technicalControl"><h3>${esc(q.reference)} - ${esc(q.question)}</h3>${table(['Champ','Valeur'],[['Référentiel / paragraphe',`${q.source||q.chapter||''} - ${q.reference}`],['Exigence complète enregistrée',q.attendu_dgfip],['Preuves attendues',q.preuves_attendues],['Réponse client',q.reponse_client],['Analyse historique enregistrée',q.analyse_auditeur],['Constat consolidé',q.consolidated_analysis?.observation],['Contradictions à examiner',q.consolidated_analysis?.contradictions],['Couverture probatoire',q.consolidated_analysis?.coverage],['Résultat du contrôle',labels[status(q)]||status(q)],['Constat',q.synthese_constat],...(recoverControlNotes&&q.auditeur_constat?[['Auditeur du constat',q.auditeur_constat]]:[]),['Criticité de l’exigence',q.qualification_base],['Gravité de l’écart',q.qualification_ecart || (!out.report_contract?.client_interim ? q.qualification_retenue : '')],['Recommandation / action',q.recommandation||q.actions_correctives],['Traitement du constat',q.statut_constat],['Décision / clôture',q.commentaire_cloture],['Pièces rattachées',proofList(q,evidences)]])}</article>`).join(''),'technicalMatrix')}
 ${chapter('D. Bordereau des preuves et empreintes',table(['Pièce / fichier','Contrôles','Dépôt / déposant','SHA-256 / archivage'],evidenceRows,'evidenceTable'))}
 ${out.report_integrity ? chapter('Intégrité des rattachements',
   table(['Document','Preuve','SHA-256'],out.report_integrity.links.map(link=>[
    documents.find(d=>d.id===link.document_id)?.original_name,resolve(link.evidence_id)?.number,link.sha256
   ]))+(out.report_integrity.issues.length ? table(['Périmètre','Référence','Anomalie'],out.report_integrity.issues.map(issue=>
    [issue.scope,issue.reference,issue.problem])) : p('Aucun rattachement incohérent détecté dans les métadonnées de la version.'))) : ''}
 ${chapter('E. Registre des documents reçus',table(['Document','Type / portée','Dépôt','SHA-256'],documents.map(d=>[d.original_name,`${d.document_type||''} / ${d.document_scope||''}`,d.uploaded_at||d.created_at,d.sha256]),'documentsTable'))}
 ${chapter('F. Préparations, analyses et tests',documentary_reviews.length?documentary_reviews.map(j=>`<article class="technicalReview"><h3>${esc(j.phase)} - ${esc(j.created_at)} - ${esc(j.id)}</h3>${p(j.result?.summary||j.status)}${table(['Contrôle','Proposition / observation','Test ou contre-test','Pièce demandée'],(j.result?.items||[]).map(i=>[i.id,i.proposal?.observation||i.finding,i.proposal?.countertest||i.test,i.evidence_request]))}</article>`).join(''):p('Aucune préparation enregistrée.'))}
 ${out.consolidation_history?.length ? chapter('Historique des consolidations',out.consolidation_history.map(event=>{
  const analysis = event.details.analysis;
  return `<h3>${esc(event.details.reference)} · ${esc(event.created_at)} · ${esc(event.actor)}</h3>`+
    table(['Champ','Valeur'],[['Événement',event.event_type],['Analyse',analysis.observation],
      ['Contradictions',analysis.contradictions],['Nouveaux écarts',analysis.new_findings],['Recommandation',analysis.recommendation],
      ['Preuves attendues',analysis.expected_evidence],['Clôture',analysis.closure_criteria],['REQ',analysis.req_references.join(', ')],
      ['Qualification des preuves',Object.entries(analysis.evidence).map(([id,kind])=>`${evidences.find(proof=>proof.id===id)?.number || id} — ${kind}`).join('\n')]]);
 }).join('')) : ''}
 ${out.report_contract?.client_interim && (out.lifecycle || out.cyber) ? chapter('Matrices opérationnelles et versions',technicalMatrices(out),'technicalMatrix') : ''}
 ${chapter('G. Réponses contradictoires',table(['Date','Constat','Langue','Réponse','Traduction française','Validation'],(out.client_replies||[]).map(r=>[r.submitted_at,r.finding_id,r.message_language,r.message,r.french_translation,r.message_language==='fr'||r.translation_validated?'Oui':'Non']),'repliesTable'))}
 ${finding_reviews.length ? chapter('Contre-audits et constats de référence',finding_reviews.map(review=>{
  const data=review.details;
  const proofRows=proofs=>(proofs||[]).map(proof=>[proof.number,proof.original_name,proof.sha256]);
  return `<article><h3>${esc(data.reference)} · ${esc(data.baseline?.number)}</h3>${table(['Revue','Valeur'],[
   ['Date',review.created_at],['Auditeur',data.reviewer||review.actor],['Conclusion',({MAINTAINED:'Écart maintenu',CORRECTED:'Correction démontrée',MORE_WORK:'Travaux à compléter'})[data.outcome]],
   ['Observations',data.observation],['Constat avant cette revue',data.baseline?.summary],['Qualification avant cette revue',data.baseline?.qualification]
  ])}<h4>Pièces de la revue</h4>${table(['Numéro','Fichier','SHA-256'],proofRows(data.evidence))}
  <h4>Pièces du constat avant la revue</h4>${table(['Numéro','Fichier','SHA-256'],proofRows(data.baseline?.evidence))}</article>`;
 }).join('')) : ''}
 ${chapter('H. Historique et validations',table(['Date','Acteur','Événement','Objet','Identifiant','Empreinte des détails'],audit_history.map(e=>[e.created_at,operator(e.actor),e.event_type,e.object_type,e.object_id,e.details_sha256]),'historyTable'))}
 <footer>D2F COMPLIANT - ${esc(out.report?.report_number||'Aperçu')} - ${esc(mission.number)} - Dossier technique ${template.version}</footer></article>`;}
