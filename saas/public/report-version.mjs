export function reportVersionRows(out) {
  const {report = {}, document_control: control = {}} = out;
  const reference = control.reference || report.report_number;
  if (!reference) return [];
  const issuedAt = control.issued_at || report.generated_at || out.generated_at;
  return [
    ["Référence de version", reference],
    ...(issuedAt ? [["Date d’émission", issuedAt.slice(0, 10)]] : []),
    ...(control.previous_reference ? [["Version précédemment enregistrée", control.previous_reference]] : []),
    ...(out.interim?.registration_number ? [["Immatriculation PA", out.interim.registration_number]] : []),
    ["Statut de cet export", "Version de travail à valider"],
    ["Dernière version enregistrée", "Dans DIAM, ouvrir la mission puis Éditer le rapport → Versions enregistrées."],
  ];
}
