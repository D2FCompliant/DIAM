import {actionAcceptance} from "./report-action-criteria.mjs";
import {coverageAction, coverageSummary} from "./audit-coverage.mjs";
import {reportEvidenceIndex} from "./report-evidence.mjs";

const clean = value => String(value ?? "").trim();
const normalized = value => clean(value).normalize("NFC").replace(/\s+/g, " ");
export const priorityRank = value => /^P[012]\b/.test(value || "") ? Number(value[1]) : 3;
export const distinct = values => [...new Set(values.map(clean).filter(Boolean))];
const combine = values => distinct(values.flat()).join("\n");
const finished = new Set(["COMPLIANT","PASS","NOT_APPLICABLE"]);

function matchesLegacyGroup(reference, value) {
  if (reference.endsWith(".x")) return value.startsWith(reference.slice(0,-1));
  const range = reference.match(/^([A-Z]+)-(\d+)\s+à\s+\1-(\d+)$/);
  const item = value.match(/^([A-Z]+)-(\d+)$/);
  return Boolean(range && item && range[1] === item[1] && +item[2] >= +range[2] && +item[2] <= +range[3]);
}


export function consolidatedActions(out) {
  if (Array.isArray(out.action_register)) return out.action_register;
  const controls = out.chain || [];
  const byReference = new Map(controls.map(row => [row.reference,row]));
  const resolve = reportEvidenceIndex(out.evidences);
  const rows = [];
  const evidenceFor = (control, ids) => [...new Map(
    [...(control?.preuves || []), ...ids.map(resolve).filter(Boolean)].map(proof => [proof.id,proof])
  ).values()];
  const add = (id, control = {}, fields = {}) => {
    const review = control.consolidated_analysis || {};
    const action = fields.action || review.recommendation || control.recommandation || undefined;
    if (!clean(action) && !control.constat) return;
    const questionIds = distinct([control.question_id]);
    const controlLinks = questionIds.map(id=>({id,label:control.reference}));
    const reviews = (out.finding_reviews || []).filter(event => control.constat_id && event.object_id === control.constat_id);
    const replies = (out.client_replies || []).filter(reply => control.constat_id && reply.finding_id === control.constat_id);
    const proofs = evidenceFor(control, [...(fields.evidenceIds || []),...replies.map(reply=>reply.evidence_id),
      ...reviews.flatMap(review=>(review.details?.evidence || []).map(proof=>proof.id))]);
    const history = (out.audit_history || []).filter(event => event.object_id && [control.constat_id,control.question_id].includes(event.object_id));
    rows.push({
      id, title: control.question || fields.title || action, reference:control.reference, req:combine([control.req_references || []]),
      finding:control.constat, questionIds, controlLinks, source:control.source, requirement:control.attendu_dgfip,
      description:review.observation || control.synthese_constat, qualification:control.qualification_ecart,
      action, evidence:review.expected_evidence || control.preuves_attendues, criteria:review.closure_criteria,
      status:control.statut_constat, reply:combine([control.reponse_client,...replies.map(reply => reply.french_translation || reply.message)]),
      closure:control.commentaire_cloture === "Traitement saisi par l'auditeur" ? "" : control.commentaire_cloture,
      countertest:combine(reviews.map(event => combine([event.details?.outcome,event.details?.observation || event.details?.summary]))),
      updated_at:[control.finding_updated_at,...history.map(event=>event.created_at),...reviews.map(event=>event.created_at)]
        .filter(Boolean).sort().at(-1),
      responsible:control.reference === "DGFiP-RAPPORT" ? "À répartir entre l’audité et D2F" : "Audité",
      ...fields, proofs, history:[...history,...reviews].filter((event,index,events)=>events.findIndex(item=>item.id===event.id)===index)
    });
  };

  const coverage = coverageAction(out.interim);
  if (coverage) add(coverage.id, undefined, {...coverage, title:"Période auditée et représentativité des preuves",
    source:coverage.reference, description:coverageSummary(out.interim),responsible:"D2F",updated_at:out.generated_at});

  for (const control of controls) {
    const registered = control.registered_actions || [];
    for (const action of registered) {
      add(action.number,control,{action:action.action, priority:action.priority, owner:action.owner || undefined,
        deadline:action.due_date, status:action.status, countertest:action.verification_comment, updated_at:action.updated_at || control.finding_updated_at});
    }
    if (!registered.length && control.constat) add(`${control.constat}/1`, control);
  }

  for (const [kind,matrix] of [["cyber",out.cyber],["lifecycle",out.lifecycle]]) {
    for (const test of matrix?.assessment?.tests || []) {
      if (finished.has(test.effective) || (!test.recommendation && !test.follow_up && !(test.id === "REJ-6" && test.observed))) continue;
      const explicit = String(test.references || "").match(/DGFiP-(?:[A-Z]+[0-9]*|[0-9]+)(?:\.[0-9]+)?/g) || [];
      const references = kind === "cyber" ? distinct([test.control,...explicit]) : ["DGFiP-3.9"];
      // The invoice-uniqueness rejection scenario tests the duplicate checks of DGFiP-3.5.
      if (kind === "lifecycle" && test.id === "REJ-6") references.unshift("DGFiP-3.5");
      const control = byReference.get(references[0]);
      const existing = test.id === "REJ-6" && rows.find(row => row.reference === "DGFiP-3.5");
      if (existing) {
        existing.title = "Contrôles d’unicité de la facture";
        const lifecycleControl = byReference.get("DGFiP-3.9");
        if (lifecycleControl?.question_id) existing.controlLinks.push({id:lifecycleControl.question_id,label:lifecycleControl.reference});
        if (test.priority) existing.priority ||= test.priority;
        existing.reference = combine([existing.reference,"DGFiP-3.9",test.id]);
        existing.description = combine([existing.description,test.observed]);
        existing.criteria = combine([existing.criteria,actionAcceptance(test,kind)]);
        existing.countertest = combine([existing.countertest,test.countertest_result]);
        existing.follow_up = test.recommendation || test.follow_up;
        existing.proofs = evidenceFor({preuves:existing.proofs},test.evidence_ids || []);
        existing.updated_at = [existing.updated_at,matrix.evidence?.uploaded_at].filter(Boolean).sort().at(-1);
        continue;
      }
      add(test.id,control,{reference:combine([...references,test.id]), title:test.title,
        action:test.recommendation || test.follow_up, source:test.source || control?.source,
        description:test.observed, criteria:actionAcceptance(test,kind), priority:test.priority,
        status:test.effective, evidence:test.expected, evidenceIds:test.evidence_ids,
        owner:/à désigner|rôle proposé/i.test(test.owner || "") ? undefined : test.owner || undefined,
        deadline:/^\d{4}-\d{2}-\d{2}$/.test(test.due_date || "") ? test.due_date : undefined,
        updated_at:matrix.evidence?.uploaded_at});
    }
  }

  for (const [index, legacy] of (out.interim?.action_plan || []).entries()) {
    const legacyId = `PLAN-${index + 1}`;
    const group = rows.filter(row=>row.reference?.split("\n").some(value=>matchesLegacyGroup(legacy.reference,value)));
    const activelyTracked = (out.action_events || []).some(event=>event.details?.action_id===legacyId);
    if (group.length && !activelyTracked) {
      for (const row of group) {
        if (!row.priority) {
          row.priority = `${legacy.priority} (groupe)`;
          row.priority_origin = legacy.reference;
        }
        row.previous_wording = combine([row.previous_wording,`${legacy.reference} — ${legacy.action}`]);
      }
      continue;
    }
    const candidates = rows.filter(row => row.reference?.split("\n").includes(legacy.reference));
    const origin = candidates.filter(row=>row.finding && row.title === byReference.get(legacy.reference)?.question);
    const match = candidates.find(row => normalized(row.action) === normalized(legacy.action)) ||
      (origin.length === 1 ? origin[0] : candidates.length === 1 && candidates[0].finding ? candidates[0] : null);
    if (match) {
      match.priority ||= legacy.priority;
      if (normalized(match.action) !== normalized(legacy.action)) match.previous_wording = combine([match.previous_wording,legacy.action]);
    } else add(legacyId,byReference.get(legacy.reference),{...legacy,title:legacy.reference,updated_at:out.generated_at});
  }

  // Explicitly registered actions retain their identities even if their wording happens to match.
  const deduplicated = new Map();
  for (const row of rows) {
    const generated = row.id === `${row.finding}/1`;
    const key = generated && row.action ? `${row.responsible}: ${normalized(row.action)}` : row.id;
    const prior = deduplicated.get(key);
    if (!prior) { deduplicated.set(key,row); continue; }
    for (const field of ["reference","req","finding","source","requirement","description","evidence","criteria","reply","closure","countertest","previous_wording"]) {
      prior[field] = combine([prior[field],row[field]]);
    }
    prior.priority ||= row.priority;
    prior.questionIds = distinct([...prior.questionIds,...row.questionIds]);
    prior.controlLinks.push(...row.controlLinks);
    prior.proofs = evidenceFor({preuves:[...prior.proofs,...row.proofs]},[]);
    prior.history.push(...row.history);
    prior.updated_at = [prior.updated_at,row.updated_at].filter(Boolean).sort().at(-1);
  }

  return [...deduplicated.values()].map(row => {
    const revisions = (out.action_events || []).filter(event => event.details?.action_id === row.id);
    const latest = revisions.at(-1);
    const confirmedPriority = revisions.findLast(event=>Object.hasOwn(event.details,"priority"));
    const priority = confirmedPriority?.details.priority ?? row.priority;
    return {
      ...row, ...(latest?.details.fields || {}), priority:priority || "À arbitrer",
      priority_review: confirmedPriority?.details.priority ? "Priorité validée par l’auditeur"
        : priority ? row.priority_origin ? `Priorité du groupe ${row.priority_origin} · à confirmer` : "À confirmer par l’auditeur" : "Priorité à décider",
      received: row.proofs.map(proof=>[proof.number,proof.original_name].filter(Boolean).join(" · ")).join("\n"),
      coverage: row.id === "COUVERTURE-01" ? "Représentativité non démontrée"
        : row.proofs.length ? `${row.proofs.length} pièce(s) rattachée(s) · suffisance à qualifier` : "Aucune pièce rattachée",
      updated_at: latest?.created_at || row.updated_at,
      revision: latest?.id || "",
      history:[...row.history,...revisions].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))
    };
  }).sort((a,b)=>priorityRank(a.priority)-priorityRank(b.priority) || a.id.localeCompare(b.id));
}
