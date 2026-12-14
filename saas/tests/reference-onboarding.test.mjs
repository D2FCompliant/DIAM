import test from 'node:test';
import assert from 'node:assert/strict';
import {bindReferenceLibrary} from '../public/reference-library-ui.mjs';

test('a cabinet can upload, explicitly validate and open the same reference for control selection', async () => {
  const elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id, {value:'', files:[], innerHTML:''});
    return elements.get(id);
  };
  const previous = globalThis.document;
  globalThis.document = {getElementById:el};
  try {
    const doc = {id:'source-1',original_name:'Methode qualité.txt',sha256:'a'.repeat(64)};
    const calls = [];
    let catalogue;
    bindReferenceLibrary({
      showTab(){},
      run: fn=>fn(),
      onAdmin(){},
      onUse:async id=>{
        assert.equal(id,doc.id);
        assert.equal(catalogue.status,'VALIDATED');
        calls.push('choose-controls');
      },
      api:async (path, request)=>{
        calls.push(path);
        if (path==='/api/documents') {
          assert.equal(request.body.get('document_scope'),'GLOBAL');
          assert.equal(request.body.get('file').name,doc.original_name);
          return doc;
        }
        if (request?.method==='POST') {
          catalogue=JSON.parse(request.body);
          assert.equal(catalogue.document_id,doc.id);
          assert.equal(catalogue.edition,'v3');
          assert.equal(catalogue.program,'CUSTOM_CDC');
          return {};
        }
        return catalogue?[{...doc,catalogue}]:[];
      }
    });
    el('referenceFile').files=[new File(['2.1 Vérification des accès'],doc.original_name)];
    el('referenceFile').onchange();
    assert.equal(el('reference-title').value,'Methode qualité');
    for (const [field,value] of Object.entries({edition:'v3',origin:'Cabinet fictif',scope:'Audit interne',program:'CUSTOM_CDC',state:'DRAFT'})) {
      el('reference-'+field).value=value;
    }
    await el('useImportedReference').onclick();
    assert.deepEqual(calls,['/api/documents','/api/reference-library','/api/reference-library','choose-controls']);
  } finally {
    globalThis.document=previous;
  }
});
