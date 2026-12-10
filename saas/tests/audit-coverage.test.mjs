import test from "node:test";
import assert from "node:assert/strict";
import {readAuditCoverage} from "../public/audit-coverage.mjs";
import {auditPeriod} from "../public/audit-period.mjs";
import {validateReportDocument} from "../worker/report-edition-store.mjs";

const input={registeredOn:"2026-01-14",notifiedOn:"2026-01-14",liveOn:"2026-03-01",
  evidenceFrom:"2026-03-01",evidenceUntil:"2026-03-31",ruleConfirmed:true,
  transactionDates:"2026-03-12, 2026-03-23",selection:"Sélection stratifiée",functionalScope:"Fonctions auditées",
  versions:"3.43",changes:"Aucun changement établi",justification:"Population contrôlée par catégorie",
  volumesText:"Factures | 500 | 20"};
const period=auditPeriod("2026-03-01","2026-03-31");

test("un mois d’activité ne vaut pas validation de la représentativité",()=>{
  const unreviewed=readAuditCoverage(input,period);
  assert.equal(unreviewed.minimumDemonstrated,true);
  assert.equal(unreviewed.ready,false);
  assert.equal(readAuditCoverage({...input,representative:true},period).ready,true);
});

test("la période est postérieure à la notification, en production et couverte par les preuves",()=>{
  for(const fields of [{notifiedOn:"2026-03-01"},{liveOn:"2026-03-02"},{evidenceFrom:"2026-03-03"},{ruleConfirmed:false}]){
    assert.equal(readAuditCoverage({...input,representative:true,...fields},period).ready,false);
  }
  assert.equal(readAuditCoverage({...input,representative:true},auditPeriod("2026-03-01","2026-03-30")).ready,false);
  assert.throws(()=>readAuditCoverage({...input,volumesText:"Factures | 20 | 40"},period),/catégorie/);
});

test("le dépôt de validation finale d’une version PA insuffisante est bloqué côté serveur",async()=>{
  const report={payload:{interim:{coverage:readAuditCoverage(input,period)}}};
  const params={db:{select:async()=>[{reference:"DGFiP-RAPPORT"}]},
    tenantId:"tenant",missionId:"mission",reportId:"11111111-1111-1111-1111-111111111111",questionId:"question",report};
  await assert.rejects(validateReportDocument({...params,kind:"SIGNED_PDF"}),{status:409});
  await assert.rejects(validateReportDocument({...params,kind:"SIGNATURE_VALIDATION"}),{status:409});
  report.payload.interim.coverage=readAuditCoverage({...input,representative:true},period);
  assert.equal(await validateReportDocument({...params,kind:"SIGNED_PDF"}),true);
});
