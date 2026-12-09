import {BatchTranslator} from "./translation-engine/translator.js";

// WebKit and Firefox use the same local engine. Only model files are fetched.
export function createReportTranslator(language, status) {
  let workerFailed;
  const failure = new Promise(resolve => { workerFailed = resolve; });
  const engine = new BatchTranslator({
    registryUrl: new URL("./translation-models.json", import.meta.url).href,
    useNativeIntGemm: false,
    workers: 1,
    downloadTimeout: 90000
  });
  // The engine forwards its options to the worker using structured clone.
  engine.onerror = workerFailed;
  engine.backing.onerror = event => workerFailed(event.error || new Error(event.message || "Le moteur local a rencontré une erreur."));
  const translate = async text => {
    let timeout;
    try {
      const limit = new Promise(resolve => {
        timeout = setTimeout(() => resolve(new Error("Le moteur local n’a pas répondu. Relance la traduction.")), 120000);
      });
      const result = await Promise.race([
        engine.translate({from:"fr",to:language,text,html:false}),
        failure,
        limit
      ]);
      if (!result?.target?.text?.trim()) throw Error(result?.message || "Le moteur local n’a pas fourni de traduction.");
      return result.target.text;
    } finally {
      clearTimeout(timeout);
    }
  };
  status("Chargement du moteur de traduction sur l’appareil…");
  return {translate, destroy:()=>{
    engine.workers = engine.workers.filter(entry => entry.worker);
    return engine.delete();
  }};
}
