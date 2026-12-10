import test from "node:test";
import assert from "node:assert/strict";
import {reportMethodProposals, serializePriorities} from "../public/report-workspace.mjs";
import {readInterimDetails} from "../public/report-interim.mjs";

test("priority rows preserve the report contract and tolerate multiline editing", () => {
  const source = [
    {priority:"P0",reference:"DGFiP-A5",action:"Obtenir la décision.\nPréciser le périmètre."},
    {priority:"P1",reference:"",action:""},
    {priority:"P2",reference:"DGFiP-1.2",action:"Fournir les échanges."},
  ];
  const interim = readInterimDetails({actionPlan:serializePriorities(source)});
  assert.deepEqual(interim.action_plan,[
    {priority:"P0",reference:"DGFiP-A5",action:"Obtenir la décision. Préciser le périmètre."},
    {priority:"P2",reference:"DGFiP-1.2",action:"Fournir les échanges."},
  ]);
  assert.equal(interim.audited_period,null);
  assert.throws(()=>readInterimDetails({actionPlan:serializePriorities([{priority:"P1",reference:"DGFiP-A6",action:""}])}),/Plan d’actions invalide/);
});

test("methodology suggestions use recorded observations and never infer an audit period", () => {
  const observed = {observed:"Transaction observée",timestamp:"2026-11-16T09:00:00Z"};
  const proposals = reportMethodProposals({
    preparation:{letter:{scope:"Périmètre préparé"}},
    mission:{audit_period:"[2026-11-01,2026-12-08]"},
    lifecycle:{dossier:{tests:[observed,observed,{observed:"",timestamp:"2026-11-26T09:00:00Z"},
      {observed:"Autre",timestamp:"2026-10-35T09:00:00Z"}]}}
  });
  assert.deepEqual(proposals.map(({field,value})=>[field,value]),[
    ["functionalScope","Périmètre préparé"],
    ["transactionDates","2026-11-16T09:00:00Z"],
  ]);
});
