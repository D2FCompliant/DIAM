import {consolidatedActions,priorityRank} from "./report-actions.mjs";

const dash = "—";
const columns = [
  ["id","Action"],["reference","DGFiP / REQ / CYB / CDV"],["title","Intitulé"],["priority","Priorité"],
  ["owner","Responsable"],["deadline","Échéance"],["status","Avancement"],["coverage","Couverture probatoire"],["updated_at","Mise à jour"]
];
const progresses = ["À traiter","En cours","En attente de preuves","À revoir par l’auditeur"];
const roles = ["Audité","D2F","À répartir entre l’audité et D2F"];
const labels = {OPEN:"Ouvert",IN_REVIEW:"En revue",CLOSED:"Clôturé",RESOLVED:"Résolu",
  NOT_STARTED:"À étayer",PASS:"Démontré",FAIL:"Échec",NON_COMPLIANT:"Non conforme",CRITICAL:"Critique",HIGH:"Élevée",NOT_APPLICABLE:"Non applicable"};
const progress = row => row.progress || labels[row.status] || row.status || "À renseigner";
const references = row => [row.reference,row.req].filter(Boolean).join(" · ").replaceAll("\n"," · ");
const day = value => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleDateString("fr-FR",{timeZone:"UTC"}) : dash;
const searchable = value => String(value || "").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();

export function registerRows(actions, filters, sorting) {
  const needle = searchable(filters.query).trim();
  const [key,direction] = sorting;
  const cell = row => key === "reference" ? references(row) : key === "status" ? progress(row) : row[key] || "";
  return actions.filter(row =>
    (!filters.priority || row.priority===filters.priority) &&
    (!filters.role || row.responsible===filters.role) &&
    (!filters.progress || progress(row)===filters.progress) &&
    (!needle || searchable([row.id,row.title,references(row),row.finding,row.description,row.action,row.owner].join(" ")).includes(needle))
  ).sort((a,b) => {
    const left = cell(a);
    const right = cell(b);
    if (key === "priority") return (priorityRank(left)-priorityRank(right))*direction || a.id.localeCompare(b.id);
    return (!left && right ? 1 : left && !right ? -1 : String(left).localeCompare(String(right),"fr",{numeric:true})*direction)
      || a.id.localeCompare(b.id);
  });
}

export function bindActionRegister({root,api,mission,control,proofUrl,draftRows}) {
  const get = id => root.querySelector("#actionRegister"+id);
  const detail = get("Detail");
  const version = get("Version");
  const filter = {query:get("Search"),priority:get("Priority"),role:get("Role"),progress:get("Progress")};
  const make = (name,value) => {
    const element = root.ownerDocument.createElement(name);
    if (value != null) element.textContent = value;
    return element;
  };
  let actions = [];
  let scope = "";
  let requestNumber = 0;
  let page = 0;
  let sort = ["priority",1];
  const size = 15;
  const select = (field,values,blank,current=field.value) => {
    field.replaceChildren(new Option(blank,""),...values.map(value=>new Option(value,value)));
    field.value = values.includes(current) ? current : "";
  };
  const status = text => { get("Status").textContent = text; };
  const clear = () => {
    actions = [];
    for (const field of Object.values(filter)) field.value = "";
    render();
  };

  function render() {
    const rows = registerRows(actions,Object.fromEntries(Object.entries(filter).map(([key,field])=>[key,field.value])),sort);
    page = Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
    for (const th of get("Header").querySelectorAll("th")) {
      if (th.dataset.key === sort[0]) th.setAttribute("aria-sort",sort[1] === 1 ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    }
    const body = get("Rows");
    body.replaceChildren();
    for (const row of rows.slice(page*size,(page+1)*size)) {
      const tr = body.insertRow();
      const button = make("button",row.id);
      button.type = "button";
      button.className = "registerActionLink";
      button.setAttribute("aria-label",`Ouvrir ${row.id} · ${row.title}`);
      button.onclick = () => open(row,button);
      tr.insertCell().append(button);
      for (const value of [references(row),row.title,row.priority,row.owner || row.responsible,day(row.deadline),progress(row),row.coverage,day(row.updated_at)]) {
        tr.insertCell().textContent = value || dash;
      }
    }
    get("Page").textContent = rows.length ? `${page*size+1}–${Math.min((page+1)*size,rows.length)} sur ${rows.length} actions` : "Aucune action pour cette sélection.";
    get("Previous").disabled = page === 0;
    get("Next").disabled = (page+1)*size >= rows.length;
  }

  function showActions(rows) {
    actions = rows;
    for (const [key,values,blank] of [
      ["priority",rows.map(row=>row.priority),"Toutes"],
      ["role",rows.map(row=>row.responsible),"Tous"],
      ["progress",rows.map(progress),"Tous"]
    ]) select(filter[key],[...new Set(values.filter(Boolean))].sort(),blank);
    const ranked = rows.filter(row=>/^P0\b/.test(row.priority)).length;
    const unranked = rows.filter(row=>row.priority==="À arbitrer").length;
    status(`${rows.length} actions · ${ranked} P0 enregistrées ou proposées · ${unranked} priorités à décider${version.value ? " · Version historique en lecture seule" : ""}`);
    render();
  }

  async function load() {
    const id = mission();
    const ownRequest = ++requestNumber;
    if (!id) { clear(); return; }
    if (scope !== id) {
      scope = id;
      version.replaceChildren(new Option("Registre actuel",""));
      clear();
    } else {
      actions = [];
      render();
    }
    const selected = version.value;
    const query = `?mission_id=${encodeURIComponent(id)}`;
    get("Reload").disabled = true;
    status("Chargement des actions…");
    try {
      const [model,versions] = await Promise.all([
        api(selected ? `/api/reports${query}&report_id=${encodeURIComponent(selected)}` : `/api/action-register${query}`),
        api(`/api/reports${query}&versions=1`)
      ]);
      if (ownRequest!==requestNumber || id!==mission()) return;
      version.replaceChildren(new Option("Registre actuel",""),...versions.map(item=>new Option(`${item.report_number} · ${day(item.generated_at)}`,item.id)));
      version.value = selected;
      showActions(selected ? consolidatedActions(model) : model.actions);
      if (!selected && draftRows()) status(get("Status").textContent+" · Anciennes priorités locales conservées dans le brouillon. Elles seront reprises à la prochaine génération.");
    } catch(error) {
      if (ownRequest===requestNumber && id===mission()) status(error.message);
    } finally {
      if (ownRequest===requestNumber) get("Reload").disabled = false;
    }
  }

  function open(row, trigger) {
    get("Title").textContent = `${row.id} · ${row.title}`;
    const body = get("Body");
    body.replaceChildren();
    const info = make("dl");
    info.className = "registerDetailGrid";
    for (const [label,value] of [
      ["Références",references(row)],["Exigence réglementaire",row.requirement],["Source normative",row.source],
      ["Constat d’audit",[row.finding,row.description].filter(Boolean).join("\n")],
      ["Qualification de l’écart",labels[row.qualification] || row.qualification],["Action corrective attendue",row.action],["Suivi du scénario associé",row.follow_up],
      ["Preuves attendues",row.evidence],["Couverture probatoire",row.coverage],["Réponse de l’audité",row.reply],
      ["Critères d’acceptation",row.criteria],["Résultats des contre-tests",row.countertest],
      ["Décision de clôture",row.closure],["Priorité",`${row.priority} · ${row.priority_review}`],
      ["Formulation précédemment enregistrée",row.previous_wording]
    ]) {
      if (value || !["Suivi du scénario associé","Formulation précédemment enregistrée"].includes(label)) {
        const section = make("div");
        section.append(make("dt",label),make("dd",value || "Non renseigné"));
        info.append(section);
      }
    }
    body.append(info,make("h4","Contrôles et pièces associés"));
    const links = make("ul");
    for (const ref of row.controlLinks || row.questionIds) {
      const item = make("li");
      const button = make("button",`Ouvrir le contrôle · ${ref.label || references(row)}`);
      button.className = "secondary";
      button.type = "button";
      button.onclick = () => { detail.close(); control(ref.id || ref); };
      item.append(button);
      links.append(item);
    }
    for (const proof of row.proofs) {
      const item = make("li");
      const anchor = make("a",`${proof.number} · ${proof.original_name}`);
      anchor.href = proofUrl(proof);
      anchor.target = "_blank";
      anchor.rel = "noopener";
      item.append(anchor);
      links.append(item);
    }
    body.append(links.childElementCount ? links : make("p","Aucun contrôle ou document associé."));
    const history = make("details");
    history.append(make("summary",`Historique · ${row.history.length}`));
    const entries = make("ul");
    for (const event of row.history) {
      const tracking = event.details?.fields;
      const text = tracking ? ["Pilotage confirmé",event.details.priority,tracking.responsible,tracking.owner,tracking.deadline,tracking.progress].filter(Boolean).join(" · ") : event.event_type;
      entries.append(make("li",[day(event.created_at),event.actor,text].filter(Boolean).join(" · ")));
    }
    history.append(entries);
    body.append(history);
    if (!version.value) body.append(trackingForm(row));
    detail.onclose = () => trigger.isConnected && trigger.focus();
    detail.showModal();
  }

  function trackingForm(row) {
    const form = make("form");
    form.className = "registerTracking";
    form.append(make("h4","Pilotage de l’action"));
    const grid = make("div");
    grid.className = "registerFilters";
    const field = (name,label,element) => {
      const wrapper = make("label",label);
      element.name = name;
      wrapper.append(element);
      grid.append(wrapper);
      return element;
    };
    const priority = field("priority","Priorité à valider",make("select"));
    priority.replaceChildren(new Option(`Conserver · ${row.priority}`,"KEEP"),
      new Option("À arbitrer",""),...["P0","P1","P2"].map(value=>new Option(value,value)));
    select(field("responsible","À la charge de",make("select")),roles,"À renseigner",row.responsible);
    const owner = field("owner","Responsable",make("input"));
    owner.maxLength = 160;
    owner.value = row.owner || "";
    const date = field("deadline","Échéance",make("input"));
    date.type = "date";
    date.value = row.deadline || "";
    select(field("progress","Avancement",make("select")),progresses,"Reprendre l’état du constat",row.progress);
    const confirmation = make("label","Je confirme ces informations de pilotage.");
    const check = make("input");
    check.type = "checkbox";
    check.required = true;
    confirmation.prepend(check);
    const submit = make("button","Confirmer et enregistrer");
    submit.type = "submit";
    const message = make("p");
    message.setAttribute("role","status");
    form.append(grid,confirmation,submit,message);
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || mission()!==scope) return;
      const id = scope;
      submit.disabled = true;
      try {
        const result = await api("/api/action-register",{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({...Object.fromEntries(new FormData(form)),mission_id:id,action_id:row.id,revision:row.revision,confirmed:check.checked})});
        if (mission()!==id) return;
        detail.close();
        showActions(result.actions);
        status(get("Status").textContent+" · Pilotage enregistré.");
        get("Reload").focus();
      } catch(error) {
        message.textContent = error.message;
      } finally { submit.disabled = false; }
    };
    return form;
  }

  const header = get("Header").insertRow();
  for (const [key,label] of columns) {
    const th = make("th");
    const button = make("button",label);
    th.scope = "col";
    th.dataset.key = key;
    button.type = "button";
    button.onclick = () => { sort = [key,sort[0]===key ? -sort[1] : 1]; page=0; render(); };
    th.append(button);
    header.append(th);
  }
  for (const field of Object.values(filter)) field.oninput = () => { page=0; render(); };
  get("Previous").onclick = () => { page--; render(); };
  get("Next").onclick = () => { page++; render(); };
  get("Reload").onclick = load;
  version.onchange = () => { page=0; load(); };
  get("Close").onclick = () => detail.close();
  detail.onclick = event => {
    if (event.target!==detail) return;
    const rect = detail.getBoundingClientRect();
    if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) detail.close();
  };
  return {load};
}
