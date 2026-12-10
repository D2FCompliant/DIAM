import {readAuditCoverage} from "./audit-coverage.mjs";
import {auditPeriod} from "./audit-period.mjs";

export function readInterimDetails({actionPlan = "", auditedFrom = "", auditedUntil = "", registrationNumber = "", coverage} = {}) {
  if (typeof actionPlan !== "string" || actionPlan.length > 32000) throw invalidPlan();
  const rows = actionPlan.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const [priority, reference, action, ...extra] = line.split("|").map(value => value.trim());
    if (!/^P[012]$/.test(priority) || !reference || reference.length > 80 || !action || action.length > 1400 || extra.length) {
      throw invalidPlan();
    }
    return {priority, reference, action};
  });
  if (typeof registrationNumber !== "string" || registrationNumber.length > 80) {
    throw Object.assign(new Error("Numéro d’immatriculation invalide."), {status:400});
  }
  const auditedPeriod = auditPeriod(auditedFrom, auditedUntil);
  return {
    action_plan: rows.sort((a,b)=>a.priority.localeCompare(b.priority)),
    audited_period: auditedPeriod,
    registration_number: registrationNumber.trim(),
    coverage: readAuditCoverage(coverage, auditedPeriod)
  };
}

function invalidPlan() {
  return Object.assign(new Error("Plan d’actions invalide. Utilise une ligne par action au format P0 | Référence | Action attendue."), {status:400});
}
