import {auditPeriod, periodDates, periodLabel} from "./audit-period.mjs";

export const COVERAGE_REFERENCE = "Article 41 septies A, II, 1° de l’annexe IV du CGI";
export const coverageFields = {
  registeredOn:"Date de délivrance du numéro d’immatriculation",
  notifiedOn:"Date de notification de la délivrance",
  liveOn:"Date de mise en production effective",
  evidenceFrom:"Début de la période couverte par les preuves",
  evidenceUntil:"Fin de la période couverte par les preuves",
  transactionDates:"Dates des transactions sélectionnées",
  selection:"Méthode de sélection",
  functionalScope:"Couverture fonctionnelle",
  versions:"Versions applicatives examinées",
  changes:"Changements significatifs ou absence documentée",
  justification:"Justification de la représentativité par l’auditeur",
  ruleConfirmed:"L’auditeur confirme l’applicabilité du II, 1° à cette mission",
  representative:"L’auditeur confirme que les preuves sont suffisantes et représentatives",
  volumesText:"Volumes par catégorie (catégorie | total | échantillon)"
};

function fail(message) { throw Object.assign(new Error(message),{status:400}); }
const iso = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const dayAfter = date=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);

function monthAfter(date) {
  const [year,month,day]=date.split("-").map(Number);
  const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(year,month,Math.min(day,last))).toISOString().slice(0,10);
}

function parseVolumes(value) {
  const categories = new Set();
  return value.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const [category,total,sample,...extra]=line.split("|").map(field=>field.trim());
    if (!category || extra.length || !/^\d+$/.test(total||"") || !/^\d+$/.test(sample||"") ||
        !Number.isSafeInteger(Number(total)) || !Number.isSafeInteger(Number(sample)) || Number(sample)>Number(total) ||
        categories.has(category.toLowerCase())) fail("Renseigne chaque catégorie de volume une fois au format catégorie | total | échantillon, avec des entiers valides.");
    categories.add(category.toLowerCase());
    return {category,total:Number(total),sample:Number(sample)};
  });
}

export function readAuditCoverage(input={},auditedPeriod) {
  if (!input || typeof input!=="object" || Array.isArray(input)) fail("Dossier de couverture invalide.");
  const fields=Object.fromEntries(Object.keys(coverageFields).map(name=>{
    if (["ruleConfirmed","representative"].includes(name)) return [name,input[name]===true];
    const value=input[name] ?? "";
    if (typeof value!=="string" || value.length>12000) fail(`Champ de couverture invalide : ${coverageFields[name]}.`);
    return [name,value.trim()];
  }));
  const {registeredOn,notifiedOn,liveOn,evidenceFrom,evidenceUntil}=fields;
  for (const date of [registeredOn,notifiedOn,liveOn,evidenceFrom,evidenceUntil])
    if (date && !iso(date)) fail("Les dates de couverture doivent être valides.");
  if (evidenceFrom && evidenceUntil) auditPeriod(evidenceFrom,evidenceUntil);
  const volumes=parseVolumes(fields.volumesText);
  const {start,end}=periodDates(auditedPeriod);
  const minimumDemonstrated=Boolean(fields.ruleConfirmed && registeredOn && notifiedOn && liveOn && start && end &&
    registeredOn<=notifiedOn && start>notifiedOn && start>=liveOn && dayAfter(end)>=monthAfter(start));
  const evidenceBounded=Boolean(start && end && evidenceFrom && evidenceUntil && evidenceFrom<=start && evidenceUntil>=end);
  const evidenceDemonstrated=Boolean(evidenceBounded && volumes.some(row=>row.sample>0) && fields.transactionDates &&
    fields.selection && fields.functionalScope && fields.versions && fields.changes && fields.justification && fields.representative);
  const issues=[];
  if (!minimumDemonstrated) issues.push("Durée minimale d’activité postérieure à la notification non démontrée.");
  if (!evidenceDemonstrated) issues.push("Couverture temporelle et représentativité des preuves non démontrées.");
  return {fields,volumes,minimumDemonstrated,evidenceDemonstrated,ready:!issues.length,issues};
}

export function coverageAction(interim) {
  if (!interim?.coverage || interim.coverage.ready) return null;
  return {id:"COUVERTURE-01",reference:COVERAGE_REFERENCE,priority:"P0 proposé",responsible:"Auditeur",
    action:"Établir la période d’activité auditée et valider la représentativité des preuves.",
    evidence:"Notification, preuve de mise en production, inventaire des traitements et volumes, journal de sélection des transactions, versions et changements.",
    criteria:"Vérifier le minimum applicable après notification, rapprocher population et échantillon par catégorie, couvrir les fonctions et versions pertinentes et motiver les limites et la représentativité.",
    status:"À compléter"};
}

export function coverageSummary(interim) {
  const info=interim?.coverage;
  if (!info) return "";
  return info.ready ? "Période minimale et représentativité documentées sur la version examinée."
    : `${info.issues.join(" ")} Les preuves ponctuelles ne permettent pas d’extrapoler à toute l’activité.`;
}

export function coverageRows(interim) {
  const info=interim?.coverage;
  if (!info) return [];
  return [
    ["Période d’activité auditée",periodLabel(interim.audited_period)],
    ...Object.entries(coverageFields).filter(([name])=>!["ruleConfirmed","representative"].includes(name))
      .map(([name,label])=>[label,info.fields[name]||"Non renseigné"])
  ];
}
