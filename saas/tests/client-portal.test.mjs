import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {handleClientPortal, manageClientPublication} from "../worker/client-portal.mjs";
import {sha256} from "../worker/lifecycle-store.mjs";

const origin = "https://diam.test";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const tenant = {id:id(1)}, mission = {id:id(2)}, reportId = id(3), pdfId=id(4);
const email = "reviewer@example.test";
const env = {DIAM_SESSION_SECRET:"test-only-fixture"};
const bytes = new TextEncoder().encode("%PDF-1.4\nFictional test report\n%%EOF");
const sign = (secret,value)=>createHmac("sha256",secret).update(value).digest("hex");
const readCookie = (req,key)=>req.headers.get("cookie")?.split("; ").find(v=>v.startsWith(key+"="))?.slice(key.length+1)||"";

async function setup() {
  let n=50;
  const report = {id:reportId,tenant_id:tenant.id,mission_id:mission.id,report_number:"RAP-2026-00000001",
    payload:{mission:{client_language:"en"},client:{name:"Fictional"},
      interim:{action_plan:[{priority:"P0",reference:"Control-1",action:"Provide an example"}]},
      chain:[{constat_id:id(5),constat:"CST-1",reference:"Control-1",statut_constat:"OPEN",recommandation:"Send an example",
        analyse_auditeur:"PRIVATE_INTERNAL_NOTE"},{constat_id:id(6),constat:"CST-2",reference:"Control-2",statut_constat:"CLOSED"}]}};
  const tables = {
    diam_reports:[report],
    diam_audit_events:[{id:id(n++),tenant_id:tenant.id,mission_id:mission.id,object_type:"REPORT",object_id:reportId,
      event_type:"REPORT_DOCUMENT_ATTACHED",details:{id:pdfId,kind:"CLIENT_PDF"}}],
    diam_evidences:[{id:pdfId,tenant_id:tenant.id,mission_id:mission.id,storage_path:`${tenant.id}/${mission.id}/report.pdf`,
      mime_type:"application/pdf",sha256:await sha256(bytes)}],
    diam_findings:[{id:id(5),tenant_id:tenant.id,question_id:id(7)},{id:id(6),tenant_id:tenant.id,question_id:id(8)},
      {id:id(9),tenant_id:tenant.id,question_id:id(10)}],
    diam_questions:[{id:id(7),tenant_id:tenant.id,mission_id:mission.id},{id:id(8),tenant_id:tenant.id,mission_id:mission.id},
      {id:id(10),tenant_id:tenant.id,mission_id:id(11)}],
    diam_client_replies:[],
    diam_finding_evidences:[]
  };
  const files=new Map([[tables.diam_evidences[0].storage_path,bytes]]);
  const db={
    async select(table,query) {
      const params=new URLSearchParams(query);
      let rows=tables[table].filter(row=>[...params].every(([key,value])=>{
        if (value.startsWith("eq.")) return String(row[key])===value.slice(3);
        if (value.startsWith("in.(")) return value.slice(4,-1).split(",").includes(row[key]);
        return true;
      }));
      if (params.get("order")?.startsWith("created_at")) rows=[...rows].reverse();
      return params.get("limit") ? rows.slice(0,Number(params.get("limit"))) : rows;
    },
    async insert(table,row) {
      if (table==="diam_evidences" && tables[table].some(existing=>
        ["tenant_id","mission_id","sha256"].every(column=>existing[column]===row[column]))) {
        throw new Error("Duplicate evidence hash in mission");
      }
      const value={id:id(n++),submitted_at:new Date().toISOString(),...row};
      tables[table].push(value);
      return value;
    },
    async insertIfAbsent(table,row,key) {
      if (tables[table].some(existing=>key.split(",").every(column=>existing[column]===row[column]))) return null;
      return db.insert(table,row);
    },
    async downloadFromBucket(_bucket,path) {
      if (!files.has(path)) throw new Error("Missing fixture");
      return files.get(path);
    },
    async upload(path,value) {
      if (files.has(path)) throw new Error("Duplicate fixture");
      files.set(path,value);
    }
  };
  function request(path, method="GET", body, cookie="", base=origin) {
    const headers={origin:base,cookie};
    if (body && !(body instanceof FormData)) {
      headers["content-type"]="application/json";
      body=JSON.stringify(body);
    }
    return new Request(origin+path,{method,headers,body});
  }
  const portal = req=>handleClientPortal({request:req,env,db,sign,safeEqual:(a,b)=>a===b,readCookie});
  const admin = (body,check=()=>{})=>manageClientPublication({request:request("/api/client-publication","POST",body),
    env,db,tenant,who:"owner@example.test",ensureMission:async()=>mission,requireAdmin:check,sign});
  const publish = async ()=> (await admin({mission_id:mission.id,report_id:reportId,evidence_id:pdfId,email})).json();
  const login = async (invite,code,recipient=email)=>portal(request("/api/portal/login","POST",{invite,code,email:recipient}));
  const connect = async ()=>{
    const publication=await publish(), invitation=new URL(publication.link).searchParams.get("invite");
    const session=await login(invitation,publication.code);
    return {publication,invitation,cookie:session.headers.get("set-cookie").split(";")[0],headers:session.headers};
  };
  return {tables,files,request,portal,admin,publish,login,connect};
}

test("secure portal only exposes the approved report, the priority plan and every published finding",async()=>{
  const {request,portal,connect}=await setup();
  const grant=await connect();
  assert.equal(grant.publication.link.includes(grant.publication.code),false);
  assert.match(grant.headers.get("set-cookie"),/HttpOnly; Secure; SameSite=Strict/);
  const data=await (await portal(request(`/api/portal/workspace?invite=${grant.invitation}`,"GET",undefined,grant.cookie))).json();
  assert.deepEqual(data.findings.map(row=>row.status),["OPEN","CLOSED"]);
  assert.equal(data.actionPlan[0].priority,"P0");
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE_INTERNAL_NOTE|code_hash/);
  const pdf=await portal(request(`/api/portal/report?invite=${grant.invitation}`,"GET",undefined,grant.cookie));
  assert.equal(pdf.headers.get("content-type"),"application/pdf");
  assert.equal(pdf.headers.get("cache-control"),"no-store");
  assert.deepEqual(new Uint8Array(await pdf.arrayBuffer()),bytes);
});

test("a forwarded link, wrong recipient, cross-invitation access and revoked sessions are denied",async()=>{
  const {request,portal,admin,login,connect}=await setup();
  const grant=await connect();
  await assert.rejects(()=>portal(request(`/api/portal/workspace?invite=${grant.invitation}`)),{status:403});
  await assert.rejects(()=>login(grant.invitation,"0".repeat(32)),{status:403});
  await assert.rejects(()=>login(grant.invitation,grant.publication.code,"other@example.test"),{status:403});
  await assert.rejects(()=>portal(request(`/api/portal/report?invite=${id(30)}`,"GET",undefined,grant.cookie)),{status:403});
  await assert.rejects(()=>portal(request(`/api/portal/workspace?invite=${grant.invitation}`,"GET",undefined,grant.cookie+"0")),{status:403});
  await admin({mission_id:mission.id,revoke:true});
  await assert.rejects(()=>portal(request(`/api/portal/workspace?invite=${grant.invitation}`,"GET",undefined,grant.cookie)),{status:403});
});

test("publication requires an authorized auditor and a PDF attached to the exact report version",async()=>{
  const {admin}=await setup();
  const valid={mission_id:mission.id,report_id:reportId,evidence_id:pdfId,email};
  await assert.rejects(()=>admin(valid,()=>{throw new Error("owner required");}),/owner required/);
  await assert.rejects(()=>admin({...valid,report_id:id(30)}),{status:400});
  await assert.rejects(()=>admin({...valid,evidence_id:id(30)}),{status:400});
});

test("client replies and evidence are restricted to published findings, safe to retry and attributed to the recipient",async()=>{
  const {request,portal,connect,tables}=await setup();
  const grant=await connect();
  const path = finding=>`/api/portal/findings/${finding}/reply?invite=${grant.invitation}`;
  const form = new FormData();
  form.set("submission_id",id(18));
  form.set("message","Corrective action documented.");
  form.set("language","en");
  form.set("file",new File([bytes],"action.pdf"));
  await assert.rejects(()=>portal(request(path(id(9)),"POST",form,grant.cookie)),{status:404});
  await assert.rejects(()=>portal(request(path(id(5)),"POST",form,grant.cookie,"https://other.example")),{status:403});
  const created=await portal(request(path(id(5)),"POST",form,grant.cookie));
  assert.equal(created.status,201);
  const retry=await portal(request(path(id(5)),"POST",form,grant.cookie));
  assert.equal(retry.status,200);
  assert.equal(tables.diam_client_replies.length,1);
  assert.equal(tables.diam_client_replies[0].submitted_by,email);
  assert.equal(tables.diam_client_replies[0].translation_validated,false);
  assert.equal(tables.diam_finding_evidences.length,1);
  assert.equal(tables.diam_evidences.length,1);
  assert.equal(tables.diam_client_replies[0].evidence_id,pdfId);
  assert.equal(tables.diam_finding_evidences[0].evidence_id,pdfId);
  form.set("submission_id",id(19));
  form.set("file",new File(["invalid"],"forged.pdf"));
  await assert.rejects(()=>portal(request(path(id(5)),"POST",form,grant.cookie)),{status:400});
});

test("operational audit evidence is retained byte for byte without inline rendering",async()=>{
  const {request,portal,connect,tables,files}=await setup();
  const grant=await connect();
  const path=`/api/portal/findings/${id(5)}/reply?invite=${grant.invitation}`;
  const examples=[
    ["invoice.xml","<?xml version=\"1.0\"?><Invoice/>"],
    ["events.json","{\"status\":200}"],
    ["events.csv","id,status\r\n42,200\r\n"],
    ["events.log","2026-12-09 Evidence receipt\n"]
  ];
  for (const [index,[name,content]] of examples.entries()) {
    const form=new FormData();
    form.set("submission_id",id(index+30));
    form.set("language","en");
    form.set("file",new File([content],name));
    assert.equal((await portal(request(path,"POST",form,grant.cookie))).status,201);
    const file=tables.diam_evidences.at(-1);
    assert.equal(file.mime_type,"application/octet-stream");
    assert.equal(new TextDecoder().decode(files.get(file.storage_path)),content);
  }
  const form=new FormData();
  form.set("submission_id",id(40));
  form.set("language","en");
  form.set("file",new File([new Uint8Array([0,255,2])],"bad.csv"));
  await assert.rejects(()=>portal(request(path,"POST",form,grant.cookie)),{status:400});
});
