const key = value => String(value ?? "").trim().toUpperCase();

export function reportEvidenceIndex(evidences = []) {
  const ids = new Map();
  const numbers = new Map();
  for (const evidence of evidences) {
    if (evidence.id) ids.set(key(evidence.id), evidence);
    if (evidence.number) {
      const number = key(evidence.number);
      numbers.set(number, numbers.has(number) && numbers.get(number)?.id !== evidence.id ? null : evidence);
    }
  }
  return reference => ids.get(key(reference)) || numbers.get(key(reference)) || null;
}

export function auditReportLinks({chain=[], evidences=[], documents=[], history=[], matrices=[], rubrics=[]}) {
  const resolve = reportEvidenceIndex(evidences);
  const documentById = new Map(documents.map(document=>[document.id,document]));
  const issues = [];
  const links = [];
  const verify = (scope, reference, fingerprint) => {
    const evidence = resolve(reference);
    if (!evidence) issues.push({scope, reference, problem:"Preuve absente du bordereau"});
    else if (!/^[a-f0-9]{64}$/i.test(evidence.sha256 || "")) issues.push({scope, reference, problem:"Empreinte de preuve absente ou invalide"});
    else if (fingerprint && key(evidence.sha256) !== key(fingerprint)) issues.push({scope, reference, problem:"Empreintes différentes"});
    return evidence;
  };
  for (const row of chain) {
    for (const ref of new Set(row.evidence_ids || [])) verify(row.reference,ref);
    for (const proof of row.preuves || []) verify(row.reference,proof.id || proof.number,proof.sha256);
  }
  for (const matrix of matrices) {
    if (matrix?.integrity?.startsWith("ÉCHEC")) issues.push({
      scope:"Version de matrice",reference:matrix.evidence?.id,problem:"Version de matrice inexploitable"
    });
    if (matrix?.evidence?.id) verify("Version de matrice",matrix.evidence.id,matrix.evidence.sha256);
    for (const test of matrix?.assessment?.tests || []) {
      for (const ref of new Set([...(test.evidence_ids || []), test.payload_evidence_id].filter(Boolean))) verify(test.id,ref);
    }
  }
  for (const rubric of rubrics) {
    for (const obligation of rubric.obligations || []) {
      for (const link of obligation.coverage_links || []) verify(obligation.reference,link.evidence_id,link.evidence?.sha256);
    }
  }
  for (const event of history) {
    const source = event.details?.source_document_id;
    if (event.object_type !== "EVIDENCE" || !source ||
        !["DOCUMENT_REGISTERED_AS_EVIDENCE","DOCUMENT_LINKED_TO_CONTROL","EVIDENCE_UPLOADED"].includes(event.event_type)) continue;
    // Historical detachments may legitimately outlive a removed working evidence row.
    if (!resolve(event.object_id)) continue;
    const evidence = verify("Rattachement documentaire",event.object_id,event.details.sha256);
    const document = documentById.get(source);
    if (!document) issues.push({scope:"Rattachement documentaire",reference:source,problem:"Document source absent du registre"});
    else if (evidence && key(document.sha256) !== key(evidence.sha256)) issues.push({scope:"Rattachement documentaire",reference:source,problem:"Empreintes du document et de la preuve différentes"});
    else if (evidence) links.push({document_id:document.id,evidence_id:evidence.id,sha256:evidence.sha256});
  }
  return {issues,links:[...new Map(links.map(link=>[`${link.document_id}/${link.evidence_id}`,link])).values()]};
}
