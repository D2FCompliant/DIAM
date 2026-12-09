import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
import {translationBatches, translationSegments} from "../public/report-client-edition.mjs";

const id = n => `00000000-0000-4000-a000-${String(n).padStart(12,"0")}`;
const [tenant, mission, otherMission, report, otherReport, question, wrongQuestion] = [1,2,3,4,5,6,7].map(id);
const payload = {template:{id:"D2F-PA-STRUCTURED",version:"1.6.0"},mission:{id:mission,client_language:"en"}};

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
  let translations = 0, uploads = 0;
  globalThis.fetch = async (url, options={}) => {
    const {hostname, pathname, searchParams:q} = new URL(url);
    if (hostname === "api.openai.com") {
      const body = JSON.parse(options.body);
      assert.equal(body.store,false);
      assert.match(body.instructions,/approved platform \(PA\)/);
      assert.match(body.instructions,/audit finding/);
      assert.deepEqual(JSON.parse(body.input),["Constat d’audit"]);
      translations++;
      return Response.json({output:[{content:[{type:"output_text",text:'{"translations":["Audit finding"]}'}]}]});
    }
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
  const translate = reportId => call("/api/reports/client-edition",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({mission_id:mission,report_id:reportId,segments:["Constat d’audit"]})
  });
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
    assert.deepEqual(saved.report_documents.map(item=>item.kind).sort(),["CLIENT_PDF","SIGNED_PDF"]);
    assert.equal(data.diam_findings?.length || 0,0);
    assert.equal((await translate(otherReport)).status,404);
    assert.equal(translations,0);
    assert.deepEqual(await (await translate(report)).json(),{translations:["Audit finding"]});
    assert.equal(translations,1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("translation batching keeps long annex text and avoids identical requests", () => {
  const text = "a".repeat(13500);
  const parts = translationSegments(text);
  assert.equal(parts.join(""),text);
  assert.ok(parts.every(part=>part.length<=7000));
  assert.deepEqual(translationBatches(["Constat","Constat","Analyse"]),[["Constat","Analyse"]]);
  assert.ok(translationBatches(parts).every(batch=>batch.join("").length<=7000));
});
