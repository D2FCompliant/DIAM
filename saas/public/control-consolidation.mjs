export function bindConsolidation({panel, getControl, api, escape}) {
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const submit = panel.querySelector("button[type=submit]");
  const approve = panel.querySelector("[data-approve]");
  const lots = form.querySelector("[data-lots]");
  let context, generation = 0, busy = false, dirty = false;
  const fields = ["observation","contradictions","new_findings","recommendation","expected_evidence","closure_criteria","req"];
  const current = () => getControl()?.question_id;

  function lockFields(locked) {
    for (const field of form.querySelectorAll("textarea, input, select")) field.disabled = locked;
  }
  function syncButtons() {
    const ready = Boolean(context && context.questionId === current() && !busy && panel.open);
    lockFields(!ready);
    submit.disabled = !ready || (!dirty && Boolean(context?.proposal));
    approve.disabled = !ready || dirty || !context?.proposal;
  }
  function invalidate() {
    generation++;
    context = null;
    busy = dirty = false;
    syncButtons();
  }
  // A details element can become visible before its asynchronous toggle handler runs.
  // Never expose editable stale fields during that interval or during a request.
  syncButtons();

  async function load() {
    const control = getControl();
    if (!control) return;
    const request = ++generation;
    context = null;
    busy = true;
    dirty = false;
    syncButtons();
    status.textContent = "Chargement de la revue…";
    const path = `/api/questions/${control.question_id}/consolidation`;
    let result;
    try { result = await api(path); }
    catch (error) {
      if (request === generation && current() === control.question_id && panel.open) {
        busy = false;
        syncButtons();
        reportError(error);
      }
      return;
    }
    if (request !== generation || current() !== control.question_id || !panel.open) return;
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
    context = {questionId:control.question_id,path, suggestions:result.suggestions, baseline:result.baseline, proofIds:result.proofs.map(proof=>proof.id), proposal:validProposal ? result.proposal.id : null};
    busy = false;
    syncButtons();
  }

  function reportError(error) { status.textContent = error.message; }

  panel.addEventListener("toggle", () => {
    if (!panel.open) {
      // A collapsed review keeps its draft; closing an in-flight load invalidates it.
      if (!context) invalidate();
      else syncButtons();
      return;
    }
    if (context?.questionId === current() && (dirty || busy)) { syncButtons(); return; }
    load().catch(reportError);
  });
  form.addEventListener("input", event => {
    if (!context || busy || event.target === lots) return;
    dirty = true;
    syncButtons();
  });
  lots.addEventListener("change", () => {
    if (!context || busy) return;
    const candidate = lots.value === "" ? null : context.suggestions[Number(lots.value)];
    if (!candidate) return;
    for (const name of ["observation","recommendation","expected_evidence","closure_criteria"]) {
      const field = form.elements.namedItem(name);
      if (candidate[name] && !field.value.includes(candidate[name])) {
        field.value = [field.value,candidate[name]].filter(Boolean).join("\n\n");
      }
    }
    dirty = true;
    syncButtons();
    status.textContent = "Éléments du lot ajoutés à la proposition. Reformule l’analyse et consigne les contradictions avant validation.";
  });
  async function save(body) {
    const request = context;
    if (!request || busy || request.questionId !== current() || !panel.open) return;
    busy = true;
    syncButtons();
    status.textContent = "Enregistrement en cours…";
    try {
      const saved = await api(request.path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      if (context !== request || current() !== request.questionId) return;
      if (!saved?.id) throw Error("Enregistrement non confirmé. Brouillon conservé : vérifie la revue avant de réessayer.");
      if (body.intent === "propose") {
        const actual = saved.details?.analysis;
        const req = [...new Set(body.req.split(/[,;\n]+/).map(value=>value.trim()).filter(Boolean))];
        const sameEvidence = actual && Object.keys(actual.evidence || {}).length === Object.keys(body.evidence).length &&
          Object.entries(body.evidence).every(([key,value])=>actual.evidence?.[key] === value);
        if (!actual || !fields.filter(name=>name !== "req").every(name=>actual[name] === body[name].trim()) ||
          JSON.stringify(actual.req_references) !== JSON.stringify(req) || !sameEvidence) {
          throw Error("Le contenu retourné diffère de la proposition envoyée. Brouillon conservé ; vérifie avant de valider.");
        }
        request.proposal = saved.id;
        status.textContent = "Proposition enregistrée et contenu confirmé. Relis les preuves et la rédaction avant validation.";
      } else {
        if (saved.details?.proposal_id !== body.proposal_id) throw Error("Validation non confirmée. Vérifie la revue.");
        request.proposal = null;
        status.textContent = `Analyse validée par ${saved.actor} · ${saved.created_at}.`;
      }
      dirty = false;
    } catch (error) {
      if (context === request) {
        if (body.intent === "propose") { dirty = true; request.proposal = null; }
        reportError(error);
      }
    } finally {
      if (context === request) {
        busy = false;
        syncButtons();
      }
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!context || busy || submit.disabled || context.questionId !== current() || !panel.open) return;
    const data = new FormData(form);
    const evidence = Object.fromEntries(context.proofIds.map(id=>[id,data.get(`proof-${id}`)]).filter(([,value])=>value));
    save({intent:"propose",baseline:context.baseline,evidence,...Object.fromEntries(fields.map(name=>[name,data.get(name)]))});
  });
  approve.addEventListener("click", () => {
    if (!dirty && !busy && context?.proposal) save({intent:"approve",proposal_id:context.proposal});
  });
  return {
    hasUnsaved:()=>dirty || busy && Boolean(context),
    isSaving:()=>busy && Boolean(context),
    close() { invalidate(); panel.open=false; }
  };
}
