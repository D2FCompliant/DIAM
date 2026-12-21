import test from 'node:test';
import assert from 'node:assert/strict';
import {bindConsolidation} from '../public/control-consolidation.mjs';
import {readConsolidation} from '../worker/consolidation.mjs';

const fields = ["observation","contradictions","new_findings","recommendation","expected_evidence","closure_criteria","req"];
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes,no)=>{ resolve=yes; reject=no; });
  return {promise,resolve,reject};
};
function element() {
  const handlers = {};
  return {value:"",disabled:false,textContent:"",hidden:false,
    addEventListener(name,fn){handlers[name]=fn;},
    fire(name,event={}){return handlers[name]?.({preventDefault(){},...event});},
    replaceChildren(){},innerHTML:""};
}
globalThis.Option = class { constructor(text,value){this.text=text;this.value=value;} };
globalThis.FormData = class {
  constructor(form){this.form=form;}
  get(name){const field=this.form.elements.namedItem(name);return field.disabled ? null : field.value;}
};
function fixture() {
  const inputs = Object.fromEntries(fields.map(name=>[name,element()]));
  const lots=element(), proof=element(), categories=element(), suggestions=element(), status=element(), submit=element(), approve=element();
  const form=Object.assign(element(),{
    elements:{namedItem:name=>inputs[name]},
    querySelector(selector){return {"[data-lots]":lots,"[data-proof-categories]":categories,"[data-suggestions]":suggestions}[selector];},
    querySelectorAll(){return [...Object.values(inputs),proof,lots];}
  });
  const panel=Object.assign(element(),{open:false,
    querySelector(selector){return {form,"[role=status]":status,"button[type=submit]":submit,"[data-approve]":approve}[selector];}});
  let control={question_id:"a",analyse_auditeur:"Original A",preuves:[]};
  let handler;
  const calls=[];
  const controller=bindConsolidation({panel,getControl:()=>control,escape:v=>v,api(path,opts){
    calls.push({path,body:opts&&JSON.parse(opts.body)});
    return handler(path,opts);
  }});
  const result=(other={})=>({baseline:"base",proofs:[],categories:[],suggestions:[],...other});
  return {controller,panel,form,inputs,status,submit,approve,calls,result,
    handler(fn){handler=fn;},change(id){control={question_id:id,analyse_auditeur:"Original "+id,preuves:[]};},
    open(){panel.open=true;panel.fire("toggle");},collapse(){panel.open=false;panel.fire("toggle");},
    edit(text){inputs.observation.value=text;form.fire("input",{target:inputs.observation});},
    submitForm(){form.fire("submit");},approveForm(){approve.fire("click");}
  };
}
function response(body, overrides={}) {
  return {id:"event-1",details:{analysis:readConsolidation(body,{preuves:[]}),...overrides}};
}
test('all fields are disabled before opening and while the GET is pending',async()=>{
  const h=fixture(), wait=deferred();
  h.handler(()=>wait.promise);
  assert.ok(h.inputs.observation.disabled);
  h.open();
  assert.ok(Object.values(h.inputs).every(x=>x.disabled));
  assert.equal(h.submit.disabled,true);
  h.submitForm();
  assert.equal(h.calls.length,1);
  wait.resolve(h.result());
  await settle();
  assert.equal(h.inputs.observation.disabled,false);
  assert.equal(h.inputs.observation.value,"Original A");
});
test('a delayed response for the same reopened control cannot overwrite a newer draft',async()=>{
  const h=fixture(), first=deferred(), second=deferred();
  let n=0;h.handler(()=>++n===1?first.promise:second.promise);
  h.open();h.collapse();h.open();
  second.resolve(h.result());await settle();
  h.edit("New lot – retained");
  first.resolve(h.result());await settle();
  assert.equal(h.inputs.observation.value,"New lot – retained");
  assert.equal(h.controller.hasUnsaved(),true);
});
test('collapse and reopen retain an edited draft without refresh',async()=>{
  const h=fixture();h.handler(async()=>h.result());
  h.open();await settle();h.edit("Brouillon à conserver");
  h.collapse();h.open();
  assert.equal(h.calls.length,1);
  assert.equal(h.inputs.observation.value,"Brouillon à conserver");
  assert.equal(h.approve.disabled,true);
});
test('save locks text, suppresses duplicate POST and confirms the exact persisted content',async()=>{
  const h=fixture(), wait=deferred();
  h.handler((path,opts)=>opts?wait.promise:Promise.resolve(h.result()));
  h.open();await settle();h.edit("Nouveau lot");
  h.submitForm();h.submitForm();
  assert.equal(h.calls.length,2);
  assert.equal(h.controller.isSaving(),true);
  assert.equal(h.inputs.observation.disabled,true);
  wait.resolve(response(h.calls[1].body));await settle();
  assert.equal(h.inputs.observation.value,"Nouveau lot");
  assert.match(h.status.textContent,/contenu confirmé/);
  assert.equal(h.controller.hasUnsaved(),false);
  assert.equal(h.approve.disabled,false);
  assert.equal(h.submit.disabled,true);
});
test('mismatched persistence cannot be approved and never silently replaces the draft',async()=>{
  const h=fixture();
  h.handler(async(path,opts)=>opts?{id:"event-1",details:{analysis:{observation:"ancien"}}}:h.result());
  h.open();await settle();h.edit("Nouveau lot");
  h.submitForm();await settle();
  assert.match(h.status.textContent,/diffère/);
  assert.equal(h.inputs.observation.value,"Nouveau lot");
  assert.equal(h.controller.hasUnsaved(),true);
  assert.equal(h.approve.disabled,true);
  h.approveForm();assert.equal(h.calls.length,2);
});
test('API error retains the draft and permits recovery without a validation',async()=>{
  const h=fixture();h.handler(async(path,opts)=>{if(opts)throw Error("Échec réseau");return h.result();});
  h.open();await settle();h.edit("Données conservées");
  h.submitForm();await settle();
  assert.equal(h.inputs.observation.value,"Données conservées");
  assert.equal(h.submit.disabled,false);
  assert.equal(h.approve.disabled,true);
  assert.match(h.status.textContent,/Échec réseau/);
});
test('navigation invalidates a stale request and isolates the next control',async()=>{
  const h=fixture(), first=deferred();h.handler(path=>path.includes('/a/')?first.promise:Promise.resolve(h.result()));
  h.open();h.controller.close();h.change("B");h.open();await settle();
  assert.equal(h.inputs.observation.value,"Original B");
  first.resolve(h.result());await settle();
  assert.equal(h.inputs.observation.value,"Original B");
});
