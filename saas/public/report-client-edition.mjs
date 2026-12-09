export const CLIENT_EDITIONS = {
  en: {language: "English", review: "Client edition — translation pending review. French source report:"},
  es: {language: "Español", review: "Edición para el cliente — traducción pendiente de revisión. Informe original en francés:"},
  de: {language: "Deutsch", review: "Kundenausgabe — Übersetzung zur Prüfung. Französischer Originalbericht:"},
  it: {language: "Italiano", review: "Edizione per il cliente — traduzione da revisionare. Rapporto originale in francese:"}
};

export function translationSegments(text) {
  if (text.length <= 7000) return [text];
  return text.match(/.{1,6800}(?:\s+|$)|.{1,7000}/gs);
}

const englishTerms = [
  [/plateformes agréées/gi, "approved platforms"], [/plateforme agréée/gi, "approved platform"],
  [/facturation électronique/gi, "e-invoicing"], [/cycles de vie des factures/gi, "invoice lifecycles"],
  [/cycle de vie de la facture/gi, "invoice lifecycle"], [/preuve[s]? d[’']audit/gi, "audit evidence"],
  [/constats d[’']audit/gi, "audit findings"], [/constat d[’']audit/gi, "audit finding"],
  [/signature électronique avancée/gi, "advanced electronic signature"]
];

export async function translateAuditText(source, language, translate) {
  if (language !== "en") return translate(source);
  const normalized = await translate(source);
  return englishTerms.reduce((result,[french,english])=>result.replace(french,english),normalized)
    .replace(/\baccredited platforms?\b/gi, word => word.toLowerCase().endsWith("s") ? "approved platforms" : "approved platform")
    .replace(/\bauthori[sz]ed platforms?\b/gi, word => word.toLowerCase().endsWith("s") ? "approved platforms" : "approved platform");
}

export function editionTextNodes(doc) {
  const walker = doc.createTreeWalker(doc.body, 4);
  const nodes = [];
  for (let node; (node = walker.nextNode());) {
    if (node.textContent.trim() && !node.parentElement.closest("style, script")) nodes.push(node);
  }
  return nodes;
}
