import test from "node:test";
import assert from "node:assert/strict";
import {consolidatedActions} from "../public/report-actions.mjs";
import {actionPlanWorkbook} from "../public/report-xlsx.mjs";
import {structuredReportHtml} from "../public/report-template.mjs";
import {approvedAnalysis, APPROVED, PROPOSED, readConsolidation} from "../worker/consolidation.mjs";
import {translateAuditText} from "../public/report-client-edition.mjs";

const first = {reference:"DGFiP-3.5",question:"Unicité",preuve:"",synthese_constat:"Texte enregistré",
  reponse_statut:"NOT_STARTED",qualification_base:"CRITICAL",qualification_ecart:"",statut_constat:"OPEN",
  constat:"CST-2026-AAAABBBB",source:"DGFiP v1.3 §3.5",preuves:[{id:"a",number:"EVD-2026-AAAABBBB",original_name:"trace.md",sha256:"a".repeat(64)}],
  recommandation:"Remettre la preuve"};
const dossier = {chain:[first,{...first,reference:"DGFiP-3.9",constat:"CST-2026-CCCCDDDD"}],
  interim:{audited_period:"[2026-12-09,2026-12-10]",action_plan:[{priority:"P0",reference:first.reference,action:"Remettre la preuve"}]}};

test("the action workbook consolidates identical actions and retains their links", () => {
  const [action] = consolidatedActions(dossier);
  assert.equal(consolidatedActions(dossier).length,1);
  assert.equal(action.reference,"DGFiP-3.5\nDGFiP-3.9");
  assert.equal(action.finding,"CST-2026-AAAABBBB\nCST-2026-CCCCDDDD");
  assert.equal(action.priority,"P0");
  assert.equal(action.owner,undefined);
  const bytes = actionPlanWorkbook(dossier);
  assert.deepEqual([...bytes.slice(0,4)],[0x50,0x4b,3,4]);
  const archive = new TextDecoder().decode(bytes);
  assert.match(archive,/<autoFilter ref="A1:S2"\/>/);
  assert.match(archive,/topLeftCell="A2"/);
});

test("a proposal cannot alter the snapshot and approval does not change the decision", () => {
  const input = {observation:"Lot 2 analysé",req:"REQ 1.5, REQ-3",evidence:{a:"Traces réelles de production examinées"}};
  const analysis = readConsolidation(input,first);
  assert.throws(()=>readConsolidation({...input,evidence:{b:"Documentation examinée"}},first),/preuves rattachées/);
  assert.equal(approvedAnalysis(first,[{event_type:PROPOSED,details:{analysis}}]),first);
  const row = approvedAnalysis(first,[{event_type:APPROVED,details:{analysis}}]);
  assert.equal(row.reponse_statut,first.reponse_statut);
  assert.equal(row.statut_constat,first.statut_constat);
  assert.equal(row.qualification_ecart,"");
  assert.deepEqual(row.req_references,["REQ 1.5","REQ-3"]);
  assert.match(row.consolidated_analysis.coverage,/EVD-2026-AAAABBBB — Traces réelles/);
});

test("client report retains long observations and preserves matrix state", () => {
  const text = "Analyse détaillée ".repeat(1000)+"Dernier élément < source.";
  const report = structuredReportHtml({...dossier,chain:[{...first,consolidated_analysis:{observation:text}}],
    lifecycle:{assessment:{statuses:[{code:210,label:"Refusée",implemented:"UNKNOWN"}],
      tests:[{id:"CDV-210",title:"Refusée",observed:"trace examinée",effective:"NOT_STARTED"}]}}},"client");
  assert.match(report,/Dernier élément &lt; source\./);
  assert.match(report,/2026-12-09 au 2026-12-10/);
  assert.match(report,/Observation consignée · résultat opérationnel à établir/);
  assert.match(report,/trace\.md/);
  assert.doesNotMatch(report,/Annexe A/);
});

test("technical translation preserves originals and normative identifiers", async () => {
  const source = "Voir REQ 1.3, Bleu, trace-originale.md et DGFiP-3.5. Qualification de l’hébergement.";
  const text = await translateAuditText(source,"en",async value=>value.replace(/Voir|qualification de l’hébergement/gi,"Cloud hosting qualification"));
  for (const literal of ["REQ 1.3","Bleu","trace-originale.md","DGFiP-3.5"]) assert.ok(text.includes(literal));
});

test("the new regulatory report uses the complete consolidated observation and retains the current decision",()=>{
  const newText="Écart constaté dans un journal. ".repeat(45)+"Fin de l’observation.";
  const output={...dossier,report_contract:{client_interim:{version:"1.0.0"}},
    chain:[{...first,consolidated_analysis:{observation:newText,contradictions:"Arbitrage nécessaire"}}]};
  const html=structuredReportHtml(output,"audit");
  assert.doesNotMatch(html,/Texte enregistré/);
  assert.match(html,/Fin de l’observation/);
  assert.match(html,/Arbitrage nécessaire/);
  assert.match(html,/À qualifier/);
  assert.equal(output.chain[0].reponse_statut,"NOT_STARTED");
});

test("Cyber actions follow their recorded requirement links and remain proposals",()=>{
  const cyber={assessment:{tests:[{id:"CYB-01",control:"DGFiP-2.2",references:"DGFiP-2.2",recommendation:"Vérifier les accès",
    expected:"Journal",acceptance_criteria:"Rapprocher accès et journal"}]}};
  const [row]=consolidatedActions({cyber});
  assert.equal(row.reference,"DGFiP-2.2\nCYB-01");
  assert.equal(row.criteria,"Rapprocher accès et journal");
  assert.equal(row.priority,"P1 proposé");
  assert.equal(row.priority_review,"Proposition à valider");
});
