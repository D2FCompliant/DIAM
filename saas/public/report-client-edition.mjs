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

export function translationBatches(texts) {
  const batches = [];
  let batch = [], size = 0;
  for (const text of new Set(texts)) {
    if (batch.length >= 100 || size + text.length > 7000) {
      if (batch.length) batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(text);
    size += text.length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

export function editionTextNodes(doc) {
  const walker = doc.createTreeWalker(doc.body, 4);
  const nodes = [];
  for (let node; (node = walker.nextNode());) {
    if (node.textContent.trim() && !node.parentElement.closest("style, script")) nodes.push(node);
  }
  return nodes;
}
