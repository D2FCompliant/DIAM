import {reportVersionRows} from "./report-version.mjs";
import {clientIdentityRows} from "./report-identity.mjs";
import {reportEvidenceIndex} from "./report-evidence.mjs";
import {COVERAGE_REFERENCE,coverageAction,coverageRows,coverageSummary} from "./audit-coverage.mjs";
import { clientReportHtml } from "./report-client.mjs";
import {auditReportHtml,technicalDossierHtml} from './audit-report.mjs';
import {CYBER_TITLE,assessCyber} from './cyber.mjs';
import {hasAuditWork} from './audit-guide.mjs';
import { periodLabel } from "./audit-period.mjs";
import { DIMENSIONS, STATUSES } from './lifecycle.mjs';
export const REPORT_TEMPLATE = {id:'D2F-PA-STRUCTURED',version:'1.8.0',language:'fr'};
export const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={COMPLIANT:'Conforme',PARTIALLY_COMPLIANT:'Partiellement conforme',NON_COMPLIANT:'Non conforme',NOT_STARTED:'Non évalué',NOT_APPLICABLE:'Non applicable',PASS:'Démontré',FAIL:'Échec'};
export const resultLabel = v => labels[v]||v||'Non évalué';
export function lifecycleCaseProgress(test) {
  if (!test) return "Scénario à préparer";
  if (test.effective !== "NOT_STARTED") return resultLabel(test.effective);
  if (test.observed?.trim() || test.result !== "NOT_STARTED") return "Résultat à étayer";
  return test.initial_state?.trim() ? "Scénario préparé — résultat opérationnel à documenter" : "Scénario à préparer";
}
const p=v=>`<p>${esc(v||'Non renseigné')}</p>`;
const table=(heads,rows)=>`<table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v??'—')}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${heads.length}">Aucun élément enregistré.</td></tr>`}</tbody></table>`;
function domain(r) {
  const ref=r.reference;
  if(ref==='DGFiP-RAPPORT') return 'Rapport et signature';
  if(ref.startsWith('DGFiP-1.')) return 'Interopérabilité et raccordements';
  if(ref.startsWith('DGFiP-2.')) return 'Identité, authentification et habilitations';
  if(ref.startsWith('DGFiP-3.')) return 'Émission, transmission et traçabilité';
  if(ref.startsWith('DGFiP-4.')) return 'E-reporting et données de paiement';
  if(ref.startsWith('DGFiP-5.')) return 'Transmission PPF et contrôles réglementaires';
  if(ref==='DGFiP-6'||ref.startsWith('DGFiP-7.')) return 'Sécurité, RGPD et accès';
  return 'Exigences complémentaires d’immatriculation';
}
export function reportSummary(chain=[]) {
  return Object.entries(labels).filter(([key])=>!['PASS','FAIL'].includes(key)).map(([key,label])=>[label,chain.filter(r=>r.reponse_statut===key).length]);
}
function controlReportResult(control) {
  if (control.reponse_statut && control.reponse_statut !== 'NOT_STARTED') return resultLabel(control.reponse_statut);
  if (control.report_limitation) return 'À compléter — éléments justificatifs requis';
  if (control.analyse_auditeur?.trim() || control.synthese_constat?.trim()) return 'Analyse documentée — décision à prendre';
  if (hasAuditWork(control)) return 'Travaux entamés — analyse à compléter';
  return 'Non évalué';
}

function cyberReportResult(test) {
  if (test.effective !== 'NOT_STARTED') return resultLabel(test.effective);
  if (!test.observed?.trim()) return 'Non évalué';
  return test.missing.some(reason => reason.startsWith('Pièce source'))
    ? 'Analyse documentée — preuve source à joindre'
    : 'Analyse documentée — revue à compléter';
}

export function structuredReportHtml(out,kind='audit') {
  if(kind==='client')return clientReportHtml(out);
  if(kind==='technical')return technicalDossierHtml(out);
  if(out.template?.id==='D2F-AUDIT-STRUCTURED'||/Audit personnalisé|RLF-C:SC/.test(out.mission?.referential_version||''))return auditReportHtml(out);
  const {mission={},client={},chain=[],client_replies:replies=[],evidences=[],lifecycle={},release={}}=out;
  const template=out.template||REPORT_TEMPLATE;
  const currentAnalysis = r=>r.consolidated_analysis?.observation || r.analyse_auditeur;
  const currentFinding = r=>r.consolidated_analysis?.observation || r.synthese_constat;
  const severity = r=>regulatory ? r.qualification_ecart || 'À qualifier' : r.qualification_retenue;
  const observation = r=>[currentFinding(r)||currentAnalysis(r),r.consolidated_analysis?.contradictions,r.report_limitation].filter(Boolean).join('\n\n');
  const currentRecommendation = r=>r.consolidated_analysis?.recommendation || r.recommandation;
  const interim = template.version === '1.8.0' ? out.interim || {} : null;
  const regulatory = Boolean(out.report_contract?.client_interim);
  const coverage = coverageSummary(interim);
  const samplingAction = coverageAction(interim);
  const campaignProgress = Boolean(interim) || template.version === '1.7.0';
  const editorialLifecycle = campaignProgress || template.version === '1.6.0';
  const concise = editorialLifecycle || template.version === '1.5.0';
  const compactAnnexes = concise || template.version === '1.4.0';
  const progressLabels = compactAnnexes || template.version === '1.3.0';
  const extended = progressLabels || template.version === '1.2.0';
  const controlResult = r => progressLabels ? controlReportResult(r) : resultLabel(r.reponse_statut);
  const sections = [
    'Synthèse exécutive', 'Périmètre et référentiels', 'Méthode d’audit et chaîne probatoire', 'Résultats par domaine',
    'Cycles de vie de la facture', 'Cybersécurité', 'Constats significatifs et contradictoire', 'Intégrité du dossier de preuves', 'Conclusion'
  ];
  const annexes = ['Matrice des contrôles', 'Bordereau des pièces et empreintes', 'Matrice cybersécurité', 'Matrice des cycles de vie', 'Constats, contradictoire et contre-audits'];
  const contents = (items, prefix, label) => `<ul>${items.map((title,i)=>`<li><a href="#pa-${prefix}-${i+1}">${label(i)} ${esc(title)}</a></li>`).join('')}</ul>`;
  const scope=client.scope||{}, assessment=lifecycle.assessment||{status:'NOT_STARTED',issues:['Dossier non constitué.'],tests:[],statuses:[],passed:0,total:0};
  const dossier=lifecycle.dossier;
  const cyber=out.cyber||{assessment:assessCyber(null)};
  const ca=cyber.assessment;
  const documentedCyber = ca.tests.filter(t=>t.observed?.trim()).length;
  const cyberConclusion = progressLabels && ca.status === 'NOT_STARTED' && documentedCyber
    ? `${documentedCyber}/${ca.total} domaines avec observations documentées — conclusion à étayer`
    : resultLabel(ca.status);
  const lifecycleConclusion = progressLabels && assessment.status === 'NOT_STARTED' && dossier?.tests.some(t=>t.initial_state?.trim() || t.observed?.trim())
    ? 'Scénarios documentés — démonstration à compléter'
    : resultLabel(assessment.status);
  const cyberRows=()=>ca.tests.map(t=>[t.title,t.references,t.applicability_reason||'À déterminer',progressLabels?cyberReportResult(t):resultLabel(t.effective),t.observed||'Non évalué',t.missing.join(' '),proofNames(t.evidence_ids)]);
  const demo=dossier?.mode==='DEMO'||/DEMO|FICTI|APERÇU/i.test(`${mission.title||''} ${client.name||''}`);
  const report=out.report||{};
  const generatedAt = report.generated_at || out.generated_at;
  const editionDay = generatedAt && Number.isFinite(Date.parse(generatedAt))
    ? new Intl.DateTimeFormat('fr-FR', {dateStyle:'long',timeZone:'UTC'}).format(new Date(generatedAt)) : '—';
  const opinion = out.result?.opinion || 'AUDIT INCOMPLET';
  const resolveEvidence = reportEvidenceIndex(evidences);
  const proofNames=ids=>(ids||[]).map(id=>{const e=resolveEvidence(id);return e?`${e.number} — ${e.original_name}`:`Preuve non retrouvée : ${id}`;}).join(' ; ');
  const groups=[...new Set(chain.map(domain))];
  const significant=chain.filter(r=>r.constat && (r.statut_constat!=='CLOSED'||r.reponse_statut!=='COMPLIANT'||r.actions_correctives||replies.some(x=>x.finding_id===r.constat_id)));
  const pending=chain.filter(r=>!['COMPLIANT','NOT_APPLICABLE'].includes(r.reponse_statut));
  const displayedTest = test => campaignProgress ? lifecycleCaseProgress(test) : resultLabel(test?.effective);
  const testFollowup = test => test.observed || test.exclusion || test.justification || test.missing.join(' ; ') ||
    (campaignProgress && test.initial_state?.trim() ? 'Documenter l’exécution et les preuves associées (annexe D).' : '');
  const statusRow=s=>{const d=assessment.statuses.find(x=>x.code===s.code);const t=assessment.tests.find(x=>x.id===`CDV-${s.code}`);return [s.code,s.label,s.mandatory?'Obligatoire selon événement / cas applicable':'Facultatif',d?.implemented==='YES'?'Déclaré pris en charge':d?.implemented==='NO'?'Non proposé':'À déclarer',displayedTest(t),d?.justification||t?.missing?.join(' ; ')||'',proofNames(t?.evidence_ids)];};
  const lifecycleRows = () => assessment.tests.map(t => {
    const details = [
      ['Situation',t.initial_state],['Déclencheur',t.trigger],['Acteur',t.actor],
      ['Facture',t.invoice_id],['Corrélation',t.correlation_id],['Message',t.message_id],
      ['Horodatage',t.timestamp],['Statut précédent',t.previous_status],['Statut suivant',t.next_status],
      ['Transition',t.transition_rule],['Réception',t.reception],['Restitution SI',t.si_restitution],
      ['Rejeu',t.replay],['Hors ordre',t.out_of_order],['Journal',t.journal_reference],
      ['SHA-256 payload',t.payload_sha256],['Exclusion',t.exclusion],['Justification',t.justification],
      ['Éléments manquants',t.missing.join(' ; ')]
    ].filter(([,v])=>String(v??'').trim()).map(([k,v])=>`${k} : ${v}`).join('\n');
    const progress = campaignProgress ? displayedTest(t) : t.effective === 'NOT_STARTED' && t.initial_state?.trim() && !t.observed?.trim()
      ? 'Scénario préparé — à exécuter' : resultLabel(t.effective);
    return [`${t.id} — ${t.title}`,t.expected,progress,t.observed||'—',details||'—',proofNames(t.evidence_ids)||'—'];
  });
  const official = out.official_reference_editions;
  const prepared = assessment.tests.filter(t=>t.initial_state?.trim()||t.observed?.trim()||t.result!=='NOT_STARTED').length;
  const undeclared = assessment.statuses.filter(t=>t.implemented==='UNKNOWN').length;
  const lifecycleProgress = !dossier ? 'Matrice des cycles de vie à constituer.' : [
    prepared ? `${prepared} scénarios sont documentés.` : 'Les scénarios restent à documenter.',
    assessment.passed
      ? `${assessment.passed} résultats opérationnels sont démontrés sur ${assessment.total} cas.`
      : 'La démonstration opérationnelle reste à établir.',
    assessment.excluded ? `${assessment.excluded} exclusions sont documentées.` : '',
    dossier.mode==='DEMO' ? 'Les résultats proviennent d’un dossier de démonstration.' : ''
  ].filter(Boolean).join(' ');
  const remainingLifecycleChecks = dossier ? [
    undeclared ? `Confirmer les capacités couvertes pour ${undeclared} des ${assessment.statuses.length} statuts du périmètre.` : '',
    !dossier.reference_version?.trim()
      ? official ? 'Rapprocher la version mise en œuvre par la plateforme des éditions publiées au chapitre 2.'
        : 'Confirmer l’édition utilisée pour la mission.'
      : '',
    !dossier.reference_locator?.trim() ? 'Préciser les sections du référentiel examinées.' : '',
    !dossier.scope?.trim() ? 'Préciser le périmètre des essais.' : '',
    !dossier.reviewer?.trim() || !Number.isFinite(Date.parse(dossier.reviewed_at)) ? 'Consigner la revue datée dans la matrice.' : '',
    assessment.tests.some(t=>t.effective==='NOT_STARTED') ? 'Exécuter les scénarios applicables et joindre les messages, journaux ou résultats attendus précisés à l’annexe D.' : ''
  ].filter(Boolean) : [];

  const priority = new Map(['CRITICAL','HIGH','MEDIUM','LOW'].map((key,index)=>[key,index]));
  const essentialFindings = [...significant].sort((a,b)=>(priority.get(a.qualification_retenue)??4)-(priority.get(b.qualification_retenue)??4)).slice(0,5);
  const shorten = (value, size=250) => {
    const words = (value||'').trim().replace(/\s+/g,' ');
    if (words.length <= size) return words;
    const end = words.lastIndexOf(' ',size);
    return words.slice(0,end>0?end:size)+'…';
  };
  const summary = progressLabels ? [...new Set(chain.map(controlResult))].map(label=>[label,chain.filter(r=>controlResult(r)===label).length]) : reportSummary(chain);
  return `<article class="d2fReport${progressLabels ? ' paProgressReport' : ''}${compactAnnexes ? ' paLandscapeAnnexes' : ''}${regulatory ? ' paRegulatory' : ''}">
  <section class="reportCover"><p class="reportBrand">D2F COMPLIANT</p><h1>${regulatory?'Rapport réglementaire d’audit de conformité':interim?'Rapport intermédiaire d’audit de conformité réglementaire':'Rapport d’audit de conformité réglementaire'}</h1><p class="reportSubtitle">PLATEFORME AGRÉÉE — ${demo?'DÉMONSTRATION FICTIVE — NON OPPOSABLE':regulatory?'VERSION DE TRAVAIL — VALIDATION ET SIGNATURE REQUISES':interim?'RAPPORT INTERMÉDIAIRE À VALIDER PAR L’AUDITEUR':editorialLifecycle?'VERSION DE TRAVAIL — VALIDATION ET SIGNATURE REQUISES':'DOSSIER D’AUDIT — À REVOIR ET SIGNER'}</p>
  ${table(['Identification','Dossier'],[
    ['Entité auditée',client.name||'Non renseignée'],...clientIdentityRows(out),['Référence mission',mission.number||mission.id],['Rapport',report.report_number||'Aperçu'],...reportVersionRows(out),
    ['Programme','PA / DGFiP'],...(interim ? [
      ['Période prévisionnelle de la mission',periodLabel(mission.audit_period)],
      ['Période effectivement auditée',interim.audited_period ? periodLabel(interim.audited_period) : 'À confirmer']
    ] : [['Période auditée',periodLabel(mission.audit_period)]]),['Référentiel retenu',mission.referential_version],
    ...(extended ? [['Responsable de l’audit',out.preparation?.letter?.lead_auditor||'À renseigner'],...(compactAnnexes&&out.preparation?.default_auditor ? [['Auditeur par défaut',out.preparation.default_auditor]] : [])] : []),
    ...(editorialLifecycle ? [['Date de rédaction',editionDay]] : [
      ['Modèle',`${template.id} v${template.version}`],['Généré le / par',`${generatedAt||'—'} / ${report.generated_by||out.generated_by||'—'}`],
      ['Version DIAM',`${release.version||'—'} · ${release.buildCommit||'—'}`]
    ])
  ])}<p class="reportNotice">${demo?'Les données de cette mission sont des exemples. Ce document ne certifie aucune plateforme réelle.':regulatory?'Rapport réglementaire et annexes. La revue, l’approbation et la signature de l’auditeur précèdent la remise à la DGFiP.':interim?'Version intermédiaire de travail. La communication au client est soumise à validation par l’auditeur. Le rapport final sera signé électroniquement.':'Document généré à partir des enregistrements de la mission. La revue, le jugement professionnel et la signature de l’auditeur restent nécessaires avant transmission.'}</p></section>
  ${extended ? `<nav class="reportContents" aria-label="Sommaire du rapport"><h2>Sommaire</h2>
  <h3>Rapport</h3>${contents(sections,'chapter',i=>`${i+1}.`)}
  <h3>Annexes</h3>${contents(annexes,'annex',i=>`${String.fromCharCode(65+i)}.`)}</nav>` : ''}
  <section class="reportSection" id="pa-chapter-1"><h2>1. Synthèse exécutive</h2>${coverage ? p(coverage) : ''}<p class="reportOpinion">${editorialLifecycle?'Conclusion provisoire':'Opinion calculée'} : ${esc(opinion)}</p>${editorialLifecycle?'':p(out.result?.reason)}
  ${progressLabels ? `<div class="summaryGrid">${summary.map(([label,count])=>`<div><strong>${count}</strong><span>${esc(label)}</span></div>`).join('')}</div>` : table(['Résultat des contrôles','Nombre'],summary)}
  <h3>Cycles de vie des factures — DGFiP-3.9</h3>${p(editorialLifecycle ? `${lifecycleProgress} Voir le chapitre 5 et l’annexe D.` : `${lifecycleConclusion}. ${assessment.passed}/${assessment.total} cas démontrés ; ${assessment.excluded||0} exclusions documentées. Voir chapitre 5 et annexe D.`)}
  ${!concise&&assessment.issues.length?p(assessment.issues.join(' ')):''}<h3>Cybersécurité</h3>${p(`${cyberConclusion} — ${editorialLifecycle ? '' : ca.issues.join(' ')+' '}Voir chapitre 6 et annexe C.`)}<h3>Points significatifs et limites</h3>${table(['Contrôle','Résultat','Élément à solder'],(concise?essentialFindings:pending).map(r=>[r.reference,controlResult(r),regulatory?observation(r):concise?shorten(r.report_limitation||r.synthese_constat||r.preuves_attendues):r.report_limitation||r.synthese_constat||r.preuves_attendues]))}${concise?p('Les analyses, preuves et actions détaillées sont disponibles aux annexes A à E et dans le dossier technique.'):''}</section>
  <section class="reportSection" id="pa-chapter-2"><h2>2. Périmètre et référentiels</h2><h3>2.1 Périmètre</h3>
  ${table(['Rubrique','Informations'],[['Client',client.name],['Identifiant légal',client.siren||scope.client_legal_identifier],['TVA',scope.client_vat_id],['Pays',client.country],['Adresse',[client.address,scope.client_postal_code,client.city].filter(Boolean).join(', ')],['Périmètre déclaré',scope.declared_scope],['Type d’audit',compactAnnexes ? ({INITIAL:'Audit initial',SURVEILLANCE:'Audit de surveillance',COMPLEMENTARY:'Audit complémentaire',RENEWAL:'Audit de renouvellement'})[mission.audit_type] || mission.audit_type : mission.audit_type],['Notes de mission',interim && mission.audit_type==='INITIAL' && /validité du label/.test(mission.lifecycle_notes||'') ? 'Audit initial. Décision d’immatriculation à confirmer.' : mission.lifecycle_notes]])}
  <h3>2.2 Référentiel officiel et exigences complémentaires</h3>${p(mission.referential_version)}
  <p>Les critères réglementaires et les exigences complémentaires D2F Compliant doivent être distingués. Le référentiel complémentaire ne se substitue pas aux textes officiels. Les versions et localisateurs des critères sont conservés dans la matrice des contrôles.</p>
  ${official ? `<h3>Éditions publiées pour le cadrage</h3>
  ${p(`Catalogue vérifié le ${official.checkedOn}. Les références sont figées dans cette version du rapport.`)}
  ${table(['Référence','Édition publiée','Objet','Source'],official.editions.map(e=>[e.reference,e.edition,e.subject,e.source]))}` : ''}
  ${table(['Cycle de vie','Référence retenue'],[[official?'Version confirmée pour la mission':'Version applicable XP Z12-012 / spécifications',dossier?.reference_version||(official?'Application par la plateforme à confirmer':'À renseigner')],['Document / section / localisateur',dossier?.reference_locator||'À renseigner']])}
  </section>
  <section class="reportSection" id="pa-chapter-3"><h2>3. Méthode d’audit et chaîne probatoire</h2>${coverage ? p(COVERAGE_REFERENCE)+table(['Élément','Information'],coverageRows(interim))+p(coverage) : ''}<p>Mission → contrôle → preuve attendue → pièce collectée et empreinte → analyse → constat → contradictoire → correction → contre-test → décision → rapport.</p>
  ${table(['Étape','Traçabilité attendue'],[['Cadrage','Périmètre, période, référentiels versionnés et exclusions motivées'],['Collecte','Identifiant de pièce, fichier original, déposant, date et SHA-256'],['Tests','Scénario, attendu, observation, acteur, événements et pièces sources'],['Constats','Contrôle, qualification, risque et recommandation de l’auditeur'],['Contradictoire','Réponse datée, traduction française, correction et contre-test'],['Décision','Analyse de l’auditeur, limites, revue et signature']])}
  ${interim ? p('Les pièces documentaires établissent ce qui est décrit. Les preuves d’exécution étayent les résultats observés. Une demande de pièce peut rester ouverte indépendamment de la qualification d’un constat d’audit.') : ''}
  <p>Une empreinte enregistrée atteste l’identité des octets lors du dépôt ; elle ne démontre à elle seule ni la véracité des observations, ni un archivage probant, ni une signature.</p></section>
  <section class="reportSection" id="pa-chapter-4"><h2>4. Résultats par domaine</h2>${coverage ? p(coverage) : ''}${groups.map(g=>{const rows=chain.filter(r=>domain(r)===g);return `<h3>${esc(g)}</h3>${table(['Contrôle','Résultat','Observation / limite'],rows.map(r=>[r.reference,controlResult(r),(regulatory?observation(r):concise?shorten(r.report_limitation||r.consolidated_analysis?.observation||r.synthese_constat||r.analyse_auditeur,175):r.report_limitation||currentAnalysis(r)||r.synthese_constat)]))}`;}).join('')}</section>
  <section class="reportSection" id="pa-chapter-5"><h2>5. Audit des cycles de vie de la facture</h2><h3>5.1 Objet et exigence de contrôle</h3><p>Évaluer les statuts obligatoires et les statuts facultatifs déclarés, leur production, réception, transmission, restitution au SI, les acteurs, transitions, rejeux et traces. Un statut obligatoire doit pouvoir être traité lorsque son événement est applicable ; tous les statuts ne se produisent pas sur chaque facture.</p>${p(dossier?.scope)}
  <h3>5.2 Statuts obligatoires</h3>${table(['Code','Statut','Nature','Périmètre','Résultat','Justification / manque','Pièces'],STATUSES.filter(s=>s.mandatory).map(statusRow))}
  <h3>5.3 Statuts facultatifs</h3><p>Chaque statut déclaré implémenté fait l’objet d’une observation documentée. Les statuts non proposés sont distingués des fonctions auditées. Une déclaration, un modèle vide ou une preuve synthétique ne vaut pas démonstration.</p>
  ${table(['Code','Statut','Nature','Périmètre','Résultat','Justification / manque','Pièces'],STATUSES.filter(s=>!s.mandatory).map(statusRow))}<h3>5.4 Corrélation, idempotence et journalisation</h3>${table(['Test','Scénario','Résultat','Observation / exclusion'],assessment.tests.filter(t=>['PARCOURS','NEGATIF','REJET'].includes(t.kind)).map(t=>[t.id,t.title,displayedTest(t),testFollowup(t)]))}
  <h3>5.5 Encaissement et données de paiement</h3><p>Le paiement transmis (211) est distinct de l’encaissement (212). Le refus métier (210) est distinct du rejet technique ou réglementaire (213). Les tests d’encaissement sont rapprochés de DGFiP-4.1, DGFiP-4.2 et DGFiP-4.3.</p>
  ${table(['Test','Date','Facture initiale','Encaissé cumulé','Solde','Devise','Résultat','Pièces'],assessment.tests.filter(t=>['CDV-212','PAY-212'].includes(t.id)).map(t=>[t.id,t.payment_date,t.invoice_amount,t.payment_amount,t.balance,t.currency,displayedTest(t),proofNames(t.evidence_ids)]))}
  <h3>5.6 Conclusion sur les cycles de vie</h3>${table(['Domaine','Conclusion'],[
    ['Statuts obligatoires',STATUSES.filter(s=>s.mandatory).map(s=>`${s.code} : ${displayedTest(assessment.tests.find(t=>t.id===`CDV-${s.code}`))}`).join(' ; ')],
    ['Statuts facultatifs déclarés',STATUSES.filter(s=>!s.mandatory).map(s=>`${s.code} : ${displayedTest(assessment.tests.find(t=>t.id===`CDV-${s.code}`))}`).join(' ; ')],
    ...DIMENSIONS.map((d,i)=>[d,displayedTest(assessment.tests.find(t=>t.id===`AXE-${i+1}`))])])}
  ${editorialLifecycle
    ? p(lifecycleProgress) + (remainingLifecycleChecks.length ? `<h3>Vérifications à poursuivre</h3><ul>${remainingLifecycleChecks.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>` : '')
      + (dossier?.reviewer && dossier?.reviewed_at ? p(`Revue consignée par ${dossier.reviewer} le ${dossier.reviewed_at}.`) : '')
      + (lifecycle.evidence?.number ? p(`Matrice conservée sous la référence ${lifecycle.evidence.number}.`) : '')
    : p(`Conclusion du dossier : ${lifecycleConclusion}. ${assessment.issues.join(' ')}`) + p(`Revue déclarée : ${dossier?.reviewer||'non renseignée'} — ${dossier?.reviewed_at||'non renseignée'}. Matrice conservée : ${lifecycle.evidence?.number||'non déposée'}.`)}
  </section>
  <section class="reportSection" id="pa-chapter-6"><h2>6. ${esc(CYBER_TITLE)}</h2>
  <h3>6.1 Ancrage DGFiP et attente opérationnelle exprimée le 26 août 2026</h3><p>Les références indiquées dans le modèle du rapport sont conservées dans la matrice. Leur texte, version et applicabilité doivent être vérifiés et renseignés par l’auditeur pour la mission. Une référence non documentée n’est pas présentée comme une obligation vérifiée.</p>
  <h3>6.2 Périmètre de vérification</h3>${table(['Domaine','Périmètre examiné','Applicabilité'],ca.tests.map(t=>[t.title,t.scope,t.applicability_reason]))}
  <h3>6.3 ISO/IEC 27001 : contrôle du certificat, sans duplication de l’audit de certification</h3><p>Le certificat ISO/IEC 27001, sa validité et son périmètre sont examinés séparément de l’effectivité opérationnelle. La certification ne remplace pas les preuves et tests des autres domaines.</p>
  <h3>6.4 Matrice des contrôles de cybersécurité et preuves associées</h3>${table(['Domaine / exigence','Références','Applicabilité','Conclusion','Observation','Éléments à solder','Preuves'],cyberRows())}
  <h3>6.5 Tests opérationnels attendus dans un dossier de production</h3>${table(['Domaine','Preuves attendues','Procédure','Contre-test / décision'],ca.tests.map(t=>[t.title,t.expected,t.procedure,t.countertest]))}
  <h3>6.6 Conclusion cybersécurité</h3>${p(`${cyberConclusion}. ${ca.passed}/${ca.total} domaines démontrés. ${editorialLifecycle?'':ca.issues.join(' ')}`)}${!editorialLifecycle?p(`Matrice : ${cyber.evidence?.number||'non déposée'}. ${cyber.integrity||''}`):''}
  <h3>6.7 Références institutionnelles</h3>${table(['Domaine','Source, version et section vérifiées'],ca.tests.map(t=>[t.title,t.source||'À vérifier pour la mission']))}</section>
  <section class="reportSection" id="pa-chapter-7"><h2>7. Constats significatifs et contradictoire</h2>${concise ? table(['Constat','Contrôle','Qualification','Observation'],essentialFindings.map(r=>[r.constat,r.reference,severity(r),regulatory?observation(r):shorten(r.synthese_constat)]))+p(`${significant.length} constats significatifs. L’annexe E conserve le détail des constats, du contradictoire et des contre-audits.`) : significant.map((r,i)=>`<h3>7.${i+1} ${esc(r.constat)} — ${esc(r.reference)}</h3>${table(['Rubrique','Éléments enregistrés'],[['Qualification / état',`${r.qualification_retenue} / ${r.statut_constat}`],['Constat',r.synthese_constat],['Analyse et risque',r.analyse_auditeur],['Recommandation',r.recommandation],['Actions',r.actions_correctives],['Contre-test / décision de clôture',r.commentaire_cloture||'Non renseigné — la clôture seule ne démontre pas un contre-test'],['Pièces rattachées',r.preuves_associees]])}${table(['Réponse datée','Réponse en français','Traduction validée','Preuve'],replies.filter(x=>x.finding_id===r.constat_id).map(x=>[x.submitted_at,x.message_language==='fr'?x.message:x.french_translation||'Traduction française manquante',x.message_language==='fr'||x.translation_validated?'Oui':'Non',proofNames([x.evidence_id].filter(Boolean))]))}`).join('')||p('Aucun constat significatif sélectionné ; la matrice complète figure en annexe A.')}</section>
  <section class="reportSection" id="pa-chapter-8"><h2>8. Contrôle d’intégrité du dossier de preuves</h2><h3>8.1 Rattachement principal des contrôles</h3>${p(`${chain.filter(r=>r.evidence_ids?.length).length}/${chain.length} contrôles avec au moins une pièce rattachée. ${evidences.length} pièces distinctes dans le bordereau.`)}
  <h3>8.2 Contrôle d’intégrité</h3>${editorialLifecycle ? p('Le bordereau de l’annexe B identifie les pièces et les empreintes relevées lors du dépôt.') : p(`Matrice cycle de vie : ${lifecycle.integrity||'aucune matrice vérifiée'}. Les SHA-256 de l’annexe B sont ceux enregistrés lors du dépôt ; les autres fichiers n’ont pas été relus automatiquement pour cette génération.`)}
  ${editorialLifecycle?'':p('Les états SAE du bordereau sont reproduits tels qu’enregistrés. Une pièce en état DISABLED, PENDING ou FAILED n’est pas présentée comme archivée. Les pièces historiques restent conservées et leur pertinence doit être appréciée par l’auditeur.')}</section>
  <section class="reportSection" id="pa-chapter-9"><h2>9. Conclusion</h2>${coverage ? p(coverage) : ''}${samplingAction ? p(`${samplingAction.id} — ${samplingAction.action} ${samplingAction.criteria}`) : ''}${p(editorialLifecycle ? opinion : `${opinion} — ${out.result?.reason||''}`)}${p(editorialLifecycle ? lifecycleProgress : `Cycles de vie : ${lifecycleConclusion} ; travaux et limites au chapitre 5.`)}
  ${interim ? '<h3>9.1 Plan d’actions consolidé</h3>'+table(['Priorité','Exigence','Action attendue'],(interim.action_plan||[]).map(row=>[row.priority,row.reference,row.action])) : '<h3>9.1 Points restant à solder</h3>'}${concise ? p(`${pending.length} contrôles restent à solder. Les actions et preuves attendues sont détaillées à l’annexe E et dans le dossier technique.`) : table(['Contrôle','Action / limite'],pending.map(r=>[r.reference,r.report_limitation||r.recommandation||r.preuves_attendues]))}
  <h3>9.2 Revue et signature</h3>${interim ? p('L’auditeur valide l’édition intermédiaire avant communication de travail au client. La signature électronique porte sur la version finale approuvée.') : editorialLifecycle ? p('Validation du rapport et signature électronique en attente. La signature devra porter sur le PDF approuvé de cette version.') : p('L’opinion calculée est une aide à la revue. La décision et la signature de l’auditeur portent sur cette version du rapport et son dossier de preuves. Aucune signature ni certification n’est créée par la génération du document.')}</section>
  <section class="reportSection reportAnnex" id="pa-annex-1"><h2>Annexe A — Matrice complète des contrôles</h2>${table(['Référence / intitulé','Critère / source','Niveau','Résultat','Constat','Pièces'],chain.map(r=>[`${r.reference} — ${r.question}`,`${r.attendu_dgfip}\n${r.source||''}`,severity(r),`${controlResult(r)}${r.report_limitation?' — '+r.report_limitation:''}`,`${r.constat} ${regulatory ? observation(r) : r.synthese_constat}${!regulatory&&concise&&currentAnalysis(r)?'\n\n'+currentAnalysis(r):''}`,r.preuves_associees]))}</section>
  <section class="reportSection reportAnnex" id="pa-annex-2"><h2>Annexe B — Bordereau des pièces et empreintes</h2>${table(editorialLifecycle?['Pièce / fichier','Contrôles','Date de dépôt','SHA-256']:['Pièce / fichier','Contrôles','Déposé le / par','SHA-256 complet','Archivage'],evidences.map(e=>[`${e.number} — ${e.original_name}`,chain.filter(r=>r.evidence_ids?.includes(e.id)).map(r=>r.reference).join(', ')||'Pièce transverse non rattachée',editorialLifecycle?(e.uploaded_at||'').slice(0,10):`${e.uploaded_at||''} / ${e.uploaded_by||''}`,e.sha256,...(editorialLifecycle?[]:[`${e.archive_status||'Non renseigné'} ${e.archive_id||''}`])]))}</section>
  <section class="reportSection reportAnnex" id="pa-annex-3"><h2>Annexe C — Matrice de couverture cybersécurité</h2>${table(['Domaine / exigence','Références','Applicabilité','Conclusion','Observation','Éléments à solder','Preuves'],cyberRows())}${table(['Domaine','Action attendue','Responsable','Échéance','Revue'],ca.tests.map(t=>[t.title,t.recommendation,t.owner,t.due_date,`${t.reviewer||''} ${t.reviewed_at||''}`]))}</section>
  <section class="reportSection reportAnnex" id="pa-annex-4"><h2>Annexe D — Matrice des tests de cycle de vie</h2>${compactAnnexes ? table(['Cas','Attendu','Résultat retenu','Observé','Détails et éléments à solder','Pièces sources'],lifecycleRows()) : assessment.tests.map(t=>`<h3>${esc(t.id)} — ${esc(t.title)}</h3>${table(['Champ','Valeur'],[['Attendu',t.expected],['Résultat déclaré / retenu',`${resultLabel(t.result)} / ${resultLabel(t.effective)}`],['Observé',t.observed],['Situation / déclencheur',`${t.initial_state||''} / ${t.trigger||''}`],['Acteur',t.actor],['Facture / corrélation',`${t.invoice_id||''} / ${t.correlation_id||''}`],['Message / horodatage',`${t.message_id||''} / ${t.timestamp||''}`],['Transitions',`${t.previous_status||''} → ${t.next_status||''} ; ${t.transition_rule||''}`],['Réception / restitution SI',`${t.reception||''} / ${t.si_restitution||''}`],['Rejeu / hors ordre',`${t.replay||''} / ${t.out_of_order||''}`],['Journal',t.journal_reference],['Pièces sources',proofNames(t.evidence_ids)],['SHA-256 payload',t.payload_sha256],['Exclusion / manques',t.exclusion||t.justification||t.missing.join(' ; ')]])}`).join('')}</section>
  ${extended ? `<section class="reportSection reportAnnex" id="pa-annex-5"><h2>Annexe E — Constats, contradictoire et contre-audits</h2>
  ${table(['Contrôle / constat','Qualification / état','Constat et recommandation','Correction et contre-test','Pièces'],chain.filter(r=>r.constat).map(r=>[
    [`${r.reference} — ${r.constat}`,compactAnnexes&&r.auditeur_constat?`Auditeur : ${r.auditeur_constat}`:''].filter(Boolean).join('\n'),`${severity(r)} / ${r.statut_constat}`,[r.consolidated_analysis?.observation || r.synthese_constat,currentRecommendation(r)].filter(Boolean).join('\n'),
    [r.actions_correctives,r.commentaire_cloture].filter(Boolean).join('\n'),r.preuves_associees
  ]))}
  <h3>Réponses au contradictoire</h3>${table(['Constat','Date','Original','Traduction française validée','Pièce'],replies.map(r=>[
    chain.find(q=>q.constat_id===r.finding_id)?.constat||r.finding_id,r.submitted_at,r.message,
    r.message_language==='fr'?r.message:r.translation_validated?r.french_translation:'À valider',proofNames([r.evidence_id].filter(Boolean))
  ]))}
  <h3>Contre-audits</h3>${table(['Constat initial / revue','Auditeur / date','Observation / décision','Pièces initiales','Pièces de la revue'],(out.finding_reviews||[]).map(({details:d,actor,created_at})=>[
    [d.reference,d.baseline?.number,d.baseline?.summary].filter(Boolean).join('\n'),`${d.reviewer||actor||'—'} / ${created_at||'—'}`,
    [d.observation,({MAINTAINED:'Écart maintenu',CORRECTED:'Correction démontrée',MORE_WORK:'Travaux à compléter'})[d.outcome]].filter(Boolean).join('\n'),
    (d.baseline?.evidence||[]).map(e=>`${e.number} — ${e.original_name}`).join('\n'),(d.evidence||[]).map(e=>`${e.number} — ${e.original_name}`).join('\n')
  ]))}</section>` : ''}
  <footer>D2F Compliant · Audit &amp; Compliance · ${esc(report.report_number||'Aperçu')}${editorialLifecycle?'':` · modèle ${template.version}`}</footer></article>`;
}
export function standaloneReport(out, css='',kind='audit') {
  const suffix=({technical:'Dossier technique',client:'Rapport intermédiaire client'})[kind] || 'Rapport d’audit';
  const number = String(out.report?.report_number || '').match(/^RAP-\d{4}-[A-F\d]{8}$/)?.[0] || 'DIAM';
  const printReference = `@media print { @page { @bottom-left { content:"${number}"; font:8pt Arial,sans-serif; color:#617486; } } .d2fReport footer { display:none; } }`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(out.report?.report_number||'DIAM')} - ${suffix}</title><style>${css}
${printReference}</style></head><body>${structuredReportHtml(out,kind)}</body></html>`;
}
