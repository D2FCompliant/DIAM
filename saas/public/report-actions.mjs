import {actionAcceptance,actionPriority} from "./report-action-criteria.mjs";
import {coverageAction} from "./audit-coverage.mjs";
const clean = value => String(value ?? "").trim();
export const distinct = values => [...new Set(values.map(clean).filter(Boolean))];

export function consolidatedActions(out) {
  const controls = out.chain || [];
  const rows = new Map();
  const add = ({action, id, reference, control = {}, ...fields}) => {
    if (!clean(action)) return;
    const responsible = fields.responsible || "Éditeur";
    const key = responsible + "\n" + clean(action).normalize("NFC").replace(/\s+/g, " ");
    const contributions = {
      id, reference, source: control.source, req: control.req_references,
      finding: control.constat, description: control.consolidated_analysis?.observation || control.synthese_constat,
      qualification: control.qualification_ecart, action,
      evidence: control.consolidated_analysis?.expected_evidence || control.preuves_attendues,
      criteria: control.consolidated_analysis?.closure_criteria,
      responsible, status: control.statut_constat || "À examiner",
      reply: control.reponse_client, closure: control.commentaire_cloture, ...Object.fromEntries(Object.entries(fields).filter(([,value])=>clean(value)))
    };
    const entry = rows.get(key) || {};
    for (const [field, value] of Object.entries(contributions)) {
      entry[field] = distinct([...(entry[field] || []), ...[value].flat()]);
    }
    rows.set(key, entry);
  };
  const coverage = coverageAction(out.interim);
  if (coverage) add(coverage);
  for (const [index, row] of (out.interim?.action_plan || []).entries()) {
    const control = controls.find(item => item.reference === row.reference);
    add({...row, control, id: `PLAN-${index + 1}`});
  }
  for (const control of controls) {
    const context = {reference: control.reference, control};
    for (const registered of control.registered_actions || []) {
      add({...context, ...registered, id: registered.number, deadline: registered.due_date,
        countertest: registered.verification_comment});
    }
    if (!control.registered_actions?.length && !["CLOSED", "RESOLVED"].includes(control.statut_constat)) {
      add({...context, id: control.constat ? `${control.constat}/1` : `${control.reference}/1`,
        action: control.consolidated_analysis?.recommendation || control.recommandation,
        status: control.statut_constat});
    }
  }
  for (const [kind, matrix] of [["cyber",out.cyber],["lifecycle",out.lifecycle]]) {
    for (const test of matrix?.assessment?.tests || []) {
      if (["COMPLIANT","PASS","NOT_APPLICABLE"].includes(test.effective)) continue;
      if (!test.recommendation && !test.follow_up) continue;
      const explicit = [...String(test.references || "").matchAll(/DGFiP-(?:[A-Z]+[0-9]*|[0-9]+)(?:\.[0-9]+)?/g)].map(match=>match[0]);
      const references = kind === "cyber" ? distinct([...explicit,test.control]) : ["DGFiP-3.9"];
      const control = controls.find(item=>item.reference === (test.control || references[0]));
      add({id:test.id,reference:[...references,test.id],control,action:test.recommendation || test.follow_up,
        source:test.source || control?.source,description:test.observed,criteria:actionAcceptance(test,kind),priority:actionPriority(test,control,kind),
        evidence:test.expected,owner:/à désigner|rôle proposé/i.test(test.owner || "") ? "" : test.owner,
        deadline:/^\d{4}-\d{2}-\d{2}$/.test(test.due_date || "") ? test.due_date : ""});
    }
  }
  return [...rows.values()].map(row => ({
    ...Object.fromEntries(Object.entries(row).map(([field, values])=>[field, values.join("\n")])),
    priority: (row.priority || []).sort().join("\n") || "À arbitrer",
    priority_review: row.priority?.length ? "À confirmer par l’auditeur" : "Priorité à décider"
  })).sort((a,b)=>(a.priority || "Z").localeCompare(b.priority || "Z"));
}
