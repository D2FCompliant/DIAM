import {periodDates} from "./audit-period.mjs";

export function serializePriorities(rows) {
  return rows.filter(row => row.reference.trim() || row.action.trim())
    .map(({priority, reference, action}) => {
      if (reference.includes("|") || action.includes("|")) {
        throw Error("Le caractère | n’est pas pris en charge dans les références ou les actions prioritaires.");
      }
      return [priority, reference.trim(), action.trim().replace(/\s*\r?\n\s*/g, " ")].join(" | ");
    }).join("\n");
}

export function reportMethodProposals(report) {
  const scope = report?.preparation?.letter?.scope || report?.client?.scope?.declared_scope;
  const tests = report?.lifecycle?.dossier?.tests || [];
  const dates = [...new Set(tests.filter(test => test.observed && /^\d{4}-\d{2}-\d{2}T/.test(test.timestamp || "") &&
    Number.isFinite(Date.parse(test.timestamp))).map(test => test.timestamp))].sort();
  return [
    ...(scope?.trim() ? [{field:"functionalScope", value:scope.trim(), source:"Périmètre déclaré dans le dossier de mission"}] : []),
    ...(dates.length ? [{field:"transactionDates",value:dates.join("\n"),source:"Horodatages des observations enregistrées dans la matrice des cycles de vie"}] : []),
  ];
}

const fields = {
  auditedFrom:"reportAuditedFrom",
  auditedUntil:"reportAuditedUntil",
  registrationNumber:"reportRegistrationNumber",
};
const names = ["Priorité", "Référence", "Action attendue", "Supprimer la ligne"];

export function bindReportWorkspace({root, onTab, status, storage}) {
  const get = id => root.querySelector("#" + id);
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const actions = get("reportActionRows");
  const coverage = get("reportCoverageFields");
  const content = root.querySelector(".reportWorkspace");
  const coverageFields = [...coverage.querySelectorAll("[name]")];
  let key;
  let baseline = "";
  let committed = "";
  let populated = false;

  function activate(id, focus = false) {
    for (const tab of tabs) {
      const selected = tab.id === id;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      get(tab.getAttribute("aria-controls")).hidden = !selected;
      if (selected && focus) tab.focus();
    }
    content.scrollTop = 0;
    onTab(id);
  }

  for (const [index, tab] of tabs.entries()) {
    tab.onclick = () => activate(tab.id);
    tab.onkeydown = event => {
      const i = ({ArrowLeft:(index + tabs.length - 1) % tabs.length, ArrowRight:(index + 1) % tabs.length,
        Home:0, End:tabs.length-1})[event.key];
      if (i == null) return;
      event.preventDefault();
      activate(tabs[i].id, true);
    };
  }

  function snapshot() {
    return {
      ...Object.fromEntries(Object.entries(fields).map(([name,id])=>[name,get(id).value])),
      coverage:Object.fromEntries(coverageFields.map(field=>[field.name,field.type==="checkbox" ? field.checked : field.value])),
      rows:[...actions.rows].map(row=>Object.fromEntries([...row.querySelectorAll("[name]")].map(field=>[field.name,field.value]))),
    };
  }

  function renderStates() {
    const now = JSON.stringify(snapshot());
    get("reportDraftIndicator").textContent = now === committed ? "Les données correspondent à la version de travail chargée."
      : now === baseline ? "Brouillon enregistré sur cet appareil. Génère une version pour l’inscrire dans DIAM."
      : "Saisie en cours. Enregistre le brouillon ou génère une version dans DIAM.";
    get("reportActionsEmpty").hidden = actions.rows.length > 0;
  }

  function addRow({priority="P1", reference="", action=""} = {}, focus = false) {
    const document = root.ownerDocument;
    const row = actions.insertRow();
    const tier = document.createElement("select");
    for (const value of ["P0","P1","P2"]) tier.add(new Option(value, value));
    tier.name = "priority";
    tier.value = priority;
    const ref = document.createElement("input");
    ref.type = "text";
    ref.name = "reference";
    ref.maxLength = 80;
    ref.value = reference;
    const text = document.createElement("textarea");
    text.name = "action";
    text.rows = 2;
    text.maxLength = 1400;
    text.value = action;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary";
    remove.textContent = "Supprimer";
    remove.onclick = () => {
      const destination = row.nextElementSibling?.querySelector("select") ||
        row.previousElementSibling?.querySelector("select") || get("reportAddAction");
      row.remove();
      renderStates();
      destination.focus();
    };
    [tier,ref,text,remove].forEach((field,i)=>{
      field.setAttribute("aria-label",names[i]);
      row.insertCell().append(field);
    });
    if (focus) ref.focus();
  }

  function populate(data = {}) {
    for (const [name,id] of Object.entries(fields)) get(id).value = data[name] || "";
    for (const input of coverageFields) {
      const value = data.coverage?.[input.name];
      if (input.type === "checkbox") input.checked = value === true;
      else input.value = value || "";
    }
    for (const input of root.querySelectorAll('input[type="date"]')) synchronizeDate(input);
    actions.replaceChildren();
    for (const row of data.rows || []) addRow(row);
  }

  function start(missionId, actor) {
    const next = missionId ? `diam.report-draft/1/${actor || "session"}/${missionId}` : "";
    if (key === next) return;
    key = next;
    populate();
    baseline = committed = JSON.stringify(snapshot());
    populated = false;
    renderStates();
    activate("reportTabMethod");
  }

  function hydrate(interim) {
    if (populated) return;
    populated = true;
    const {start:auditedFrom,end:auditedUntil} = periodDates(interim?.audited_period);
    populate({auditedFrom,auditedUntil,registrationNumber:interim?.registration_number,coverage:interim?.coverage?.fields,rows:interim?.action_plan});
    committed = baseline = JSON.stringify(snapshot());
    try {
      const saved = key && storage.getItem(key);
      if (saved) {
        populate(JSON.parse(saved));
        baseline = JSON.stringify(snapshot());
      }
    } catch {
      populate(JSON.parse(committed));
      status("Le brouillon local n’a pas pu être relu.","error");
    }
    renderStates();
  }

  function save() {
    if (!key) return;
    try {
      storage.setItem(key, JSON.stringify(snapshot()));
      baseline = JSON.stringify(snapshot());
      renderStates();
      status("Brouillon enregistré sur cet appareil.", "success");
    } catch {
      status("Le navigateur n’a pas pu enregistrer le brouillon local.", "error");
    }
  }

  function generated(saved) {
    committed = JSON.stringify(saved);
    if (JSON.stringify(snapshot()) === committed) {
      baseline = committed;
      try { if (key) storage.removeItem(key); } catch { /* The report is already saved in DIAM. */ }
    }
    renderStates();
  }

  function proposals(model) {
    const list = get("reportSuggestionList");
    list.replaceChildren();
    for (const {field,value,source} of reportMethodProposals(model)) {
      const input = coverage.elements[field];
      if (input.value || value.length > input.maxLength) continue;
      const item = root.ownerDocument.createElement("li");
      const explanation = root.ownerDocument.createElement("span");
      explanation.textContent = `${source} — ${value}`;
      const apply = root.ownerDocument.createElement("button");
      apply.textContent = "Reprendre";
      apply.className = "secondary";
      apply.type = "button";
      apply.onclick = () => {
        if (!input.value) input.value = value;
        proposals(model);
        renderStates();
        input.focus();
      };
      item.append(explanation,apply);
      list.append(item);
    }
    get("reportSuggestions").hidden = !list.children.length;
  }

  function synchronizeDate(input) {
    input.classList.toggle("dateUnknown", !input.value);
    input.parentElement.classList.toggle("dateUnknownLabel", !input.value);
  }
  for (const input of root.querySelectorAll('input[type="date"]')) {
    const placeholder = root.ownerDocument.createElement("span");
    placeholder.textContent = "Non renseignée";
    placeholder.className = "datePlaceholder";
    placeholder.setAttribute("aria-hidden","true");
    input.before(placeholder);
    synchronizeDate(input);
  }
  root.addEventListener("input",event=>{
    if (event.target.type === "date") synchronizeDate(event.target);
    renderStates();
  });
  root.addEventListener("change",event=>{
    if (event.target.type === "date") synchronizeDate(event.target);
    renderStates();
  });
  get("reportAddAction").onclick = () => {addRow(undefined,true);renderStates();};
  for (const button of root.querySelectorAll("[data-report-save]")) button.onclick = save;

  return { activate,start,hydrate,snapshot,generated,proposals };
}
