import {CLIENT_EDITIONS} from "../public/report-client-edition.mjs";
import {sha256} from "./lifecycle-store.mjs";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const signatureControls = ["DGFiP-RAPPORT", "SC-RAPPORT"];
const documentKinds = ["SIGNED_PDF", "SIGNATURE_VALIDATION", "CLIENT_PDF"];
const encoder = new TextEncoder();

export async function selectEditionReport(db, tenantId, missionId, reportId) {
  if (!uuid.test(reportId || "")) return null;
  const [report] = await db.select("diam_reports",
    `?tenant_id=eq.${tenantId}&mission_id=eq.${missionId}&id=eq.${reportId}&limit=1`);
  return report || null;
}

export function reportMissionMetadata(mission) {
  if (!mission) return mission;
  const {client_access_token: omitted, ...metadata} = mission;
  return metadata;
}

export function editionLanguage(report) {
  return report?.payload?.mission?.client_language || report?.payload?.client?.scope?.client_language || "fr";
}

export async function reportDocuments(db, tenantId, missionId, reportId) {
  const events = await db.select("diam_audit_events",
    `?tenant_id=eq.${tenantId}&mission_id=eq.${missionId}&object_type=eq.REPORT&object_id=eq.${reportId}&event_type=eq.REPORT_DOCUMENT_ATTACHED&order=created_at.desc,id.desc`);
  return events.map(event => ({...event.details, attached_at:event.created_at}));
}

export async function validateReportDocument({db, tenantId, missionId, reportId, questionId, kind, report}) {
  if (!report || !uuid.test(reportId) || !documentKinds.includes(kind)) return false;
  const [question] = await db.select("diam_questions",
    `?tenant_id=eq.${tenantId}&mission_id=eq.${missionId}&id=eq.${questionId}&select=reference&limit=1`);
  if (question?.reference === "DGFiP-RAPPORT" && kind !== "CLIENT_PDF" &&
      report.payload?.interim?.coverage && report.payload.interim.coverage.ready !== true) {
    throw Object.assign(new Error("Validation finale bloquée : période réglementaire ou représentativité des preuves non démontrée."),{status:409});
  }
  if (signatureControls.includes(question?.reference) && kind !== "CLIENT_PDF" && report.payload?.report_integrity?.issues?.length) {
    throw Object.assign(new Error("Validation finale bloquée : rattachements probatoires à vérifier."),{status:409});
  }
  return signatureControls.includes(question?.reference) &&
    (kind !== "CLIENT_PDF" || (question.reference === "DGFiP-RAPPORT" && (CLIENT_EDITIONS[editionLanguage(report)] ||
      editionLanguage(report) === "fr" && Boolean(report.payload?.report_contract?.client_interim))));
}

export async function recordReportDocument({db, tenantId, missionId, reportId, kind, who, evidence}) {
  const key = await sha256(encoder.encode(JSON.stringify([reportId, evidence.id, kind])));
  const id = `${key.slice(0,8)}-${key.slice(8,12)}-8${key.slice(13,16)}-8${key.slice(17,20)}-${key.slice(20,32)}`;
  const details = {
    kind, id:evidence.id, number:evidence.number, original_name:evidence.original_name, sha256:evidence.sha256
  };
  await db.insertIfAbsent("diam_audit_events", {
    id, tenant_id:tenantId, mission_id:missionId, actor:who, event_type:"REPORT_DOCUMENT_ATTACHED",
    object_type:"REPORT", object_id:reportId, details
  }, "id");
  return details;
}
