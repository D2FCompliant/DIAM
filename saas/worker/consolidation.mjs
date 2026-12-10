export const CONSOLIDATION = "CONTROL_CONSOLIDATION";
export const PROPOSED = "CONTROL_CONSOLIDATION_PROPOSED";
export const APPROVED = "CONTROL_CONSOLIDATION_APPROVED";

export const coverageCategories = [
  "Documentation examinée", "Déclaration de l’audité", "Traces réelles de production examinées",
  "Démonstration supervisée", "Test exécuté par l’auditeur"
];

export function readConsolidation(body, control) {
  const names = ["observation","contradictions","new_findings","recommendation","expected_evidence","closure_criteria","req"];
  const fields = Object.fromEntries(names.map(name=>[name,typeof body[name] === "string" ? body[name].trim() : ""]));
  if (!fields.observation || Object.values(fields).some(value=>value.length > 24000)) {
    throw Object.assign(new Error("L’analyse consolidée est obligatoire. Limite de 24 000 caractères par champ."),{status:400});
  }
  const evidence = body.evidence || {};
  if (typeof evidence !== "object" || Array.isArray(evidence) || Object.entries(evidence).some(([id,category])=>
    !control.preuves.some(item=>item.id === id && /^[a-f0-9]{64}$/i.test(item.sha256 || "")) || !coverageCategories.includes(category))) {
    throw Object.assign(new Error("Qualifie uniquement les preuves rattachées et vérifiées de ce contrôle."),{status:400});
  }
  const req_references = [...new Set(fields.req.split(/[,;\n]+/).map(value=>value.trim()).filter(Boolean))];
  if (req_references.some(value=>!/^REQ[\s_.-]+[\w.-]+$/i.test(value))) {
    throw Object.assign(new Error("Utilise les identifiants REQ originaux, séparés par des virgules."),{status:400});
  }
  const {req,...analysis} = fields;
  return {...analysis, evidence, req_references};
}

export function consolidationState(events) {
  return {
    approval: events.find(event=>event.event_type === APPROVED),
    proposal: events.find(event=>event.event_type === PROPOSED)
  };
}

export function approvedAnalysis(control, events) {
  const {approval} = consolidationState(events);
  if (!approval) return control;
  const analysis = approval.details.analysis;
  const coverage = control.preuves.map(proof=>`${proof.number} — ${analysis.evidence[proof.id] || "Nature à qualifier"}`).join("\n");
  return {...control, req_references:analysis.req_references, consolidated_analysis:{...analysis,coverage}};
}
