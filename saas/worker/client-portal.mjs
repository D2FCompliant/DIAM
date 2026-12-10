import {editionLanguage, reportDocuments, selectEditionReport} from "./report-edition-store.mjs";
import {sha256} from "./lifecycle-store.mjs";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const inviteType = "CLIENT_PORTAL_INVITATION";
const issued = "CLIENT_PORTAL_INVITED";
const revoked = "CLIENT_PORTAL_REVOKED";
const duration = 14 * 86400;
const uploadLimit = 11*1024*1024;
const cookieName = "__Secure-diam_portal";
const cookie = (value, seconds) => `${cookieName}=${value}; Path=/api/portal; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;
const scoped = (tenant, mission) => `tenant_id=eq.${tenant}&mission_id=eq.${mission}`;
const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {
  status, headers: {"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}
});
const failure = (message, status) => Object.assign(new Error(message), {status});
const denied = () => failure("Access denied or invitation expired.", 403);

async function first(db, table, filter) {
  return (await db.select(table, `?${filter}&limit=1`))[0];
}

function publication(db, tenantId, missionId) {
  return first(db,"diam_audit_events",`${scoped(tenantId,missionId)}&object_type=eq.${inviteType}&event_type=in.(${issued},${revoked})&order=created_at.desc,id.desc`);
}

function logEvent(db, scope, actor, event_type, object_id, details = {}) {
  return db.insert("diam_audit_events",{tenant_id:scope.tenant_id,mission_id:scope.mission_id,actor,event_type,object_type:inviteType,object_id,details});
}

export async function manageClientPublication({request,db,env,tenant,who,ensureMission,requireAdmin,sign}) {
  requireAdmin();
  if (!env.DIAM_SESSION_SECRET) throw failure("Configuration des sessions portail absente.",503);
  const url = new URL(request.url);
  const renewal = request.method === "POST";
  const body = renewal ? await request.json() : {};
  const missionId = renewal ? body.mission_id : url.searchParams.get("mission_id");
  if (!uuid.test(missionId || "")) throw failure("Mission invalide.",400);
  const mission = await ensureMission(missionId);
  const scope = {tenant_id:tenant.id,mission_id:mission.id};
  if (request.method === "GET") {
    const entry = await publication(db,tenant.id,mission.id);
    const active = entry?.event_type === issued && Date.parse(entry.details.expires_at) > Date.now();
    return json(active ? {email:entry.details.email, expires_at:entry.details.expires_at, report_id:entry.details.report_id,
      report_number:entry.details.report_number, link: `${url.origin}/client.html?invite=${entry.object_id}`} : null);
  }
  if (!renewal || request.headers.get("origin") !== url.origin) throw failure("Origine de la demande refusée.",403);
  if (body.revoke === true) {
    await logEvent(db,scope,who,revoked,mission.id);
    return json({revoked:true});
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw failure("Adresse du destinataire invalide.",400);
  const report = await selectEditionReport(db,tenant.id,mission.id,body.report_id);
  if (!report || !uuid.test(body.evidence_id || "")) throw failure("Sélectionne le PDF approuvé de la version consultée.",400);
  const files = await reportDocuments(db,tenant.id,mission.id,report.id);
  const isFrench = editionLanguage(report) === "fr";
  const file = files.find(f=>f.id===body.evidence_id && (isFrench ? ["CLIENT_PDF","SIGNED_PDF"].includes(f.kind) : f.kind==="CLIENT_PDF"));
  if (!file) throw failure("Dépose l’édition client relue de cette version avant publication.",400);
  const needsReview = Boolean(report.payload?.report_contract?.client_interim) && !isFrench;
  if (needsReview && body.terminology_review_confirmed !== true)
    throw failure("Confirme la relecture terminologique du PDF et la vérification des références avant diffusion.",400);
  const published = await readPublishedPdf(db,scope,file.id);
  const id = crypto.randomUUID();
  const code = crypto.randomUUID().replaceAll("-","");
  const expires_at = new Date(Date.now()+duration*1000).toISOString();
  const details = {email,expires_at,report_id:report.id,report_number:report.report_number,evidence_id:file.id,
    ...(needsReview ? {terminology_review:{actor:who,sha256:published.file.sha256,reviewed_at:new Date().toISOString()}} : {}),
    code_hash:await sign(env.DIAM_SESSION_SECRET,`portal-code|${id}|${code}`)};
  await logEvent(db,scope,who,issued,id,details);
  return json({email,expires_at,report_number:report.report_number,link:`${url.origin}/client.html?invite=${id}`,code},201);
}

async function validInvitation(db,id) {
  if (!uuid.test(id || "")) throw denied();
  const entry = await first(db,"diam_audit_events",`object_type=eq.${inviteType}&event_type=eq.${issued}&object_id=eq.${id}`);
  if (!entry || !(Date.parse(entry.details.expires_at)>Date.now())) throw denied();
  const active = await publication(db,entry.tenant_id,entry.mission_id);
  if (active?.id !== entry.id) throw denied();
  return entry;
}

async function readPublishedPdf(db,scope,evidenceId) {
  const file = await first(db,"diam_evidences",`${scoped(scope.tenant_id,scope.mission_id)}&id=eq.${evidenceId}`);
  if (!file?.storage_path?.startsWith(`${scope.tenant_id}/${scope.mission_id}/`) || file.mime_type !== "application/pdf") {
    throw failure("Published PDF unavailable.",404);
  }
  const bytes = await db.downloadFromBucket("diam-evidence",file.storage_path);
  if (await sha256(bytes) !== file.sha256 || new TextDecoder().decode(bytes.subarray(0,5)) !== "%PDF-") {
    throw failure("The published file failed its integrity check.",409);
  }
  return {file,bytes};
}

function sharedFindings(report) {
  return (report.payload?.chain || []).filter(row=>uuid.test(row.constat_id || "")).map(r=>({
    id:r.constat_id, number:r.constat, reference:r.reference, title:r.question, summary:r.consolidated_analysis?.observation || r.synthese_constat,
    recommendation:r.consolidated_analysis?.recommendation || r.recommandation, severity:r.qualification_retenue, status:r.statut_constat
  }));
}

async function readEvidence(form) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.name) return null;
  if (file.size < 1 || file.size > 10*1024*1024 || file.name.length>200 || /[\u0000-\u001f/\\]/.test(file.name)) {
    throw failure("Choose a valid evidence file of up to 10 MB.",400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = file.name.split(".").at(-1).toLowerCase();
  const signatures = {pdf:[37,80,68,70,45], png:[137,80,78,71,13,10,26,10], jpg:[255,216,255], jpeg:[255,216,255]};
  const signature = signatures[ext];
  if (signature) {
    if (!signature.every((value,i)=>bytes[i]===value)) throw failure("The file does not match its extension.",400);
  } else {
    if (!["xml","json","csv","txt","log"].includes(ext)) {
      throw failure("Use PDF, PNG, JPEG, XML, JSON, CSV, TXT or LOG evidence.",400);
    }
    let text;
    try { text=new TextDecoder("utf-8",{fatal:true}).decode(bytes).trimStart(); }
    catch { throw failure("Text evidence must be valid UTF-8.",400); }
    if (!text.trim() || text.includes("\0") || (ext==="xml" && !text.startsWith("<")) ||
        (ext==="json" && !["{","["].includes(text[0]))) {
      throw failure("The file does not match its extension.",400);
    }
  }
  return {name:file.name,bytes,hash:await sha256(bytes)};
}

async function boundedForm(request) {
  if (Number(request.headers.get("content-length")) > uploadLimit) throw failure("Upload exceeds the 10 MB limit.",413);
  if (!request.body || !(request.headers.get("content-type") || "").startsWith("multipart/form-data;")) {
    throw failure("Invalid submission.",400);
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > uploadLimit) {
      reader.cancel().catch(()=>{});
      throw failure("Upload exceeds the 10 MB limit.",413);
    }
    chunks.push(value);
  }
  try {
    return await new Response(new Blob(chunks),{headers:{"content-type":request.headers.get("content-type")}}).formData();
  } catch {
    throw failure("Invalid submission.",400);
  }
}

async function saveReply({db,invite,request,findingId,sign,env}) {
  const {tenant_id,mission_id}=invite;
  const filter = scoped(tenant_id,mission_id);
  const finding = await first(db,"diam_findings",`tenant_id=eq.${tenant_id}&id=eq.${findingId}&select=question_id`);
  const question = finding && await first(db,"diam_questions",`${filter}&id=eq.${finding.question_id}&select=id`);
  if (!question) throw denied();
  const form = await boundedForm(request);
  const key = form.get("submission_id");
  const raw = form.get("message");
  const message = typeof raw === "string" ? raw.trim() : "";
  const language = form.get("language");
  if (!uuid.test(key || "") || message.length>15000 || !["fr","en","de","es","it","nl"].includes(language)) throw failure("Invalid submission.",400);
  const proof = await readEvidence(form);
  if (!message && !proof) throw failure("Enter a response or attach evidence.",400);
  const digest = await sign(env.DIAM_SESSION_SECRET,`portal-reply|${invite.object_id}|${findingId}|${key}`);
  const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-8${digest.slice(13,16)}-8${digest.slice(17,20)}-${digest.slice(20,32)}`;
  const actor = invite.details.email;
  const recorded = await first(db,"diam_client_replies",`${filter}&id=eq.${id}&select=id,submitted_at`);
  if (recorded) return json(recorded);
  let evidenceId = null;
  if (proof) {
    const byHash = `${filter}&sha256=eq.${proof.hash}&select=id`;
    let evidence = await first(db,"diam_evidences",byHash);
    if (!evidence) {
      const path = `${tenant_id}/${mission_id}/portal-${proof.hash}`;
      try { await db.upload(path,proof.bytes,"application/octet-stream"); }
      catch (error) {
        let existing;
        try { existing = await db.downloadFromBucket("diam-evidence",path); } catch { throw error; }
        if (await sha256(existing)!==proof.hash) throw failure("The stored evidence failed its integrity check.",409);
      }
      evidence = await db.insertIfAbsent("diam_evidences",{tenant_id,mission_id,question_id:question.id,
        number:`EVD-${new Date().getUTCFullYear()}-${digest.slice(0,8).toUpperCase()}`,original_name:proof.name,
        storage_path:path,mime_type:"application/octet-stream",file_size:proof.bytes.length,sha256:proof.hash,
        expected_evidence_ref:"Preuve de réponse/correction client",uploaded_by:actor},"tenant_id,mission_id,sha256")
        || await first(db,"diam_evidences",byHash);
    }
    evidenceId = evidence.id;
    await db.insertIfAbsent("diam_finding_evidences",{finding_id:findingId,evidence_id:evidenceId,usage:"CLIENT_REPLY_PROOF"},"finding_id,evidence_id");
  }
  const reply = await db.insertIfAbsent("diam_client_replies",{id,tenant_id,mission_id,finding_id:findingId,
    message: message || (language === "fr" ? "Preuve déposée." : "Evidence submitted."),
    message_language:language, french_translation:language === "fr" ? message || "Preuve déposée." : null,
    translation_validated:language === "fr",evidence_id:evidenceId,submitted_by:actor},"id")
    || await first(db,"diam_client_replies",`${filter}&id=eq.${id}&select=id,submitted_at`);
  return json({id:reply.id,submitted_at:reply.submitted_at},201);
}

export async function handleClientPortal({request,env,db,sign,safeEqual,readCookie}) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!env.DIAM_SESSION_SECRET) throw denied();
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) throw denied();
  if (path==="/api/portal/logout" && request.method==="POST") return json({},200,{"set-cookie":cookie("",0)});
  if (path==="/api/portal/login" && request.method==="POST") {
    if (Number(request.headers.get("content-length")) > 2048) throw denied();
    const {invite:id,code,email} = await request.json().catch(()=>({}));
    if (typeof code !== "string" || typeof email !== "string" || !/^[a-f0-9]{32}$/i.test(code.trim())) throw denied();
    const grant = await validInvitation(db,id);
    const hash = await sign(env.DIAM_SESSION_SECRET,`portal-code|${id}|${code.trim().toLowerCase()}`);
    if (!safeEqual(hash,grant.details.code_hash) || email.trim().toLowerCase() !== grant.details.email) throw denied();
    const ttl = Math.min(3600,Math.floor((Date.parse(grant.details.expires_at)-Date.now())/1000));
    if (ttl <= 0) throw denied();
    const session = `${id}.${Math.floor(Date.now()/1000)+ttl}`;
    const signature = await sign(env.DIAM_SESSION_SECRET,`portal-session|${session}`);
    await logEvent(db,grant,grant.details.email,"CLIENT_PORTAL_SIGNED_IN",id);
    return json({signedIn:true},200,{"set-cookie":cookie(`${session}.${signature}`,ttl)});
  }
  const [id,exp,signature] = readCookie(request,cookieName).split(".");
  const expires = Number(exp);
  if (!uuid.test(id || "") || !/^[a-f0-9]{64}$/.test(signature || "") ||
      !Number.isSafeInteger(expires) || expires <= Date.now()/1000) throw denied();
  if (!safeEqual(signature,await sign(env.DIAM_SESSION_SECRET,`portal-session|${id}.${exp}`))) throw denied();
  if (url.searchParams.get("invite") !== id) throw denied();
  const grant = await validInvitation(db,id);
  const report = await selectEditionReport(db,grant.tenant_id,grant.mission_id,grant.details.report_id);
  if (!report) throw denied();
  if (path==="/api/portal/report" && request.method==="GET") {
    const {file,bytes} = await readPublishedPdf(db,grant,grant.details.evidence_id);
    await logEvent(db,grant,grant.details.email,"CLIENT_PORTAL_REPORT_OPENED",report.id);
    return new Response(bytes,{headers:{"content-type":"application/pdf","cache-control":"no-store",
      "content-disposition":`inline; filename="${/^[\w-]+$/.test(report.report_number) ? report.report_number : "audit-report"}.pdf"`,
      "content-security-policy":"sandbox; default-src 'none'","x-content-type-options":"nosniff"}});
  }
  const findings = sharedFindings(report);
  if (path==="/api/portal/workspace" && request.method==="GET") {
    const replies = await db.select("diam_client_replies",`?${scoped(grant.tenant_id,grant.mission_id)}&submitted_by=eq.${encodeURIComponent(grant.details.email)}&select=finding_id,submitted_at,message,evidence_id&order=submitted_at.desc`);
    const shared = new Set(findings.map(f=>f.id));
    return json({invite:id,report_number:report.report_number,client_name:report.payload?.client?.name || "",
      language:editionLanguage(report),actionPlan:report.payload?.interim?.action_plan || [],findings,replies:replies.filter(reply=>shared.has(reply.finding_id)).map(({evidence_id,...reply})=>({...reply,hasEvidence:Boolean(evidence_id)}))});
  }
  const match = path.match(/^\/api\/portal\/findings\/([^/]+)\/reply$/);
  if (match && request.method==="POST" && findings.some(f=>f.id===match[1])) return saveReply({db,invite:grant,request,findingId:match[1],sign,env});
  throw failure("Resource unavailable.",404);
}
