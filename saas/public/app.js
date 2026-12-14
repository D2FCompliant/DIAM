import {bindActionRegister} from "./action-register-ui.mjs";
import {bindReportWorkspace, serializePriorities} from "./report-workspace.mjs";
import {coverageSummary} from "./audit-coverage.mjs";
import { bindConsolidation } from "./control-consolidation.mjs";
import {readInterimDetails} from "./report-interim.mjs";
import {CLIENT_EDITIONS, editionTextNodes, translateAuditText, translationSegments} from "./report-client-edition.mjs";
import {bindCounterAudit} from './counter-audit-ui.mjs';
let counterAudit;
import {bindControlDocuments} from './control-documents.mjs';
let controlDocumentsWorkspace;
import {expandDossierFiles} from './dossier-files.mjs';
let preparedQuestions=[];
let navigationEpoch=0;
let controlBusy=false;
let answerBaseline='',findingBaseline='',treatmentBaseline='';
const answerFields=['answerStatus','clientAnswer','auditorAnalysis'];
const findingFields=['findingSummary','retainedQualification','recommendation','findingAuditor'];
const defaultAuditor=()=>state.auditIdentity?.default_auditor||'';
const qualificationField = 'retainedQualification';
const qualificationIndex = findingFields.indexOf(qualificationField);
function renderQualificationState() {
  const pending = $('qualificationSaveState');
  if (pending) pending.hidden = !findingBaseline ||
    $(qualificationField).value === JSON.parse(findingBaseline)[qualificationIndex];
}
const snapshot=ids=>JSON.stringify(ids.map(id=>document.getElementById(id)?.value||''));
function controlDirty(){return Boolean(state.selected&&answerBaseline&&(snapshot(answerFields)!==answerBaseline||snapshot(findingFields)!==findingBaseline||$('findingStatus').value!==treatmentBaseline||$('evidenceFile').files?.length));}
function allowControlLeave(){if(!controlDirty())return true;if(!confirm('Des saisies de ce contrôle ne sont pas enregistrées. Quitter sans les enregistrer ?'))return false;const q=state.selected;for(const [id,key] of Object.entries({answerStatus:'recorded_reponse_statut',clientAnswer:'reponse_client',auditorAnalysis:'analyse_auditeur',findingSummary:'synthese_constat',retainedQualification:'qualification_retenue',recommendation:'recommandation',findingAuditor:'auditeur_constat',findingStatus:'statut_constat'}))$(id).value=q[key]||(id==='answerStatus'?q.reponse_statut||'NOT_STARTED':id==='findingStatus'?'OPEN':'');$('evidenceFile').value='';answerBaseline=snapshot(answerFields);findingBaseline=snapshot(findingFields);treatmentBaseline=$('findingStatus').value;renderQualificationState();return true;}
function renderControlNavigation(){
 const index=state.chain.findIndex(q=>q.question_id===state.selected?.question_id);
 $('controlPosition').textContent=index<0?'Choisir un contrôle':`Contrôle ${index+1} sur ${state.chain.length}`;
 const {started, awaitingDecision} = auditProgress(state.chain);
 const label = started === 1 ? 'contrôle entamé' : 'contrôles entamés';
 $('controlProgress').textContent = `${started} ${label} sur ${state.chain.length} · ${awaitingDecision} en attente de décision`;
 $('controlJump').innerHTML=state.chain.map((q,i)=>`<option value="${i}">${escapeHtml(q.reference)} — ${escapeHtml(q.question)}</option>`).join('');$('controlJump').value=String(index);
 for(const id of ['controlPrevious','controlNext','controlJump','controlList','controlSaveNext','saveAnswer','saveFinding','closeFinding','uploadEvidence','analyzeControlGap','useControlGapProposal'])if($(id))$(id).disabled=controlBusy||index<0;
 for(const id of ['draftControlAnalysis','draftFinding','attachControlDocument','existingControlDocument'])if($(id))$(id).disabled=controlBusy||index<0;
 for(const id of [...answerFields,...findingFields,'findingStatus','evidenceFile'])$(id).disabled=controlBusy;
 $('controlPrevious').disabled=controlBusy||index<=0;$('controlNext').disabled=controlBusy||index<0||index>=state.chain.length-1;
 renderEvidenceReuseAction();
 $('controlSaveNext').textContent = 'Enregistrer et aller au prochain point à traiter';
}
async function controlAction(fn){if(controlBusy)return;controlBusy=true;renderControlNavigation();try{await run(fn,'actionStatus');}finally{controlBusy=false;renderControlNavigation();}}
async function saveAndNextControl() {
  const id = state.selected?.question_id;
  if ($('evidenceFile').files?.length) throw Error('Verse la preuve choisie avant de passer au contrôle suivant.');
  if (snapshot(findingFields) !== findingBaseline && !$('findingSummary').value.trim()) {
    throw Error('Renseigne la synthèse du constat avant de l’enregistrer.');
  }
  await saveAnswer();
  if (snapshot(findingFields) !== findingBaseline) await saveFinding();
  if ($('findingStatus').value !== treatmentBaseline) await updateFindingStatus();
  const index = state.chain.findIndex(q => q.question_id === id);
  const next = nextAuditControl(state.chain, index);
  if (next >= 0) {
    selectQuestion(next, true);
    setStatus('Contrôle précédent enregistré.', 'success');
  } else {
    setStatus('Contrôle enregistré. La revue de la mission reste à effectuer.', 'success');
  }
}
import {bindProgramBuilder} from './program-builder.mjs';
import {sameClientIdentity} from './client-identity.mjs';
import {bindAuditPreparation} from './audit-preparation-ui.mjs';
let auditPreparation;
let dossierWorkspace;
import {bindReferenceLibrary} from './reference-library-ui.mjs';
import {auditControlReason, auditProgress, bindGuide, nextAuditControl} from './audit-guide.mjs';
import {extractVerifiedText} from './document-text.mjs';
import {controlGapProposal} from './documentary-review.mjs';
import {proposalHtml, proposalText} from './audit-proposal.mjs';
import {bindNormativeRubrics} from './normative-rubrics-ui.mjs';
let auditGuide;
let normativeWorkspace;
import {bindDossier} from './dossier-ui.mjs';
import {bindCyber} from './cyber-ui.mjs';
import { periodDates, periodLabel } from "./audit-period.mjs";
import { structuredReportHtml, standaloneReport } from "./report-template.mjs";
import { bindLifecycle, downloadFile } from "./lifecycle-ui.mjs";
let lastReport = null;
let reportWorkspace;
let actionRegister;
let reportExportBusy = false;
let lastReportPreview;
let missionEpoch = 0;
const $ = (id) => document.getElementById(id);
let state = { missions: [], missionId: "", chain: [], pieces: null, selected: null, documents: [], suggestions: [], clientFindings: [], selectedClientFinding: null, d2fClients: [], d2fImportedClientUpdatedAt: "", auditors: [], auditorAssignments: [], clientToken: "", clientPortal: false, demo: false, activeTab: "dashboard", authenticated: false, actor: "", authRole: "" };

const DEMO_BASELINE = {
  label: "Aperçu local — DGFiP audit guide v1.3 + PDP Integrity v3.2",
  checkedAt: "2026-09-02"
};

let appRelease = {
  name: "DIAM SaaS",
  version: "1.25.0",
  release: "Référentiels de cabinet et préparation documentaire",
  schemaVersion: "202612140001_normative_rls",
  buildCommit: "local-v1.25.0",
  versioningPolicy: "ISO 9001 / SemVer DIAM : patch=correction, minor=évolution fonctionnelle compatible, major=rupture ou refonte structurante"
};

const AUDIT_PROGRAMS = {
  PA_DGFIP: {
    id: "PA_DGFIP",
    label: "PA / DGFiP + PDP Integrity",
    shortLabel: "PA",
    defaultTitle: "Audit de conformité PA",
    expectedControls: 33
  },
  SC_RLFC: {
    id: "SC_RLFC",
    label: "SC / Solution Compatible RLF-C",
    shortLabel: "SC",
    defaultTitle: "Audit de conformité SC",
    expectedControls: 62
  },
  CUSTOM_CDC: {
    id: "CUSTOM_CDC",
    label: "Audit personnalisé / référentiel libre",
    shortLabel: "LIBRE",
    defaultTitle: "Audit personnalisé",
    expectedControls: 0
  }
};

const DEMO_CHAIN = [
  {
    question_id: "demo-dgfip-gouvernance",
    reference: "DGFiP-1.1",
    question: "Gouvernance du dispositif PA",
    attendu_dgfip: "La plateforme doit démontrer que le périmètre, les responsabilités, les habilitations et le pilotage du dispositif sont maîtrisés et documentés.",
    preuves_attendues: "Dossier de candidature DGFiP, organigramme, RACI, procédures de gouvernance, comités, délégations, registre des habilitations, comptes rendus de revue.",
    checklist: [
      "Vérifier que le périmètre déclaré correspond aux services réellement opérés.",
      "Contrôler la cohérence entre responsabilités, procédures et preuves opérationnelles.",
      "Identifier les écarts entre candidature DGFiP et fonctionnement observé."
    ],
    qualification_base: "HIGH",
    qualification_retenue: "HIGH",
    reponse_statut: "NOT_STARTED",
    reponse_client: "",
    analyse_auditeur: "",
    constat: "",
    synthese_constat: "",
    statut_constat: "",
    recommandation: "",
    preuves_associees: ""
  },
  {
    question_id: "demo-tracabilite",
    reference: "DGFiP-2.3",
    question: "Traçabilité, journaux et piste d’audit",
    attendu_dgfip: "Les événements significatifs doivent être journalisés, horodatés, protégés, exploitables et conservés pour permettre la reconstitution des traitements.",
    preuves_attendues: "Politique de journalisation, exports de logs, schéma des événements, preuve d’horodatage, matrice d’accès aux journaux, tests de restitution, procédure de conservation.",
    checklist: [
      "Comparer les journaux disponibles avec les événements attendus.",
      "Vérifier l’intégrité et la non-altération des journaux.",
      "Tester la capacité à restituer une chaîne de traitement complète."
    ],
    qualification_base: "CRITICAL",
    qualification_retenue: "CRITICAL",
    reponse_statut: "PARTIALLY_COMPLIANT",
    reponse_client: "Le client indique disposer de journaux applicatifs et de journaux d’accès.",
    analyse_auditeur: "À compléter avec exports réels et test de reconstitution.",
    constat: "Ouvert",
    synthese_constat: "Preuves de restitution de piste d’audit non encore versées.",
    statut_constat: "OPEN",
    recommandation: "Fournir un export horodaté complet et une procédure de conservation.",
    preuves_associees: "Aucune preuve liée"
  },
  {
    question_id: "demo-rapport",
    reference: "DGFiP-RAPPORT",
    question: "Rapport final et evidence book",
    attendu_dgfip: "Le rapport doit présenter la méthode, le périmètre, les travaux réalisés, les constats, l’opinion, les réserves éventuelles et les preuves associées.",
    preuves_attendues: "Plan de mission, matrice des contrôles, réponses client, constats validés, evidence book, certificat, revue qualité, lettre d’affirmation si applicable.",
    checklist: [
      "S’assurer que chaque opinion est rattachée à des preuves.",
      "Vérifier que les réserves et non-conformités sont explicites.",
      "Contrôler la lisibilité du rapport pour une revue DGFiP."
    ],
    qualification_base: "HIGH",
    qualification_retenue: "HIGH",
    reponse_statut: "NOT_STARTED",
    reponse_client: "",
    analyse_auditeur: "",
    constat: "",
    synthese_constat: "",
    statut_constat: "",
    recommandation: "",
    preuves_associees: ""
  }
];

async function api(path, options = {}) {
  if (state.demo) throw new Error("Mode aperçu local : lance l'API Cloudflare Worker pour utiliser la base Supabase et les exports réels.");
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.auth_required || res.status === 401) showLogin(data);
    throw new Error(friendlyApiError(data, res.status));
  }
  return data;
}

function friendlyApiError(data, status) {
  const raw = String(data?.error || data?.message || data?.details || JSON.stringify(data || {}));
  if (/client_access_token/i.test(raw)) return "Impossible de créer la mission : la migration Supabase du token client manque. Applique 202609020010_global_reference_documents.sql puis réessaie.";
  if (/document_scope/i.test(raw)) return "Impossible de gérer les référentiels transverses : la migration Supabase 202609020010_global_reference_documents.sql n’est pas encore appliquée.";
  if (/duplicate key|23505|already exists/i.test(raw)) return "Ce document existe déjà. Sélectionne sa ligne dans le registre puis clique “Analyser le document sélectionné”.";
  if (/OPENAI_API_KEY.*(?:absente|missing|not configured)|invalid_api_key/i.test(raw)) return "Analyse assistée indisponible : clé OpenAI absente ou invalide côté Cloudflare.";
  if (/storage|bucket|diam-documents/i.test(raw)) return "Dépôt impossible : vérifie que le bucket Supabase Storage `diam-documents` existe et que la clé service role est configurée côté Cloudflare.";
  if (/relation .* does not exist|42P01/i.test(raw)) return "Base Supabase incomplète : applique les migrations SQL DIAM dans l’ordre depuis le dossier saas/supabase/migrations.";
  return raw || `Erreur API ${status}`;
}

function setStatus(text, type = "info", targetId = "actionStatus") {
  const el = $(targetId);
  if (!el) return;
  el.textContent = text;
  el.style.color = type === "error" ? "#b42318" : type === "success" ? "#067647" : "#0d3b66";
}

async function init() {
  bindEvents();
  const initialNavigationEpoch=navigationEpoch;
  const params = new URLSearchParams(location.search);
  if (params.get("portal") === "client") {
    state.clientPortal = true;
    state.missionId = params.get("mission_id") || "";
    state.clientToken = params.get("token") || "";
    enterClientPortalMode();
  }
  try {
    if (!state.clientPortal) {
      const auth = await fetch("/api/auth/me").then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }));
      if (!auth.ok) {
        showLogin(auth.data);
        renderVersionStack(appRelease);
        return;
      }
      state.authenticated = true;
      state.actor = auth.data.actor || "";
      hideLogin();
    }
    const boot = await api("/api/bootstrap");
    $("runtimeMode").textContent = "API connectée";
    $("runtimeMode").className = "modePill ok";
    appRelease = boot.app || appRelease;
    state.authRole = boot.auth?.role || "";
    applyAccessUi(Boolean(boot.auth?.full_access));
    $("baseline").textContent = `${boot.baseline.label} - sources vérifiées ${boot.baseline.checkedAt}`;
    renderVersionStack(appRelease);
    if (state.clientPortal) {
      await loadClientFindings();
      await auditPreparation.load();
      showTab("client", { scroll: false });
    } else {
      await loadMissions();
      if (boot.auth?.full_access) await loadAuditorAdmin();
      if (navigationEpoch === initialNavigationEpoch) openConduct();
    }
  } catch (e) {
    showInitializationFailure(e);
  }
}

function bindEvents() {
  actionRegister = bindActionRegister({
    root:$("reportPlanActions"), api, mission:()=>state.missionId, proofUrl:proofContentUrl,
    draftRows:()=>reportWorkspace?.hasPendingLegacy(),
    control:async id=>{
      if (!state.chain.some(row=>row.question_id===id)) await loadChain();
      const index = state.chain.findIndex(row=>row.question_id===id);
      if (index < 0) return setStatus("Contrôle absent de la grille actuelle.","error","reportStatus");
      if (showTab("detail") !== false) selectQuestion(index);
    }
  });
  reportWorkspace = bindReportWorkspace({root:$("reportCard"), storage:globalThis.localStorage,
    status:(text,type)=>setStatus(text,type,"reportStatus"),
    onTab:id=>{
      if (id === "reportTabDocuments") renderReportPreview();
      if (id === "reportTabActions") actionRegister.load();
    }});
  $("reportExportType").onchange = () => { renderExportOptions(); renderReportPreview(); };
  $("reportExportLanguage").onchange = renderExportOptions;
  $("reportExport").onclick = () => run(exportSelectedReport,"reportExportStatus");
  document.addEventListener("click", event => {
    const path = event.composedPath();
    for (const popup of document.querySelectorAll("details[data-dismiss-on-outside][open]")) {
      if (!path.includes(popup)) popup.open = false;
    }
  }, {capture:true});

  window.addEventListener('beforeunload',event=>{if(controlDirty()){event.preventDefault();event.returnValue='';}});
  if ($("loginForm")) $("loginForm").onsubmit = (event) => {
    event.preventDefault();
    run(login, "loginStatus");
  };
  if ($("logoutButton")) $("logoutButton").onclick = () => run(logout, "createStatus");
  for (const tab of document.querySelectorAll("[data-tab]")) {
    tab.onclick = () => showTab(tab.dataset.tab);
  }
  for (const button of document.querySelectorAll('#auditSubmenu button')) {
    button.addEventListener('click', () => { $('auditSubmenu').open = false; });
  }
  $("createMission").onclick = () => run(createMission, "createStatus");
  $("topNewMission").onclick = () => prepareNewMission({ blank: true });
  $("topDgfipFile").onclick = () => run(prepareDgfipAnalysis, "createStatus");
  $("topReport").onclick = () => run(openMissionReport, "reportStatus");
  $("editMissionContext").onclick = () => showTab("mission_form");
  $("missionPlanning").onclick = () => $("openAuditPlanning").click();
  $("openGuide").onclick = () => openConduct();
  $("updateMissionProfile").onclick = () => run(updateMissionProfile, "createStatus");
  $("correctInitialAudit").onclick = () => run(correctInitialAudit, "createStatus");
  $("prepareDgfipAnalysis").onclick = () => run(prepareDgfipAnalysis, "createStatus");
  $("adminPrepareCustomAudit").onclick = () => prepareCustomAuditFromAdmin();
  $("adminOpenGlobalLibrary").onclick = () => prepareGlobalLibrary();
  $("adminOpenGlobalLibrary2").onclick = () => prepareGlobalLibrary();
  $("adminAddMissionDocs").onclick = () => run(prepareMissionDocuments, "adminStatus");
  $("adminOpenDgfipFile").onclick = () => run(prepareDgfipAnalysis, "adminStatus");
  $("inviteAuditor") && ($("inviteAuditor").onclick = () => run(inviteAuditor, "auditorAdminStatus"));
  $("assignAuditor") && ($("assignAuditor").onclick = () => run(assignAuditorToMission, "auditorAdminStatus"));
  $("openMission").onclick = () => run(() => openMission($("missionSelect").value), "createStatus");
  $("copyClientLink").onclick = () => run(copyClientLink, "createStatus");
  $("searchD2FClients").onclick = () => run(searchD2FClients, "d2fSyncStatus");
  $("importD2FClient").onclick = () => run(importD2FClient, "d2fSyncStatus");
  $("auditProgram").onchange = () => applyAuditProgramDefaults();
  $("refreshMissions").onclick = () => run(loadMissions, "createStatus");
  $("reload").onclick = () => run(refreshAll, "createStatus");
  $("deleteMission").onclick = () => run(deleteMission, "createStatus");
  $("saveAnswer").onclick = () => controlAction(saveAnswer);
  $(qualificationField).addEventListener('change', renderQualificationState);
  $("saveFinding").onclick = () => controlAction(saveFinding);
  $("closeFinding").onclick = () => controlAction(updateFindingStatus);
  $("uploadEvidence").onclick = () => controlAction(uploadEvidence);
  $("existingControlEvidence").onchange = renderEvidenceReuseAction;
  $("reuseControlEvidence").onclick = () => controlAction(reuseControlEvidence);
  $("analyzeControlGap").onclick = () => controlAction(analyzeControlGap);
  $("useControlGapProposal").onclick = () => controlAction(applyControlGapProposal);
  $("auditorAnalysis").addEventListener("input", clearControlGapProposal);
  $('controlPrevious').onclick=()=>selectQuestion(state.chain.findIndex(q=>q.question_id===state.selected?.question_id)-1);
  $('controlNext').onclick=()=>selectQuestion(state.chain.findIndex(q=>q.question_id===state.selected?.question_id)+1);
  $('controlJump').onchange=()=>{selectQuestion(Number($('controlJump').value));renderControlNavigation();};
  $('controlList').onclick=()=>showTab('audit');
  $('controlSaveNext').onclick=()=>controlAction(saveAndNextControl);
  $("backToReportTop").onclick = () => {
    $("reportCard").scrollTop = 0;
    $("reportCard").querySelector(".reportWorkspace").scrollTop = 0;
    $("reportWorkspaceHeading").focus({preventScroll:true});
  };
  $("generateReport").onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await run(generateReport, "reportStatus"); }
    finally { button.disabled = !state.missionId; }
  };
  $("clientPublicationForm").onsubmit = event => {
    event.preventDefault();
    run(()=>saveClientPublication(false),"clientPublicationStatus");
  };
  $("revokeClientPublication").onclick = () => run(()=>saveClientPublication(true),"clientPublicationStatus");

  let resumeMissionDraft=false;
  const programBuilder=bindProgramBuilder({api,run,onPrepare:definition=>prepareCustomDefinition(definition,{
    preserveDraft:resumeMissionDraft&&!state.missionId
  })});
  const referenceLibrary=bindReferenceLibrary({api,run,showTab,onAdmin:()=>{resumeMissionDraft=false;},
    onUse:id=>run(()=>programBuilder.open(id),'programStatus')});
  $("startOwnReference").onclick=()=>{
    resumeMissionDraft=!state.missionId;
    return run(referenceLibrary.open,'referenceStatus');
  };
  auditPreparation=bindAuditPreparation({api,getMission:()=>state.missionId,getClient:()=>({portal:state.clientPortal,token:state.clientToken}),showTab,run,onIdentity:plan=>{state.auditIdentity={lead_auditor:plan.letter.lead_auditor,default_auditor:plan.default_auditor};}});
  auditGuide=bindGuide({getMission:currentMission,getMissions:()=>state.missions,openMission,showTab,run});
  document.querySelector('[data-tab="guide"]').onclick = () => auditGuide.open();
  document.querySelector('[data-tab="detail"]').onclick = () => openConduct();
  $("changeActiveMission").onclick=()=>run(()=>auditGuide.open(),"guideStatus");
  controlDocumentsWorkspace=bindControlDocuments({api,getMission:()=>state.missionId,getSelected:()=>state.selected,getAnalysis:()=>$('auditorAnalysis').value,setAnalysis:v=>{$('auditorAnalysis').value=v;clearControlGapProposal();},getFinding:()=>$('findingSummary').value,setFinding:(summary,recommendation)=>{$('findingSummary').value=summary;$('recommendation').value=recommendation;},act:controlAction,refresh:async()=>{await loadChain();clearControlGapProposal();}});
  dossierWorkspace=bindDossier({api,getControl:id=>state.chain.find(q=>q.question_id===id),controlLabel,getReferenceIds:()=>new Set(state.chain.flatMap(q=>(q.source||'').match(/[a-f0-9]{8}-[a-f0-9-]{27}/gi)||[])),getMission:()=>state.missionId,getProgram:()=>auditProgramFromMission(currentMission()||{}).id,run,showTab,openControl:(item,job)=>{const index=state.chain.findIndex(q=>q.question_id===item.question_id);if(index>=0){selectQuestion(index);if(state.selected?.question_id===item.question_id)controlDocumentsWorkspace.open(state.selected,job).catch(e=>setStatus(e.message,'error'));}}});
  const openAuditControl = async (reference, focus = "counterAudit") => {
    const epoch = missionEpoch;
    await loadChain();
    if (epoch !== missionEpoch) return;
    const index = state.chain.findIndex(control => control.reference === reference);
    if (index < 0) throw Error("Contrôle introuvable dans cette mission.");
    selectQuestion(index);
    if (state.selected?.reference === reference) $(focus).scrollIntoView({block:"center"});
  };
  bindCyber({ api, getMission: () => state.missionId, getActor: () => state.actor, defaultAuditor, run, showTab, refresh: loadChain, openAuditControl });
  bindLifecycle({ api, getMission: () => state.missionId, defaultAuditor, run, showTab, refresh: loadChain, openAuditControl });
  counterAudit = bindCounterAudit({
    api, getMission: () => state.missionId, getSelected: () => state.selected, defaultAuditor,
    getProofs: () => state.pieces?.proofs || state.selected?.preuves || [], contentUrl: proofContentUrl,
    act: controlAction, reportError: message => setStatus(message, "error")
  });
  normativeWorkspace=bindNormativeRubrics({api,missionId:()=>state.missionId});
  $("loadLastReport").onclick = () => run(loadLastReport, "reportStatus");
  $("reportPlan").onclick = () => $("openAuditPlanning").click();
  $("reportControls").onclick = () => showTab("audit");
  $("reportVersions").onchange = event => {
    if (event.target.value) run(() => loadLastReport(event.target.value), "reportStatus");
  };
  $("reportSignatureControl").onclick = () => run(async () => {
    const reference = state.chain.find(control => ["DGFiP-RAPPORT", "SC-RAPPORT"].includes(control.reference))?.reference;
    if (!reference) throw Error("Aucun contrôle de signature pour ce programme.");
    await openAuditControl(reference, "evidenceFile");
  }, "reportStatus");
  for (const [form, field, kind] of [
    ["signedReportForm", "signedReportFile", "SIGNED_PDF"],
    ["signatureValidationForm", "signatureValidationFile", "SIGNATURE_VALIDATION"],
    ["clientEditionForm", "clientEditionFile", "CLIENT_PDF"]
  ]) {
    $(form).onsubmit = event => {
      event.preventDefault();
      run(() => uploadReportDocument($(form), $(field), kind), kind === "CLIENT_PDF" ? "clientEditionStatus" : "reportStatus");
    };
  }
  consolidationPanel = bindConsolidation({panel:$("controlConsolidation"),getControl:()=>state.selected,api,escape:escapeHtml});
  $("addMissionLot").onclick = () => {
    if (!state.missionId || showTab("documents") === false) return;
    $("auditDocumentType").value = "OTHER";
    setStatus("Choisis les fichiers ou le ZIP, puis clique sur « Ajouter les pièces ».", "info", "documentStatus");
    $("auditDocumentFile").focus();
  };
  $("uploadAuditDocument").onclick = async () => {
    const button = $("uploadAuditDocument");
    button.disabled = true;
    try {
      await run(() => uploadAuditDocument({ preserveExisting: true }), "documentStatus");
    } finally {
      button.disabled = false;
    }
  };
  $("uploadAndAnalyzeDocument").onclick = () => run(uploadAndAnalyzeDocument, "documentStatus");
  $("analyzeAuditDocument").onclick = () => run(analyzeAuditDocument, "documentStatus");
  $("promoteSuggestion").onclick = () => run(promoteSuggestion, "documentStatus");
  $("rejectSuggestion").onclick = () => run(rejectSuggestion, "documentStatus");
  $("submitClientReply").onclick = () => run(submitClientReply, "clientStatus");
  for (const button of document.querySelectorAll("[data-doc-type]")) {
    button.onclick = () => {
      $("auditDocumentType").value = button.dataset.docType;
      setStatus(`Type de dépôt sélectionné : ${documentTypeLabel(button.dataset.docType)}. Choisis un ou plusieurs fichiers, puis clique “Déposer”.`, "info", "documentStatus");
      $("auditDocumentFile")?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
  }
  $("missionSelect").onchange = () => run(() => openMission($("missionSelect").value), "createStatus");
  $("clientCountry").addEventListener("input", syncCountryIdentifierFields);
  $("clientCountry").addEventListener("change", syncCountryIdentifierFields);
  for (const id of ["clientName", "siren", "legalIdentifier", "vatId", "clientAddress", "clientAddressLine2", "clientPostalCode", "clientCity", "clientEmail", "clientPhone", "clientLanguage", "d2fSuiteClientId", "d2fSuiteCaseUrl", "declaredScope"]) {
    $(id)?.addEventListener("input", () => {
      if (state.missionId) setStatus("Modifications manuelles non enregistrées. Clique “Enregistrer les modifications manuelles”.", "info", "createStatus");
    });
  }
  syncCountryIdentifierFields();
  showTab("dashboard", { scroll: false });
}

function prepareNewMission(options = {}) {
  if(showTab("mission_form")===false)return false;
  if (options.blank) {
    missionEpoch++;
    state.missionId = "";
    state.selected = null;
    state.chain = [];
    lastReport = null;
    $("report").replaceChildren();
    renderReportVersions([]);
    renderChain();
    setMissionDependentEnabled(false);
    resetMissionForm();
    if ($("missionSelect")) $("missionSelect").value = "";
    renderMissionList();
    renderClientFacts();
    $("opinion").innerHTML = "<strong>Nouveau brouillon d’audit</strong><br>Aucune mission existante n’est modifiée tant que tu ne cliques pas “Créer mission + questionnaire”.";
  }
  $("clientName")?.focus();
  setStatus("Nouveau brouillon : renseigne/import le client, choisis le programme PA, SC ou personnalisé, puis clique “Créer mission + questionnaire”. Aucune mission existante n’est active.", "info", "createStatus");
}

function resetMissionForm() {
  renderMissionAuditType(null);
  $("clientName").value = "";
  $("siren").value = "";
  $("legalIdentifier").value = "";
  $("vatId").value = "";
  $("auditProgram").value = "PA_DGFIP";
  $("customAuditTypeName").value = "";
  $("customReferentials").value = "";
  $("customControlsText").value = "";preparedQuestions=[];
  $("missionTitle").value = AUDIT_PROGRAMS.PA_DGFIP.defaultTitle;
  $("auditPeriodStart").value = "";
  $("auditPeriodEnd").value = "";
  $("clientCountry").value = "France";
  $("clientAddress").value = "";
  $("clientAddressLine2").value = "";
  $("clientPostalCode").value = "";
  $("clientCity").value = "";
  $("clientEmail").value = "";
  $("clientPhone").value = "";
  $("clientLanguage").value = "fr";
  $("dgfipApplicationStatus").value = "UNKNOWN";
  $("d2fSuiteClientId").value = "";
  $("d2fSuiteCaseUrl").value = "";
  $("declaredScope").value = "";
  state.d2fClients = [];
  state.d2fImportedClientUpdatedAt = "";
  $("d2fClientSearch").value = "";
  $("d2fClientResults").innerHTML = `<option value="">Aucun client D2F chargé</option>`;
  applyAuditProgramDefaults();
}

function prepareGlobalLibrary() {
  $("auditDocumentType").value = "REGULATORY_REFERENCE";
  showTab("documents");
  setStatus("Bibliothèque transverse : dépose ici nouveau guide DGFiP, texte, CR DGFiP/AIFE ou référentiel D2F applicable à tous les audits.", "info", "documentStatus");
  $("auditDocumentFile")?.focus();
}

function prepareMissionDocuments() {
  requireMission();
  const mission = state.missions.find((item) => item.id === state.missionId);
  $("auditDocumentType").value = "QUALITY";
  showTab("documents");
  setStatus(`Documents mission ${mission?.number || ""} : choisis Qualité, Technique, Sécurité, Dossier DGFiP, Export D2F ou Autre, puis « Ajouter les pièces ». Ces pièces seront rattachées uniquement à cet audit.`, "info", "documentStatus");
  $("auditDocumentFile")?.focus();
}

function prepareCustomAuditFromAdmin() {
  const name = $("adminAuditTypeName").value.trim();
  const referentials = $("adminAuditReferentials").value.trim();
  const controls = $("adminAuditControls").value.trim();
  if (!name || !referentials || !controls) {
    setStatus("Renseigne le nom du type d’audit, au moins un référentiel/source et au moins un contrôle.", "error", "programStatus");
    $("programStatus")?.scrollIntoView({block:"center"});
    return;
  }
  prepareCustomDefinition({name,referentials,controls});
}

function prepareCustomDefinition({name,referentials,controls,questions=[]},{preserveDraft=false}={}) {
  if (preserveDraft ? showTab('mission_form') === false : prepareNewMission({blank:true}) === false) return;
  $("auditProgram").value = "CUSTOM_CDC";
  $("customAuditTypeName").value = name;
  $("customReferentials").value = referentials;
  $("customControlsText").value = controls;
  preparedQuestions=questions;
  if (!preserveDraft || !$("missionTitle").value.trim() ||
      Object.values(AUDIT_PROGRAMS).some(program=>program.defaultTitle===$("missionTitle").value)) $("missionTitle").value = name;
  $("clientName")?.focus();
  applyAuditProgramDefaults();
  setStatus("Programme préparé avec les contrôles sélectionnés. Vérifie le nom proposé, complète le client puis clique “Créer mission + questionnaire”. Les contrôles saisis généreront une chaîne dédiée au référentiel libre.", "success", "createStatus");
}

function showLogin(details = {}) {
  const gate = $("loginGate");
  if (!gate || state.clientPortal) return;
  gate.hidden = false;
  document.body.classList.add("authLocked");
  $("logoutButton") && ($("logoutButton").hidden = true);
  const message = details.setup_required
    ? "Sécurité DIAM à finaliser côté Cloudflare : ajoute DIAM_ADMIN_EMAIL, DIAM_ADMIN_PASSWORD_SHA256 ou DIAM_ADMIN_PASSWORD, et DIAM_SESSION_SECRET."
    : details.error || "Connexion auditeur requise pour accéder aux missions, preuves, analyses et rapports.";
  setStatus(message, details.setup_required ? "error" : "info", "loginStatus");
}

function hideLogin() {
  const gate = $("loginGate");
  if (gate) gate.hidden = true;
  document.body.classList.remove("authLocked");
  if ($("logoutButton") && !state.clientPortal) $("logoutButton").hidden = false;
}

async function login() {
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Connexion impossible.");
  state.authenticated = true;
  state.actor = data.actor || email;
  hideLogin();
  setStatus("Connexion sécurisée active.", "success", "createStatus");
  await init();
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  state.authenticated = false;
  state.actor = "";
  location.reload();
}

async function searchD2FClients() {
  if (state.demo) return demoOnly("La recherche D2F Business Suite nécessite l’API Cloudflare Worker et le secret D2F_BUSINESS_SUITE_API_KEY.");
  const q = $("d2fClientSearch").value.trim();
  const query = new URLSearchParams({ limit: "25" });
  if (q) query.set(q.startsWith("D2F-BS-CLIENT-") ? "clientId" : "q", q);
  setStatus("Recherche D2F Business Suite...", "info", "d2fSyncStatus");
  const out = await api(`/api/integrations/d2f-business-suite/audit-clients?${query}`);
  state.d2fClients = (out.clients || []).map(normalizeD2FClient);
  const select = $("d2fClientResults");
  if (!state.d2fClients.length) {
    select.innerHTML = `<option value="">Aucun client trouvé</option>`;
    const mode = out.integration?.lookup_mode ? ` Mode : ${out.integration.lookup_mode}.` : "";
    const fallback = Number.isFinite(out.integration?.fallback_count) ? ` ${out.integration.fallback_count} client(s) reçu(s) en recherche élargie, 0 correspondant à “${q}”.` : "";
    const path = out.integration?.response_path ? ` Réponse lue dans ${out.integration.response_path}.` : "";
    setStatus(`Business Suite a répondu, mais aucun client ne correspond à ces critères.${mode}${fallback}${path} Vérifie le nom, le SIREN/SIRET ou l’ID D2F-BS-CLIENT.`, "info", "d2fSyncStatus");
    return;
  }
  select.innerHTML = state.d2fClients.map((c, i) => `<option value="${i}">${escapeHtml(c.label)}</option>`).join("");
  const correlation = out.integration?.correlation_id ? ` · corrélation ${out.integration.correlation_id}` : "";
  const mode = out.integration?.lookup_mode ? ` · recherche ${out.integration.lookup_mode}` : "";
  setStatus(`${state.d2fClients.length} client(s) D2F chargé(s) depuis Business Suite ${out.integration?.version || ""}${mode}${correlation}.`, "success", "d2fSyncStatus");
}

async function importD2FClient() {
  const index = $("d2fClientResults").value;
  if (index === "") throw new Error("Recherche et sélectionne d’abord un client D2F Business Suite.");
  const client = state.d2fClients?.[Number(index)];
  if (!client) throw new Error("Client D2F introuvable dans la sélection.");
  if (currentMission() && !sameClientIdentity(currentMission(),client)) throw new Error(`Le client Gestion « ${client.name} » est distinct de l’entité auditée « ${currentMission().client_name} ». Le rattachement du commanditaire doit être séparé : aucune identité n’a été remplacée.`);
  $("clientName").value = client.name || $("clientName").value;
  $("clientCountry").value = client.country || $("clientCountry").value;
  const french = isFrenchCountry($("clientCountry").value);
  $("siren").value = french ? frenchSiren(client) : "";
  $("legalIdentifier").value = client.legalIdentifier || (french ? frenchSiren(client) : client.vatId) || "";
  $("vatId").value = client.vatId || $("vatId").value;
  $("clientAddress").value = client.address || $("clientAddress").value;
  $("clientAddressLine2").value = client.addressLine2 || $("clientAddressLine2").value;
  $("clientPostalCode").value = client.postalCode || $("clientPostalCode").value;
  $("clientCity").value = client.city || $("clientCity").value;
  $("clientEmail").value = client.email || $("clientEmail").value;
  $("clientPhone").value = client.phone || $("clientPhone").value;
  $("clientLanguage").value = client.language || $("clientLanguage").value;
  $("d2fSuiteClientId").value = client.id || $("d2fSuiteClientId").value;
  $("d2fSuiteCaseUrl").value = client.caseUrl || client.sourceUrl || $("d2fSuiteCaseUrl").value;
  state.d2fImportedClientUpdatedAt = client.updatedAt || "";
  syncCountryIdentifierFields();
  if (!state.missionId) {
    setStatus("Client D2F importé dans la fiche. Crée maintenant la première mission pour l’enregistrer.", "success", "d2fSyncStatus");
    return;
  }
  setStatus("Synchronisation et enregistrement de la mission active...", "info", "d2fSyncStatus");
  const out = await api(`/api/missions/${state.missionId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(missionProfilePayload())
  });
  state.missionId = out.mission.id;
  await loadMissions();
  setStatus("Données importées dans DIAM. Aucune modification n’a été renvoyée à Gestion.", "success", "d2fSyncStatus");
}

function normalizedCountry(value) {
  return String(value || "").trim().toUpperCase();
}

function isFrenchCountry(value) {
  return ["FR", "FRA", "FRANCE", "RÉPUBLIQUE FRANÇAISE", "REPUBLIQUE FRANCAISE"].includes(normalizedCountry(value));
}

function frenchSiren(client = {}) {
  const direct = String(client.siren || "").replace(/\D/g, "");
  if (direct.length === 9) return direct;
  const siret = String(client.siret || "").replace(/\D/g, "");
  if (siret.length === 14) return siret.slice(0, 9);
  const legal = String(client.legalIdentifier || "").replace(/\D/g, "");
  return legal.length === 9 ? legal : "";
}

function syncCountryIdentifierFields() {
  const country = $("clientCountry")?.value || "";
  const french = isFrenchCountry(country);
  if ($("sirenField")) $("sirenField").hidden = !french;
  if ($("legalIdentifierField")) $("legalIdentifierField").hidden = french;
  if ($("legalIdentifierLabel")) $("legalIdentifierLabel").textContent = "Identifiant légal national";
}

function countryIdentifier(mission = {}, scope = {}) {
  const french = isFrenchCountry(mission.client_country);
  return {
    label: french ? "SIREN" : "Identifiant légal national",
    value: french
      ? mission.client_siren || scope.client_legal_identifier || ""
      : scope.client_legal_identifier || scope.client_vat_id || ""
  };
}

function normalizeD2FClient(raw = {}) {
  const name = raw.name || raw.clientName || raw.legalName || raw.raison_sociale || raw.identity?.name || "";
  const id = raw.id || raw.clientId || raw.dossierSourceId || raw.dossier_source_id || raw.stableId || raw.d2fClientId || raw.identity?.id || "";
  const siren = raw.siren || raw.SIREN || raw.identity?.siren || "";
  const siret = raw.siret || raw.SIRET || raw.identity?.siret || "";
  const legalIdentifier = raw.legalIdentifier || raw.legal_identifier || raw.legalId || raw.identity?.legalIdentifier || siren || siret || "";
  const vatId = raw.vatId || raw.vat_id || raw.vatNumber || raw.identity?.vatId || "";
  const addressObj = raw.address || raw.identity?.address || {};
  const address = typeof addressObj === "string" ? addressObj : [addressObj.line1, addressObj.line2, addressObj.street].filter(Boolean).join(" ");
  const addressLine2 = raw.addressLine2 || raw.address_line_2 || raw.street2 || (typeof addressObj === "object" ? addressObj.line2 || "" : "");
  const postalCode = raw.postalCode || raw.postal_code || raw.postal || (typeof addressObj === "object" ? addressObj.postalCode || addressObj.postal_code || addressObj.zip || "" : "");
  const city = raw.city || addressObj.city || raw.identity?.city || "";
  const country = raw.country || addressObj.country || raw.identity?.country || "";
  const language = normalizeLanguage(raw.language || raw.clientLanguage || raw.identity?.language || "fr");
  const email = raw.email || raw.identity?.email || "";
  const phone = raw.phone || raw.identity?.phone || "";
  const caseUrl = raw.caseUrl || raw.case_url || raw.url || raw.sourceUrl || "";
  return {
    raw,
    id,
    name,
    siren,
    siret,
    legalIdentifier,
    vatId,
    address,
    addressLine2,
    postalCode,
    city,
    country,
    language,
    email,
    phone,
    caseUrl,
    sourceUrl: raw.sourceUrl || raw.source_url || "",
    updatedAt: raw.updatedAt || raw.updated_at || "",
    label: `${id || "Client D2F"} — ${name || "Sans nom"}${siren || siret || legalIdentifier || vatId ? ` · ${siren || siret || legalIdentifier || vatId}` : ""}`
  };
}

function normalizeLanguage(value) {
  const v = String(value || "fr").toLowerCase();
  if (v.startsWith("en")) return "en";
  if (v.startsWith("es")) return "es";
  if (v.startsWith("de")) return "de";
  if (v.startsWith("it")) return "it";
  return "fr";
}

async function loadMissions() {
  state.missions = await api("/api/missions");
  if (!state.missions.length) {
    state.missionId = "";
    state.chain = [];
    state.documents = [];
    state.suggestions = [];
    state.clientFindings = [];
    state.selected = null;
    state.selectedClientFinding = null;
    $("missionSelect").innerHTML = `<option value="">Aucune mission — crée d’abord une mission</option>`;
    $("opinion").innerHTML = "<strong>Aucune mission active</strong><br>Crée une mission pour générer automatiquement le questionnaire PA ou SC.";
    $("detailEmpty").hidden = false;
    $("detail").hidden = true;
    $("selectedDocument").textContent = "Aucune mission active : dépôt documentaire bloqué tant qu’une mission n’est pas créée.";
    renderClientFacts();
    renderChain();
    renderMissionList();
    renderAuditorAdmin();
    renderDocuments();
    renderSuggestions();
    renderClientFindings();
    setMissionDependentEnabled(false);
    return;
  }
  $("missionSelect").innerHTML = state.missions.map((m) => `<option value="${m.id}">${m.number} - ${escapeHtml(m.title)}</option>`).join("");
  let remembered='';try{remembered=localStorage.getItem('diam.mission.'+state.actor)||'';}catch{}
  state.missionId=[state.missionId,remembered].find(id=>state.missions.some(m=>m.id===id))||state.missions.find(m=>![m.client_name,m.title].some(value=>/^\[(?:TEST|DEMO)/i.test(value||'')))?.id||'';
  $("missionSelect").value = state.missionId;
  setMissionDependentEnabled(Boolean(state.missionId));
  fillMissionForm(currentMission());
  renderClientFacts();
  renderMissionList();
  renderAuditorAdmin();
  if (state.missionId) await refreshAll();
}

function currentMission() {
  return state.missions.find((m) => m.id === state.missionId) || null;
}

function fillMissionForm(mission) {
  renderMissionAuditType(mission);
  if (!mission) return;
  const pa=auditProgramFromMission(mission).id==='PA_DGFIP';
  $('openLifecycleReport').hidden=!pa;
  $('generateReport').textContent=pa?'Générer une version de travail DGFiP':'Générer une version de travail';
  for(const id of ['topDgfipFile','prepareDgfipAnalysis','openLifecycle','openCyber'])if($(id))$(id).hidden=!pa;

  const scope = mission.client_scope || {};
  $("clientName").value = mission.client_name || "";
  $("siren").value = mission.client_siren || "";
  $("legalIdentifier").value = scope.client_legal_identifier || "";
  $("vatId").value = scope.client_vat_id || "";
  $("auditProgram").value = auditProgramFromMission(mission).id;
  $("customAuditTypeName").value = scope.custom_audit_type_name || "";
  $("customReferentials").value = scope.custom_referentials || "";
  $("customControlsText").value = "";preparedQuestions=[];
  $("missionTitle").value = mission.title || "Audit de conformité PA";
  const period = periodDates(mission.audit_period);
  $("auditPeriodStart").value = period.start;
  $("auditPeriodEnd").value = period.end;
  $("clientCountry").value = mission.client_country || "France";
  $("clientAddress").value = mission.client_address || "";
  $("clientAddressLine2").value = scope.client_address_line_2 || "";
  $("clientPostalCode").value = scope.client_postal_code || "";
  $("clientCity").value = mission.client_city || "";
  $("clientEmail").value = scope.client_email || "";
  $("clientPhone").value = scope.client_phone || "";
  $("clientLanguage").value = mission.client_language || scope.client_language || "fr";
  $("dgfipApplicationStatus").value = scope.dgfip_application_status || "UNKNOWN";
  $("d2fSuiteClientId").value = scope.d2f_business_suite_client_id || "";
  $("d2fSuiteCaseUrl").value = scope.d2f_business_suite_case_url || "";
  state.d2fImportedClientUpdatedAt = scope.d2f_business_suite_source_updated_at || "";
  $("declaredScope").value = scope.declared_scope || "";
  applyAuditProgramDefaults();
  syncCountryIdentifierFields();
}

function clientIdentityPayload() {
  const french = isFrenchCountry($("clientCountry").value);
  return {
    client_name: $("clientName").value,
    siren: french ? $("siren").value : "",
    legal_identifier: french ? ($("siren").value || $("legalIdentifier").value) : $("legalIdentifier").value,
    vat_id: $("vatId").value,
    country: $("clientCountry").value,
    address: $("clientAddress").value,
    address_line_2: $("clientAddressLine2").value,
    postal_code: $("clientPostalCode").value,
    city: $("clientCity").value,
    email: $("clientEmail").value,
    phone: $("clientPhone").value
  };
}

function auditProgram(id) {
  return AUDIT_PROGRAMS[id] || AUDIT_PROGRAMS.PA_DGFIP;
}

function selectedAuditProgramId() {
  const value = $("auditProgram")?.value;
  if (value && AUDIT_PROGRAMS[value]) return value;
  const current = auditProgramFromMission(currentMission());
  return current.id || "PA_DGFIP";
}

function auditProgramFromMission(mission = {}) {
  const referential = String(mission.referential_version || "");
  if (referential.includes("RLF-C:SC")) return AUDIT_PROGRAMS.SC_RLFC;
  if (referential.includes("Audit personnalisé") || referential.includes("CDC personnalisé")) return AUDIT_PROGRAMS.CUSTOM_CDC;
  if (referential.includes("DGFiP") || referential.includes("PDP Integrity")) return AUDIT_PROGRAMS.PA_DGFIP;
  const scope = mission.client_scope || {};
  if (scope.audit_program && AUDIT_PROGRAMS[scope.audit_program]) return auditProgram(scope.audit_program);
  return AUDIT_PROGRAMS.PA_DGFIP;
}

function applyAuditProgramDefaults() {
  const program = auditProgram($("auditProgram").value);
  const title = $("missionTitle");
  if (!title.value.trim() || Object.values(AUDIT_PROGRAMS).some((p) => p.defaultTitle === title.value)) {
    title.value = program.defaultTitle;
  }
  $("declaredScope").placeholder = program.id === "SC_RLFC"
    ? "Ex. émission/réception, ERP, connecteur PA, annuaire, e-reporting, CDAR, SAE, pays/filiales..."
    : program.id === "CUSTOM_CDC"
      ? "Décris le périmètre audité, les activités, les livrables attendus et les référentiels/documents à charger."
      : "Ex. émission, réception, e-reporting, marque blanche, Peppol, périmètre pays/filiales...";
  const controlsMessage = program.expectedControls
    ? `Le questionnaire créé contiendra ${program.expectedControls} contrôles.`
    : "Utilisez un référentiel du cabinet pour préparer le questionnaire, ou saisissez vos contrôles.";
  $('ownReferenceEntry').hidden = Boolean(state.missionId) && program.id !== 'CUSTOM_CDC';
  const customFields = ["customAuditTypeName", "customReferentials", "customControlsText"];
  for (const id of customFields) {
    const wrapper = $(id)?.closest("label");
    if (wrapper) wrapper.hidden = program.id !== "CUSTOM_CDC";
  }
  setStatus(`Programme sélectionné : ${program.label}. ${controlsMessage}`, "info", "createStatus");
}

function missionProfilePayload() {
  return {
    ...clientIdentityPayload(),
    audit_program: selectedAuditProgramId(),
    title: $("missionTitle").value,
    audit_period_start: $("auditPeriodStart").value,
    audit_period_end: $("auditPeriodEnd").value,
    client_language: $("clientLanguage").value,
    dgfip_application_status: $("dgfipApplicationStatus").value,
    d2f_business_suite_client_id: $("d2fSuiteClientId").value,
    d2f_business_suite_case_url: $("d2fSuiteCaseUrl").value,
    d2f_business_suite_source_updated_at: state.d2fImportedClientUpdatedAt || "",
    declared_scope: $("declaredScope").value,
    custom_audit_type_name: $("customAuditTypeName").value,
    custom_referentials: $("customReferentials").value,
    custom_questions: preparedQuestions,
    custom_controls_text: $("customControlsText").value
  };
}

function renderMissionList() {
  const tbody = $("missionsTable")?.querySelector("tbody");
  if (!tbody) return;
  if (!state.missions.length) {
    tbody.innerHTML = `
      <tr class="noRows">
        <td colspan="5">
          <strong>Aucune mission créée.</strong><br>
          Crée une mission pour initialiser le questionnaire PA, SC ou personnalisé.
        </td>
      </tr>`;
    return;
  }
  tbody.innerHTML = state.missions.map((m) => `
    <tr class="${m.id === state.missionId ? "selected" : ""}">
      <td>${escapeHtml(m.number)}</td>
      <td>${escapeHtml(m.title)}<br><span class="muted">${escapeHtml(m.client_name || "")}${m.client_country ? " · " + escapeHtml(m.client_country) : ""} · ${escapeHtml(auditProgramFromMission(m).shortLabel)} · ${escapeHtml(auditTypeLabel(m.audit_type))}</span></td>
      <td>${escapeHtml(m.status || "IN_PROGRESS")}</td>
      <td>${formatDate(m.created_at)}</td>
      <td>
        <button class="small" data-open-mission="${m.id}" type="button">Ouvrir</button>
        <button class="small danger" data-delete-mission="${m.id}" type="button">Supprimer</button>
      </td>
    </tr>`).join("");
  for (const button of tbody.querySelectorAll("[data-open-mission]")) {
    button.onclick = () => run(() => openMission(button.dataset.openMission), "createStatus");
  }
  for (const button of tbody.querySelectorAll("[data-delete-mission]")) {
    button.onclick = () => run(() => deleteMissionById(button.dataset.deleteMission), "createStatus");
  }
}

function applyAccessUi(fullAccess) {
  document.body.classList.toggle("limitedUser", !fullAccess);
  if (!fullAccess && state.activeTab === "admin") showTab("dashboard", { scroll: false });
}

async function loadAuditorAdmin() {
  if (state.demo || state.clientPortal) return;
  try {
    const out = await api("/api/admin/auditors");
    state.auditors = out.users || [];
    state.auditorAssignments = out.assignments || [];
    renderAuditorAdmin();
  } catch (e) {
    setStatus(e.message || "Administration auditeurs indisponible.", "error", "auditorAdminStatus");
  }
}

function renderAuditorAdmin() {
  const auditorSelect = $("assignmentAuditor");
  const missionSelect = $("assignmentMission");
  const auditorsBody = $("auditorsTable")?.querySelector("tbody");
  const assignmentsBody = $("assignmentsTable")?.querySelector("tbody");
  if (!auditorSelect || !missionSelect || !auditorsBody || !assignmentsBody) return;

  auditorSelect.innerHTML = state.auditors.length
    ? state.auditors.map((u) => `<option value="${u.id}">${escapeHtml(u.display_name || u.email)} — ${escapeHtml(u.email)} (${escapeHtml(u.role)})</option>`).join("")
    : `<option value="">Aucun auditeur invité</option>`;
  missionSelect.innerHTML = state.missions.length
    ? state.missions.map((m) => `<option value="${m.id}">${escapeHtml(m.number)} — ${escapeHtml(m.title)}${m.client_name ? " · " + escapeHtml(m.client_name) : ""}</option>`).join("")
    : `<option value="">Aucune mission disponible</option>`;

  auditorsBody.innerHTML = state.auditors.length
    ? state.auditors.map((u) => `
      <tr>
        <td>${escapeHtml(u.display_name || "-")}</td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.role)}</td>
        <td>${escapeHtml(u.status)}</td>
        <td>${u.assigned_missions || 0}</td>
        <td><button class="small danger" data-disable-auditor="${u.id}" type="button">Désactiver</button></td>
      </tr>`).join("")
    : `<tr class="noRows"><td colspan="6">Aucun collaborateur invité. Crée un accès avec un mot de passe temporaire.</td></tr>`;

  assignmentsBody.innerHTML = state.auditorAssignments.length
    ? state.auditorAssignments.map((a) => `
      <tr>
        <td>${escapeHtml(a.auditor_name || a.auditor_email)}</td>
        <td>${escapeHtml(a.auditor_email)}</td>
        <td>${escapeHtml(a.mission_number)} — ${escapeHtml(a.mission_title)}</td>
        <td>${escapeHtml(a.mission_role)}</td>
        <td><button class="small danger" data-revoke-assignment="${a.id}" type="button">Retirer</button></td>
      </tr>`).join("")
    : `<tr class="noRows"><td colspan="5">Aucune affectation active. Un auditeur invité sans affectation ne verra aucune mission.</td></tr>`;

  for (const button of assignmentsBody.querySelectorAll("[data-revoke-assignment]")) {
    button.onclick = () => run(() => revokeAuditorAssignment(button.dataset.revokeAssignment), "auditorAdminStatus");
  }
  for (const button of auditorsBody.querySelectorAll("[data-disable-auditor]")) {
    button.onclick = () => run(() => disableAuditor(button.dataset.disableAuditor), "auditorAdminStatus");
  }
}

async function inviteAuditor() {
  const email = $("auditorEmail").value.trim();
  const displayName = $("auditorName").value.trim();
  const role = $("auditorRole").value;
  const tempPassword = $("auditorPassword").value;
  const invitationBox = $("auditorInvitationNotice");
  if (!email || !tempPassword) throw new Error("Renseigne l’e-mail auditeur et un mot de passe temporaire.");
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.toLowerCase())) {
    $("auditorEmail").focus();
    throw new Error("E-mail collaborateur invalide : corrige l’adresse avant invitation.");
  }
  const user = await api("/api/admin/auditors", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, display_name: displayName, role, temp_password: tempPassword })
  });
  const invitation = [
    "Invitation DIAM SaaS",
    `URL : ${location.origin}`,
    `E-mail : ${user.email}`,
    `Mot de passe temporaire : ${tempPassword}`,
    "Après connexion, l’accès est limité aux missions affectées par D2F."
  ].join("\n");
  if (invitationBox) {
    invitationBox.hidden = false;
    invitationBox.textContent = invitation;
  }
  await navigator.clipboard?.writeText(invitation).catch(() => {});
  $("auditorPassword").value = "";
  setStatus(`${user.display_name || user.email} : accès créé. L’invitation a été copiée si le navigateur l’autorise ; sinon copie le bloc vert ci-dessus. DIAM n’envoie pas encore d’e-mail.`, "success", "auditorAdminStatus");
  await loadAuditorAdmin();
}

async function assignAuditorToMission() {
  const userId = $("assignmentAuditor").value;
  const missionId = $("assignmentMission").value || state.missionId;
  const missionRole = $("assignmentRole").value;
  if (!userId || !missionId) throw new Error("Choisis un auditeur et une mission.");
  const assignment = await api("/api/admin/mission-auditors", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user_id: userId, mission_id: missionId, mission_role: missionRole })
  });
  setStatus(`Affectation enregistrée : accès mission limité côté serveur (${assignment.mission_role || missionRole}).`, "success", "auditorAdminStatus");
  await loadAuditorAdmin();
}

async function revokeAuditorAssignment(assignmentId) {
  if (!assignmentId) throw new Error("Affectation introuvable.");
  if (!confirm("Retirer cet auditeur de la mission ? Il ne pourra plus ouvrir cet audit.")) return;
  await api(`/api/admin/mission-auditors/${assignmentId}`, { method: "DELETE" });
  setStatus("Affectation retirée. L’accès à cette mission est coupé.", "success", "auditorAdminStatus");
  await loadAuditorAdmin();
}

async function disableAuditor(userId) {
  if (!userId) throw new Error("Collaborateur introuvable.");
  const user = state.auditors.find((u) => u.id === userId);
  const label = user ? `${user.display_name || user.email} (${user.email})` : "ce collaborateur";
  if (!confirm(`Désactiver ${label} et retirer ses accès mission ?`)) return;
  const out = await api(`/api/admin/auditors/${userId}`, { method: "DELETE" });
  setStatus(`Collaborateur désactivé. Affectations retirées : ${out.revoked_assignments || 0}.`, "success", "auditorAdminStatus");
  await loadAuditorAdmin();
}

function renderClientFacts() {
  const box = $("clientFacts");
  if (!box) return;
  const mission = state.missions.find((m) => m.id === state.missionId);
  if (!mission) {
    $("activeMissionLabel").textContent = "Aucune mission ouverte";
    $("changeActiveMission").textContent = "Choisir un audit";
    $("editMissionContext").hidden = true;
    $("addMissionLot").hidden = true;
    box.innerHTML = `<p class="muted">Ouvre une mission pour afficher la fiche client, le statut du dossier DGFiP et le périmètre déclaré.</p>`;
    return;
  }
  $("activeMissionLabel").textContent = `${mission.number} · ${mission.client_name || mission.title}`;
  $("changeActiveMission").innerHTML = 'Changer d’audit <span aria-hidden="true">↗</span>';
  $("editMissionContext").hidden = false;
  $("addMissionLot").hidden = false;
  const scope = mission.client_scope || {};
  const identifier = countryIdentifier(mission, scope);
  const program = auditProgramFromMission(mission);
  box.innerHTML = `
    <div class="actions"><button type="button" id="editActiveClient">Compléter la fiche client / mission</button><button type="button" id="openClientIntegration">Données D2F Gestion</button></div>
    <div class="factGrid">
      <div><span>Programme</span><strong>${escapeHtml(program.label)}</strong></div>
      <div><span>Référentiel</span><strong>${escapeHtml(mission.referential_version || "Non renseigné")}</strong></div>
      <div><span>Client</span><strong>${escapeHtml(mission.client_name || "Non renseigné")}</strong></div>
      <div><span>${escapeHtml(identifier.label)}</span><strong>${escapeHtml(identifier.value || "Non renseigné")}</strong></div>
      <div><span>N° TVA</span><strong>${escapeHtml(scope.client_vat_id || "Non renseigné")}</strong></div>
      <div><span>Pays</span><strong>${escapeHtml(mission.client_country || "Non renseigné")}</strong></div>
      <div><span>Adresse</span><strong>${escapeHtml([mission.client_address, scope.client_address_line_2, [scope.client_postal_code, mission.client_city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "Non renseignée")}</strong></div>
      <div><span>Contact</span><strong>${escapeHtml([scope.client_email, scope.client_phone].filter(Boolean).join(" · ") || "Non renseigné")}</strong></div>
      <div><span>Conduite audit</span><strong>${escapeHtml(languageLabel(mission.client_language || scope.client_language || "fr"))}</strong></div>
      <div><span>Rapport DGFiP</span><strong>Français obligatoire</strong></div>
      <div><span>Dossier DGFiP</span><strong>${escapeHtml(applicationStatusLabel(scope.dgfip_application_status))}</strong></div>
      <div><span>Périmètre déclaré</span><strong>${escapeHtml(scope.declared_scope || "À cadrer par dossier de candidature accepté")}</strong></div>
      <div><span>Cycle label</span><strong>${escapeHtml(auditTypeLabel(mission.audit_type))}</strong></div>
      <div><span>Validité label</span><strong>${escapeHtml(labelValidity(mission))}</strong></div>
      <div><span>Surveillance</span><strong>${escapeHtml(surveillanceLabel(mission))}</strong></div>
      <div><span>What’s new</span><strong>${mission.whats_new_required ? "Analyse obligatoire" : "Non requis"}</strong></div>
      <div><span>Audit complémentaire</span><strong>${mission.complementary_audit_required ? "À déclencher — temps passé" : "Non déclenché"}</strong></div>
      <div><span>Statut cycle</span><strong>${escapeHtml(lifecycleStatusLabel(mission.lifecycle_status))}</strong></div>
      <div><span>D2F Business Suite</span><strong>${escapeHtml(d2fSuiteLabel(scope))}</strong></div>
    </div>
    <p class="notice">${escapeHtml(mission.lifecycle_notes || `Après dépôt des documents de cadrage ${program.shortLabel}, des référentiels et des notes D2F/réunions récentes, l’analyse assistée met en évidence les preuves manquantes et les demandes complémentaires applicables au périmètre déclaré.`)}</p>
  `;
  $("editActiveClient").addEventListener("click", () => { fillMissionForm(mission); showTab("mission_form"); $("clientName").focus(); });
  $("openClientIntegration").addEventListener("click", () => { fillMissionForm(mission); showTab("mission_form"); $("d2fClientSearch").value = mission.client_name || ""; $("d2fClientSearch").focus(); $("d2fClientSearch").scrollIntoView({block:"center"}); });
}

async function openMission(id) {
  if(controlBusy)throw Error('Enregistrement en cours : attends sa fin avant de changer de mission.');
  if(!allowControlLeave())return;
  const mission = state.missions.find(m => m.id === id);
  if (!mission) throw new Error("Choisis une mission autorisée à ouvrir.");
  const epoch = ++missionEpoch;
  const navigation = navigationEpoch;
  if (state.missionId !== id) $("auditDocumentFile").value = "";
  state.missionId = id;
  try{localStorage.setItem('diam.mission.'+state.actor,id);}catch{}
  $("missionSelect").value = id;
  setMissionDependentEnabled(true);
  state.selected = null;
  state.documentId = null;
  state.suggestionId = null;
  state.selectedClientFinding = null;
  state.chain = []; state.pieces = null; state.auditIdentity = null; state.documents = []; state.suggestions = []; state.clientFindings = [];
  lastReport = null;
  $("report").replaceChildren();
  renderReportVersions([]);
  $("detailEmpty").hidden = false;
  $("detail").hidden = true;
  fillMissionForm(mission);
  renderClientFacts();
  renderChain(); renderDocuments(); renderSuggestions(); renderClientFindings();
  await refreshAll();
  if (epoch !== missionEpoch) return;
  renderMissionList();
  if (navigation === navigationEpoch) openConduct();
}

async function createMission() {
  if (state.demo) return demoOnly("Création réelle indisponible en aperçu local. Lance `npm run dev` dans `DIAM/saas` avec Supabase configuré.");
  if (selectedAuditProgramId() === "CUSTOM_CDC" && !$("customControlsText").value.trim()) {
    showTab("mission_form");
    $("customControlsText")?.focus();
    throw new Error("Audit personnalisé : renseigne au moins un contrôle à générer. Une ligne = un contrôle dans la chaîne d’audit.");
  }
  if ($("createMission").disabled) return;
  $("createMission").disabled = true;
  $("createStatus").textContent = "Création en cours...";
  try {
  const out = await api("/api/missions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(missionProfilePayload())
  });
  $("createStatus").textContent = out.reused_existing
    ? `${out.mission.number} existait déjà pour ce client et ce programme : mission rouverte, aucun doublon créé.`
    : `${out.mission.number} créée avec ${out.seeded_controls} contrôles ${out.audit_program?.shortLabel || auditProgram($("auditProgram").value).shortLabel}.`;
  state.missionId = out.mission.id;
  await loadMissions();
  await loadAuditorAdmin();
  state.missionId = out.mission.id;
  if ($("missionSelect")) $("missionSelect").value = state.missionId;
  await refreshAll();
  openConduct();
  } finally { $("createMission").disabled = false; }
}

function renderMissionAuditType(mission) {
  $("missionAuditType").hidden = !mission;
  $("missionAuditTypeLabel").textContent = mission ? auditTypeLabel(mission.audit_type) : "";
  $("correctInitialAudit").hidden = !mission || !mission.audit_type || mission.audit_type === "INITIAL" ||
    state.demo || document.body?.classList.contains("limitedUser") ||
    ["COMPLETED", "ARCHIVED", "CANCELLED"].includes(mission.status);
}

async function correctInitialAudit() {
  const mission = currentMission();
  if (!mission || mission.audit_type === "INITIAL") return;
  const button = $("correctInitialAudit");
  if (button.disabled) return;
  if (!confirm(`Corriger ${mission.number} en audit initial ? Les dates héritées de l’ancien cycle et les liens de surveillance seront retirés de cette fiche.`)) return;
  button.disabled = true;
  try {
    const out = await api(`/api/missions/${encodeURIComponent(mission.id)}/initial-audit`, {method: "POST"});
    if (out.unchanged) {
      if (state.missionId === mission.id) await loadMissions();
      return;
    }
    Object.assign(mission, out.lifecycle);
    if (state.missionId === mission.id) {
      renderMissionAuditType(mission);
      renderClientFacts();
      renderMissionList();
      setStatus("Audit initial enregistré. Génère une nouvelle version du rapport pour reprendre ce type.", "success", "createStatus");
    }
  } finally {
    button.disabled = false;
  }
}

async function updateMissionProfile() {
  if (!state.missionId) {
    const selectedMissionId = $("missionSelect")?.value || "";
    if (selectedMissionId) {
      await openMission(selectedMissionId);
      setStatus("Mission sélectionnée ouverte. Modifie la fiche puis clique à nouveau sur “Enregistrer fiche”.", "info", "createStatus");
      return;
    }
    setStatus("Brouillon détecté : DIAM crée maintenant la mission et son questionnaire au lieu de modifier une ancienne mission.", "info", "createStatus");
    await createMission();
    return;
  }
  requireMission();
  if (state.demo) return demoOnly("Mise à jour réelle indisponible en aperçu local. Ouvre l’URL Cloudflare pour enregistrer en base Supabase.");
  $("createStatus").textContent = "Mise à jour de la fiche mission...";
  const out = await api(`/api/missions/${state.missionId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(missionProfilePayload())
  });
  state.missionId = out.mission.id;
  await loadMissions();
  setStatus("Fiche mission enregistrée. La période et les coordonnées seront reprises lors de la prochaine génération du rapport.", "success", "createStatus");
  showTab("mission_form", { preserveScroll: true });
}

function prepareDgfipAnalysis() {
  requireMission();
  $("auditDocumentType").value = "DGFiP_APPLICATION_ACCEPTED";
  const program = auditProgram($("auditProgram").value);
  setStatus(`Dépose le dossier de cadrage ${program.shortLabel} : DIAM l’utilisera pour cadrer le périmètre et identifier les preuves manquantes.`, "info", "documentStatus");
  showTab("documents");
  $("auditDocumentFile")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function deleteMission() {
  requireMission();
  await deleteMissionById(state.missionId);
}

async function deleteMissionById(missionId) {
  if (!missionId) throw new Error("Choisis une mission à supprimer.");
  if (state.demo) return demoOnly("Suppression réelle indisponible en aperçu local.");
  const mission = state.missions.find((m) => m.id === missionId);
  const label = mission ? `${mission.number} - ${mission.title}` : "la mission sélectionnée";
  if (!confirm(`Supprimer définitivement ${label} et sa chaîne d'audit ?`)) return;
  await api(`/api/missions/${missionId}`, { method: "DELETE" });
  if (state.missionId === missionId) state.missionId = "";
  state.selected = null;
  setStatus("Mission supprimée.", "success", "createStatus");
  await loadMissions();
  await loadAuditorAdmin();
}

async function copyClientLink() {
  requireMission();
  await openMissionReport();
  reportWorkspace.activate("reportTabValidation");
  if (!$("clientPublication").hidden) $("clientPublicationHeading").focus();
}

async function refreshAll() {
  if (!state.missionId) {
    renderChain();
    return;
  }
  if (state.demo) {
    renderDemo();
    return;
  }
  await Promise.all([loadChain(), loadDocuments(), loadSuggestions(), loadClientFindings()]);
}

async function loadChain() {
  const id=state.missionId, epoch=missionEpoch;
  const data = await api(`/api/audit-chain?mission_id=${id}`);
  if (id!==state.missionId || epoch!==missionEpoch) return;
  state.chain = data.chain;
  state.auditIdentity = data.identity || null;
  state.pieces = data.pieces || null;
  if(state.selected) state.selected=state.chain.find(q=>q.question_id===state.selected.question_id)||null;
  if (selectedAuditProgramId() === "CUSTOM_CDC") {$("customControlsText").value = data.chain.map(q=>q.attendu_dgfip||q.question).join("\n");preparedQuestions=data.chain.map(q=>({requirement:q.attendu_dgfip,question:q.question}));}
  $("opinion").innerHTML = `<strong>${data.result.opinion}</strong><br>${escapeHtml(data.result.reason)}`;
  renderChain();
  renderReportDashboard();
  if (state.selected) {
    renderLinkedProofs();
    counterAudit?.refresh();
  }
}

function renderChain() {
  if (!state.chain.length) {
    $("chainTable").querySelector("tbody").innerHTML = `
      <tr class="noRows">
        <td colspan="8">
          <strong>Aucune ligne d’audit à afficher.</strong><br>
          Crée une mission : DIAM générera alors le questionnaire PA ou SC, les preuves attendues et la chaîne d’audit.
        </td>
      </tr>`;
    return;
  }
  $("chainTable").querySelector("tbody").innerHTML = state.chain.map((r, i) => `
    <tr data-index="${i}" class="${state.selected?.question_id === r.question_id ? "selected" : ""}">
      <td>${escapeHtml(r.reference)}</td>
      <td>${escapeHtml(r.question)}</td>
      <td>${applicabilityBadge(r.applicabilite_statut)}<br><span class="muted smallText">${escapeHtml(r.applicabilite_raison || "")}</span></td>
      <td>${badge(r.qualification_base)}</td>
      <td>${badge(r.qualification_retenue)}</td>
      <td>${escapeHtml(controlLabel(r.reponse_statut))}${r.report_limitation ? `<br><small>${escapeHtml(r.report_limitation)}</small>` : ""}</td>
      <td>${escapeHtml(r.constat || "-")}<br>${escapeHtml(controlLabel(r.statut_constat || ""))}</td>
      <td>${escapeHtml(r.preuves_associees || "Aucune preuve liée")}</td>
    </tr>`).join("");
  for (const row of $("chainTable").querySelectorAll("tbody tr")) {
    row.onclick = () => selectQuestion(Number(row.dataset.index));
  }
}

function openConduct() {
  if (!currentMission()) return auditGuide.open();
  if (state.selected && state.chain.some(q => q.question_id === state.selected.question_id)) {
    return showTab("detail", { preserveScroll: state.activeTab === "detail" });
  }
  const next = nextAuditControl(state.chain);
  if (state.chain.length) return selectQuestion(next < 0 ? 0 : next);
  $("detailEmpty").hidden = false;
  $("detail").hidden = true;
  renderControlNavigation();
  showTab("detail");
}

let consolidationPanel;

function selectQuestion(index,afterSave=false) {
  if(!state.chain[index]||(!afterSave&&controlBusy))return;
  if(!afterSave&&!allowControlLeave())return;
  consolidationPanel?.close();
  state.selected = state.chain[index];
  $("existingControlEvidence").value = "";
  $("detailEmpty").hidden = true;
  $("detail").hidden = false;
  const reference=state.selected.reference||'';const title=state.selected.question||'';
  $("detailTitle").textContent=title.startsWith(reference)?title:`${reference} — ${title}`;
  $('requirementLabel').textContent=auditProgramFromMission(currentMission()).id==='PA_DGFIP'?'Attendu DGFiP':'Exigence du référentiel';
  const q = state.selected;
  $("controlChapter").textContent = q.chapter || q.reference || "";
  $("controlReason").textContent = auditControlReason(q, nextAuditControl(state.chain) === index);
  $("controlSource").textContent = q.source || "Source à confirmer.";
  $("requirement").textContent = q.attendu_dgfip || q.question;
  $("controlMethod").textContent = q.methode_verification || "Comparer l’exigence à la pratique observée sur le périmètre audité et consigner le test, les résultats et les limites.";
  $("controlQuestion").textContent = q.question_originale && q.question_originale !== q.question
    ? q.question : `Demander à l’audité comment il satisfait cette exigence et sur quel périmètre : ${q.question}`;
  $("expectedEvidence").textContent = q.preuves_attendues || "Identifier les pièces datées et les traces de test qui documentent cette exigence.";
  const tools = $("controlSpecialized");
  const matrixButton = q.reference === "DGFiP-3.9" ? "openLifecycle" : q.reference === "DGFiP-7.3" ? "openCyber" : null;
  tools.hidden = !matrixButton;
  if (matrixButton) {
    tools.innerHTML = `<button id="openControlMatrix" class="secondary" type="button">${matrixButton === "openCyber" ? "Ouvrir la matrice cybersécurité" : "Ouvrir la matrice cycles de vie"}</button>`;
    $("openControlMatrix").onclick = () => $(matrixButton).click();
  }
  clearControlGapProposal();
  renderLinkedProofs();
  counterAudit?.open();
  setStatus("", "info");
  $("applicabilityNote").innerHTML = `
    <strong>${escapeHtml(applicabilityLabel(state.selected.applicabilite_statut))}</strong><br>
    ${escapeHtml(state.selected.applicabilite_raison || "Applicabilité à confirmer par l'auditeur.")}<br>
    <span class="muted">${escapeHtml(state.selected.conduite_audit || (auditProgramFromMission(currentMission()).id==='PA_DGFIP'?auditLanguagePolicy(currentMission()?.client_language || "fr"):'Rapport selon le programme et les modalités de la mission.'))}</span>
  `;
  $("answerStatus").value = q.recorded_reponse_statut || q.reponse_statut || "NOT_STARTED";
  $("controlDecisionLimitation").textContent = q.report_limitation || "";
  $("clientAnswer").value = q.reponse_client || "";
  $("auditorAnalysis").value = q.analyse_auditeur || "";
  $("findingSummary").value = q.synthese_constat || "";
  $("findingAuditor").value = q.auditeur_constat || "";
  $("findingAuditor").placeholder = defaultAuditor() || "Nom de l’auditeur";
  $("findingAuditLead").textContent = state.auditIdentity?.lead_auditor
    ? `Responsable de l’audit : ${state.auditIdentity.lead_auditor}` : "";
  $("retainedQualification").value = q.qualification_retenue || q.qualification_base || "LOW";
  $("recommendation").value = state.selected.recommandation || "";
  $("findingStatus").value = state.selected.statut_constat || "OPEN";
  answerBaseline=snapshot(answerFields);findingBaseline=snapshot(findingFields);treatmentBaseline=$('findingStatus').value;$('evidenceFile').value='';
  renderQualificationState();
  renderControlNavigation();renderChain();
  showTab("detail");
  controlDocumentsWorkspace?.open(state.selected).catch(e => setStatus(e.message, "error"));
}

async function saveAnswer() {
  requireSelection();
  if (state.demo) {
    state.selected.reponse_statut = $("answerStatus").value;
    state.selected.reponse_client = $("clientAnswer").value;
    state.selected.analyse_auditeur = $("auditorAnalysis").value;
    answerBaseline=snapshot(answerFields);
    setStatus("Aperçu local : réponse simulée à l’écran. Non enregistrée en base.", "success");
    renderChain();
    return;
  }
  const submittedAnswer=snapshot(answerFields);
  await api("/api/answers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      question_id: state.selected.question_id,
      compliance_status: $("answerStatus").value,
      client_answer: $("clientAnswer").value,
      auditor_analysis: $("auditorAnalysis").value
    })
  });
  answerBaseline=submittedAnswer;
  setStatus("Résultat du contrôle enregistré.", "success");
  await loadChain();
  showTab("detail", { preserveScroll: true });
}

async function saveFinding() {
  requireSelection();
  if (!$("findingSummary").value.trim()) throw Error("Renseigne la synthèse du constat.");
  if (state.demo) {
    state.selected.constat_id = state.selected.constat_id || `demo-finding-${state.selected.question_id}`;
    state.selected.constat = "Constat auditeur";
    state.selected.synthese_constat = $("findingSummary").value;
    state.selected.qualification_retenue = $("retainedQualification").value;
    state.selected.recommandation = $("recommendation").value;
    state.selected.statut_constat = $("findingStatus").value || "OPEN";
    findingBaseline=snapshot(findingFields);
    renderQualificationState();
    setStatus("Aperçu local : constat simulé. Non enregistré en base.", "success");
    renderChain();
    return;
  }
  const submittedFinding=snapshot(findingFields);
  const qualification = $(qualificationField).value;
  const includeQualification = !state.selected.constat_id ||
    qualification !== JSON.parse(findingBaseline)[qualificationIndex];
  await api("/api/findings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      question_id: state.selected.question_id,
      summary: $("findingSummary").value,
      ...(includeQualification ? {retained_qualification: qualification} : {}),
      recommendation: $("recommendation").value,
      auditor_name: $("findingAuditor").value.trim() || state.selected.auditeur_constat || defaultAuditor()
    })
  });
  findingBaseline=submittedFinding;
  renderQualificationState();
  await loadChain();
  if (state.selected?.qualification_retenue) {
    $("findingAuditor").value = state.selected.auditeur_constat || "";
    $(qualificationField).value = state.selected.qualification_retenue;
    findingBaseline = snapshot(findingFields);
    renderQualificationState();
  }
  setStatus("Constat et qualification enregistrés.", "success");
  showTab("detail", { preserveScroll: true });
}

async function updateFindingStatus() {
  requireSelection();
  const status = $("findingStatus").value;
  const savedFields = JSON.parse(findingBaseline);
  const qualification = $(qualificationField).value;
  const qualificationChanged = qualification !== savedFields[qualificationIndex];
  if (state.demo) {
    state.selected.statut_constat = status;
    if (qualificationChanged) state.selected.qualification_retenue = qualification;
  } else {
    if (!state.selected.constat_id) throw new Error("Crée d'abord le constat.");
    await api(`/api/findings/${state.selected.constat_id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status,
        ...(qualificationChanged ? {retained_qualification: qualification} : {}),
        closure_comment: "Traitement saisi par l'auditeur"
      })
    });
  }
  treatmentBaseline = status;
  savedFields[qualificationIndex] = qualification;
  findingBaseline = JSON.stringify(savedFields);
  renderQualificationState();
  if (state.demo) {
    setStatus("Aperçu local : traitement simulé. Non enregistré en base.", "success");
    renderChain();
    return;
  }
  setStatus(qualificationChanged ? "Traitement et qualification enregistrés." : "Traitement du constat mis à jour.", "success");
  await loadChain();
  showTab("detail", { preserveScroll: true });
}

function proofContentUrl(proof) {
  return `/api/evidences/${encodeURIComponent(proof.id)}/content?mission_id=${encodeURIComponent(state.missionId)}`;
}

function renderEvidenceReuseAction() {
  const select = $("existingControlEvidence");
  select.disabled = controlBusy || state.demo || select.options?.length <= 1;
  $("reuseControlEvidence").disabled = select.disabled || !select.value;
}

function renderLinkedProofs() {
  const proofs = state.selected?.preuves || [];
  const linkedIds = new Set(proofs.map(proof => proof.id));
  const available = new Map();
  const catalog = state.pieces?.proofs || state.chain.flatMap(control => control.preuves || []);
  const proofHashes = new Set(catalog.map(proof => proof.sha256).filter(Boolean));
  for (const proof of catalog) {
    if (proof.id && !linkedIds.has(proof.id)) available.set(proof.id, proof);
  }
  for (const document of state.pieces?.documents || []) {
    if (!proofHashes.has(document.sha256)) available.set(`document:${document.id}`, document);
  }
  const choices = [...available.entries()].sort(([, a], [, b]) => a.original_name.localeCompare(b.original_name, "fr"));
  const select = $("existingControlEvidence");
  const previous = select.value;
  select.innerHTML = `<option value="">${choices.length ? "Choisir une pièce" : "Aucune autre pièce disponible"}</option>` +
    choices.map(([key, proof]) => `<option value="${escapeHtml(key)}">${escapeHtml(proof.original_name)} · ${escapeHtml(proof.number || "Dossier documentaire")}</option>`).join("");
  select.value = available.has(previous) ? previous : "";
  renderEvidenceReuseAction();
  $("linkedControlEvidence").innerHTML = proofs.length
    ? `<h5>Preuves rattachées à cette exigence</h5><ul>${proofs.map(proof =>
      `<li><a href="${escapeHtml(proofContentUrl(proof))}">${escapeHtml(proof.number)} · ${escapeHtml(proof.original_name)}</a></li>`
    ).join("")}</ul>`
    : '<p class="muted">Aucune preuve rattachée à cette exigence.</p>';
}

async function reuseControlEvidence() {
  requireSelection();
  const proofId = $("existingControlEvidence").value;
  if (!proofId) throw Error("Choisis une preuve déjà versée dans la mission.");
  const document = proofId.startsWith("document:");
  const id = document ? proofId.slice("document:".length) : proofId;
  const result = await api(`/api/${document ? "documents" : "evidences"}/${encodeURIComponent(id)}/controls`, {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify({question_id: state.selected.question_id})
  });
  $("existingControlEvidence").value = "";
  clearControlGapProposal();
  await loadChain();
  setStatus(result.attached ? "Preuve rattachée à cette exigence." : "Cette preuve est déjà rattachée à cette exigence.", "success");
}

async function uploadEvidence() {
  requireSelection();
  if (state.demo) return demoOnly("Le versement de preuve nécessite l’API et Supabase Storage.");
  const files = [...$("evidenceFile").files];
  if (!files.length) throw Error("Choisis au moins un fichier de preuve.");
  const failures = [];
  setStatus("Versement des preuves…");
  for (const file of files) {
    const fd = new FormData();
    fd.set("mission_id", state.missionId);
    fd.set("question_id", state.selected.question_id);
    fd.set("file", file);
    try {
      await api("/api/evidences", {method: "POST", body: fd});
    } catch (e) {
      failures.push(`${file.name} — ${e.message}`);
    }
  }
  $("evidenceFile").value = "";
  clearControlGapProposal();
  await loadChain();
  const completed = files.length - failures.length;
  if (failures.length) throw Error(`${completed}/${files.length} preuve(s) rattachée(s). ${failures.join(" · ")}`);
  setStatus(`${completed} preuve(s) rattachée(s) à l’exigence.`, "success");
}

let draftGap = null;
function clearControlGapProposal() {
  draftGap = null;
  $('controlGapProposal').hidden = true;
  $('controlGapProposal').replaceChildren();
  $('useControlGapProposal').hidden = true;
}

async function analyzeControlGap() {
  requireSelection();
  const observation = $('auditorAnalysis').value.trim();
  if (!observation) throw Error('Consigne le résultat du test ou l’écart observé.');
  clearControlGapProposal();
  await loadChain();
  requireSelection();
  const proofList = state.selected.preuves || [];
  if (!proofList.length) throw Error('Rattache au moins une preuve à cette exigence.');
  const reviewed = [];
  let bytes = 0;
  setStatus('Lecture des pièces liées et rapprochement avec l’écart…');
  for (const doc of proofList) {
    try {
      bytes += Number(doc.file_size) || 0;
      if (bytes > 45 * 1024 * 1024) throw Error('budget de lecture de 45 Mo atteint');
      const extraction = await extractVerifiedText(doc, proofContentUrl(doc));
      reviewed.push({doc, extraction});
    } catch (e) {
      reviewed.push({doc, error: e.message});
    }
  }
  draftGap = controlGapProposal(state.selected, observation, reviewed);
  $('controlGapProposal').innerHTML = proposalHtml({proposal: draftGap}, escapeHtml);
  $('controlGapProposal').hidden = false;
  $('useControlGapProposal').hidden = false;
  setStatus('Projet de constat disponible pour revue.', 'success');
}

async function applyControlGapProposal() {
  if (!draftGap) return;
  if ($('findingSummary').value.trim()) throw Error('Un constat est déjà saisi. Compare-le au projet, puis intègre les passages utiles dans ton texte.');
  $('findingSummary').value = proposalText({proposal: draftGap});
  if (!$('recommendation').value.trim()) $('recommendation').value = draftGap.action;
  setStatus('Projet copié dans le constat. Relis, qualifie et enregistre la version retenue.', 'success');
}

async function loadDocuments() {
  const id=state.missionId, epoch=missionEpoch;
  const query = state.missionId ? `?mission_id=${state.missionId}&include_global=true` : "?scope=global";
  const docs = await api(`/api/documents${query}`);
  if (id!==state.missionId || epoch!==missionEpoch) return;
  state.documents = docs;
  renderDocuments();
}

function renderDocuments() {
  if (!state.documents.length) {
    $("documentsTable").querySelector("tbody").innerHTML = `
      <tr class="noRows">
        <td colspan="5">Aucun document déposé. Ajoute un document de mission ou un document transverse : guide DGFiP, texte, CR DGFiP/AIFE, référentiel D2F.</td>
      </tr>`;
    renderDocumentsSelection();
    return;
  }
  $("documentsTable").querySelector("tbody").innerHTML = state.documents.map((d, i) => `
    <tr data-index="${i}" class="${state.documentId === d.id ? "selected" : ""}">
      <td>${d.document_scope === "GLOBAL" ? badge("Transverse") : badge("Mission")}</td><td>${escapeHtml(documentTypeLabel(d.document_type))}</td><td>${escapeHtml(d.original_name)}</td><td>${escapeHtml(analysisStatusLabel(d.analysis_status))}</td><td>${escapeHtml(d.sha256.slice(0, 16))}...</td>
    </tr>`).join("");
  for (const row of $("documentsTable").querySelectorAll("tbody tr")) {
    row.onclick = () => { state.documentId = state.documents[Number(row.dataset.index)].id; renderDocumentsSelection(); };
  }
  renderDocumentsSelection();
}

function renderDocumentsSelection() {
  const selected = state.documents.find((d) => d.id === state.documentId);
  $("selectedDocument").textContent = selected
    ? `Document sélectionné : ${selected.original_name}${selected.document_scope === "GLOBAL" ? " — référentiel/CR transverse applicable à toutes les missions" : ""}. Clique “Analyser le document sélectionné” pour l’analyser sans le redéposer.`
    : "Aucun document sélectionné. Dépose un document ou sélectionne une ligne déjà présente.";
}

function isGlobalDocumentType(type) {
  return ["REGULATORY_REFERENCE", "REGULATORY_UPDATE", "DGFIP_MEETING_NOTE", "D2F_REFERENCE"].includes(type);
}

async function uploadAuditDocument(options = {}) {
  const documentType = $("auditDocumentType").value;
  const globalScope = isGlobalDocumentType(documentType);
  if (!globalScope) requireMission();
  if (state.demo) return demoOnly("Le dépôt documentaire nécessite l’API Cloudflare Worker et Supabase Storage.");
  const uploadMission=state.missionId;
  const uploadEpoch=missionEpoch;
  const selectedFiles = [...$("auditDocumentFile").files];
  const files=await expandDossierFiles(selectedFiles);
  if (!files.length) throw new Error("Choisis un ou plusieurs documents à déposer : dossier DGFiP accepté, nouveau référentiel, CR réunion, note D2F, document qualité, technique ou sécurité.");
  const uploaded = [];
  setStatus(`Dépôt documentaire en cours (${files.length} fichier(s))...`, "info", "documentStatus");
  for (const file of files) {
    if(!globalScope&&(state.missionId!==uploadMission||missionEpoch!==uploadEpoch))throw Error(`Mission changée. ${uploaded.length} fichiers déjà traités dans la mission initiale.`);
    setStatus(`Dépôt ${uploaded.length+1}/${files.length} : ${file.name}`, "info", "documentStatus");
    const fd = new FormData();
    if (uploadMission && !globalScope) {
      fd.set("mission_id", uploadMission);
      if (options.preserveExisting) fd.set("preserve_existing", "true");
    }
    fd.set("document_type", documentType);
    fd.set("document_scope", globalScope ? "GLOBAL" : "MISSION");
    fd.set("file", file);
    try{uploaded.push(await api("/api/documents", { method: "POST", body: fd }));}catch(e){await loadDocuments();throw Error(`${uploaded.length}/${files.length} fichiers déposés. Échec pour ${file.name} : ${e.message}. Relance le même dépôt : les fichiers déjà présents sont reconnus par leur empreinte.`);}
  }
  if (!globalScope && (state.missionId !== uploadMission || missionEpoch !== uploadEpoch)) return uploaded;
  controlDocumentsWorkspace?.invalidate();
  state.documentId = uploaded.at(-1)?.id || state.documentId;
  const duplicates = uploaded.filter((doc) => doc.duplicate).length;
  const created = uploaded.length - duplicates;
  if (!options.silent) {
    const scopeLabel = globalScope ? "dans la bibliothèque transverse" : "dans la mission";
    setStatus(`${created} document(s) déposé(s) ${scopeLabel}, ${duplicates} déjà présent(s).`, "success", "documentStatus");
  }
  $("auditDocumentFile").value = "";
  await loadDocuments();
  showTab("documents", { preserveScroll: true });
  return uploaded;
}

async function analyzeDocumentById(documentId) {
  const selected = state.documents.find((d) => d.id === documentId);
  if (!selected) throw new Error("Sélectionne une ligne documentaire existante à analyser.");
  if (!state.missionId) throw new Error("Ouvre une mission pour analyser ce document au regard du programme d’audit PA ou SC.");
  const fd = new FormData();
  fd.set("mission_id", state.missionId);
  setStatus(`Analyse au regard du référentiel en cours : ${selected.original_name}...`, "info", "documentStatus");
  return api(`/api/documents/${documentId}/analyze`, { method: "POST", body: fd });
}

async function uploadAndAnalyzeDocument() {
  requireMission();
  const uploaded = await uploadAuditDocument({ silent: true });
  await dossierWorkspace.open(uploaded.map(d=>d.id));
}

async function analyzeAuditDocument() {
  requireMission();
  if ($("auditDocumentFile").files.length) throw new Error("Dépose d’abord le nouveau fichier ou clique « Déposer puis analyser ».");
  if (!state.documentId) throw new Error("Sélectionne un document dans le registre.");
  await dossierWorkspace.open([state.documentId]);
}

async function loadSuggestions() {
  const id=state.missionId, epoch=missionEpoch;
  const suggestions = await api(`/api/ai-suggestions?mission_id=${id}`);
  if (id!==state.missionId || epoch!==missionEpoch) return;
  state.suggestions = suggestions;
  renderSuggestions();
}

function renderSuggestions() {
  if (!state.suggestions.length) {
    $("suggestionsTable").querySelector("tbody").innerHTML = `
      <tr class="noRows">
        <td colspan="8">Aucune proposition IA. Dépose un document dans une mission, puis lance l’analyse au regard du référentiel.</td>
      </tr>`;
    return;
  }
  $("suggestionsTable").querySelector("tbody").innerHTML = state.suggestions.map((s, i) => `
    <tr data-index="${i}" class="${state.suggestionId === s.id ? "selected" : ""}">
      <td>${escapeHtml(assessmentLabel(s.assessment_type))}</td>
      <td>${escapeHtml(s.reference || "-")}</td>
      <td><strong>${escapeHtml(s.requirement_source || "-")}</strong><br>${escapeHtml(s.requirement_excerpt || "")}</td>
      <td>${escapeHtml(s.evidence_document_name || "-")}<br><span class="muted">${escapeHtml(s.evidence_locator || "")}</span><br><span class="mono">${escapeHtml((s.evidence_sha256 || "").slice(0, 16))}${s.evidence_sha256 ? "..." : ""}</span></td>
      <td>${escapeHtml(s.potential_gap)}<br><span class="muted">${escapeHtml(s.missing_evidence || "")}</span></td>
      <td>${escapeHtml(s.suggested_qualification)}</td>
      <td>${Math.round((s.confidence || 0) * 100)}%</td>
      <td>${escapeHtml(s.status)}${s.reviewer_justification ? `<br><span class="muted">${escapeHtml(s.reviewer_justification)}</span>` : ""}</td>
    </tr>`).join("");
  for (const row of $("suggestionsTable").querySelectorAll("tbody tr")) {
    row.onclick = () => { state.suggestionId = state.suggestions[Number(row.dataset.index)].id; loadSuggestions(); };
  }
}

async function promoteSuggestion() {
  requireMission();
  if (state.demo) return demoOnly("La promotion IA en constat nécessite une mission enregistrée en base.");
  if (!state.suggestionId) throw new Error("Sélectionne une proposition IA.");
  await api(`/api/ai-suggestions/${state.suggestionId}/promote`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ justification: $("suggestionJustification").value })
  });
  setStatus("Proposition IA promue en constat auditeur à valider.", "success");
  await Promise.all([loadChain(), loadSuggestions()]);
  showTab("audit");
}

async function rejectSuggestion() {
  requireMission();
  if (state.demo) return demoOnly("Le rejet d’une proposition nécessite une mission enregistrée en base.");
  if (!state.suggestionId) throw new Error("Sélectionne une proposition IA.");
  await api(`/api/ai-suggestions/${state.suggestionId}/reject`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ justification: $("suggestionJustification").value })
  });
  setStatus("Proposition rejetée et décision tracée.", "success", "documentStatus");
  $("suggestionJustification").value = "";
  await loadSuggestions();
}

async function loadClientFindings() {
  const id=state.missionId, epoch=missionEpoch;
  const query = state.clientPortal
    ? `mission_id=${encodeURIComponent(state.missionId)}&token=${encodeURIComponent(state.clientToken)}`
    : `mission_id=${encodeURIComponent(state.missionId)}`;
  const findings = await api(`/api/client/findings?${query}`);
  if (id!==state.missionId || epoch!==missionEpoch) return;
  state.clientFindings = findings;
  renderClientFindings();
}

function renderClientFindings() {
  const tbody = $("clientFindingsTable")?.querySelector("tbody");
  if (!tbody) return;
  if (!state.clientFindings.length) {
    tbody.innerHTML = `
      <tr class="noRows">
        <td colspan="5">Aucun constat ouvert pour l’espace client.</td>
      </tr>`;
    $("clientFindingSelected").textContent = "Aucun constat ouvert à traiter.";
    return;
  }
  tbody.innerHTML = state.clientFindings.map((r, i) => `
    <tr data-index="${i}" class="${state.selectedClientFinding?.constat_id === r.constat_id ? "selected" : ""}">
      <td>${escapeHtml(r.reference)}<br>${escapeHtml(r.question)}</td>
      <td><strong>${escapeHtml(r.constat || "Constat")}</strong><br>${escapeHtml(r.synthese_constat || "")}</td>
      <td>${escapeHtml(r.attendu_dgfip)}</td>
      <td>${escapeHtml(r.preuves_attendues)}</td>
      <td>${escapeHtml(r.preuves_associees || "Aucune preuve liée")}</td>
    </tr>`).join("");
  for (const row of tbody.querySelectorAll("tr[data-index]")) {
    row.onclick = () => {
      state.selectedClientFinding = state.clientFindings[Number(row.dataset.index)];
      $("clientFindingSelected").textContent = `${state.selectedClientFinding.reference} — ${state.selectedClientFinding.synthese_constat || state.selectedClientFinding.question}`;
      renderClientFindings();
    };
  }
}

async function submitClientReply() {
  requireMission();
  if (!state.selectedClientFinding?.constat_id) throw new Error("Sélectionne un constat ouvert à traiter.");
  const fd = new FormData();
  fd.set("message", $("clientReplyMessage").value);
  fd.set("message_language", $("clientReplyLanguage").value);
  fd.set("french_translation", $("clientReplyFrenchTranslation").value);
  fd.set("translation_validated", $("translationValidated").checked ? "true" : "false");
  const file = $("clientReplyFile").files[0];
  if (file) fd.set("file", file);
  setStatus("Envoi de la réponse client...", "info", "clientStatus");
  const suffix = state.clientPortal ? `?mission_id=${encodeURIComponent(state.missionId)}&token=${encodeURIComponent(state.clientToken)}` : `?mission_id=${encodeURIComponent(state.missionId)}`;
  await api(`/api/client/findings/${state.selectedClientFinding.constat_id}/reply${suffix}`, { method: "POST", body: fd });
  setStatus("Réponse client enregistrée, preuve liée au constat.", "success", "clientStatus");
  $("clientReplyMessage").value = "";
  $("clientReplyFrenchTranslation").value = "";
  $("translationValidated").checked = false;
  $("clientReplyFile").value = "";
  await Promise.all([loadChain(), loadClientFindings()]);
}

async function openMissionReport() {
  if (showTab("report") === false) return;
  renderReportDashboard();
  if (!state.demo && !lastReport) await loadLastReport();
}

const reportDocumentLabels = {
  SIGNED_PDF:"Rapport signé déposé", SIGNATURE_VALIDATION:"Compte rendu déposé", CLIENT_PDF:"Édition client déposée"
};
let reportAttachmentVersion;
let clientEditionDraft;
let clientEditionTranslations;
let publicationReportId;

function showClientPublicationStatus(invitation) {
  $("revokeClientPublication").hidden = !invitation;
  if (invitation) {
    $("clientInvitationLink").value = invitation.link;
    const subject = "D2F Compliant | Access to your audit report";
    const body = `Hello,\n\nYour audit report, findings and required actions are available in the D2F Compliant client portal. You can respond to each finding and upload supporting evidence.\n\n${invitation.link}\n\nUse the access code provided through the separate channel.\n\nD2F Compliant`;
    $("clientInvitationEmail").href = `mailto:${encodeURIComponent(invitation.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  $("clientPublicationDelivery").hidden = !invitation;
  setStatus(invitation ? `Invitation pour ${invitation.email} · ${invitation.report_number} · expire le ${formatReportDay(invitation.expires_at)}.` : "", "info", "clientPublicationStatus");
}

async function saveClientPublication(revoke) {
  const report = lastReport;
  if (!report?.report?.id || state.missionId!==report.mission?.id) return;
  const button = revoke ? $("revokeClientPublication") : $("clientPublicationForm").querySelector("button");
  button.disabled = true;
  try {
    const result = await api("/api/client-publication",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({mission_id:state.missionId,revoke,report_id:report.report.id,
        evidence_id:$("clientPublicationPdf").value,email:$("clientPublicationEmail").value,
        terminology_review_confirmed:$("clientPublicationApproved").checked})
    });
    if (lastReport !== report) return;
    $("clientInvitationCode").value = result.code || "";
    $("clientInvitationCode").closest("label").hidden = !result.code;
    $("clientPublicationApproved").checked = false;
    showClientPublicationStatus(revoke ? null : result);
    if (revoke) setStatus("Accès client révoqué.", "success", "clientPublicationStatus");
  } finally {button.disabled = false;}
}

function renderClientPublication(report, documents) {
  const id = report?.report?.id;
  const isOwner = state.authRole === "OWNER";
  $("clientPublication").hidden = !id || !isOwner;
  if (!id || !isOwner) {
    publicationReportId = null;
    $("clientInvitationCode").value = "";
    $("clientInvitationLink").value = "";
    $("clientInvitationEmail").removeAttribute("href");
    return;
  }
  const select = $("clientPublicationPdf");
  const selected = select.value;
  const eligible = documents.filter(item=>item.kind==="CLIENT_PDF" || (clientLanguageOf(report)==="fr" && item.kind==="SIGNED_PDF"));
  select.replaceChildren(new Option(eligible.length ? "Choisir le PDF validé" : "Dépose d’abord le PDF client relu",""), ...eligible.map(item=>new Option(item.original_name,item.id)));
  select.value = eligible.some(item=>item.id===selected) ? selected : "";
  const submit = $("clientPublicationForm").querySelector("button");
  submit.disabled = !eligible.length;
  if (publicationReportId === id) return;
  publicationReportId = id;
  $("clientPublicationApproved").checked = false;
  $("clientPublicationEmail").value = "";
  $("clientInvitationCode").value = "";
  $("clientInvitationLink").value = "";
  $("clientInvitationEmail").removeAttribute("href");
  $("clientInvitationCode").closest("label").hidden = true;
  showClientPublicationStatus(null);
  api(`/api/client-publication?mission_id=${encodeURIComponent(report.mission.id)}`).then(invitation=>{
    if (publicationReportId===id) showClientPublicationStatus(invitation);
  }).catch(error=>{
    if (publicationReportId===id) setStatus(error.message,"error","clientPublicationStatus");
  });
}

const clientLanguageOf = report => report?.mission?.client_language || report?.client?.scope?.client_language || "fr";
const signatureControl = () => state.chain.find(control => ["DGFiP-RAPPORT", "SC-RAPPORT"].includes(control.reference));

function renderReportDocuments() {
  const reportId = lastReport?.report?.id;
  const control = signatureControl();
  const language = clientLanguageOf(lastReport);
  if (reportAttachmentVersion !== reportId) {
    reportAttachmentVersion = reportId;
    for (const form of ["signedReportForm","signatureValidationForm","clientEditionForm"]) $(form).reset?.();
    setStatus("", "info", "clientEditionStatus");
  }
  $("clientPublicationApprovalLabel").textContent = lastReport?.report_contract?.client_interim && language !== "fr"
    ? "J’ai relu le PDF, vérifié la terminologie et les références, et je valide sa diffusion à ce destinataire."
    : "Ce PDF est validé pour ce destinataire.";
  const isPA = control?.reference === "DGFiP-RAPPORT";
  $("interimReportDetails").hidden = !isPA;
  for (const button of $("reportCard").querySelectorAll("[data-report-save]")) button.hidden = !isPA;
  reportWorkspace.start(state.missionId, state.actor);
  const coverageAlert = $("reportCoverageAlert");
  const coverageBlocked = lastReport?.interim?.coverage?.ready === false;
  const integrityBlocked = Boolean(lastReport?.report_integrity?.issues?.length);
  const finalBlocked = coverageBlocked || integrityBlocked;
  coverageAlert.hidden = !finalBlocked;
  coverageAlert.textContent = finalBlocked ? ["Validation finale bloquée.",
    coverageBlocked ? coverageSummary(lastReport.interim) : "",
    integrityBlocked ? "Des rattachements probatoires sont à vérifier dans le dossier technique." : ""
  ].filter(Boolean).join(" ") : "";
  $("reportValidationEmpty").hidden = Boolean(reportId);
  $("reportValidationContext").textContent = lastReport?.report?.report_number || "";
  $("reportSignatureSection").hidden = !reportId || !control;
  for (const id of ["signedReportForm","signatureValidationForm"]) {
    document.querySelectorAll(`#${id} button, #${id} input`).forEach(element=>{element.disabled=finalBlocked;});
  }
  const hasClientInterim = Boolean(lastReport?.report_contract?.client_interim);
  $("clientEditionSection").hidden = !reportId || control?.reference !== "DGFiP-RAPPORT" ||
    !(CLIENT_EDITIONS[language] || language === "fr" && hasClientInterim);
  $("clientLocalTranslationDescription").hidden = !reportId || !CLIENT_EDITIONS[language];
  $("signatureReportNumber").textContent = lastReport?.report?.report_number || "";
  if (!$("clientEditionSection").hidden) {
    $("clientEditionLanguage").textContent = `${languageLabel(language)} · ${lastReport.report.report_number} · ${language === "fr" ? "Validation requise avant diffusion." : "Relecture terminologique requise avant diffusion."}`;
  }
  const documents = lastReport?.report_documents || [];
  const links = items => items.length ? `<ul>${items.map((item,index) => {
    const label = item.kind === "CLIENT_PDF" && index === 0 ? "Dernière édition client déposée" : reportDocumentLabels[item.kind];
    const date = item.attached_at ? ` · ${formatReportDay(item.attached_at)}` : "";
    return `<li>${label}${date} · <a href="${escapeHtml(proofContentUrl(item))}">${escapeHtml(item.number)} · ${escapeHtml(item.original_name)}</a></li>`;
  }).join("")}</ul>` : "";
  $("signatureReportDocuments").innerHTML = links(documents.filter(item=>["SIGNED_PDF","SIGNATURE_VALIDATION"].includes(item.kind)));
  $("clientReportDocuments").innerHTML = links(documents.filter(item=>item.kind === "CLIENT_PDF"));
  renderClientPublication(lastReport,documents);
  renderReportDashboard();
  renderExportOptions();
}

async function uploadReportDocument(form, input, kind) {
  const report = lastReport;
  const control = signatureControl();
  const file = input.files[0];
  if (!report?.report?.id || report.mission.id !== state.missionId || !control || !file) {
    throw Error("Choisis le PDF de la version consultée.");
  }
  const body = new FormData();
  body.set("mission_id", state.missionId);
  body.set("question_id", control.question_id);
  body.set("report_id", report.report.id);
  body.set("report_document_kind", kind);
  body.set("file", file);
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const result = await api("/api/evidences", {method:"POST",body});
    if (lastReport !== report) return;
    const item = result.report_document;
    report.report_documents = [item, ...(report.report_documents || []).filter(doc=>doc.id !== item.id || doc.kind !== item.kind)];
    form.reset();
    renderReportDocuments();
    setStatus(`${reportDocumentLabels[kind]} pour ${report.report.report_number}.`, "success", kind === "CLIENT_PDF" ? "clientEditionStatus" : "reportStatus");
  } finally {
    button.disabled = false;
  }
}

async function startLocalReportTranslator(language,status) {
  const settings = {sourceLanguage:"fr",targetLanguage:language};
  const translatorAPI = globalThis.Translator;
  status("Préparation de la traduction locale…");
  const hasNativeTranslation = translatorAPI &&
    await translatorAPI.availability(settings).catch(()=> "unavailable") !== "unavailable";
  let translator;
  if (hasNativeTranslation) {
    try { translator = await translatorAPI.create(settings); }
    catch { /* WebKit and blocked downloads can use DIAM’s local engine. */ }
  }
  if (!translator) {
    const {createReportTranslator} = await import("./report-local-translator.mjs");
    translator = createReportTranslator(language,status);
  }
  return translator;
}

function reportTranslationLiterals(report) {
  return [
      report.client?.name, report.preparation?.letter?.lead_auditor, report.preparation?.default_auditor,
      report.mission?.referential_version,
      ...(report.chain || []).flatMap(row=>[row.auditeur_constat,row.source]),
      ...(report.evidences || []).map(item=>item.original_name),
      ...(report.action_register || []).flatMap(row=>[row.owner,row.source,...row.proofs.map(item=>item.original_name)]),
      ...(report.documents || []).map(item=>item.original_name)
    ].filter(value=>typeof value==="string" && value.trim().length>=3).map(value=>value.trim());
}

async function downloadEnglishActionPlan() {
  const report=lastReport;
  if (!report?.report?.id || report.mission.id!==state.missionId) throw Error("Choisis une version du rapport.");
  const status=text=>{if(lastReport===report)setStatus(text,"info","reportExportStatus");};
  const {actionPlanTranslationStrings,actionPlanWorkbook}=await import("./report-xlsx.mjs");
  const translator=await startLocalReportTranslator("en",status);
  const literals=reportTranslationLiterals(report);
  const translations=Object.create(null);
  const fields=actionPlanTranslationStrings(report);
  try {
    for (const [index,field] of fields.entries()) {
      if (lastReport!==report) return;
      const parts=translationSegments(field);
      const translated=[];
      for (const part of parts) translated.push(await translateAuditText(part,"en",value=>translator.translate(value),literals));
      if (translated.some(text=>!text.trim())) throw Error("Traduction du plan d’actions incomplète.");
      translations[field]=translated.join("");
      if(index%10===0)status(`Traduction locale du plan · ${index+1}/${fields.length}`);
    }
  } finally {translator.destroy();}
  if(lastReport!==report)return;
  downloadFile(`${report.report.report_number}-plan-actions-en-draft.xlsx`, actionPlanWorkbook(report,{language:"en",translations}),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  status("Plan d’actions anglais téléchargé. Relecture requise avant diffusion.");
}

async function translatedClientHtml(report, language) {
  if (!report?.report?.id || !CLIENT_EDITIONS[language]) throw Error("Choisis une version et une langue de traduction.");
  if (clientEditionDraft?.reportId === report.report.id && clientEditionDraft.language === language) return clientEditionDraft.html;
  const status = text => { if (lastReport === report) setStatus(text, "info", "reportExportStatus"); };
  const stylesheet = await fetch("./report.css");
  if (!stylesheet.ok) {
    throw Error("La mise en page du rapport n’a pas pu être chargée.");
  }
  const doc = new DOMParser().parseFromString(standaloneReport(report, await stylesheet.text(), report.report_contract?.client_interim ? "client" : "audit"), "text/html");
  const nodes = editionTextNodes(doc);
  const literals=reportTranslationLiterals(report);
  if (clientEditionTranslations?.reportId !== report.report.id || clientEditionTranslations?.language !== language) {
    clientEditionTranslations = {reportId:report.report.id, language, cache:new Map()};
  }
  const {cache} = clientEditionTranslations;
  const segments = [...new Set([doc.title, ...nodes.flatMap(node=>translationSegments(node.textContent.trim()))])]
    .filter(text=>!cache.has(text));
  const translator = await startLocalReportTranslator(language,status);
  try {
    for (let i=0;i<segments.length;i++) {
      if (report !== lastReport) throw Error("La version consultée a changé.");
      const text = segments[i];
      const translated = await translateAuditText(text, language, value=>translator.translate(value),literals);
      if (!translated.trim()) throw Error("Un passage de la traduction est incomplet.");
      cache.set(text, translated);
      if (i%10===0 || i+1===segments.length) status(`Traduction locale · ${i+1}/${segments.length}`);
    }
  } finally {
    translator.destroy();
  }
  for (const node of nodes) {
    const raw = node.textContent;
    node.textContent = raw.replace(raw.trim(), () => translationSegments(raw.trim()).map(segment=>cache.get(segment)).join(""));
  }
  doc.title = language === "en" && report.interim ? `${report.report.report_number} · Interim Regulatory Compliance Audit Report` : cache.get(doc.title);
  doc.documentElement.lang = language;
  const notice = doc.createElement("p");
  notice.className = "reportNotice";
  notice.textContent = `${CLIENT_EDITIONS[language].review} ${report.report.report_number}`;
  doc.querySelector(".reportCover, .clientInterim > header")?.append(notice);
  if (lastReport !== report) throw Error("La version consultée a changé.");
  clientEditionDraft = {reportId:report.report.id,language,html:"<!doctype html>" + doc.documentElement.outerHTML};
  return clientEditionDraft.html;
}

function renderReportVersions(versions) {
  const select = $("reportVersions");
  select.innerHTML = '<option value="">Choisir une version</option>' + versions.map((version,index) => {
    const day = version.generated_at ? formatReportDay(version.generated_at) : "";
    const label = [version.report_number, day, index === 0 ? "Dernière version enregistrée" : ""].filter(Boolean).join(" · ");
    return `<option value="${escapeHtml(version.id)}">${escapeHtml(label)}</option>`;
  }).join("");
  select.disabled = versions.length === 0;
  select.value = lastReport?.report?.id || "";
  $("reportArtifacts").hidden = !lastReport;
  renderReportDocuments();
}

function formatReportDay(value) {
  return new Date(value).toLocaleDateString("fr-FR", { timeZone: "UTC" });
}

async function refreshReportVersions(id, epoch, navigation) {
  const versions = await api(`/api/reports?mission_id=${encodeURIComponent(id)}&versions=1`);
  if (epoch === missionEpoch && navigation === navigationEpoch) renderReportVersions(versions);
}

async function loadLastReport(reportId = "") {
  requireMission();
  const id = state.missionId;
  reportWorkspace.start(id, state.actor);
  const epoch = missionEpoch;
  const navigation = navigationEpoch;
  setStatus("Chargement du rapport enregistré…", "info", "reportStatus");
  const reportFilter = reportId ? `&report_id=${encodeURIComponent(reportId)}` : "";
  const out = await api(`/api/reports?mission_id=${encodeURIComponent(id)}${reportFilter}`);
  if (epoch !== missionEpoch || navigation !== navigationEpoch) return;
  if (!out) {
    reportWorkspace.hydrate();
    reportWorkspace.proposals({client:{scope:currentMission()?.client_scope}});
    setStatus("Aucun rapport enregistré pour cette mission. Génère une première version.", "info", "reportStatus");
    return;
  }
  lastReport = out;
  reportWorkspace.hydrate(out.interim);
  refreshReportWorkspace();
  setStatus(`Rapport ${out.report.report_number} chargé.`, "success", "reportStatus");
  await refreshReportVersions(id, epoch, navigationEpoch);
}

async function generateReport() {
  requireMission();
  if (state.demo) {
    $("reportCard").hidden = false;
    $("report").innerHTML = reportHtml({
      result: { opinion: "APERÇU — non opposable", reason: "Mode local sans base Supabase : rapport de démonstration visuelle uniquement." },
      chain: state.chain
    });
    showTab("report");
    return;
  }
  const id = state.missionId;
  const epoch = missionEpoch;
  const navigation = navigationEpoch;
  setStatus("Génération d’une nouvelle version…", "info", "reportStatus");
  const snapshot = reportWorkspace.snapshot();
  const { rows, ...details } = snapshot;
  if (reportWorkspace.hasPendingLegacy()) details.actionPlan = serializePriorities(rows);
  if (signatureControl()?.reference === "DGFiP-RAPPORT") readInterimDetails(details);
  const out = await api("/api/reports", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mission_id: id, interim: details })
  });
  if (epoch !== missionEpoch || navigation !== navigationEpoch) return;
  lastReport = out;
  $("reportCard").hidden = false;
  reportWorkspace.generated(snapshot);
  refreshReportWorkspace();
  reportWorkspace.activate("reportTabDocuments");
  setStatus(`Rapport ${out.report.report_number} enregistré.`, "success", "reportStatus");
  await refreshReportVersions(id, epoch, navigationEpoch);
}

function renderReportDashboard() {
  const mission = currentMission();
  const {started, awaitingDecision} = auditProgress(state.chain);
  $("reportMissionContext").textContent = mission ? [mission.number,mission.client_name].filter(Boolean).join(" · ") : "Aucune mission active";
  $("reportPlannedPeriod").textContent = mission?.audit_period ? periodLabel(mission.audit_period) : "Non renseignée";
  $("reportControlsProgress").textContent = `${started} / ${state.chain.length}`;
  $("reportPendingCount").textContent = String(awaitingDecision);
  $("reportProofCount").textContent = String(state.pieces?.proofs?.length ?? lastReport?.evidences?.length ?? 0);
  $("reportVersionSummary").textContent = lastReport?.report?.report_number || "Aucune version";
}

function refreshReportWorkspace() {
  $("reportArtifacts").hidden = !lastReport;
  reportWorkspace.proposals(lastReport);
  renderReportDocuments();
  renderReportPreview();
  if ($("reportTabActions").getAttribute("aria-selected")==="true") actionRegister.load();
}

function renderExportOptions() {
  if (!lastReport) return;
  const type = $("reportExportType");
  const language = $("reportExportLanguage");
  const format = $("reportExportFormat");
  const pa = lastReport.chain?.some(row => row.reference === "DGFiP-RAPPORT");
  const select = (field, options, fallback) => {
    const value = field.value;
    field.replaceChildren(...options.map(([id,label])=>new Option(label,id)));
    field.value = options.some(([id])=>id===value) ? value : fallback;
  };
  const attached = (lastReport.report_documents || []).filter(doc=>doc.kind);
  const attachments = [...new Set(attached.map(doc=>doc.kind))];
  select(type,[["audit","Rapport réglementaire"],["technical","Dossier technique"],
    ...(pa ? [["client","Rapport intermédiaire"]] : []),["plan","Plan d’actions"],
    ...attachments.map(kind=>[kind,reportDocumentLabels[kind]])],"audit");
  const languages = type.value === "client" ? ["fr",...Object.keys(CLIENT_EDITIONS)] : type.value === "plan" ? ["fr","en"] : type.value === "CLIENT_PDF" ? [clientLanguageOf(lastReport)] : ["fr"];
  select(language,languages.map(code=>[code,languageLabel(code)]),languages.includes(clientLanguageOf(lastReport)) && type.value==="client" ? clientLanguageOf(lastReport) : languages[0]);
  select(format,type.value==="plan" ? [["xlsx","XLSX"]] : attachments.includes(type.value) ? [["pdf","PDF"]] : [["pdf","PDF"],["html","HTML"]],type.value==="plan" ? "xlsx" : "pdf");
  $("reportExportHelp").textContent = attachments.includes(type.value) ? "Dernier PDF de ce type déposé pour la version consultée." : language.value !== "fr"
    ? "Traduction locale à relire avant diffusion. L’aperçu ci-dessous reste en français."
    : type.value === "plan" ? "Le classeur reprend le plan consolidé de la version sélectionnée." : "";
}

function renderReportPreview() {
  if (!$("reportTabDocuments") || $("reportTabDocuments").getAttribute("aria-selected") !== "true") return;
  if (!lastReport) { $("report").replaceChildren(); lastReportPreview = null; return; }
  const type = $("reportExportType").value || "audit";
  if (lastReportPreview?.report === lastReport && lastReportPreview.type === type) return;
  lastReportPreview = {report:lastReport,type};
  $("report").innerHTML = type === "plan" || Object.hasOwn(reportDocumentLabels,type) ? "" : reportHtml(lastReport,type);
}

async function exportSelectedReport() {
  if (reportExportBusy) return;
  const report = lastReport;
  if (!report?.report?.id || report.mission.id !== state.missionId) throw Error("Choisis une version enregistrée du rapport.");
  const type = $("reportExportType").value;
  const language = $("reportExportLanguage").value;
  const format = $("reportExportFormat").value;
  const button = $("reportExport");
  reportExportBusy = button.disabled = true;
  try {
    if (Object.hasOwn(reportDocumentLabels,type)) {
      const item = report.report_documents.find(document=>document.kind===type);
      const response = await fetch(proofContentUrl(item));
      if (!response.ok) throw Error("Le PDF déposé n’a pas pu être téléchargé.");
      downloadFile(item.original_name,await response.arrayBuffer(),"application/pdf");
      return;
    }
    if (type === "plan") {
      if (language === "en") return await downloadEnglishActionPlan();
      const {actionPlanWorkbook} = await import("./report-xlsx.mjs");
      downloadFile(`${report.report.report_number}-plan-actions.xlsx`, actionPlanWorkbook(report), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      return;
    }
    const build = async () => {
      if (type === "client" && language !== "fr") return translatedClientHtml(report,language);
      const response = await fetch("./report.css");
      if (!response.ok) throw Error("La mise en page du livrable n’a pas pu être chargée.");
      return standaloneReport(report,await response.text(),type);
    };
    if (format === "pdf") {
      await openPrintHtml(build);
    } else {
      const suffix = {audit:"rapport-audit",technical:"dossier-technique",client:`client-${language}`}[type];
      downloadFile(`${report.report.report_number}-${suffix}.html`, await build(), "text/html;charset=utf-8");
    }
    if (language !== "fr") setStatus("Relis la traduction avant diffusion.","success","reportExportStatus");
  } finally { reportExportBusy = button.disabled = false; }
}

async function openPrintHtml(getHtml) {
  const popup = window.open('about:blank','_blank');
  if (!popup) throw new Error('Le navigateur a bloqué la fenêtre d’export. Autorise les fenêtres pour DIAM puis relance.');
  popup.opener = null;
  try {
    const html = await getHtml();
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  } catch (error) {
    popup.close();
    throw error;
  }
  await new Promise(resolve=>{if(popup.document.readyState==='complete')resolve();else popup.addEventListener('load',resolve,{once:true});});
  popup.focus();popup.print();
}

function reportHtml(out,kind='audit') {
  if (out.template || /Audit personnalisé|RLF-C:SC/.test(out.mission?.referential_version||"")) return structuredReportHtml(out,kind);
  return legacyReportHtml(out);
}

function legacyReportHtml(out) {
  const scope = out.client?.scope || {};
  const identifier = countryIdentifier({ client_country: out.client?.country, client_siren: out.client?.siren }, scope);
  return `
    <h1>Rapport d'audit de conformité réglementaire</h1>
    <p><strong>Opinion :</strong> ${escapeHtml(out.result.opinion)}</p>
    <p><strong>Motif :</strong> ${escapeHtml(out.result.reason)}</p>
    <p><strong>Référentiel :</strong> ${escapeHtml(REG_LABEL())}</p>
    <p><strong>Version DIAM :</strong> ${escapeHtml(appRelease.name)} v${escapeHtml(appRelease.version)} — ${escapeHtml(appRelease.release)} · schéma ${escapeHtml(appRelease.schema?.current || appRelease.schemaVersion || "-")} · build ${escapeHtml(appRelease.buildCommit || "non renseigné")}</p>
    <h2>Fiche client et périmètre audité</h2>
    <p><strong>Client :</strong> ${escapeHtml(out.client?.name || "-")} · <strong>${escapeHtml(identifier.label)} :</strong> ${escapeHtml(identifier.value || "-")} · <strong>N° TVA :</strong> ${escapeHtml(scope.client_vat_id || "-")} · <strong>Pays :</strong> ${escapeHtml(out.client?.country || "-")}</p>
    <p><strong>Adresse :</strong> ${escapeHtml([out.client?.address, scope.client_address_line_2, [scope.client_postal_code, out.client?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "-")} · <strong>Contact :</strong> ${escapeHtml([scope.client_email, scope.client_phone].filter(Boolean).join(" · ") || "-")}</p>
    <p><strong>Langue client :</strong> ${escapeHtml(languageLabel(out.mission?.client_language || scope.client_language || "fr"))}</p>
    <p><strong>Statut dossier DGFiP :</strong> ${escapeHtml(applicationStatusLabel(scope.dgfip_application_status))}</p>
    <p><strong>Périmètre PA déclaré :</strong> ${escapeHtml(scope.declared_scope || "-")}</p>
    <p><strong>Rattachement D2F Business Suite :</strong> ${escapeHtml(d2fSuiteLabel(scope))}</p>
    <h2>Cycle du label PA</h2>
    <p><strong>Type d’audit :</strong> ${escapeHtml(auditTypeLabel(out.mission?.audit_type))} · <strong>Validité label :</strong> ${escapeHtml(labelValidity(out.mission || {}))} · <strong>Surveillance :</strong> ${escapeHtml(surveillanceLabel(out.mission || {}))}</p>
    <p><strong>Analyse what's new :</strong> ${out.mission?.whats_new_required ? "Requise" : "Non requise"} · <strong>Audit complémentaire :</strong> ${out.mission?.complementary_audit_required ? "À déclencher — facturation au temps passé" : "Non déclenché"}</p>
    <p>${escapeHtml(out.mission?.lifecycle_notes || "")}</p>
    <h2>Réponses client et traductions françaises</h2>
    <table><thead><tr><th>Date</th><th>Langue</th><th>Réponse originale</th><th>Traduction française DGFiP</th><th>Validation</th></tr></thead>
    <tbody>${(out.client_replies || []).map((r) => `<tr><td>${formatDate(r.submitted_at)}</td><td>${escapeHtml(languageLabel(r.message_language))}</td><td>${escapeHtml(r.message)}</td><td>${escapeHtml(r.french_translation || "")}</td><td>${r.translation_validated ? "Validée" : "À valider"}</td></tr>`).join("") || `<tr><td colspan="5">Aucune réponse client enregistrée.</td></tr>`}</tbody></table>
    <h2>Evidence book</h2>
    <table><thead><tr><th>Contrôle</th><th>Attendu</th><th>Réponse</th><th>Constat</th><th>Preuves attendues</th><th>Preuves associées</th></tr></thead>
    <tbody>${out.chain.map((r) => `<tr><td>${escapeHtml(r.reference)}</td><td>${escapeHtml(r.attendu_dgfip)}</td><td>${escapeHtml(controlLabel(r.reponse_statut))}<br>${escapeHtml(r.reponse_client)}</td><td>${escapeHtml(r.constat)} ${escapeHtml(r.synthese_constat)}</td><td>${escapeHtml(r.preuves_attendues)}</td><td>${escapeHtml(r.preuves_associees)}</td></tr>`).join("")}</tbody></table>
  `;
}

function REG_LABEL() { return $("baseline").textContent; }
function requireSelection() { if (!state.selected) throw new Error("Sélectionne d'abord une question dans la chaîne d'audit."); }
function requireMission() {
  const selectedMissionId = $("missionSelect")?.value || "";
  if (!state.missionId && selectedMissionId) state.missionId = selectedMissionId;
  if (!state.missionId) {
    throw new Error("Aucune mission ouverte. Si tu es sur un nouveau brouillon, clique “Créer mission + questionnaire”. Si tu veux travailler une mission existante, clique “Ouvrir mission”.");
  }
}
function showTab(name, options = {}) {
  if(state.activeTab==='detail'&&name!=='detail'&&(controlBusy||!allowControlLeave()))return false;
  navigationEpoch++;
  state.activeTab = name;
  const layout = document.querySelector(".layout");
  layout?.classList.toggle("dashboardMode", name === "dashboard");
  for (const panel of document.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== name;
    if (!panel.hidden && options.preserveScroll !== true) panel.scrollTop = 0;
  }
  for (const tab of document.querySelectorAll("[data-tab]")) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  const stage = ["mission_form", "planning", "admin"].includes(name) ? "create" : name === "report" ? "report" : "conduct";
  for (const button of document.querySelectorAll("[data-stage]")) {
    const active = button.dataset.stage === stage;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  for (const group of document.querySelectorAll("[data-menu-group]")) {
    group.hidden = group.dataset.menuGroup !== stage;
  }
  $("backToReportTop").hidden = name !== "report";
  $("auditSubmenu").open = false;
  if (options.preserveScroll !== true) {
    if (layout) layout.scrollTop = 0;
    window.scrollTo(0, 0);
  }
}
function setMissionDependentEnabled(enabled) {
  for (const id of ["openMission", "copyClientLink", "reload", "generateReport", "deleteMission", "updateMissionProfile", "prepareDgfipAnalysis", "uploadAndAnalyzeDocument", "analyzeAuditDocument", "promoteSuggestion", "rejectSuggestion", "submitClientReply", "topDgfipFile", "topReport"]) {
    const el = $(id);
    if (el) el.disabled = !enabled;
  }
}
function renderVersionStack(app = appRelease) {
  const schema = app.schema || {};
  const el = $("versionStack");
  if (!el) return;
  const schemaOk = schema.ok === true;
  const build = app.buildCommit || `${app.channel || "local"}-v${app.version || "-"}-${String(app.schemaVersion || "schema").slice(0, 12)}`;
  el.classList.toggle("warn", !schemaOk && schema.current);
  el.innerHTML = `
    <strong>${escapeHtml(app.name || "DIAM SaaS")} v${escapeHtml(app.version || "-")}</strong>
    · ${escapeHtml(app.release || "release")}
    · schéma ${escapeHtml(schema.current || app.schemaVersion || "-")}${schemaOk ? " ✓" : schema.current ? " ⚠ migration à vérifier" : ""}
    · D2F Suite ${app.d2fBusinessSuite?.configured ? "connectée" : "clé absente"}
    · build ${escapeHtml(String(build).slice(0, 24))}
    <br><span>${escapeHtml(app.versioningPolicy || "Versioning DIAM : patch=correction, minor=évolution, major=rupture")}</span>
  `;
}
function enterClientPortalMode() {
  document.body.classList.add("clientPortal");
  $("missionContext").hidden = true;
  for (const tab of document.querySelectorAll("[data-tab]")) {
    tab.hidden = tab.dataset.tab !== "client";
  }
  $("runtimeMode").textContent = "Portail client";
  $("baseline").textContent = "Réponse client aux constats — accès limité à la mission partagée";
  renderVersionStack(appRelease);
  $("clientPortalIntro").textContent = "Client portal: reply to open findings and upload corrective evidence. French translation is required for the DGFiP audit file / Portail client : répondez aux constats ouverts et versez les preuves de correction. La traduction française est requise pour le dossier DGFiP.";
  $("clientReplyLabel").childNodes[0].textContent = "Client reply / Réponse client ";
  $("clientReplyLanguage").value = "en";
}
async function run(fn, targetId = "actionStatus") {
  try {
    setStatus("", "info", targetId);
    await fn();
  } catch (e) {
    setStatus(e.message || String(e), "error", targetId);
  }
}
function showInitializationFailure(error) {
  state.demo = false;
  state.missions = [];
  state.missionId = null;
  state.chain = [];
  state.documents = [];
  state.suggestions = [];
  state.clientFindings = [];
  $("runtimeMode").textContent = "Chargement interrompu";
  $("runtimeMode").className = "modePill warn";
  $("runtimeNotice").hidden = false;
  $("runtimeNotice").textContent = `Les données n’ont pas pu être chargées : ${error.message || String(error)}. Recharge la page pour réessayer. Aucune donnée de démonstration n’a été substituée.`;
  $("missionSelect").replaceChildren();
  $("activeMissionLabel").textContent = "Aucune mission chargée";
  setMissionDependentEnabled(false);
  renderChain();
  renderDocuments();
  renderSuggestions();
  renderClientFindings();
}
function demoOnly(message) {
  setStatus(message, "error");
  setStatus(message, "error", "documentStatus");
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}
function controlLabel(value){return ({NOT_STARTED:'À examiner',COMPLIANT:'Conforme',PARTIALLY_COMPLIANT:'Partiellement conforme',NON_COMPLIANT:'Non conforme',NOT_APPLICABLE:'Non applicable',LOW:'Faible',MEDIUM:'Moyenne',HIGH:'Élevée',CRITICAL:'Critique',OPEN:'Ouvert',IN_REVIEW:'En revue',CLOSED:'Clôturé'})[value]||value;}
function badge(value) { return `<strong>${escapeHtml(controlLabel(value))}</strong>`; }
function applicabilityLabel(value) {
  return ({
    A_CONFIRMER: "Applicabilité à confirmer",
    OBLIGATOIRE: "Obligatoire",
    CONDITIONNEL: "Conditionnel",
    HORS_PERIMETRE_A_CONFIRMER: "Hors périmètre à confirmer"
  })[value] || "À cadrer";
}
function applicabilityBadge(value) {
  const cls = value === "OBLIGATOIRE" ? "criticalBadge" : value === "CONDITIONNEL" ? "warningBadge" : "neutralBadge";
  return `<strong class="${cls}">${escapeHtml(applicabilityLabel(value))}</strong>`;
}
function auditLanguagePolicy(language = "fr") {
  return String(language || "fr").toLowerCase() === "en"
    ? "Conduite FR/EN : réponses client en anglais acceptées, rapport DGFiP final en français."
    : "Conduite en français : rapport DGFiP final en français.";
}
function assessmentLabel(value) {
  return ({
    POTENTIAL_GAP: "Écart potentiel",
    INSUFFICIENT_EVIDENCE: "Preuve insuffisante",
    MORE_INFO_REQUIRED: "Information requise"
  })[value] || "À examiner";
}
function analysisStatusLabel(value) {
  return ({
    UPLOADED: "Déposé — IA non lancée (facultative)",
    ANALYZED: "Propositions IA disponibles — revue requise",
    FAILED: "Dernier approfondissement échoué — préparation documentaire disponible"
  })[value] || value || "-";
}
function languageLabel(value) {
  return ({ fr: "Français", en: "English", es: "Español", de: "Deutsch", it: "Italiano" })[value] || value || "-";
}
function applicationStatusLabel(value) {
  return ({
    ACCEPTED: "Dossier accepté DGFiP",
    SUBMITTED: "Dossier déposé",
    DRAFT: "Dossier en préparation",
    UNKNOWN: "Non renseigné"
  })[value] || "Non renseigné";
}
function auditTypeLabel(value) {
  return ({
    INITIAL: "Audit initial",
    SURVEILLANCE: "Audit de surveillance",
    COMPLEMENTARY: "Audit complémentaire",
    RENEWAL: "Audit de renouvellement"
  })[value] || "Audit initial";
}
function lifecycleStatusLabel(value) {
  return ({
    INITIAL_LABEL: "Label initial",
    SURVEILLANCE_YEAR_1: "Surveillance année 1",
    SURVEILLANCE_YEAR_2: "Surveillance année 2",
    COMPLEMENTARY_AUDIT_REQUIRED: "Audit complémentaire requis",
    RENEWAL_REQUIRED: "Renouvellement requis",
    LABEL_EXPIRED: "Label expiré"
  })[value] || value || "-";
}
function labelValidity(mission) {
  if (!mission?.label_valid_from && !mission?.label_valid_until) return "Non renseignée";
  return `${formatDateOnly(mission.label_valid_from) || "-"} → ${formatDateOnly(mission.label_valid_until) || "-"}`;
}
function surveillanceLabel(mission) {
  if (mission?.audit_type === "SURVEILLANCE") return `Année ${mission.surveillance_year || "?"} sur 2`;
  if (mission?.audit_type === "INITIAL") return "À planifier sur 2 ans après l'initial";
  if (mission?.audit_type === "RENEWAL") return "Nouveau cycle de 3 ans";
  if (mission?.audit_type === "COMPLEMENTARY") return "Ciblée sur impact label";
  return "-";
}
function d2fSuiteLabel(scope = {}) {
  const clientId = scope.d2f_business_suite_client_id || "";
  const caseUrl = scope.d2f_business_suite_case_url || "";
  if (!clientId && !caseUrl) return "Non raccordé";
  const status = scope.d2f_business_suite_sync_status === "SYNCED_API" ? "Import historique — synchronisation à vérifier" : "Lien enregistré — retour vers Gestion non confirmé";
  const syncedAt = scope.d2f_business_suite_synced_at ? `le ${formatDate(scope.d2f_business_suite_synced_at)}` : "";
  return [status, syncedAt, clientId, caseUrl].filter(Boolean).join(" · ");
}
function documentTypeLabel(value) {
  return ({
    QUALITY: "Qualité / ISO",
    TECHNICAL: "Technique / architecture",
    SECURITY: "Sécurité / IAM / journalisation",
    DGFiP_APPLICATION: "Dossier de candidature DGFiP",
    DGFiP_APPLICATION_ACCEPTED: "Dossier de candidature accepté DGFiP",
    D2F_REFERENCE: "Référentiel / note D2F Compliant",
    REGULATORY_REFERENCE: "Nouveau référentiel applicable",
    REGULATORY_UPDATE: "Demande récente DGFiP/AIFE",
    DGFIP_MEETING_NOTE: "Compte rendu réunion DGFiP/AIFE",
    D2F_BUSINESS_SUITE_EXPORT: "Export D2F Business Suite",
    EVIDENCE_EXPORT: "Export de logs / preuve",
    OTHER: "Autre"
  })[value] || value || "-";
}
function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
function formatDateOnly(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short" }).format(new Date(value));
}

window.addEventListener("error", (e) => setStatus(e.error?.message || e.message, "error"));
init().catch((e) => setStatus(e.message, "error"));
