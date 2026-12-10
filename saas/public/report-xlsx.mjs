import { crc32 } from "./dossier-files.mjs";
import { consolidatedActions } from "./report-actions.mjs";

const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rel = "http://schemas.openxmlformats.org/package/2006/relationships";
const xml = value => {
  const text = String(value ?? "");
  if (!text.isWellFormed() || text.includes("\uFFFD")) throw Error("Une cellule du plan d’actions contient un texte mal encodé.");
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,"").replace(/[&<>]/g,value=>({"&":"&amp;","<":"&lt;",">":"&gt;"})[value]);
};

const encoder = new TextEncoder();

function zip(files) {
  const entries = Object.entries(files).map(([name,body])=>[encoder.encode(name),encoder.encode(body)]);
  const localSize = entries.reduce((total,[name,body])=>total+30+name.length+body.length,0);
  const centralSize = entries.reduce((total,[name])=>total+46+name.length,0);
  const buffer = new Uint8Array(localSize+centralSize+22);
  const view = new DataView(buffer.buffer);
  const word = (offset,value)=>view.setUint16(offset,value,true);
  const long = (offset,value)=>view.setUint32(offset,value,true);
  let local = 0;
  let central = localSize;
  for (const [name,body] of entries) {
    const crc = crc32(body);
    long(local,0x04034b50); word(local+4,20); word(local+12,33);
    long(local+14,crc); long(local+18,body.length); long(local+22,body.length); word(local+26,name.length);
    buffer.set(name,local+30); buffer.set(body,local+30+name.length);
    long(central,0x02014b50); word(central+4,20); word(central+6,20); word(central+14,33);
    long(central+16,crc); long(central+20,body.length); long(central+24,body.length); word(central+28,name.length);
    long(central+42,local); buffer.set(name,central+46);
    local += 30+name.length+body.length;
    central += 46+name.length;
  }
  long(central,0x06054b50); word(central+8,entries.length); word(central+10,entries.length);
  long(central+12,centralSize); long(central+16,localSize);
  return buffer;
}

const columns = [
  ["id","Identifiant de l’action",24],["reference","DGFiP / CYB / CDV",23],["req","REQ",18],
  ["finding","Constat",22],["source","Source normative",30],["description","Description de l’écart",45],
  ["qualification","Qualification",17],["priority","Priorité",12],["action","Action corrective attendue",48],
  ["evidence","Preuves à transmettre",36],["criteria","Critères d’acceptation",34],["owner","Responsable",23],
  ["deadline","Échéance",15],["reply","Réponse de l’audité",32],["status","Avancement",18],
  ["countertest","Résultat du contre-test",30],["closure","Décision de clôture",32],
  ["responsible","Action à la charge de",21],["priority_review","Validation de la priorité",22],
  ["title","Intitulé",32],["requirement","Exigence",34],["received","Preuves reçues",36],
  ["coverage","Couverture probatoire",24],["updated_at","Dernière mise à jour",24]
];

const englishHeaders = [
  "Action ID","DGFiP / CYB / CDV","Auditee requirement references","Finding","Audit criteria","Finding description",
  "Finding severity","Priority","Corrective action","Evidence required","Acceptance criteria","Owner","Due date",
  "Auditee response","Status","Retest result","Closure decision","Action assigned to","Priority approval",
  "Title","Requirement","Evidence received","Evidence coverage","Last updated"
];

const translatable = new Set(["description","action","evidence","criteria","reply","status","responsible","priority_review","countertest","closure","qualification","priority","title","requirement","coverage"]);

export function actionPlanTranslationStrings(out) {
  return [...new Set(consolidatedActions(out).map(item=>({...item,status:item.progress || item.status})).flatMap(row=>[...translatable].map(key=>row[key]).filter(Boolean)))];
}

export function actionPlanWorkbook(out, { language = "fr", translations = {} } = {}) {
  const english = language === "en";
  if (english && actionPlanTranslationStrings(out).some(field=>!Object.hasOwn(translations,field) || !translations[field]?.trim())) {
    throw Error("Le plan d’actions anglais contient des champs dont la traduction est manquante.");
  }
  const rows = [english ? englishHeaders : columns.map(([,title])=>title),
    ...consolidatedActions(out).map(item=>({...item,status:item.progress || item.status})).map(row=>columns.map(([key])=>english && translatable.has(key) && row[key] ? translations[row[key]] ?? row[key] : row[key]))];
  const sheetRows = rows.map((row,index)=>`<row r="${index+1}">${row.map((value,column)=>`<c r="${String.fromCharCode(65+column)}${index+1}" t="inlineStr" s="${index ? 1 : 2}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`).join("")}</row>`).join("");
  return zip({
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    "_rels/.rels": `<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="Actions" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF18324A"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map(([, ,width],i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${String.fromCharCode(64+columns.length)}${rows.length}"/></worksheet>`
  });
}
