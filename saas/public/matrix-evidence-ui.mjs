import {esc} from './report-template.mjs';

export const proofUrl = (missionId, id) =>
  `/api/evidences/${encodeURIComponent(id)}/content?mission_id=${encodeURIComponent(missionId)}`;

export function versionHistory(versions = [], missionId) {
  if (!versions.length) return '';
  return `<details><summary>Versions enregistrées de la matrice</summary><ul>${versions.map((version, index) =>
    `<li><a href="${esc(proofUrl(missionId, version.id))}">${esc(version.number)}</a>${index === 0 ? ' · version actuelle' : ''} · ${esc(version.uploaded_at || '')}</li>`
  ).join('')}</ul></details>`;
}

export function proofCheckboxes(proofs, selected, missionId) {
  return proofs.map(proof =>
    `<div><label class="inlineCheck"><input type="checkbox" value="${esc(proof.id)}" ${selected.includes(proof.id) ? 'checked' : ''}>${esc(proof.number)}</label> <a href="${esc(proofUrl(missionId, proof.id))}">${esc(proof.original_name)}</a></div>`
  ).join('') || 'Aucune preuve enregistrée.';
}

export function documentPicker(documents = [], proofs) {
  const hashes = new Set(proofs.map(proof => proof.sha256));
  const available = documents.filter(doc => !hashes.has(doc.sha256));
  if (!available.length) return '';
  return `<div class="row"><label>Autre pièce versée au dossier
    <select data-matrix-document><option value="">Choisir une pièce</option>${available.map(doc =>
      `<option value="${esc(doc.id)}">${esc(doc.original_name)}</option>`
    ).join('')}</select></label><button type="button" data-matrix-proof>Ajouter à cette revue</button></div>`;
}

export function bindDocumentPicker(panel, {api, run, statusId, missionId, capture, onProof, isCurrent}) {
  const button = panel.querySelector('[data-matrix-proof]');
  if (!button) return;
  button.onclick = () => run(async () => {
    const id = panel.querySelector('[data-matrix-document]').value;
    if (!id) throw Error('Choisis une pièce déjà versée au dossier.');
    capture();
    button.disabled = true;
    try {
      const proof = await api(`/api/documents/${encodeURIComponent(id)}/proof`, {
        method: 'POST', headers: {'content-type': 'application/json'},
        body: JSON.stringify({mission_id: missionId})
      });
      if (isCurrent()) {
        capture();
        onProof(proof);
      }
    } finally {
      button.disabled = false;
    }
  }, statusId);
}
