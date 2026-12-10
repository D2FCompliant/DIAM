import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
import {translateAuditText, translationSegments} from "../public/report-client-edition.mjs";

const id = n => `00000000-0000-4000-a000-${String(n).padStart(12,"0")}`;
const [tenant, mission, otherMission, report, otherReport, question, wrongQuestion] = [1,2,3,4,5,6,7].map(id);
const payload = {template:{id:"D2F-PA-STRUCTURED",version:"1.6.0"},mission:{id:mission,client_language:"en",client_access_token:"private-fixture"}};

test("the report upload binds distinct document types to the exact snapshot and is retryable", async () => {
  const data = {
    diam_tenants:[{id:tenant}], diam_missions:[mission,otherMission].map(id=>({id,tenant_id:tenant})),
    diam_reports:[
      {id:report,mission_id:mission,tenant_id:tenant,report_number:"RAP-FIXTURE",payload},
      {id:otherReport,mission_id:otherMission,tenant_id:tenant,payload}
    ],
    diam_questions:[
      {id:question,reference:"DGFiP-RAPPORT",mission_id:mission,tenant_id:tenant},
      {id:wrongQuestion,reference:"DGFiP-3.3",mission_id:mission,tenant_id:tenant}
    ],
    diam_evidences:[], diam_audit_events:[]
  };
  const originalFetch = globalThis.fetch;
  let uploads = 0;
  globalThis.fetch = async (url, options={}) => {
    const {hostname, pathname, searchParams:q} = new URL(url);
    assert.notEqual(hostname,"api.openai.com");
    if (pathname.startsWith("/storage/")) {
      uploads++;
      return Response.json({});
    }
    const table = pathname.split("/").at(-1);
    const rows = data[table] ||= [];
    if (table === "diam_tenants") return Response.json(rows);
    if (options.method === "POST") {
      const row = {id:id(100+rows.length), ...JSON.parse(options.body)};
      if (q.has("on_conflict") && rows.some(old=>old.id === row.id)) return Response.json([]);
      rows.unshift(row);
      return Response.json([row]);
    }
    return Response.json(rows.filter(row=>[...q].every(([key,value])=>!value.startsWith("eq.") || row[key] === value.slice(3))));
  };
  const env = {DIAM_AUTH_DISABLED:"true",SUPABASE_URL:"https://db.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixture",OPENAI_API_KEY:"fixture"};
  const call = (path, options) => worker.fetch(new Request("http://localhost"+path,options),env);
  const deposit = ({reportId=report,control=question,kind="SIGNED_PDF",bytes="%PDF-1.7"}={}) => {
    const form = new FormData();
    form.set("file",new File([bytes],"rapport.pdf",{type:"application/pdf"}));
    form.set("mission_id",mission);
    form.set("question_id",control);
    form.set("report_id",reportId);
    form.set("report_document_kind",kind);
    return call("/api/evidences",{method:"POST",body:form});
  };
  try {
    assert.equal((await deposit({reportId:otherReport})).status,400);
    assert.equal((await deposit({control:wrongQuestion})).status,400);
    assert.equal((await deposit({bytes:"Fichier texte"})).status,400);
    assert.equal(uploads,0);
    const first = await deposit();
    assert.equal(first.status,201,await first.clone().text());
    assert.equal((await first.json()).report_document.kind,"SIGNED_PDF");
    assert.equal((await deposit()).status,200);
    assert.equal(uploads,1);
    assert.equal((await deposit({kind:"CLIENT_PDF"})).status,200);
    const saved = await (await call(`/api/reports?mission_id=${mission}&report_id=${report}`)).json();
    assert.equal(saved.mission.client_access_token,undefined);
    assert.equal(data.diam_reports.find(row=>row.id===report).payload.mission.client_access_token,"private-fixture");
    assert.deepEqual(saved.report_documents.map(item=>item.kind).sort(),["CLIENT_PDF","SIGNED_PDF"]);
    assert.equal(data.diam_findings?.length || 0,0);
    assert.equal((await call("/api/reports/client-edition",{method:"POST"})).status,404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("local English translation preserves long annex inputs and normalizes the DGFiP term", async () => {
  const text = "a".repeat(13500);
  const parts = translationSegments(text);
  assert.equal(parts.join(""),text);
  assert.ok(parts.every(part=>part.length<=7000));
  assert.equal(await translateAuditText("Plateforme agréée","en",async text=>{
    assert.equal(text,"Plateforme agréée");
    return "Accredited platform";
  }),"approved platform");
});

test("lifecycle campaign distinguishes 53 preparations from verified results", async () => {
  const {blankLifecycle, assessLifecycle} = await import("../public/lifecycle.mjs");
  const {lifecycleCampaignSummary} = await import("../public/lifecycle-ui.mjs");
  const {lifecycleCaseProgress, structuredReportHtml} = await import("../public/report-template.mjs");
  const dossier = blankLifecycle("mission");
  for (const test of dossier.tests) test.initial_state = "Scénario prévu";
  const assessment = assessLifecycle(dossier);
  assert.equal(assessment.tests.length,53);
  assert.ok(assessment.tests.every(test=>lifecycleCaseProgress(test)==="Scénario préparé — résultat opérationnel à documenter"));
  assert.match(lifecycleCampaignSummary(assessment),/53\/53 scénarios préparés · 0\/53 cas démontrés/);
  const report = structuredReportHtml({lifecycle:{dossier,assessment}});
  const detail = report.split("5.4 Corrélation")[1].split("5.5 Encaissement")[0];
  assert.match(detail,/PAR-1/);
  assert.match(detail,/Scénario préparé — résultat opérationnel à documenter/);
  assert.doesNotMatch(detail,/Non évalué/);
  dossier.tests[0].observed = "Trace observée";
  assert.equal(lifecycleCaseProgress(assessLifecycle(dossier).tests[0]),"Résultat à étayer");
});

test("a valid Cyber review date is recognized independently of the reviewer", async () => {
  const {blankCyber, assessCyber, cyberReviewIssues} = await import("../public/cyber.mjs");
  const dossier = blankCyber("mission");
  dossier.tests[0].reviewed_at = "2026-12-09";
  const issues = assessCyber(dossier).tests[0].missing;
  assert.ok(issues.includes("Auditeur ayant effectué la revue à renseigner."));
  assert.ok(issues.every(message=>!message.startsWith("Date de revue")));
  assert.deepEqual(cyberReviewIssues({reviewer:"Eric Example",reviewed_at:"2026-12-09T14:15:00Z"}),[]);
  assert.match(cyberReviewIssues({reviewer:"Eric Example",reviewed_at:"2026-02-30"})[0],/Date de revue invalide/);
});

test("the translation download only accepts pinned static assets and sends no request headers upstream", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url,options});
    return new Response("model");
  };
  try {
    const origin = "https://diam.test";
    const path = "/api/translation-models/fren/vocab.fren.spm";
    assert.equal((await worker.fetch(new Request(origin+"/api/translation-models/unknown"),{})).status,404);
    assert.equal(calls.length,0);
    const result = await worker.fetch(new Request(origin+path,{headers:{cookie:"fixture"}}),{});
    assert.equal(await result.text(),"model");
    assert.deepEqual(calls,[{url:"https://bergamot.s3.amazonaws.com/models/fren/vocab.fren.spm",options:{redirect:"manual"}}]);
    assert.doesNotMatch(result.headers.get("content-security-policy"),/wasm-unsafe-eval/);
  } finally {
    globalThis.fetch=originalFetch;
  }
});

test("English audit labels bypass defective machine wording and protected literals survive destructive masking", async () => {
  const lead = "Patrice GLEIZES";
  const file = "ADEMICO-PA Hébergement v1.11.pdf";
  const hash = "a".repeat(64);
  for (const [source, target] of [
    ["3. Méthode d’audit et chaîne probatoire", "3. Audit methodology and audit evidence chain"],
    ["5.2 Statuts obligatoires", "5.2 Mandatory statuses"],
    ["Encaissée", "Payment received"],
    ["Qualification de l’hébergement", "Cloud hosting qualification"]
  ]) {
    assert.equal(await translateAuditText(source,"en",()=>assert.fail("The published wording should be reused")),target);
  }
  const refs = ["DGFiP-A5","ISO/IEC 27001:2022","XP Z12-012","Factur-X","Bleu",lead,file,hash,"EVD-2026-CF4FA5D5"];
  const source = `Rapport ${refs.join(" / ")} terminé`;
  const output = await translateAuditText(source,"en",async text=>{
    assert.ok(!refs.some(ref=>text.includes(ref)));
    return /ZXQ/.test(text) ? "Corrupted placeholders" : {"Rapport":"Report","terminé":"completed"}[text];
  },[lead,file]);
  assert.equal(output,`Report ${refs.join(" / ")} completed`);
});

test("a PA report snapshots and renders ranked actions separately from the planned audit schedule", async () => {
  const {readInterimDetails} = await import("../public/report-interim.mjs");
  const {structuredReportHtml,standaloneReport,REPORT_TEMPLATE} = await import("../public/report-template.mjs");
  const input = readInterimDetails({actionPlan:"P1 | DGFiP-3.9 | Tester les cycles de vie.\nP0 | DGFiP-A5 | Vérifier le périmètre.",auditedFrom:"2026-12-09",auditedUntil:"2026-12-10"});
  const out = {template:REPORT_TEMPLATE,mission:{audit_period:"[2026-12-01,2027-01-01)"},
    interim:input,report:{report_number:"RAP-2026-8B656C97"}};
  const report = structuredReportHtml(out);
  const plan = report.split('id="pa-chapter-9"')[1].split("</section>")[0];
  assert.match(plan, /Plan d’actions consolidé/);
  assert.ok(plan.indexOf("DGFiP-A5") < plan.indexOf("DGFiP-3.9"));
  assert.match(report,/Période prévisionnelle de la mission<\/td><td>2026-12-01 au 2026-12-31/);
  assert.match(report,/Période effectivement auditée<\/td><td>2026-12-09 au 2026-12-10/);
  assert.match(standaloneReport(out),/<head>[\s\S]*@bottom-left[\s\S]*<\/head><body>/);
  assert.throws(()=>readInterimDetails({actionPlan:"P9 | DGFiP-A5 | Action"}),/Plan d’actions invalide/);
});
