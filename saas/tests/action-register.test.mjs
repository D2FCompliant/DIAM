import test from "node:test";
import assert from "node:assert/strict";
import {consolidatedActions} from "../public/report-actions.mjs";
import {registerRows} from "../public/action-register-ui.mjs";
import {actionPlanWorkbook,actionPlanTranslationStrings} from "../public/report-xlsx.mjs";
import {actionRevisionId,readActionTracking} from "../worker/action-tracking.mjs";

const proof = {id:"p",number:"EVD-UNIQ",original_name:"source.md"};
const model = {
  chain:[{reference:"DGFiP-3.5",question_id:"q",question:"Contrôles réglementaires",constat:"CST-01",constat_id:"f",
    req_references:["REQ-5"],recommandation:"Démontrer l’unicité",statut_constat:"IN_REVIEW",qualification_ecart:"CRITICAL"},
  {reference:"DGFiP-3.9",question_id:"cdv"}],
  lifecycle:{assessment:{tests:[{id:"REJ-6",observed:"Doublon rejeté en aval",follow_up:"Vérifier le blocage en amont",
    effective:"NOT_STARTED",evidence_ids:["EVD-UNIQ"]}]}},
  interim:{action_plan:[{reference:"DGFiP-3.5",priority:"P1",action:"Contrôler le doublon"}],
    coverage:{ready:false,issues:["Représentativité non démontrée"]}},
  evidences:[proof],
  client_replies:[{finding_id:"f",message:"Correctif prévu",evidence_id:"p"}]
};

test("registered priorities and invoice-uniqueness observations are attached without duplicate actions",()=>{
  const actions = consolidatedActions(model);
  assert.equal(actions.length,2);
  const [coverage,unique] = actions;
  assert.equal(coverage.id,"COUVERTURE-01");
  assert.equal(coverage.priority,"P0 proposé");
  assert.equal(coverage.responsible,"D2F");
  assert.equal(unique.priority,"P1");
  assert.equal(unique.req,"REQ-5");
  assert.match(unique.reference,/DGFiP-3.5\nDGFiP-3.9\nREJ-6/);
  assert.equal(unique.previous_wording,"Contrôler le doublon");
  assert.equal(unique.reply,"Correctif prévu");
  assert.deepEqual(unique.proofs,[proof]);
  assert.equal(unique.owner,undefined);
  assert.equal(unique.deadline,undefined);
  const unranked = consolidatedActions({...model,interim:null});
  assert.equal(unranked[0].priority,"À arbitrer");
  assert.equal(unranked[0].qualification,"CRITICAL");
  assert.deepEqual(registerRows(actions,{query:"representativite",role:"D2F"},["priority",1]),[coverage]);
});

test("tracking requires explicit confirmation and does not change findings or stored snapshots",async()=>{
  const inputs={priority:"P0",owner:"Référent qualité",deadline:"2027-01-12",progress:"En cours",responsible:"Audité"};
  assert.throws(()=>readActionTracking(inputs),/Confirmation explicite/);
  assert.throws(()=>readActionTracking({...inputs,confirmed:true,deadline:"2027-02-30"}),/Échéance invalide/);
  assert.throws(()=>readActionTracking({...inputs,confirmed:true,progress:"Clôturé"}),/invalides/);
  assert.equal(Object.hasOwn(readActionTracking({...inputs,confirmed:true,priority:"KEEP"}),"priority"),false);
  const before = consolidatedActions(model);
  const id = await actionRevisionId("tenant","mission","CST-01/1","");
  assert.equal(id,await actionRevisionId("tenant","mission","CST-01/1",""));
  assert.notEqual(id,await actionRevisionId("tenant","mission","CST-01/1",id));
  const updated = {...model,action_events:[{id,created_at:"2026-12-10",details:{action_id:"CST-01/1",...readActionTracking({...inputs,confirmed:true})}}]};
  const current = consolidatedActions(updated).find(row=>row.id==="CST-01/1");
  assert.equal(current.owner,"Référent qualité");
  assert.equal(current.status,"IN_REVIEW");
  assert.equal(current.priority_review,"Priorité validée par l’auditeur");
  assert.equal(consolidatedActions({...updated,action_register:before}),before);
  for (const language of ["fr","en"]) {
    const snapshot = {...updated,action_register:consolidatedActions(updated)};
    const translations = Object.fromEntries(actionPlanTranslationStrings(snapshot).map(text=>[text,`EN ${text}`]));
    const xlsx = new TextDecoder().decode(actionPlanWorkbook(snapshot,{language,translations}));
    assert.match(xlsx,/CST-01\/1/);
    assert.match(xlsx,/Référent qualité/);
    assert.match(xlsx,/2027-01-12/);
    assert.match(xlsx,/EVD-UNIQ · source.md/);
  }
});

test("Worker action tracking is scoped, append-only and rejects competing edits",async()=>{
  const {default:worker} = await import("../worker/index.mjs");
  const {createHmac} = await import("node:crypto");
  const tenant = "00000000-0000-4000-a000-000000000001";
  const mission = "00000000-0000-4000-a000-000000000002";
  const question = "00000000-0000-4000-a000-000000000003";
  const finding = "00000000-0000-4000-a000-000000000004";
  const env = {DIAM_ADMIN_EMAIL:"auditeur@example.invalid",DIAM_ADMIN_PASSWORD:"test-only",
    DIAM_SESSION_SECRET:"test-secret",SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"test-only"};
  const payload = Buffer.from(JSON.stringify({email:env.DIAM_ADMIN_EMAIL,exp:Math.floor(Date.now()/1000)+300})).toString("base64url");
  const cookie = `diam_session=${payload}.${createHmac("sha256",env.DIAM_SESSION_SECRET).update(payload).digest("hex")}`;
  const call = (id=mission,body=null) => worker.fetch(new Request(`https://diam.test/api/action-register?mission_id=${id}`,{
    method:body?"POST":"GET",headers:{cookie,"content-type":"application/json"},
    ...(body?{body:JSON.stringify({...body,mission_id:id})}:{})
  }),env);
  const events = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input,options={})=>{
    const url = new URL(input);
    const table = url.pathname.split("/").at(-1);
    if (table==="diam_tenants") return Response.json([{id:tenant}]);
    if (options.method==="POST") {
      assert.equal(table,"diam_audit_events");
      const record = JSON.parse(options.body);
      assert.equal(record.tenant_id,tenant);
      assert.equal(record.mission_id,mission);
      assert.equal(record.actor,env.DIAM_ADMIN_EMAIL);
      if (events.some(event=>event.id===record.id)) return Response.json([]);
      events.push({...record,created_at:"2026-12-10T12:00:00Z"});
      return Response.json(events.slice(-1));
    }
    if (table==="diam_missions" && url.searchParams.get("id")!==`eq.${mission}`) return Response.json([]);
    return Response.json({
      diam_tenants:[{id:tenant}],diam_missions:[{id:mission}],
      diam_questions:[{id:question,reference:"DGFiP-3.5",title:"Unicité"}],
      diam_findings:[{id:finding,question_id:question,number:"CST-TEST",status:"OPEN",recommendation:"Corriger le doublon"}],
      diam_audit_events: url.searchParams.has("event_type") ? [] : events
    }[table] || []);
  };
  try {
    assert.equal((await call("00000000-0000-4000-a000-000000000099")).status,404);
    const initial = await (await call()).json();
    const edit = {action_id:initial.actions[0].id,revision:"",priority:"P1",owner:"Référent",
      deadline:"",progress:"En cours",responsible:"Audité"};
    assert.equal((await call(mission,edit)).status,400);
    assert.equal(events.length,0);
    edit.confirmed = true;
    const competing = await Promise.all([call(mission,edit),call(mission,{...edit,owner:"Autre"})]);
    assert.deepEqual(competing.map(response=>response.status).sort(),[200,409]);
    assert.equal(events.length,1);
    const after = await (await call()).json();
    assert.equal(after.actions[0].priority,"P1");
    assert.equal(after.actions[0].status,"OPEN");
    assert.equal(after.actions[0].revision,events[0].id);
    assert.equal((await call(mission,edit)).status,409);
  } finally { globalThis.fetch = originalFetch; }
});

test("legacy group priorities attach to constituent actions without creating a duplicate summary row",()=>{
  const data = {
    chain:[
      {reference:"DGFiP-4.1",constat:"CST-41",recommandation:"Vérifier la distinction des transactions"},
      {reference:"DGFiP-4.2",constat:"CST-42",recommandation:"Vérifier les contrôles de paiement"}
    ],
    cyber:{assessment:{tests:[
      {id:"CYB-01",recommendation:"Examiner les preuves d’accès"},
      {id:"CYB-17",recommendation:"Examiner le suivi opérationnel"},
      {id:"CYB-18",recommendation:"Contrôle en dehors du groupe"}
    ]}},
    interim:{action_plan:[
      {priority:"P1",reference:"DGFiP-4.x",action:"Justifier les contrôles e-reporting"},
      {priority:"P1",reference:"CYB-01 à CYB-17",action:"Justifier la couverture Cyber"}
    ]}
  };
  const result = consolidatedActions(data);
  assert.equal(result.length,5);
  assert.equal(result.filter(row=>row.priority==="P1 (groupe)").length,4);
  assert.equal(result.find(row=>row.id==="CYB-18").priority,"À arbitrer");
  assert.match(result.find(row=>row.id==="CYB-17").previous_wording,/Justifier la couverture Cyber/);
  assert.match(result.find(row=>row.id==="CST-42/1").priority_review,/DGFiP-4.x/);
  const tracked = consolidatedActions({...data,action_events:[{id:"revision",details:{action_id:"PLAN-1",priority:"P0"}}]});
  assert.equal(tracked.find(row=>row.id==="PLAN-1").priority,"P0");
});
