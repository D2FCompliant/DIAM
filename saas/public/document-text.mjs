import {inflateBounded} from './dossier-files.mjs';
import {readDocxStructure,textStructure} from './document-structure.mjs';
export async function extractDocumentText(doc,missionId,onProgress=()=>{}){
 const url = `/api/documents/${encodeURIComponent(doc.id)}/content${missionId ? `?mission_id=${encodeURIComponent(missionId)}` : ''}`;
 return extractVerifiedText(doc, url, onProgress);
}
export async function extractVerifiedText(doc, url, onProgress = () => {}) {
 const r = await fetch(url);
 if (!r.ok) {
  const error = await r.json().catch(() => ({}));
  throw Error(error.error || `Lecture de la pièce refusée (${r.status}).`);
 }
 const bytes = new Uint8Array(await r.arrayBuffer());
 const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
 if (digest !== doc.sha256) throw Error(`Empreinte modifiée : ${doc.original_name}. Recharge le dossier.`);
 let pages,extractor,structure;if(/\.pdf$/i.test(doc.original_name)){const pdfjs=await import('./vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:false});const pdf=await task.promise;try{if(pdf.numPages>3000)throw Error('Document supérieur à 3 000 pages : préparer des lots cohérents.');pages=[];for(let n=1;n<=pdf.numPages;n++){onProgress(n,pdf.numPages);const page=await pdf.getPage(n),content=await page.getTextContent();pages.push({page:n,text:content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('')});page.cleanup();}extractor=`pdfjs-${pdfjs.version}`;}finally{await task.destroy();}}else if(/\.docx$/i.test(doc.original_name)){structure=await readDocxStructure(bytes);pages=structure.paragraphs.map(({page,text})=>({page,text}));extractor='docx-structure-2';}else if(/\.(txt|md|json|xml|csv|log)(\.gz)?$/i.test(doc.original_name)){pages=[{page:1,text:new TextDecoder('utf-8',{fatal:true}).decode(/\.gz$/i.test(doc.original_name)?await inflateBounded(bytes,'gzip'):bytes)}];extractor='utf8-text-1';}else {pages=[{page:1,text:''}];extractor='manual-review-required';}
 return {document_id:doc.id,source_sha256:digest,extractor,pages,structure:structure||textStructure(pages)};
}
