import {sha256} from "./lifecycle-store.mjs";

const progress = new Set(["","À traiter","En cours","En attente de preuves","À revoir par l’auditeur"]);
const roles = new Set(["Audité","D2F","À répartir entre l’audité et D2F"]);

export function readActionTracking(input) {
  const reject = message => { throw Object.assign(new Error(message),{status:400}); };
  if (input.confirmed !== true) reject("Confirmation explicite de l’auditeur requise.");
  const {priority, owner, deadline, progress:state, responsible} = input;
  if (!["KEEP","","P0","P1","P2"].includes(priority) || !progress.has(state) || !roles.has(responsible) ||
      typeof owner !== "string" || owner.length > 160 || typeof deadline !== "string") reject("Données de pilotage invalides.");
  if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
      !Number.isFinite(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0,10) !== deadline)) reject("Échéance invalide.");
  return {...(priority === "KEEP" ? {} : {priority}), fields:{owner:owner.trim(),deadline,progress:state,responsible}};
}

export async function actionRevisionId(tenant, mission, action, parent) {
  const hash = await sha256(new TextEncoder().encode(JSON.stringify([tenant,mission,action,parent])));
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20,32)}`;
}
