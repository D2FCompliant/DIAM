export const AUDIT_GLOSSARY_VERSION = "2026.12.10-3";

export const CLIENT_EDITIONS = {
  en: {language: "English", review: "Client edition — translation pending review. French source report:"},
  es: {language: "Español", review: "Edición para el cliente — traducción pendiente de revisión. Informe original en francés:"},
  de: {language: "Deutsch", review: "Kundenausgabe — Übersetzung zur Prüfung. Französischer Originalbericht:"},
  it: {language: "Italiano", review: "Edizione per il cliente — traduzione da revisionare. Rapporto originale in francese:"}
};

export function translationSegments(text) {
  if (text.length <= 7000) return [text];
  return text.match(/.{1,6800}(?:\s+|$)|.{1,7000}/gsu);
}

const englishTerms = [
  [/plateformes agréées/gi, "approved platforms"], [/plateforme agréée/gi, "approved platform"],
  [/facturation électronique/gi, "e-invoicing"], [/cycles de vie des factures/gi, "invoice lifecycles"],
  [/cycle de vie de la facture/gi, "invoice lifecycle"], [/preuve[s]? d[’']audit/gi, "audit evidence"],
  [/constats d[’']audit/gi, "audit findings"], [/constat d[’']audit/gi, "audit finding"],
  [/signature électronique avancée/gi, "advanced electronic signature"]
];

const englishLabels = new Map([
  ["Rapport intermédiaire d’audit de conformité réglementaire", "Interim Regulatory Compliance Audit Report"],
  ["Référence de version", "Version reference"],
  ["Immatriculation PA", "Approved platform registration number"],
  ["Date d’émission", "Issue date"],
  ["Version précédemment enregistrée", "Previously saved version"],
  ["Statut de cet export", "Status of this export"],
  ["Version de travail à valider", "Working copy for auditor approval"],
  ["Dernière version enregistrée", "Latest saved version"],
  ["Dans DIAM, ouvrir la mission puis Éditer le rapport → Versions enregistrées.", "In DIAM, open the audit mission, then Edit report → Saved versions."],
  ["Sommaire", "Contents"],
  ["Période couverte par les preuves", "Evidence coverage period"],
  ["Méthodologie et représentativité", "Methodology and representativeness"],
  ["Cycles de vie", "Invoice lifecycles"],
  ["Couverture temporelle et représentativité des preuves non démontrées.", "The evidence period and the representativeness of the evidence have yet to be established."],
  ["Contrôle d’unicité de la facture", "Invoice uniqueness check"],
  ["Précontrôles", "Preliminary checks"],
  ["Format sans indication de fuseau horaire", "Format without time-zone information"],
  ["Origine et statut de la recette", "Source and validation status"],
  ["Correspondances REQ", "Auditee requirement references"],
  ["Cartographie probatoire", "Audit evidence mapping"],
  ["Factures et avoirs", "Invoices and credit notes"],
  ["Critique", "Critical"],
  ["P1 proposé", "Proposed P1"],
  ["P2 proposé", "Proposed P2"],
  ["P0 proposé", "Proposed P0"],
  ["À arbitrer", "Pending auditor decision"],
  ["Priorité à décider", "Priority to be assigned"],
  ["Identification, périmètre et référentiels", "Identification, scope and audit criteria"],
  ["Synthèse exécutive et priorités", "Executive summary and priorities"],
  ["Résultats des exigences", "Results by requirement"],
  ["Conclusion et validation de l’auditeur", "Conclusion and auditor approval"],
  ["Constat consolidé", "Consolidated audit finding"],
  ["Contradictions recensées", "Conflicting evidence or statements"],
  ["Écarts nouveaux", "New findings"],
  ["Décision de l’auditeur", "Auditor’s decision"],
  ["Criticité intrinsèque", "Inherent requirement criticality"],
  ["Qualification de l’écart", "Finding classification"],
  ["Couverture probatoire", "Evidence coverage"],
  ["Preuves complémentaires attendues", "Additional evidence required"],
  ["Conditions de clôture", "Closure criteria"],
  ["Traces réelles de production examinées", "Production traces examined"],
  ["Démonstration supervisée", "Witnessed demonstration"],
  ["Test exécuté par l’auditeur", "Test performed by the auditor"],
  ["Périmètre et référentiels", "Scope and audit criteria"],
  ["Périmètre", "Scope"],
  ["Période prévisionnelle de la mission", "Planned audit schedule"],
  ["Période effectivement auditée", "Period actually audited"],
  ["Référentiel officiel et exigences complémentaires", "Official audit criteria and additional requirements"],
  ["Méthode d’audit et chaîne probatoire", "Audit methodology and audit evidence chain"],
  ["Chaîne probatoire", "Audit evidence chain"],
  ["Audit des cycles de vie de la facture", "Invoice lifecycle audit"],
  ["Statuts obligatoires", "Mandatory statuses"],
  ["Statuts facultatifs", "Optional statuses"],
  ["Qualification de l’hébergement", "Cloud hosting qualification"],
  ["Journaux", "Logs"],
  ["Pièces et empreintes", "Evidence files and hashes"],
  ["Bordereau des pièces et empreintes", "Evidence register and cryptographic hashes"],
  ["Prise en charge", "Taken in charge"],
  ["Encaissée", "Payment received"],
  ["Encaissement et données de paiement", "Receipt of payment and payment data"],
  ["Isolation entre tenants", "Tenant isolation"],
  ["Isolation entre locataires", "Tenant isolation"],
  ["Traitements", "Processing operations"],
  ["Contradictoire", "Auditee response"],
  ["Constats significatifs et contradictoire", "Significant audit findings and auditee responses"],
  ["Constats, contradictoire et contre-audits", "Audit findings, auditee responses and follow-up audits"],
  ["Contre-audits", "Follow-up audits"],
  ["Réponses au contradictoire", "Auditee responses"],
  ["Plan d’actions consolidé", "Consolidated action plan"],
  ["Audit initial", "Initial audit"],
  ["Responsable de l’audit", "Audit team leader"],
  ["Auditeur par défaut", "Assigned auditor"],
  ["Contrôle d’intégrité du dossier de preuves", "Audit evidence file integrity check"],
  ["Rattachement principal des contrôles", "Supporting evidence by control"],
  ["Corrélation, idempotence et journalisation", "Correlation, idempotency and logging"],
  ["Vérifications à poursuivre", "Outstanding checks"],
  ["Pièces", "Evidence"],
  ["Éléments à solder", "Outstanding actions"],
  ["Observation / exclusion", "Observation / exclusion"],
  ["Périmètre de vérification", "Verification scope"],
]);

// These tokens are copied from the French source or the saved mission, never from a model result.
const literalReferences = /«[^»]*»|“[^”]*”|\b(?:Article|Art\.)\s+\d+[\w.-]*(?:[ \u00a0]+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies)(?:[ \u00a0]+[A-Z]\b)?)?(?:,\s*[IVX]+(?:,\s*\d+°)?)?|https?:\/\/[^\s<>"')]+|\b[\wÀ-ÿ][\wÀ-ÿ.-]*\.(?:pdf|json|csv|xlsx|xls|docx|xml|zip|txt|md|log|yaml|yml|eml|png|html|msg)\b|\b(?:RAP|MIS|CST|EVD|ACT)-\d{4}-[A-F\d]{8}\b|\b(?:DGFiP-[A-Z\d.-]+|XP\s+Z\s?12-01[234]|(?:ISO(?:\/IEC)?|EN)\s+\d{4,5}(?::\d{4})?|EX-\d+(?:\.\d+)+|(?:CYB|CDV|PAY|AXE|NEG|REJ|PAR)-\d+|REQ[\s_.-]+[\w.-]+|Factur-X|SecNumCloud|Chorus Pro|Peppol|Bleu|DGFiP|AS4|SFTP|CDAR|Azure Files|MySQL|ADEMICO)\b|\b[A-F\d]{64}\b/giu;
const exactRegExp = value=>value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const badEnglish = [
  [/\bprobation(?:ary)? (?:chain|channel)\b/gi,"audit evidence chain"],
  [/\bprobationary period\b/gi,"evidence coverage period"],
  [/\bcontrol of singleness\b/gi,"invoice uniqueness check"],
  [/\bpre-stresses\b/gi,"preliminary checks"],
  [/\bformat without a spindle\b/gi,"format without time-zone information"],
  [/\borigin and status of the recipe\b/gi,"source and validation status"],
  [/\bmandatory statutes\b/gi,"mandatory statuses"],
  [/\binvoices and assets\b/gi,"invoices and credit notes"],
  [/\bbequests\b/gi,"logs"],
  [/\bprobationary mapping\b/gi,"audit evidence mapping"],
  [/\bREQ de audited\b/gi,"auditee requirement references"],
  [/\boptional statutes\b/gi,"optional statuses"],
  [/\bqualification of accommodation\b/gi,"cloud hosting qualification"],
  [/\bnewspapers\b/gi,"logs"],
  [/\bcoins and imprints\b/gi,"evidence files and hashes"],
  [/\bcaregaughter\b/gi,"taken in charge"],
  [/\binsulation between holders\b/gi,"tenant isolation"],
  [/\btime coverage and representativeness of undemonstrated evidence\b/gi,"the evidence period and the representativeness of the evidence have yet to be established"],
  [/\bthe ad hoc evidence does not make it possible to extrapolate to the whole activity\b/gi,"The individual items of evidence do not support conclusions about the full scope of operations"],
  [/\breturn the catches of the four connections\b/gi,"Provide screenshots of the four connections"],
  [/\bloss of the accused\b/gi,"loss of the acknowledgement"],
  [/\banomalies, accused and proof of preservation\b/gi,"anomalies, acknowledgements and evidence of retention"],
  [/\bcheck the fingerprints\b/gi,"check the hashes"],
  [/\btraces; fingerprints; test reports\b/gi,"traces; hashes; test reports"]
];

export async function translateAuditText(source, language, translate, literals = []) {
  const trimmed = source.trim();
  if (!trimmed) return source;
  if (trimmed !== source) {
    const translated = await translateAuditText(trimmed, language, translate, literals);
    return source.replace(trimmed, () => translated.trim());
  }
  const headings = language === "en" ? source.match(/^((?:\d+(?:\.\d+)*\.? |Annexe [A-E] — ))?(.+)$/) : null;
  const title = headings && englishLabels.get(headings[2]);
  if (title) return (headings[1] || "").replace(/^Annexe /,"Annex ") + title;
  const names = [...new Set(literals.filter(Boolean))].sort((a,b)=>b.length-a.length).map(exactRegExp);
  const pattern = new RegExp(`(${[...names,literalReferences.source].join("|")})`,literalReferences.flags);
  const parts = source.split(pattern);
  const normalize = value => {
    if (language !== "en") return value;
    const english = englishTerms.reduce((result,[french,preferred])=>result.replace(french,preferred),value)
      .replace(/\b(?:accredited|authori[sz]ed) platforms?\b/gi, word => word.toLowerCase().endsWith("s") ? "approved platforms" : "approved platform");
    const revised = badEnglish.reduce((result,[pattern,preferred])=>result.replace(pattern,preferred),english);
    if (/\bArticle 41f A\b|\uFFFD/i.test(revised)) throw Error("Traduction à vérifier : référence réglementaire ou encodage incorrect.");
    return revised.replace(/^the evidence period/, "The evidence period");
  };
  if (parts.length === 1) return normalize(await translate(source));
  const tokens = parts.filter((_,index)=>index%2);
  const markers = tokens.map((_,index)=>`ZXQ${index}QXZ`);
  const masked = parts.map((value,index)=>index%2?markers[(index-1)/2]:value).join("");
  if (parts.some((value,index)=>index%2===0 && /\p{L}/u.test(value))) {
    const translated = await translate(masked);
    const sections = translated.split(/(ZXQ\d+QXZ)/g);
    if (sections.filter((_,index)=>index%2).join("|") === markers.join("|")) {
      return sections.map((section,index)=>index%2 ? tokens[(index-1)/2] : normalize(section)).join("");
    }
  }
  // Some engines alter placeholders. Isolating protected tokens makes this lossless.
  return (await Promise.all(parts.map(async (value,index)=>{
    if (index%2 || !/\p{L}/u.test(value)) return value;
    return value.replace(value.trim(),normalize(await translate(value.trim())));
  }))).join("");
}

export function editionTextNodes(doc) {
  const walker = doc.createTreeWalker(doc.body, 4);
  const nodes = [];
  for (let node; (node = walker.nextNode());) {
    if (node.textContent.trim() && !node.parentElement.closest("style, script, [data-original-quote], [lang=en]")) nodes.push(node);
  }
  return nodes;
}
