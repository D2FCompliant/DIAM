// Match documentary statements against the auditor's observation. A textual
// match is evidence for review, never a decision about the control.
const sentences = new Intl.Segmenter('fr', {granularity: 'sentence'});
const stop = new Set(`avec pour dans des les une sur par aux est sont doit doivent cette ces qui que
  sous être entre leur leurs pour selon lors du le la un de et en au il elle ce se son sa ses
  nous vous pas ne n aucun aucune bien via the this that for and are was were with from as of
  is it to on or in not no been by at audit controle recette fictive fictif synthétique
  exemple introduction source`.normalize('NFD').replace(/\p{M}/gu, '').split(/\s+/));
const absence = /\b(?:ne\s+(?:contient|comporte|inclut|presente|figure)(?:\s+\w+){0,2}\s+(?:pas|aucun(?:e)?)|n['’](?:est|etait)\s+pas\s+present(?:e?s)?|does not contain|contains? no|not present|absent(?:e?s)?|manquant(?:e?s)?|missing|aucun(?:e)?(?!\s+autre)|omitted|sans|manque(?:nt)?)\b/g;
const stateWords = [
  {axis: 'presence', normal: 'absent', express: absence},
  {axis: 'presence', normal: 'present', express: /\b(?:present(?:e?s)?|contien(?:t|nent)|comporte(?:nt)?|inclus(?:e?s)?|inclu[dt]es?|figure(?:nt)?|contains?|includes?|exists?)\b/g},
  {axis: 'result', normal: 'failure', express: /\b(?:echec(?:s)?|echoue(?:e?s|nt)?|failed|failure|rejete(?:e?s)?|rejected)\b/g},
  {axis: 'result', normal: 'success', express: /\b(?:reussi(?:e?s)?|succes|passed|succeeded|accepted|accepte(?:e?s)?)\b/g}
];
const assertion = /\b(?:a ete|ont ete|est|sont|etait|etaient|reste(?:nt)?|indique(?:nt)?|signale(?:nt)?|mesure|enregistre(?:nt)?|retourne(?:nt)?|affiche(?:nt)?|was|were|is|are|records?|shows?|logged|returns?)\b|(?:<=|>=|[=:] *\d)/;
const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const identifiers = text => [...normalize(text).matchAll(/\b[a-z]+[-_]\d+[a-z0-9_-]*\b/g)].map(match => match[0]);
const scopeTerms = text => new Set(normalize(text).match(/\b(?:cible|source|target)\b/g)?.map(word => word === 'target' ? 'cible' : word));
const words = text => (text.match(/[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*/gu) || [])
  .filter(word => word.length >= 2 && !stop.has(word))
  .map(word => word.length >= 5 && word.endsWith('s') ? word.slice(0, -1) : word);

function statement(text) {
  const normalized = normalize(text);
  const allStates = new Map();
  let subject = normalized;
  let predicate;
  for (const {axis, normal, express} of stateWords) {
    // A negative predicate masks its positive verb, e.g. « ne contient aucun ».
    const clean = subject.replace(express, (match, offset) => {
      if (!allStates.has(axis)) allStates.set(axis, new Set());
      allStates.get(axis).add(normal);
      predicate ??= {offset, length: match.length};
      return ' '.repeat(match.length);
    });
    subject = clean;
  }
  const tokens = words(subject);
  const focus = predicate
    ? new Set([...words(subject.slice(0, predicate.offset)).slice(-4),
      ...words(subject.slice(predicate.offset + predicate.length)).slice(0, 4)])
    : new Set(tokens);
  return {
    terms: new Set(tokens),
    focus,
    pairs: new Set(tokens.slice(1).map((word, i) => `${tokens[i]} ${word}`)),
    states: allStates,
    records: identifiers(normalized),
    scopes: scopeTerms(normalized),
    factual: allStates.size > 0 || assertion.test(subject)
  };
}

export function textPosition(text) {
  const starts = [0];
  for (const match of text.matchAll(/\r\n|[\r\n]/g)) starts.push(match.index + match[0].length);
  return offset => {
    let low = 0;
    let high = starts.length;
    while (low + 1 < high) {
      const mid = (high + low) >>> 1;
      if (starts[mid] <= offset) low = mid;
      else high = mid;
    }
    return {line: low + 1, column: offset - starts[low] + 1};
  };
}

function* passages(text, lineRecords) {
  // TXT/log/CSV records have meaningful native line numbers. PDF/DOCX prose
  // must retain sentences that span visual line breaks.
  const blocks = lineRecords ? text.matchAll(/[^\r\n]+/g) : [{0: text, index: 0}];
  for (const block of blocks) {
    for (const {segment, index} of sentences.segment(block[0])) {
      const excerpt = segment.trim();
      if (!excerpt || excerpt.length > 6000) continue;
      const start = block.index + index + segment.length - segment.trimStart().length;
      yield {excerpt, start, end: start + excerpt.length};
    }
  }
}

function relationship(claim, candidate) {
  const comparable = [...claim.states].filter(([axis]) => candidate.states.has(axis));
  if (!comparable.length || comparable.some(([axis, gap]) => gap.size !== 1 || candidate.states.get(axis).size !== 1)) {
    return 'REVIEW';
  }
  const directions = new Set(comparable.map(([axis, gap]) =>
    candidate.states.get(axis).has([...gap][0]) ? 'SUPPORTS' : 'CONTRADICTS'
  ));
  return directions.size === 1 ? [...directions][0] : 'REVIEW';
}

const DOCUMENT_TYPES = {pdf: 'page', docx: 'paragraphe'};

export function proofLocator(citation) {
  const {kind, page, from, to} = citation;
  const sameLine = from.line === to.line;
  const lines = sameLine
    ? `ligne ${from.line}` : `lignes ${from.line}:${from.column} à ${to.line}:${to.column}`;
  const columns = sameLine ? `, caractères ${from.column}–${to.column}` : '';
  if (kind === 'text') return lines + columns;
  return `${DOCUMENT_TYPES[kind]} ${page}, ${lines} du texte extrait${columns}`;
}

export function locateGapEvidence(observation, proof, extraction) {
  const kind = /\.pdf$/i.test(proof.original_name) || /^pdfjs-/i.test(extraction.extractor || '') ? 'pdf'
    : /\.docx$/i.test(proof.original_name) || /^docx-/i.test(extraction.extractor || '') ? 'docx'
    : 'text';
  const observedRecords = identifiers(observation);
  const statements = [...passages(observation, false)].map(hit => statement(hit.excerpt));
  const claims = statements.filter(item => item.terms.size >= 2 && item.factual);
  const queries = claims.length ? claims : statements.filter(item => item.terms.size >= 2);
  if (!queries.length) return [];

  const best = new Map();
  for (const page of extraction.pages) {
    const at = textPosition(page.text);
    for (const hit of passages(page.text, kind === 'text')) {
      const candidate = statement(hit.excerpt);
      if (!candidate.factual) continue;
      for (const claim of queries) {
        const records = claim.records.length ? claim.records : observedRecords;
        if (candidate.records.length && records.length &&
            !records.some(record => candidate.records.includes(record))) continue;
        if (claim.scopes.has('cible') && candidate.scopes.has('source') && !candidate.scopes.has('cible')) continue;
        if (claim.scopes.size === 1 && candidate.scopes.size && ![...claim.scopes].some(scope => candidate.scopes.has(scope))) continue;
        const matches = [...claim.terms].filter(term => candidate.terms.has(term)).length;
        if (matches < Math.min(3, claim.terms.size)) continue;
        const coverage = matches / claim.terms.size;
        if (coverage < 0.35) continue;
        const focus = [...claim.focus].filter(term => candidate.terms.has(term)).length;
        if (focus < Math.min(2, claim.focus.size)) continue;
        const phrases = [...claim.pairs].filter(pair => candidate.pairs.has(pair)).length;
        const direction = coverage >= 0.5 && (phrases || matches === claim.terms.size)
          ? relationship(claim, candidate) : 'REVIEW';
        const score = matches + focus + 1.5 * phrases + coverage;
        if (score <= (best.get(direction)?.score ?? -1)) continue;
        best.set(direction, {
          ...hit, direction, score, document_id: proof.id, source_sha256: proof.sha256,
          kind, page: page.page, from: at(hit.start), to: at(hit.end - 1)
        });
      }
    }
  }
  const decisive = [best.get('SUPPORTS'), best.get('CONTRADICTS')].filter(Boolean);
  const results = decisive.length ? decisive : [best.get('REVIEW')].filter(Boolean);
  return results.map(({score, ...citation}) => citation);
}
