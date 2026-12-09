import {esc} from './report-template.mjs';

export const counterAuditOutcome = value => ({
  MAINTAINED: 'Écart maintenu',
  CORRECTED: 'Correction démontrée',
  MORE_WORK: 'Travaux à compléter'
})[value] || '';

export function bindCounterAudit({api, getMission, getSelected, getProofs, contentUrl, defaultAuditor = () => "", act, reportError}) {
  const $ = id => document.getElementById(id);
  const panel = $('counterAudit');
  const list = $('counterAuditHistory');
  const observation = $('counterAuditObservation');
  const reviewer = $('counterAuditReviewer');
  const outcome = $('counterAuditOutcome');
  const choices = $('counterAuditProofs');
  const drafts = new Map();
  let findingId = null;

  const checked = () => [...choices.querySelectorAll('input:checked')].map(input => input.value);
  const proofLinks = proofs => (proofs || []).map(proof =>
    `<li><a href="${esc(contentUrl(proof))}">${esc(proof.number)} · ${esc(proof.original_name)}</a></li>`
  ).join('');

  function refresh(selection = checked()) {
    $('counterAuditForm').hidden = !findingId;
    const selected = new Set(selection);
    choices.innerHTML = getProofs().map(proof =>
      `<div><label class="inlineCheck"><input type="checkbox" value="${esc(proof.id)}" ${selected.has(proof.id) ? 'checked' : ''}>${esc(proof.number)}</label> <a href="${esc(contentUrl(proof))}">${esc(proof.original_name)}</a></div>`
    ).join('') || '<p>Aucune preuve enregistrée dans la mission.</p>';
  }

  async function load() {
    const id = findingId;
    const mission = getMission();
    if (!id) {
      list.textContent = 'Enregistre d’abord le constat pour pouvoir ajouter une nouvelle revue.';
      return;
    }
    const entries = await api(`/api/findings/${encodeURIComponent(id)}/reviews`);
    if (findingId !== id || getMission() !== mission) return;
    const initial = entries[0]?.details.baseline;
    list.innerHTML = initial
      ? `<details><summary>Constat avant le premier contre-audit · ${esc(initial.number)}</summary><p>${esc(initial.summary)}</p><p>${esc(initial.analysis)}</p><ul>${proofLinks(initial.evidence)}</ul></details>` +
        entries.map(entry => `<article><h4>${esc(counterAuditOutcome(entry.details.outcome))} · ${esc(new Date(entry.created_at).toLocaleString('fr-FR'))}</h4><p>${esc(entry.details.reviewer||entry.actor)}</p><p>${esc(entry.details.observation)}</p><ul>${proofLinks(entry.details.evidence)}</ul></article>`).join('')
      : '<p>Aucun contre-audit enregistré pour ce constat.</p>';
  }

  function open() {
    const selectedId = getSelected()?.constat_id || null;
    if (selectedId !== findingId) {
      if (findingId && (observation.value || outcome.value || reviewer.value || checked().length)) {
        const draft = drafts.get(findingId) || {};
        drafts.set(findingId, {...draft, observation: observation.value, outcome: outcome.value, reviewer: reviewer.value, evidence_ids: checked()});
      }
      findingId = selectedId;
      const draft = drafts.get(findingId);
      observation.value = draft?.observation || '';
      outcome.value = draft?.outcome || '';
      reviewer.value = draft?.reviewer || '';
      list.textContent = '';
      refresh(draft?.evidence_ids || []);
    } else refresh();
    reviewer.placeholder = defaultAuditor() || "Nom de l’auditeur";
    if (panel.open) load().catch(error => reportError(error.message));
  }

  panel.addEventListener('toggle', () => {
    if (panel.open) open();
  });

  $('saveCounterAudit').onclick = () => act(async () => {
    if (!findingId || getSelected()?.constat_id !== findingId) throw Error('Sélectionne un constat enregistré.');
    const payload = {observation: observation.value.trim(), outcome: outcome.value, reviewer: reviewer.value.trim() || defaultAuditor(), evidence_ids: checked()};
    if (!payload.observation || !payload.outcome) throw Error('Renseigne les observations et la conclusion du contre-audit.');
    if (payload.outcome === 'CORRECTED' && !payload.evidence_ids.length) throw Error('Sélectionne une preuve de correction.');
    const previous = drafts.get(findingId);
    const signature = JSON.stringify(payload);
    const requestId = previous?.signature === signature ? previous.requestId : crypto.randomUUID();
    drafts.set(findingId, {...payload, signature, requestId});
    await api(`/api/findings/${encodeURIComponent(findingId)}/reviews`, {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({...payload, request_id: requestId})
    });
    drafts.delete(findingId);
    observation.value = '';
    outcome.value = '';
    reviewer.value = '';
    refresh([]);
    await load();
  });

  window.addEventListener('beforeunload', event => {
    if (!observation.value && !outcome.value && !reviewer.value && !checked().length && !drafts.size) return;
    event.preventDefault();
    event.returnValue = '';
  });

  return {open, refresh: open};
}
