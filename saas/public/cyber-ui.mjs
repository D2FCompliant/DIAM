import {CYBER_CONTROLS, CYBER_FIELDS, CYBER_FILE, normalizeCyber} from './cyber.mjs';
import {esc, resultLabel} from './report-template.mjs';
import {downloadFile} from './lifecycle-ui.mjs';
import {bindDocumentPicker, documentPicker, proofCheckboxes, versionHistory} from './matrix-evidence-ui.mjs';
import {cyberDrafts} from './cyber-draft.mjs';

export function bindCyber({api, getMission, getActor, defaultAuditor = () => "", run, showTab, refresh, openAuditControl}) {
  const $ = id => document.getElementById(id);
  const editor = $('cyberEditor');
  const firstDomain = CYBER_CONTROLS[0].id;
  const baseId = () => current?.evidence?.id || null;
  const option = (value, label, currentValue) =>
    `<option value="${esc(value)}" ${value === currentValue ? 'selected' : ''}>${esc(label)}</option>`;
  let current, missionId, selected = firstDomain, dirty = false, busy = false, unavailableDraft;

  function drafts() {
    let storage;
    try { storage = window.sessionStorage; } catch {}
    return cyberDrafts(storage, getActor(), missionId);
  }

  function status(message) {
    $('cyberStatus').textContent = message;
    const nearForm = $('cyberDomainStatus');
    if (nearForm) nearForm.textContent = message;
  }

  function capture() {
    current.dossier.mode = $('cy-mode').value;
    const test = current.dossier.tests.find(item => item.id === selected);
    test.applicability = $('cy-applicability').value;
    test.result = $('cy-result').value;
    for (const key of Object.keys(CYBER_FIELDS)) test[key] = $('cy-' + key).value;
    test.evidence_ids = [...editor.querySelectorAll('#cy-proofs input:checked')].map(input => input.value);
  }

  function keepDraft() {
    dirty = true;
    const stored = drafts().save({base: baseId(), selected, dossier: current.dossier});
    status(stored
      ? 'Brouillon conservé dans cette fenêtre. Enregistre les travaux pour les retrouver dans la mission.'
      : 'Modifications non enregistrées. Enregistre les travaux avant de quitter.');
  }

  function selectDomain(id) {
    if (busy || selected === id) return;
    capture();
    selected = id;
    $('cy-selected').value = id;
    const previousStatus = $('cyberStatus').textContent;
    renderTest();
    if (dirty) keepDraft();
    else status(previousStatus);
  }

  function renderTest() {
    const test = current.dossier.tests.find(item => item.id === selected);
    const domain = CYBER_CONTROLS.find(item => item.id === selected);
    const proofs = current.proofs.filter(proof => proof.original_name !== CYBER_FILE);
    const validation = current.validations?.find(event => event.details.test_id === selected);
    const target = selected, id = missionId;
    $('cy-test').innerHTML = `
      <h3>${esc(domain.id)} — ${esc(domain.title)}</h3>
      <p>${esc(domain.references)} · Preuves attendues : ${esc(domain.expected)}</p>
      <p id="cyberDomainStatus" class="status" role="status"></p>
      <div class="actions">
        <button type="button" id="saveCyberDomain">Enregistrer les travaux</button>
        <button type="button" class="secondary" id="openCyberFinding">Ouvrir ${esc(domain.control)} et son constat</button>
      </div>
      <div class="lcFields">
        <label>Applicabilité<select id="cy-applicability">${[['UNKNOWN','À déterminer'],['YES','Applicable'],['NO','Non applicable']].map(([v,l]) => option(v,l,test.applicability)).join('')}</select></label>
        <label>Conclusion déclarée<select id="cy-result">${['NOT_STARTED','COMPLIANT','PARTIALLY_COMPLIANT','NON_COMPLIANT','NOT_APPLICABLE'].map(v => option(v,resultLabel(v),test.result)).join('')}</select></label>
        ${Object.entries(CYBER_FIELDS).map(([key,label]) => `<label>${esc(label)}<textarea id="cy-${key}"${key==='reviewer' ? ` placeholder="${esc(defaultAuditor())}"` : key==='reviewed_at' ? ' placeholder="AAAA-MM-JJ"' : ''}>${esc(test[key])}</textarea></label>`).join('')}
      </div>
      <h4>Pièces sources</h4>
      <div id="cy-proofs">${proofCheckboxes(proofs,test.evidence_ids,missionId)}</div>
      ${documentPicker(current.documents,proofs)}
      ${validation ? `<p>Revue validée pour cette version par ${esc(validation.actor)} le ${esc(validation.created_at)}.</p>` : ''}
      <div class="actions">
        <button type="button" id="saveCyberDomainBottom">Enregistrer les travaux</button>
        <button type="button" class="secondary" id="validateCyberDomain">Valider la revue de ce domaine</button>
      </div>
      <p id="cyberValidationStatus" class="status" role="status"></p>`;

    $('saveCyberDomain').onclick = () => run(() => save(), 'cyberDomainStatus');
    $('saveCyberDomainBottom').onclick = () => run(() => save(), 'cyberValidationStatus');
    $('validateCyberDomain').onclick = () => run(() => save(target), 'cyberValidationStatus');
    $('openCyberFinding').onclick = () => run(() => openAuditControl(domain.control), 'cyberDomainStatus');
    bindDocumentPicker($('cy-test'), {
      api, run, statusId:'cyberValidationStatus', missionId:id, capture,
      isCurrent: () => getMission() === id && missionId === id && selected === target,
      onProof: proof => {
        current.proofs = [...current.proofs.filter(item => item.id !== proof.id), proof];
        test.evidence_ids = [...new Set([...test.evidence_ids, proof.id])];
        renderTest();
        keepDraft();
      }
    });
  }

  function render() {
    if (!current.dossier) {
      editor.textContent = 'La dernière matrice est inexploitable. Les fichiers des versions enregistrées sont conservés.';
      return;
    }
    const previousDrafts = drafts().older(baseId());
    if (unavailableDraft) previousDrafts.push(unavailableDraft);
    editor.innerHTML = `
      ${versionHistory(current.versions,missionId)}
      ${previousDrafts.length ? '<button id="exportPreviousCyberDraft" type="button" class="secondary">Exporter les brouillons de versions antérieures</button>' : ''}
      <div class="lcFields">
        <label>Domaine à documenter<select id="cy-selected">${CYBER_CONTROLS.map(domain => option(domain.id,`${domain.id} — ${domain.title}`,selected)).join('')}</select></label>
        <label>Nature du dossier<select id="cy-mode">${option('REAL','Audit réel',current.dossier.mode)}${option('DEMO','Dossier exemple',current.dossier.mode)}</select></label>
      </div>
      <div id="cy-test"></div>
      <details><summary>Vue d’ensemble des domaines</summary>
        <table><thead><tr><th>Domaine</th><th>Conclusion retenue</th><th>Éléments à solder</th></tr></thead>
        <tbody>${current.assessment.tests.map(test => `<tr>
          <td><button type="button" class="secondary" data-cy-domain="${esc(test.id)}">${esc(test.title)}</button></td>
          <td>${esc(resultLabel(test.effective))}</td><td>${esc(test.missing.join(' '))}</td>
        </tr>`).join('')}</tbody></table>
      </details>`;
    renderTest();
    $('cy-selected').onchange = event => selectDomain(event.target.value);
    for (const button of editor.querySelectorAll('[data-cy-domain]')) button.onclick = () => {
      selectDomain(button.dataset.cyDomain);
      $('cy-test').scrollIntoView({block:'start'});
    };
    if (previousDrafts.length) $('exportPreviousCyberDraft').onclick = () => {
      downloadFile('DIAM-brouillons-Cyber.json', JSON.stringify(previousDrafts, null, 2));
    };
    editor.oninput = event => {
      if (!busy && event.target.id !== 'cy-selected' &&
          (event.target.id === 'cy-mode' || event.target.id.startsWith('cy-') || event.target.closest('#cy-proofs'))) {
        capture();
        keepDraft();
      }
    };
  }

  $('openCyber').onclick = () => run(async () => {
    const id = getMission();
    if (!id) throw Error('Ouvre une mission PA.');
    if (busy) return;
    if (dirty && id === missionId) {
      showTab('cyber');
      return;
    }
    if (dirty && !drafts().current(baseId())) {
      throw Error('Enregistre ou exporte les travaux Cyber avant de changer de mission.');
    }
    const loaded = await api('/api/cyber?mission_id=' + encodeURIComponent(id));
    if (getMission() !== id) return;
    current = loaded;
    missionId = id;
    selected = firstDomain;
    dirty = false;
    unavailableDraft = null;
    const draft = drafts().current(baseId());
    if (draft && current.dossier) {
      try {
        current.dossier = normalizeCyber(draft.dossier, missionId, current.proofs);
        selected = CYBER_CONTROLS.some(domain => domain.id === draft.selected) ? draft.selected : firstDomain;
        dirty = true;
      } catch {
        unavailableDraft = draft;
      }
    }
    render();
    showTab('cyber');
    if (dirty) status('Brouillon restauré. Enregistre les travaux pour les conserver dans la mission.');
    else if (unavailableDraft) status('Brouillon conservé. Exporte-le pour récupérer les travaux dont une référence a changé.');
    else status(current.assessment.issues.join(' ') || 'Matrice complète à revoir.');
  }, 'cyberStatus');

  async function save(testId) {
    if (busy) return;
    if (!current?.dossier || getMission() !== missionId) throw Error('Ouvre la matrice de la mission active.');
    capture();
    if (testId) {
      const domain = current.dossier.tests.find(item => item.id === testId);
      if (!domain.reviewer.trim()) domain.reviewer = defaultAuditor();
    }
    const base = baseId(), id = missionId;
    keepDraft();
    busy = true;
    editor.inert = true;
    $('saveCyber').disabled = true;
    $('importCyber').disabled = true;
    try {
      const out = await api('/api/cyber', {
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({mission_id:id, base_evidence_id:base, dossier:current.dossier, validate_test_id:testId})
      });
      if (!out?.evidence?.id) throw Error('Le serveur n’a pas confirmé l’enregistrement.');
      drafts().remove(base);
      current = {...current, ...out};
      dirty = false;
      render();
      const confirmation = `${selected} · Travaux enregistrés dans la version ${out.evidence.number}.`;
      status(confirmation);
      $('cyberValidationStatus').textContent = testId ? 'Revue validée.' : confirmation;
      try {
        await refresh();
      } catch (error) {
        status(`${confirmation} Actualisation du contrôle impossible. ${error.message}`);
      }
    } finally {
      busy = false;
      editor.inert = false;
      $('saveCyber').disabled = false;
      $('importCyber').disabled = false;
    }
  }

  $('saveCyber').onclick = () => run(() => save(), 'cyberStatus');
  $('exportCyber').onclick = () => run(async () => {
    if (!current?.dossier || getMission() !== missionId) throw Error('Ouvre la matrice de la mission active.');
    capture();
    downloadFile(CYBER_FILE, JSON.stringify(current.dossier,null,2));
  }, 'cyberStatus');
  $('importCyber').onchange = () => run(async () => {
    if (!current || getMission() !== missionId || busy) throw Error('Ouvre la matrice de la mission active.');
    const file = $('importCyber').files[0];
    if (!file) return;
    if (file.size > 1024 * 1024) throw Error('Matrice limitée à 1 Mo.');
    current.dossier = normalizeCyber(JSON.parse(await file.text()), missionId, current.proofs);
    render();
    keepDraft();
    $('importCyber').value = '';
  }, 'cyberStatus');
  $('openMatrixFindings').onclick = () => run(async () => {
    if (dirty || busy) throw Error('Enregistre la matrice avant de générer les constats.');
    const out = await api('/api/matrix-findings', {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({mission_id:getMission()})
    });
    status(`${out.changed} constats créés ou complétés · ${out.unchanged} déjà documentés.`);
    await refresh();
  }, 'cyberStatus');
  window.addEventListener('beforeunload', event => {
    if (!dirty && !busy) return;
    event.preventDefault();
    event.returnValue = '';
  });
}
