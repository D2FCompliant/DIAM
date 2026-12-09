const $ = id => document.getElementById(id);
const invite = new URLSearchParams(location.search).get("invite") || "";
const query = `?invite=${encodeURIComponent(invite)}`;
let generation = 0;

async function api(path, options = {}) {
  const res = await fetch(`/api/portal/${path}${query}`,{cache:"no-store",...options});
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "The operation could not be completed.");
  return body;
}

function node(tag, value) {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  return el;
}

function historyEntry(reply) {
  return node("li",`${new Date(reply.submitted_at).toLocaleString()} — ${reply.message || ""}${reply.hasEvidence ? " · Evidence received" : ""}`);
}

function findingPanel(finding,replies,defaultLanguage,epoch) {
  const details = node("details");
  details.id = `finding-${finding.id}`;
  const summary = node("summary", [finding.reference,finding.number,finding.title].filter(Boolean).join(" · "));
  const content = node("div");
  content.className = "findingContent";
  const status = ({OPEN:"Open",IN_REVIEW:"Under review",CLOSED:"Closed"})[finding.status];
  if (status) content.append(node("p",status));
  if (finding.summary) content.append(node("h3","Audit finding (original wording)"),node("p",finding.summary));
  if (finding.recommendation) content.append(node("h3","Required action (original wording)"),node("p",finding.recommendation));
  const history = node("ul");
  history.className = "history";
  history.append(...replies.map(historyEntry));
  const form = node("form");
  form.innerHTML = `<label>Response<textarea name="message" maxlength="15000" rows="4"></textarea></label>
    <label>Response language<select name="language"><option value="en">English</option><option value="fr">Français</option><option value="nl">Nederlands</option><option value="de">Deutsch</option><option value="es">Español</option><option value="it">Italiano</option></select></label>
    <label>Evidence file (PDF, PNG, JPEG, XML, JSON, CSV, TXT or LOG, up to 10 MB)<input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.xml,.json,.csv,.txt,.log"></label>
    <button>Submit response or evidence</button><p role="status"></p>`;
  form.elements.language.value = ["en","fr","nl","de","es","it"].includes(defaultLanguage) ? defaultLanguage : "en";
  let submissionId = crypto.randomUUID();
  form.addEventListener("input",()=>{submissionId=crypto.randomUUID();});
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    const feedback = form.querySelector("[role=status]");
    button.disabled = true;
    const data = new FormData(form);
    data.set("submission_id",submissionId);
    if (data.get("file")?.size > 10*1024*1024) {
      feedback.textContent = "The evidence file exceeds 10 MB.";
      button.disabled = false;
      return;
    }
    try {
      const receipt = await api(`findings/${finding.id}/reply`,{method:"POST",body:data});
      if (epoch !== generation) return;
      history.prepend(historyEntry({...receipt,message:data.get("message"),hasEvidence:Boolean(data.get("file")?.name)}));
      form.reset();
      form.elements.language.value = data.get("language");
      submissionId=crypto.randomUUID();
      feedback.textContent = "Submission received.";
    } catch (error) { feedback.textContent = error.message; }
    finally { button.disabled = false; }
  };
  content.append(node("h3","Your submissions"),history,form);
  details.append(summary,content);
  return details;
}

async function loadWorkspace() {
  const epoch = ++generation;
  const data = await api("workspace");
  if (epoch !== generation || data.invite !== invite) return;
  $("clientName").textContent = data.client_name;
  $("reference").textContent = data.report_number;
  $("report").href = `/api/portal/report${query}`;
  $("plan").hidden = !data.actionPlan.length;
  $("actions").replaceChildren(...data.actionPlan.map(row=>{
    const item = node("li",`${row.priority} · ${row.reference} — ${row.action}`);
    const related = data.findings.filter(f=>f.reference===row.reference ||
      (row.reference.endsWith(".x") && f.reference?.startsWith(row.reference.slice(0,-1))));
    for (const finding of related) {
      const link = node("a",`Open ${finding.reference}`);
      link.href = `#finding-${finding.id}`;
      link.className = "findingLink";
      link.onclick = () => { document.getElementById(`finding-${finding.id}`).open = true; };
      item.append(link);
    }
    return item;
  }));
  $("findingCount").textContent = `${data.findings.length} findings in the published version, including closed items.`;
  $("findings").replaceChildren(...data.findings.map(finding=>findingPanel(finding,data.replies.filter(reply=>reply.finding_id===finding.id),data.language,epoch)));
  $("pageStatus").textContent = "";
  $("login").hidden = true;
  $("workspace").hidden = false;
  $("logout").hidden = false;
}

$("signIn").onsubmit = async event => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  button.disabled = true;
  try {
    const data = new FormData(event.target);
    await api("login",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({invite,code:data.get("code"),email:data.get("email")})});
    event.target.reset();
    await loadWorkspace();
  } catch (error) { $("pageStatus").textContent = error.message; }
  finally {button.disabled = false;}
};
$("logout").onclick = async () => {
  try {
    await api("logout",{method:"POST"});
    generation++;
    $("workspace").hidden = true;
    $("report").removeAttribute("href");
    $("findings").replaceChildren();
    $("actions").replaceChildren();
    $("logout").hidden = true;
    $("login").hidden = false;
    $("pageStatus").textContent = "Signed out.";
  } catch (error) { $("pageStatus").textContent = error.message; }
};
if (invite) loadWorkspace().catch(()=>{});
else {
  $("signIn").hidden = true;
  $("invitationHelp").textContent = "Open the current invitation sent by D2F Compliant.";
}
