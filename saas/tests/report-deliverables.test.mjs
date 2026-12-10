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
  assert.match(archive,/<autoFilter ref="A1:X2"\/>/);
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
  assert.equal(row.priority,"À arbitrer");
  assert.equal(row.priority_review,"Priorité à décider");
});

test("number or UUID references resolve to the same proof in all report views",async()=>{
  const {auditReportLinks,reportEvidenceIndex}=await import("../public/report-evidence.mjs");
  const evidence={id:"a",number:"EVD-2026-ABCDEF12",sha256:"1".repeat(64),original_name:"journal.md"};
  const document={id:"document",sha256:evidence.sha256,original_name:"journal.md"};
  const control={...first,evidence_ids:["a",evidence.number],preuves:[evidence]};
  const history=[{object_type:"EVIDENCE",object_id:"a",event_type:"DOCUMENT_REGISTERED_AS_EVIDENCE",details:{source_document_id:"document",sha256:evidence.sha256}}];
  const data={...dossier,evidences:[evidence],documents:[document],chain:[control],
    lifecycle:{assessment:{statuses:[],issues:[],tests:[{id:"CDV-200",title:"Dépôt",evidence_ids:[evidence.number],missing:[]} ]}}};
  const resolve=reportEvidenceIndex(data.evidences);
  assert.equal(resolve(evidence.number),resolve("a"));
  assert.deepEqual(auditReportLinks({...data,history,matrices:[data.lifecycle]}),{
    issues:[],links:[{document_id:"document",evidence_id:"a",sha256:evidence.sha256}]
  });
  for (const kind of ["client","audit","technical"]) {
    const rendered=structuredReportHtml(data,kind);
    assert.match(rendered,/journal\.md/);
    assert.doesNotMatch(rendered,/Preuve non retrouvée|Pièce introuvable/);
  }
  assert.equal(auditReportLinks({...data,history,documents:[{...document,sha256:"2".repeat(64)}]}).issues.length,1);
});

test("the translation preserves a complete legal reference and verbatim quotations", async()=>{
  const source="Voir l’Article 41 septies A, II, 1° et « Invoice accepted by the platform ».";
  const result=await translateAuditText(source,"en",async value=>value.replace("Voir l’","See "));
  assert.equal(result,"See Article 41 septies A, II, 1° et « Invoice accepted by the platform ».");
});

test("English XLSX requires translated cells and preserves Unicode", async()=>{
  const {actionPlanTranslationStrings}=await import("../public/report-xlsx.mjs");
  assert.throws(()=>actionPlanWorkbook(dossier,{language:"en"}),/traduction est manquante/);
  const translations=Object.fromEntries(actionPlanTranslationStrings(dossier).map(text=>[text,"Review — échantillon €"]));
  assert.match(new TextDecoder().decode(actionPlanWorkbook(dossier,{language:"en",translations})),/Review — échantillon €/);
  translations[Object.keys(translations)[0]]="bad\uFFFD";
  assert.throws(()=>actionPlanWorkbook(dossier,{language:"en",translations}),/mal encodé/);
});

test("local translation preserves whitespace between translated passages", async () => {
  const translated = await translateAuditText("  Journal technique\n\n", "en", async text => {
    assert.equal(text, "Journal technique");
    return "Technical log";
  });
  assert.equal(translated, "  Technical log\n\n");
});

test("English client edition preserves heading numbers and uses audit terminology", async () => {
  const translate = async () => { throw Error("Known headings must use the glossary"); };
  assert.equal(await translateAuditText("3. Méthodologie et représentativité", "en", translate), "3. Methodology and representativeness");
  assert.equal(await translateAuditText("Cycles de vie", "en", translate), "Invoice lifecycles");
  assert.equal(await translateAuditText("Perte de l’accusé", "en", async () => "Loss of the accused"), "loss of the acknowledgement");
});

test("all report exports identify the saved version and where to find the current copy", async () => {
  const {reportVersionRows} = await import("../public/report-version.mjs");
  const out = {
    interim:{registration_number:"0113"},
    report:{report_number:"RAP-2026-AAAABBBB",generated_at:"2026-12-10T11:00:00Z"},
    document_control:{reference:"RAP-2026-AAAABBBB",issued_at:"2026-12-10T11:00:00Z",previous_reference:"RAP-2026-CCCCDDDD"},
  };
  const rows = new Map(reportVersionRows(out));
  assert.equal(rows.get("Référence de version"),"RAP-2026-AAAABBBB");
  assert.equal(rows.get("Date d’émission"),"2026-12-10");
  assert.equal(rows.get("Immatriculation PA"),"0113");
  const {readInterimDetails} = await import("../public/report-interim.mjs");
  const saved = readInterimDetails({registrationNumber:" 0113 ",auditedFrom:"2026-11-01",auditedUntil:"2026-12-08"});
  assert.equal(saved.registration_number,"0113");
  assert.equal(saved.audited_period,"[2026-11-01,2026-12-08]");
  assert.equal(rows.get("Version précédemment enregistrée"),"RAP-2026-CCCCDDDD");
  assert.match(rows.get("Dernière version enregistrée"), /Versions enregistrées/);
  const {clientReportHtml} = await import("../public/report-client.mjs");
  const {auditReportHtml,technicalDossierHtml} = await import("../public/audit-report.mjs");
  for (const render of [clientReportHtml,auditReportHtml,technicalDossierHtml]) {
    const result = render(out);
    assert.match(result,/RAP-2026-CCCCDDDD/);
    assert.match(result,/Versions enregistrées/);
  }
  assert(!new Map(reportVersionRows({report:out.report})).has("Version précédemment enregistrée"));
});
