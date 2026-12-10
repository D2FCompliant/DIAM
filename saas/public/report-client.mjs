import {reportVersionRows} from "./report-version.mjs";
import {clientIdentityRows} from "./report-identity.mjs";
import {reportEvidenceIndex} from "./report-evidence.mjs";
import {COVERAGE_REFERENCE,coverageRows,coverageSummary} from "./audit-coverage.mjs";
import { periodLabel } from "./audit-period.mjs";
import { consolidatedActions, distinct } from "./report-actions.mjs";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const p = value => `<p>${esc(value)}</p>`;
const labels = {
  COMPLIANT:"Conforme", PARTIALLY_COMPLIANT:"Partiellement conforme", NON_COMPLIANT:"Non conforme",
  NOT_APPLICABLE:"Non applicable", PASS:"Démontré", FAIL:"Échec", NOT_STARTED:"Conclusion à documenter",
  OPEN:"Ouvert", CLOSED:"Clôturé", CRITICAL:"Critique", MAJOR:"Majeur", MINOR:"Mineur", YES:"Oui", NO:"Non", UNKNOWN:"À confirmer",
};
const label = value => labels[value] || value || "Non renseigné";
const join = values => distinct(values).join("\n");
export function proofNames(proofs) {
  const files = new Map();
  for (const {number,original_name} of proofs) {
    const basename = original_name?.split("!/").at(-1).split("/").at(-1) || original_name;
    files.set(basename,[...(files.get(basename) || []),number]);
  }
  return [...files.entries()].map(([name,numbers])=>`${numbers.join(", ")} — ${name}`).join("\n");
}
const table = (headers, rows) => `<table><thead><tr>${headers.map(v=>`<th>${esc(v)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v || "—")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

function matrixProgress(test, validation) {
  if (validation) return `Revue validée · ${label(validation.result)}`;
  if (test.effective && test.effective !== "NOT_STARTED") return `Résultat documenté · ${label(test.effective)}`;
  if (test.result && test.result !== "NOT_STARTED") return "Résultat déclaré · preuve ou revue à compléter";
  if (test.observed?.trim()) return "Observation consignée · résultat opérationnel à établir";
  return test.initial_state ? "Scénario préparé" : "Vérification à documenter";
}

export function technicalMatrices(out) {
  const render = (matrix, kind) => {
    if (!matrix) return "";
    const versions = (out.matrix_versions || []).filter(v=>v.kind === kind);
    const tests = matrix.assessment?.tests || [];
    const validations = matrix.validations || [];
    const availableFields = distinct(tests.flatMap(test=>Object.keys(test)));
    return `<h3>${kind === "lifecycle" ? "Cycles de vie" : "Cybersécurité"}</h3>${p(`Version active : ${matrix.evidence?.number || "Non enregistrée"}`)}
      ${table(["Version","Fichier original","Date","SHA-256"],versions.map(v=>[v.number,v.original_name,v.uploaded_at,v.sha256]))}
      ${validations.length ? table(["Cas","Auditeur","Date","Résultat validé"],validations.map(v=>[v.test_id,v.actor,v.created_at,label(v.result)])) : p("Aucune validation enregistrée pour la version active.")}
      ${matrix.assessment?.statuses?.length ? table(["Code","Statut","Prise en charge","Justification"],matrix.assessment.statuses.map(v=>[v.code,v.label,v.implemented,v.justification])) : ""}
      ${tests.map(test=>`<article class="technicalControl"><h4>${esc(test.id)} — ${esc(test.title)}</h4>${table(["Champ","Valeur"],availableFields.filter(field=>test[field] != null && test[field] !== "" && !["id","title"].includes(field)).map(field=>[field,Array.isArray(test[field]) ? test[field].join("\n") : test[field]]))}</article>`).join("")}`;
  };
  return render(out.lifecycle,"lifecycle")+render(out.cyber,"cyber");
}

export function clientReportHtml(out) {
  const {mission={}, client={}, preparation={}, report={}, chain=[], interim={}} = out;
  const letter = preparation.letter || {};
  const actions = consolidatedActions(out);
  const criteriaEditions = out.official_reference_editions?.editions || [];
  const evidence = reportEvidenceIndex(out.evidences);
  const refs = ids => (ids || []).map(evidence).filter(Boolean);
  const proofRefs = ids=>proofNames(refs(ids));

  const chapters = [
    ["scope","Identification, périmètre et référentiels",table(["Élément","Informations"],[
      ["Mission",mission.number],["Entité auditée",client.name],...reportVersionRows(out),...(mission.registration_notice ? [["Notification d’immatriculation",mission.registration_notice]] : []),...clientIdentityRows(out),["Périmètre",letter.scope || client.scope?.declared_scope],
      ["Période prévisionnelle de la mission",periodLabel(mission.audit_period)],["Date de rédaction",(report.generated_at || out.generated_at || "").slice(0,10)],
      ["Période effectivement auditée",periodLabel(interim?.audited_period)],
      ["Référentiels",join([mission.referential_version,...criteriaEditions.map(entry=>[entry.reference,entry.edition].filter(Boolean).join(" — "))])],
      ["Responsable de l’audit",letter.lead_auditor]
    ])],
    ["summary","Synthèse exécutive et priorités",p(out.result?.opinion) + p(out.result?.reason) + (coverageSummary(interim) ? p(coverageSummary(interim)) : "") +
      table(["Action","Priorité","Contrôles"],actions.filter(row=> /^P0/.test(row.priority)).map(row=>[row.id,row.priority,row.reference]))],
    ["controls","Résultats des exigences",chain.map(row=>{
      const review = row.consolidated_analysis || {};
      const details = [
        ["Source",row.source],["Correspondances REQ",distinct(row.req_references || []).join(" · ")],["Réponse de l’audité",row.reponse_client],
        ["Constat consolidé",review.observation || join([row.synthese_constat,row.analyse_auditeur])],
        ["Limite probatoire",row.report_limitation],
        ["Contradictions recensées",review.contradictions],["Écarts nouveaux",review.new_findings],
        ["Décision de l’auditeur",label(row.reponse_statut)],["Criticité intrinsèque",label(row.qualification_base)],
        ["Qualification de l’écart",label(row.qualification_ecart ?? (row.constat ? row.qualification_retenue : ""))],
        ["Constat et état de traitement",join([row.constat,row.statut_constat && label(row.statut_constat)])],
        ["Couverture probatoire",review.coverage || (row.evidence_ids?.length?"Pièces rattachées · niveau à qualifier":"Aucune pièce rattachée")],
        ["Actions associées",actions.filter(action=>action.reference?.split("\n").includes(row.reference)).map(action=>action.id).join(" · ")],
        ["Preuves complémentaires attendues",review.expected_evidence || row.preuves_attendues],
        ["Conditions de clôture",review.closure_criteria],["Décision de clôture",row.commentaire_cloture === "Traitement saisi par l'auditeur" ? "" : row.commentaire_cloture],
        ["Preuves référencées",row.preuves?.length ? proofNames(row.preuves) : row.preuves_associees || proofRefs(row.evidence_ids)]
      ];
      return `<article class="clientControl"><h3>${esc(row.reference)} — ${esc(row.question)}</h3><dl>${details.filter(([,value])=>value).map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl></article>`;
    }).join("")],
  ];
  if (interim?.coverage) chapters.splice(2,0,["sampling","Méthodologie et représentativité",
    p(COVERAGE_REFERENCE)+p(coverageSummary(interim))+table(["Élément","Information"],coverageRows(interim))]);
  for (const [key,title,matrix] of [["lifecycle","Cycles de vie",out.lifecycle],["cyber","Cybersécurité",out.cyber]]) {
    const tests = matrix?.assessment?.tests || [];
    const validated = new Map((matrix?.validations || []).map(review=>[review.test_id,review]));
    const progress = test=>matrixProgress(test,validated.get(test.id));
    const observed = tests.filter(test=>test.observed || (test.effective && test.effective !== "NOT_STARTED"));
    if (!matrix) continue;
    const statuses = matrix.assessment?.statuses || [];
    const statusTable = statuses.length ? table(["Code et statut","Prise en charge déclarée","Avancement"],statuses.map(status=>{
      const test = tests.find(row=>row.id===`CDV-${status.code}`);
      return [`${status.code} — ${status.label}`,label(status.implemented),progress(test || {})];
    })) : "";
    const pendingGroups = new Map();
    for (const test of tests.filter(row=>!observed.includes(row))) {
      const key = join([test.follow_up || test.expected,test.countertest]);
      pendingGroups.set(key,[...(pendingGroups.get(key) || []),`${test.id} — ${test.title}`]);
    }
    chapters.push([key,title,statusTable + p(`${tests.length} vérifications au dossier technique. ${observed.length} avec une observation ou un résultat enregistré.`) +
      table(["Vérification","Avancement et observation","Preuves et critères attendus"],
        observed.map(test=>[`${test.id} — ${test.title}`,join([progress(test),test.observed,test.exclusion,proofRefs(test.evidence_ids)]),join([test.recommendation || test.follow_up || test.expected,test.countertest])])) +
      table(["Vérifications restantes","Preuves et critères attendus"],
        [...pendingGroups].map(([criterion,ids])=>[ids.join("\n"),criterion]))]);
  }
  const byReference = new Map(chain.map(row=>[row.reference,row]));
  const scenarios = [...(out.cyber?.assessment?.tests || []),...(out.lifecycle?.assessment?.tests || [])];
  const operation = row=> {
    const control = byReference.get(row.reference);
    if (control && row.action === (control.consolidated_analysis?.recommendation || control.recommandation))
      return `Recommandation détaillée au contrôle ${row.reference}.`;
    const scenario = scenarios.find(test=>test.id === row.id && row.action === (test.recommendation || test.follow_up));
    return scenario ? `Action détaillée à la vérification ${scenario.id}.` : row.action;
  };
  chapters.push(["actions","Plan d’actions consolidé",table(["Action","Priorité","Contrôles","Action attendue"],actions.map(row=>[row.id,row.priority,row.reference,operation(row)]))],
    ["validation","Conclusion et validation de l’auditeur",p(preparation.approval?.conclusion || "Rapport intermédiaire soumis à validation de l’auditeur.")+(coverageSummary(interim) ? p(coverageSummary(interim)) : "")]);
  return `<article class="d2fReport clientInterim"><header class="clientCover"><div class="reportBrand">D2F Compliant</div>
    <h1>Rapport intermédiaire d’audit de conformité réglementaire</h1>${p(client.name)}${p(mission.number)}${p(report.report_number)}<p class="reportNotice">Projet soumis à validation de l’auditeur</p></header>
    <nav class="reportContents"><h2>Sommaire</h2><ol>${chapters.map(([id,title])=>`<li><a href="#client-${id}">${esc(title)}</a></li>`).join("")}</ol></nav>
    ${chapters.map(([id,title,body], i)=>`<section id="client-${id}"><h2>${i+1}. ${esc(title)}</h2>${body}</section>`).join("")}
    <footer>D2F Compliant · ${esc(report.report_number)}</footer></article>`;
}
