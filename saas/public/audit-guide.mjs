import {esc} from './report-template.mjs';

export function hasAuditWork(control) {
  return Boolean(control.analyse_auditeur?.trim() || control.reponse_client?.trim() ||
    control.constat_id || control.constat || control.preuves?.length || control.evidence_ids?.length);
}

function hasAuditorDecision(control) {
  return ['COMPLIANT', 'PARTIALLY_COMPLIANT', 'NON_COMPLIANT', 'NOT_APPLICABLE']
    .includes(control.recorded_reponse_statut || control.reponse_statut);
}

export function auditProgress(chain) {
  let started = 0;
  let awaitingDecision = 0;
  for (const control of chain) {
    if (hasAuditorDecision(control)) started++;
    else if (hasAuditWork(control)) {
      started++;
      awaitingDecision++;
    }
  }
  return {started, awaitingDecision};
}

export function nextAuditControl(chain, after = -1) {
  const order = [...chain.keys()];
  const remaining = [...order.slice(after + 1), ...order.slice(0, Math.max(0, after))];
  const pending = q => !q.reponse_statut || q.reponse_statut === 'NOT_STARTED';
  const openFinding = q => q.constat && q.statut_constat !== 'CLOSED';
  const needsDecision = q => q.report_limitation || (
    ['PARTIALLY_COMPLIANT', 'NON_COMPLIANT'].includes(q.reponse_statut) && !q.constat
  );
  return remaining.find(i => pending(chain[i]) || openFinding(chain[i]) || needsDecision(chain[i])) ?? -1;
}

export function auditControlReason(control, isFirst) {
  if (control.report_limitation) return control.report_limitation;
  if (!hasAuditorDecision(control) && hasAuditWork(control)) return 'Travaux enregistrés · Décision à prendre';
  if (!control.reponse_statut || control.reponse_statut === 'NOT_STARTED') return isFirst ? 'À traiter · Test à documenter' : 'Test à documenter';
  if (control.constat && control.statut_constat !== 'CLOSED') return 'Constat à suivre';
  if (['PARTIALLY_COMPLIANT', 'NON_COMPLIANT'].includes(control.reponse_statut) && !control.constat) return 'Écart à documenter';
  return 'Résultat enregistré';
}

export function bindGuide({getMission, getMissions, openMission, showTab, run}) {
  const select = document.getElementById('guideMissionSelect');
  const openButton = document.getElementById('guideOpenMission');
  function open() {
    if (showTab('guide') === false) return;
    const missions = getMissions();
    select.innerHTML = '<option value="">Choisir une mission</option>' + missions.map(m =>
      `<option value="${esc(m.id)}">${esc(m.number)} — ${esc(m.title)}</option>`
    ).join('');
    select.value = getMission()?.id || '';
    openButton.disabled = !select.value;
    document.getElementById('guideStatus').textContent = missions.length ? '' : 'Aucune mission disponible.';
  }
  select.onchange = () => { openButton.disabled = !select.value; };
  openButton.onclick = () => run(() => openMission(select.value), 'guideStatus');
  return {open};
}
