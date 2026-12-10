export function bindConsolidation({panel, getControl, api, escape}) {
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const submit = panel.querySelector("button[type=submit]");
  const approve = panel.querySelector("[data-approve]");
  const lots = form.querySelector("[data-lots]");
  let context;
  const fields = ["observation","contradictions","new_findings","recommendation","expected_evidence","closure_criteria","req"];
  const current = () => getControl()?.question_id;

  async function load() {
    const control = getControl();
    if (!control) return;
    context = null;
    submit.disabled = approve.disabled = true;
    const path = `/api/questions/${control.question_id}/consolidation`;
    const result = await api(path);
    if (current() !== control.question_id || !panel.open) return;
    const pending = result.proposal && result.proposal.id !== result.approval?.details.proposal_id;
    const validProposal = pending && result.proposal.details.baseline === result.baseline &&
      result.proposal.details.parent === (result.approval?.id || null);
    const review = (pending ? result.proposal : result.approval)?.details.analysis || {
      observation: [...new Set([control.synthese_constat,control.analyse_auditeur].filter(Boolean))].join("\n\n"),
      recommendation:control.recommandation,expected_evidence:control.preuves_attendues
    };
    for (const name of fields) form.elements.namedItem(name).value = name === "req" ? (review.req_references || []).join(", ") : review[name] || "";
    form.querySelector("[data-proof-categories]").innerHTML = result.proofs.map(proof=>`<label>${escape(proof.number)} · ${escape(proof.original_name)}
      <select name="proof-${escape(proof.id)}"><option value="">Nature à qualifier</option>
        ${result.categories.map(category=>`<option value="${escape(category)}"${review.evidence?.[proof.id] === category ? " selected" : ""}>${escape(category)}</option>`).join("")}
      </select></label>`).join("");
    status.textContent = validProposal ? "Proposition enregistrée. Relis les preuves et la rédaction avant validation."
      : pending ? "Le contrôle a changé depuis la proposition. Enregistre une version actualisée."
        : result.approval ? `Analyse validée par ${result.approval.actor} · ${result.approval.created_at}.`
          : "Analyse de référence chargée. Actualise-la avec les éléments du nouveau lot.";
    form.querySelector("[data-suggestions]").hidden = !result.suggestions.length;
    lots.replaceChildren(new Option("Choisir une analyse à comparer",""),
      ...result.suggestions.map((item,index)=>new Option(`${item.date.slice(0,10)} · ${item.phase || "Revue documentaire"}`,String(index))));
    context = {path, suggestions:result.suggestions, baseline:result.baseline, proofIds:result.proofs.map(proof=>proof.id), proposal:validProposal ? result.proposal.id : null};
    submit.disabled = false;
    approve.disabled = !validProposal;
  }

  function reportError(error) { status.textContent = error.message; }

  panel.addEventListener("toggle", () => {
    if (panel.open) load().catch(reportError);
    else context = null;
  });
  form.addEventListener("input", event => { if (event.target !== lots) approve.disabled = true; });
  lots.addEventListener("change", () => {
    const candidate = lots.value === "" ? null : context?.suggestions[Number(lots.value)];
    if (!candidate) return;
    for (const name of ["observation","recommendation","expected_evidence","closure_criteria"]) {
      const field = form.elements.namedItem(name);
      if (candidate[name] && !field.value.includes(candidate[name])) {
        field.value = [field.value,candidate[name]].filter(Boolean).join("\n\n");
      }
    }
    approve.disabled = true;
    status.textContent = "Éléments du lot ajoutés à la proposition. Reformule l’analyse et consigne les contradictions avant validation.";
  });
  async function save(body) {
    const request = context;
    if (!request) return;
    submit.disabled = approve.disabled = true;
    try {
      await api(request.path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      if (context === request) await load();
    } catch (error) {
      if (context === request) {
        reportError(error);
        submit.disabled = false;
      }
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!context) return;
    const data = new FormData(form);
    const evidence = Object.fromEntries(context.proofIds.map(id=>[id,data.get(`proof-${id}`)]).filter(([,value])=>value));
    save({intent:"propose",baseline:context.baseline,evidence,...Object.fromEntries(fields.map(name=>[name,data.get(name)]))});
  });
  approve.addEventListener("click", () => {
    if (context?.proposal) save({intent:"approve",proposal_id:context.proposal});
  });
  return {close() { context=null; panel.open=false; }};
}
