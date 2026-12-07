import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../custom_components/ihome/frontend/three.module.min.js';
import {createExample,parseFloorplan,serializeFloorplan,toWorld,deviceStates,loadFloorplan,validateLocalPath,stripXmlControlChars,LIMITS} from '../custom_components/ihome/frontend/floorplan-model.js';
import {FloorplanDocument} from '../custom_components/ihome/frontend/floorplan-document.js';
import {MAX_POINT_LIGHTS,buildFloorplanGeometry,updateFloorplanDevices,disposeTree,ConfiguredFloorplanScene} from '../custom_components/ihome/frontend/floorplan-scene.js';
import {IHome3DScene} from '../custom_components/ihome/frontend/ihome-3d.js';
const fixture=()=>createExample();
const bad=(change,pattern)=>{const p=fixture();change(p);assert.throws(()=>parseFloorplan(p),pattern);};
test('synthetic example validates, clones, and roundtrips without HA state',()=>{const p=fixture(),result=parseFloorplan(p);assert.deepEqual(result,p);assert.notEqual(result,p);assert.deepEqual(parseFloorplan(serializeFloorplan(p)),p);assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../custom_components/ihome/frontend/floorplan-example.json',import.meta.url))),p);});
test('rejects syntax, missing version, unknown keys, oversized and deep inputs',()=>{assert.throws(()=>parseFloorplan('{'),/JSON 格式/);bad(p=>delete p.schemaVersion,/schemaVersion/);bad(p=>p.schemaVersion=2,/版本/);bad(p=>p.texture='https://invalid.example/x',/不支持/);assert.throws(()=>parseFloorplan(' '.repeat(LIMITS.bytes+1)),/1 MiB/);const p=fixture();let x=p;for(let i=0;i<20;i++)x=x.extra={};assert.throws(()=>parseFloorplan(p),/深/);});
test('rejects nonfinite values, dimensions, duplicate ids and dangling refs',()=>{for(const v of [NaN,Infinity,-Infinity])bad(p=>p.rooms[0].polygon[0][0]=v,/有限/);bad(p=>p.walls[0].height=-1,/height/);bad(p=>p.devices[0].id=p.rooms[0].id,/重复/);bad(p=>p.devices[0].roomId='missing',/房间不存在/);bad(p=>p.openings[0].wallId='missing',/墙不存在/);bad(p=>p.openings[0].width=20,/超出/);bad(p=>p.devices[0].entityId='script.bad',/实体域/);bad(p=>p.devices[0].position=[50,50],/不在/);});
test('rejects self intersections, degenerate polygons, overlapping openings and budget violations',()=>{bad(p=>p.rooms[0].polygon=[[0,0],[4,4],[0,4],[4,0]],/自交/);bad(p=>p.rooms[0].polygon=[[0,0],[1,0],[2,0]],/面积/);bad(p=>p.openings.push({...p.openings[0],id:'door-b'}),/重叠/);bad(p=>p.rooms[0].polygon=Array.from({length:65},()=>[0,0]),/64/);bad(p=>p.rooms=Array.from({length:65},(_,i)=>({...JSON.parse(JSON.stringify(p.rooms[0])),id:`r-${i}`})),/64/);});
test('rejects polluted, accessor, cyclic, shared, symbolic and non JSON objects without evaluating accessors',()=>{for(const value of [null,[],true,new Date()])assert.throws(()=>parseFloorplan(value));const p=fixture();Object.defineProperty(p,'evil',{enumerable:true,get(){throw Error('EXECUTED');}});assert.throws(()=>parseFloorplan(p),/访问器/);const c=fixture();c.cycle=c;assert.throws(()=>parseFloorplan(c),/引用/);const polluted=JSON.parse(serializeFloorplan(fixture()));Object.defineProperty(polluted,'__proto__',{value:{},enumerable:true});assert.throws(()=>parseFloorplan(polluted),/不允许/);const symbol=fixture();symbol[Symbol('x')]=1;assert.throws(()=>parseFloorplan(symbol),/符号/);});
test('data-driven geometry reflects concave polygon, rotated origin, walls/openings and fixture mapping',()=>{const p=fixture();p.rooms[0].polygon=[[0,0],[4,0],[4,2],[2,2],[2,4],[0,4]];p.devices=p.devices.filter(d=>d.roomId!=='room-a');p.coordinates={unit:'m',origin:[10,20],northDegrees:90};assert.deepEqual(toWorld(p,[0,0]),[10,0,-20]);const m=buildFloorplanGeometry(p);assert.equal(m.group.children[0].geometry.getAttribute('position').count,6);assert.equal(m.devices.size,2);assert.deepEqual(m.devices.get('air-b').mesh.position.toArray(),toWorld(p,[6,3],1.2));assert.ok(m.group.children.some(n=>n.userData.wallId==='wall-b'));disposeTree(m.group);});
test('geometry changes with edited points and disposal deduplicates shared materials',()=>{const a=buildFloorplanGeometry(fixture());const p=fixture();p.rooms[0].polygon[0]=[-2,0];const b=buildFloorplanGeometry(p);assert.notDeepEqual(Array.from(a.group.children[0].geometry.attributes.position.array),Array.from(b.group.children[0].geometry.attributes.position.array));let count=0;a.group.children[0].material.addEventListener('dispose',()=>count++);disposeTree(a.group);assert.equal(count,1);disposeTree(b.group);});
test('entity mapping is explicit and unmapped fixtures stay offline',()=>{const p=fixture();p.devices[0].entityId='light.example';const hass={states:{'light.example':{state:'on'}}};const states=deviceStates(p,hass);assert.equal(states[0].state.state,'on');assert.equal(states[1].state,null);assert.equal(deviceStates(p,{states:{}})[0].state,null);});
test('editor commits drag/attributes, undo/redo, guarded deletion and failed import atomically',()=>{const d=new FloorplanDocument();d.move('devices','light-a',0,[2.5,2]);assert.equal(d.plan.devices[0].position[0],2.5);assert.ok(d.dirty);d.undo();assert.equal(d.plan.devices[0].position[0],2);d.redo();assert.equal(d.plan.devices[0].position[0],2.5);const before=d.export();assert.throws(()=>d.import('{'));assert.equal(d.export(),before);assert.throws(()=>d.remove('rooms','room-a'),/引用/);assert.throws(()=>d.move('rooms','room-a',0,[4,4]));assert.equal(d.export(),before);d.remove('devices','light-a');d.undo();assert.equal(d.export(),before);d.markSaved();assert.equal(d.dirty,false);assert.deepEqual(parseFloorplan(d.export()),d.plan);});
test('local loader rejects remote paths and redirects before consuming configuration',async()=>{for(const path of ['https://example.invalid/a.json','//evil/a.json','/local/../a.json','/local/a%2ejson','/api/config.json','/local/a.json?x=1'])assert.throws(()=>validateLocalPath(path),/本地/);let calls=0;await assert.rejects(loadFloorplan('https://example.invalid/x',{fetcher:()=>{calls++;}}));assert.equal(calls,0);await assert.rejects(loadFloorplan('/local/a.json',{fetcher:async()=>({ok:true,redirected:true})}),/重定向/);const result=await loadFloorplan('/local/a.json',{fetcher:async(path,options)=>{assert.equal(options.redirect,'error');return new Response(serializeFloorplan(fixture()));}});assert.deepEqual(result,fixture());await assert.rejects(loadFloorplan('/local/a.json',{fetcher:async()=>new Response('x',{headers:{'content-length':String(LIMITS.bytes+1)}})}),/1 MiB/);await assert.rejects(loadFloorplan('/local/a.json',{fetcher:async()=>new Response(' '.repeat(LIMITS.bytes+1))}),/1 MiB/);});
test('schema has closed typed v1 structures and matching budgets',()=>{const s=JSON.parse(fs.readFileSync(new URL('../custom_components/ihome/frontend/floorplan.schema.json',import.meta.url)));assert.equal(s.additionalProperties,false);assert.equal(s.properties.schemaVersion.const,1);for(const k of ['rooms','walls','openings','devices']){assert.equal(s.properties[k].maxItems,LIMITS[k]);assert.equal(s.properties[k].items.additionalProperties,false);}assert.equal(s.properties.rooms.items.properties.polygon.maxItems,LIMITS.vertices);});

// Dependency-free evaluation of every JSON Schema keyword used in this contract.
// This is contract coverage, not a general-purpose Draft 2020-12 validator.
function schemaAccepts(s,v){
  if(s.const!==undefined && v!==s.const)return false;
  if(s.enum && !s.enum.includes(v))return false;
  if(s.type==='object'){
    if(v===null||typeof v!=='object'||Array.isArray(v))return false;
    if(s.required.some(k=>!Object.hasOwn(v,k)))return false;
    if(s.additionalProperties===false && Object.keys(v).some(k=>!Object.hasOwn(s.properties,k)))return false;
    return Object.entries(v).every(([k,x])=>schemaAccepts(s.properties[k],x));
  }
  if(s.type==='array')return Array.isArray(v)&&v.length>=(s.minItems??0)&&v.length<=(s.maxItems??Infinity)&&v.every(x=>schemaAccepts(s.items,x));
  if(s.type==='number')return typeof v==='number'&&Number.isFinite(v)&&v>=s.minimum&&v<=s.maximum;
  if(s.type==='string')return typeof v==='string'&&v.length>=s.minLength&&v.length<=s.maxLength&&(!s.pattern||new RegExp(s.pattern).test(v));
  return true;
}
test('schema evaluates synthetic fixtures and rejects malformed field structures',()=>{
  const schema=JSON.parse(fs.readFileSync(new URL('../custom_components/ihome/frontend/floorplan.schema.json',import.meta.url)));
  assert.ok(schemaAccepts(schema,fixture()));
  for(const change of [p=>p.schemaVersion=7,p=>delete p.coordinates,p=>p.coordinates.unit='ft',p=>p.rooms[0].polygon[0]=[0],p=>p.walls[0].height=-1,p=>p.devices[0].kind='script',p=>p.devices[0].entityId='https://bad',p=>p.openings[0].unexpected=true]){const p=fixture();change(p);assert.equal(schemaAccepts(schema,p),false);assert.throws(()=>parseFloorplan(p));}
});
test('object budgets reject sparse arrays and hidden serialization hooks without running code',()=>{
  const p=fixture();p.rooms=Array(10);assert.throws(()=>parseFloorplan(p),/空缺/);
  const q=fixture();let invoked=false;Object.defineProperty(q,'toJSON',{get(){invoked=true;throw Error('unexpected');}});assert.throws(()=>parseFloorplan(q),/不允许/);assert.equal(invoked,false);
  const huge=fixture();huge.name='x'.repeat(LIMITS.bytes+1);assert.throws(()=>parseFloorplan(huge),/预算/);
});
test('history is bounded, room geometry undo restores exact points and wall deletion guards references',()=>{
  const d=new FloorplanDocument();d.move('rooms','room-a',0,[-1,0]);assert.deepEqual(d.plan.rooms[0].polygon[0],[-1,0]);d.undo();assert.deepEqual(d.plan.rooms[0].polygon[0],[0,0]);assert.throws(()=>d.remove('walls','wall-b'),/引用/);
  for(let i=0;i<70;i++){const p=JSON.parse(d.export());p.name=`example-${i}`;d.commit(p);}assert.equal(d.undoStack.length,60);
});
test('loading propagates abort and rejects HTTP failures without service calls',async()=>{
  const controller=new AbortController();controller.abort();await assert.rejects(loadFloorplan('/local/a.json',{signal:controller.signal,fetcher:async(path,opts)=>{opts.signal.throwIfAborted();}}));
  await assert.rejects(loadFloorplan('/local/a.json',{fetcher:async()=>new Response('missing',{status:404})}),/HTTP 404/);
});

test('NB8a: loadFloorplan works without AbortSignal.any or AbortSignal.timeout',async()=>{
  const origAny=AbortSignal.any, origTimeout=AbortSignal.timeout;
  AbortSignal.any=undefined; AbortSignal.timeout=undefined;
  try {
    const ok=await loadFloorplan('/local/a.json',{fetcher:async()=>new Response(serializeFloorplan(fixture()))});
    assert.deepEqual(ok,fixture());
    const ctrl=new AbortController();
    const pending=loadFloorplan('/local/a.json',{signal:ctrl.signal,fetcher:(_p,opts)=>new Promise((_res,rej)=>{opts.signal.addEventListener('abort',()=>rej(new Error('ABORTED')));})});
    ctrl.abort();
    await assert.rejects(pending,/ABORTED/);
    await assert.rejects(loadFloorplan('/local/a.json',{timeoutMs:15,fetcher:(_p,opts)=>new Promise((_res,rej)=>{opts.signal.addEventListener('abort',()=>rej(opts.signal.reason||new Error('TIMEOUT')));})}),/超时|Timeout/);
  } finally {
    AbortSignal.any=origAny; AbortSignal.timeout=origTimeout;
  }
});

test('NB7: FloorplanDocument.move rejects invalid kind and out-of-bounds vertex indices',()=>{
  const d=new FloorplanDocument();
  const before=d.export();
  assert.throws(()=>d.move('walls','wall-a',0,[1,1]),/仅支持房间顶点与设备拖动/);
  assert.throws(()=>d.move('bogus','room-a',0,[1,1]),/仅支持房间顶点与设备拖动/);
  assert.throws(()=>d.move('rooms','room-a',4,[0,2]),/顶点索引越界/);
  assert.throws(()=>d.move('rooms','room-a',-1,[0,2]),/顶点索引越界/);
  assert.throws(()=>d.move('rooms','room-a',1.5,[0,2]),/顶点索引越界/);
  assert.throws(()=>d.move('rooms','room-a',NaN,[0,2]),/顶点索引越界/);
  assert.throws(()=>d.remove('bogus','room-a'),/不支持的对象类型/);
  assert.equal(d.plan.rooms[0].polygon.length,4);
  assert.equal(d.export(),before);
});

test('B3 & NB8b: 256-light scene caps PointLight pool, syncs emissive for all lights, and guards disposed updates',()=>{
  const p=fixture();
  p.devices=Array.from({length:LIMITS.devices},(_,i)=>({
    id:`light-${i}`,
    kind:'light',
    roomId:'room-a',
    position:[0.2+(i%16)*0.2,0.2+Math.floor(i/16)*0.2],
    elevation:2.4,
    entityId:`light.example_${i}`,
  }));
  const model=buildFloorplanGeometry(p);
  let pointLightNodes=0;
  model.group.traverse(o=>{if(o.isPointLight)pointLightNodes++;});
  assert.equal(model.devices.size,256);
  assert.ok(MAX_POINT_LIGHTS<=12,'MAX_POINT_LIGHTS must stay safely bounded');
  assert.equal(model.pointLights.length,MAX_POINT_LIGHTS);
  assert.equal(pointLightNodes,MAX_POINT_LIGHTS);

  // All 256 lights ON: all 256 meshes get emissive, exactly MAX_POINT_LIGHTS active PointLights
  const allOn={states:Object.fromEntries(p.devices.map(d=>[d.entityId,{state:'on'}]))};
  updateFloorplanDevices(model,allOn);
  for(const d of p.devices){
    assert.equal(model.devices.get(d.id).mesh.material.emissive.getHex(),0xd69b42);
  }
  assert.equal(model.pointLights.filter(l=>l.intensity>0).length,MAX_POINT_LIGHTS);
  assert.deepEqual(model.pointLights[0].position.toArray(),model.devices.get('light-0').mesh.position.toArray());

  // Turning first 8 lights OFF reassigns pool to lights 8..15
  for(let i=0;i<MAX_POINT_LIGHTS;i++)allOn.states[`light.example_${i}`]={state:'off'};
  updateFloorplanDevices(model,allOn);
  assert.equal(model.devices.get('light-0').mesh.material.emissive.getHex(),0);
  assert.equal(model.devices.get('light-0').light,null);
  assert.deepEqual(model.pointLights[0].position.toArray(),model.devices.get(`light-${MAX_POINT_LIGHTS}`).mesh.position.toArray());

  // ConfiguredFloorplanScene.dispose() releases pool and update() after dispose is a safe no-op
  let renderCalls=0, abortCalls=0, disconnectCalls=0, rendererDisposed=0, contextLost=0, canvasRemoved=0;
  const fakeScene={
    disposed:false,
    scene:model.group,
    model,
    events:{abort(){abortCalls++;}},
    observer:{disconnect(){disconnectCalls++;}},
    renderer:{dispose(){rendererDisposed++;},forceContextLoss(){contextLost++;}},
    canvas:{remove(){canvasRemoved++;}},
    render(){renderCalls++;},
  };
  ConfiguredFloorplanScene.prototype.dispose.call(fakeScene);
  assert.equal(fakeScene.disposed,true);
  assert.equal(abortCalls,1);
  assert.equal(disconnectCalls,1);
  assert.equal(rendererDisposed,1);
  assert.equal(contextLost,1);
  assert.equal(canvasRemoved,1);
  assert.equal(model.pointLights.length,0);
  assert.equal(model.devices.get(`light-${MAX_POINT_LIGHTS}`).light,null);

  // Calling update() after dispose does nothing and does not call render()
  const beforeHex=model.devices.get('light-0').mesh.material.emissive.getHex();
  ConfiguredFloorplanScene.prototype.update.call(fakeScene,{states:{'light.example_0':{state:'on'}}});
  assert.equal(renderCalls,0);
  assert.equal(model.devices.get('light-0').mesh.material.emissive.getHex(),beforeHex);
});

test('ihome-3d.js dispose deduplicates shared GPU resources, cleans skyTextures/shadow maps, and is idempotent',()=>{
  const counts={geo:0,mat:0,tex:0,sky:0,shadow:0,renderer:0,loss:0,cleanup:0,raf:0};
  const sharedGeo=new THREE.BoxGeometry(1,1,1);
  sharedGeo.addEventListener('dispose',()=>counts.geo++);
  const sharedTex=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  sharedTex.addEventListener('dispose',()=>counts.tex++);
  const sharedMat=new THREE.MeshStandardMaterial({map:sharedTex});
  sharedMat.addEventListener('dispose',()=>counts.mat++);
  const skyTex=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  skyTex.addEventListener('dispose',()=>counts.sky++);

  const scene=new THREE.Scene();
  scene.add(new THREE.Mesh(sharedGeo,sharedMat));
  scene.add(new THREE.Mesh(sharedGeo,[sharedMat]));
  const sun=new THREE.DirectionalLight(0xffffff,1);
  sun.shadow.map={dispose(){counts.shadow++;}};
  scene.add(sun);

  let removed=false;
  const fakeCanvas={parentNode:{removeChild(el){if(el===fakeCanvas)removed=true;fakeCanvas.parentNode=null;}}};
  const origCancel=globalThis.cancelAnimationFrame;
  globalThis.cancelAnimationFrame=id=>{if(id===42)counts.raf++;};
  try {
    const inst={
      _disposed:false,
      _raf:42,
      _cleanupListeners(){counts.cleanup++;},
      scene,
      _skyTextures:{night:skyTex,duplicate:skyTex},
      _extraTexture:sharedTex,
      renderer:{dispose(){counts.renderer++;},forceContextLoss(){counts.loss++;}},
      canvas:fakeCanvas,
    };
    IHome3DScene.prototype.dispose.call(inst);
    IHome3DScene.prototype.dispose.call(inst); // idempotent second call
    assert.equal(inst._disposed,true);
    assert.equal(counts.raf,1);
    assert.equal(counts.cleanup,1);
    assert.equal(counts.geo,1);
    assert.equal(counts.mat,1);
    assert.equal(counts.tex,1);
    assert.equal(counts.sky,1);
    assert.equal(counts.shadow,1);
    assert.equal(counts.renderer,1);
    assert.equal(counts.loss,1);
    assert.equal(removed,true);
  } finally {
    globalThis.cancelAnimationFrame=origCancel;
  }
});

// Lightweight DOM harness to instantiate and test IHomeFloorplanEditor directly in Node
function createEditorDomHarness() {
  const listeners=new Map();
  const decode=s=>String(s).replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  class MiniNode {
    constructor(tag='div',attrs={}){
      this.tagName=tag.toUpperCase();
      this.attrs=attrs;
      this.id=attrs.id||'';
      this.disabled=Object.hasOwn(attrs,'disabled');
      this.value=attrs.value!==undefined?decode(attrs.value):'';
      this.textContent='';
      this.options=[];
      this.files=[];
      this.dataset={};
      this.onclick=null;
      this.onchange=null;
      this.onpointerdown=null;
      this.onpointermove=null;
      this.onpointerup=null;
      this.onpointercancel=null;
      this.onlostpointercapture=null;
      this._captured=new Set();
    }
    click(){if(!this.disabled&&this.onclick)return this.onclick({target:this});}
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k]??null;}
    setPointerCapture(id){this._captured.add(id);}
    hasPointerCapture(id){return this._captured.has(id);}
    releasePointerCapture(id){this._captured.delete(id);}
    getScreenCTM(){return this._ctm??null;}
    querySelector(){return null;}
    closest(){return null;}
    replaceChildren(...nodes){this._children=nodes;}
  }
  function parseAttrs(str){
    const attrs={};
    const re=/([a-zA-Z0-9_-]+)(?:\s*=\s*"([^"]*)")?/g;
    let m;
    while((m=re.exec(str))!==null){attrs[m[1]]=m[2]!==undefined?m[2]:'';}
    return attrs;
  }
  class MiniShadowRoot {
    constructor(){this._html='';this.byId=new Map();this.alertEl=null;this.svgEl=null;}
    set innerHTML(html){
      this._html=String(html);
      this.byId.clear();
      this.alertEl=new MiniNode('p',{role:'alert'});
      this.svgEl=null;
      const tagRe=/<(button|select|input|textarea|svg|div)\b([^>]*)>/g;
      let m;
      while((m=tagRe.exec(this._html))!==null){
        const tag=m[1], attrs=parseAttrs(m[2]);
        const node=new MiniNode(tag,attrs);
        if(tag==='svg')this.svgEl=node;
        if(tag==='textarea'){
          const end=this._html.indexOf('</textarea>',m.index+m[0].length);
          if(end>=0)node.value=decode(this._html.slice(m.index+m[0].length,end));
        }
        if(tag==='select'){
          const end=this._html.indexOf('</select>',m.index+m[0].length);
          if(end>=0){
            const inner=this._html.slice(m.index+m[0].length,end);
            const optRe=/<option\b([^>]*)>([\s\S]*?)<\/option>/g;
            let om;
            while((om=optRe.exec(inner))!==null){
              const oa=parseAttrs(om[1]);
              const val=oa.value!==undefined?decode(oa.value):decode(om[2]);
              const selected=Object.hasOwn(oa,'selected');
              node.options.push({value:val,selected,text:decode(om[2])});
            }
            const chosen=node.options.find(o=>o.selected)||node.options[0];
            node.value=chosen?chosen.value:'';
          }
        }
        if(node.id)this.byId.set(node.id,node);
      }
    }
    get innerHTML(){return this._html;}
    querySelector(sel){
      if(sel==='[role=alert]')return this.alertEl;
      if(sel==='svg')return this.svgEl;
      if(sel.startsWith('#'))return this.byId.get(sel.slice(1))||null;
      return null;
    }
  }
  class MiniHTMLElement {
    constructor(){this.isConnected=true;}
    attachShadow(){this.shadowRoot=new MiniShadowRoot();return this.shadowRoot;}
  }
  const win={
    customCards:[],
    confirm:()=>true,
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
    removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
    dispatchEvent(evt){for(const fn of listeners.get(evt.type)||[])fn(evt);},
  };
  return {MiniHTMLElement,MiniNode,win};
}

let editorModulePromise;
async function loadEditorModule(){
  if(!editorModulePromise){
    const harness=createEditorDomHarness();
    globalThis.HTMLElement=harness.MiniHTMLElement;
    globalThis.window=harness.win;
    globalThis.customElements={_m:new Map(),get(n){return this._m.get(n);},define(n,c){this._m.set(n,c);}};
    editorModulePromise=import('../custom_components/ihome/frontend/floorplan-editor.js').then(mod=>({...mod,harness}));
  }
  return editorModulePromise;
}

test('B1: editor keeps selection and <select> synced across add/delete/undo/redo, wall-only plans, and empty docs',async()=>{
  const {IHomeFloorplanEditor}=await loadEditorModule();
  const editor=new IHomeFloorplanEditor();
  editor.connectedCallback();
  const $=s=>editor.shadowRoot.querySelector(s);

  // Add room -> delete selected -> selection syncs to room-a and matches <select>
  $('#kind').value='rooms';
  $('#add').click();
  assert.equal(editor.selection.id,'new-1');
  assert.equal($('#select').value,'rooms:new-1');

  $('#delete').click();
  assert.deepEqual(editor.selection,{kind:'rooms',id:'room-a'});
  assert.equal($('#select').value,'rooms:room-a');
  assert.equal($('#name').value,'示例房间 A');
  assert.ok($('#properties').value.includes('"room-a"'));

  // Add then undo -> selection falls back to room-a instead of dangling new-1
  $('#kind').value='rooms';
  $('#add').click();
  assert.equal(editor.selection.id,'new-1');
  $('#undo').click();
  assert.deepEqual(editor.selection,{kind:'rooms',id:'room-a'});
  assert.equal($('#select').value,'rooms:room-a');
  $('#redo').click();
  assert.equal(editor.doc.plan.rooms.length,3);
  assert.equal($('#select').value,`${editor.selection.kind}:${editor.selection.id}`);

  // Wall-only valid config (no rooms) -> selection syncs to walls[0]
  const wallOnly={...fixture(),rooms:[],openings:[],devices:[],walls:[fixture().walls[0]]};
  editor.doc.commit(wallOnly);
  editor.selection={kind:'rooms',id:'room-a'};
  editor.render();
  assert.deepEqual(editor.selection,{kind:'walls',id:'wall-a'});
  assert.equal($('#select').value,'walls:wall-a');
  assert.equal($('#delete').disabled,false);

  // Delete last remaining object -> empty doc sets selection=null and disables edit/apply/delete buttons
  $('#delete').click();
  assert.equal(editor.selection,null);
  assert.equal($('#select').disabled,true);
  assert.equal($('#name').disabled,true);
  assert.equal($('#apply-fields').disabled,true);
  assert.equal($('#properties').disabled,true);
  assert.equal($('#apply').disabled,true);
  assert.equal($('#delete').disabled,true);
  editor.disconnectedCallback();
});

test('NB2, NB3, NB4, NB5, NB6 & NB8c: viewBox, drag guards, file reset, meta validation, smart openings, SVG control char stripping',async()=>{
  const {IHomeFloorplanEditor,findOpeningSlot,harness}=await loadEditorModule();
  const editor=new IHomeFloorplanEditor();
  editor.connectedCallback();
  const $=s=>editor.shadowRoot.querySelector(s);

  // NB2: viewBox covers walls beyond rooms, wall-only plans, devices, and empty plan
  const wallOnly={...fixture(),rooms:[],openings:[],devices:[],walls:[{id:'far-wall',start:[12,15],end:[20,18],height:2.7,thickness:0.15}]};
  editor.doc.commit(wallOnly);
  editor.render();
  const [vx,vy,vw,vh]=editor.viewBox;
  assert.ok(vx<=12 && vx+vw>=20,'viewBox X must cover wall-only span');
  assert.ok(vy<=-18 && vy+vh>=-15,'viewBox Y must cover wall-only span');
  editor.doc.commit({...fixture(),rooms:[],walls:[],openings:[],devices:[]});
  editor.render();
  assert.deepEqual(editor.viewBox,[-1,-6,10,7]);

  // Restore example
  editor.doc.commit(fixture());
  editor.render();

  // NB3: null getScreenCTM during pointermove does not throw; lostpointercapture & Escape cancel drag
  const svg=$('svg');
  svg._ctm=null;
  editor.drag={kind:'devices',id:'light-a',index:0,pointerId:7,position:null};
  assert.doesNotThrow(()=>svg.onpointermove({clientX:10,clientY:20}));
  svg.onlostpointercapture();
  assert.equal(editor.drag,null);
  editor.drag={kind:'devices',id:'light-a',index:0,pointerId:8,position:[2.5,2]};
  harness.win.dispatchEvent({type:'keydown',key:'Escape'});
  assert.equal(editor.drag,null);

  // NB4: file input value resets in finally on invalid JSON, oversized file, and valid file
  const fileInput=$('#file');
  fileInput.value='C:\\fakepath\\bad.json';
  await fileInput.onchange({target:{...fileInput,set value(v){fileInput.value=v;},get value(){return fileInput.value;},files:[{size:10,async text(){return '{bad';}}]}});
  assert.equal(fileInput.value,'');
  assert.match($('[role=alert]').textContent,/JSON 格式/);

  fileInput.value='C:\\fakepath\\huge.json';
  await fileInput.onchange({target:{...fileInput,set value(v){fileInput.value=v;},get value(){return fileInput.value;},files:[{size:LIMITS.bytes+5,async text(){return '{}';}}]}});
  assert.equal(fileInput.value,'');
  assert.match($('[role=alert]').textContent,/1 MiB/);

  // NB5: #apply-meta rejects null, arrays, and primitives with clear Chinese error
  for(const badMeta of ['null','[]','123','true','"text"']){
    $('#meta').value=badMeta;
    $('#apply-meta').click();
    assert.match($('[role=alert]').textContent,/全局属性必须是 JSON 对象/);
  }

  // NB6: consecutive opening additions find non-overlapping slots and adapt to short/low walls
  const beforeOpenings=editor.doc.plan.openings.length;
  for(let i=0;i<3;i++){
    $('#kind').value='openings';
    $('#add').click();
  }
  assert.equal(editor.doc.plan.openings.length,beforeOpenings+3);
  const shortWallPlan={...fixture(),rooms:[],openings:[],devices:[],walls:[{id:'short-w',start:[0,0],end:[0.5,0],height:1.4,thickness:0.15}]};
  const slot=findOpeningSlot(shortWallPlan);
  assert.equal(slot.wallId,'short-w');
  assert.equal(slot.width,0.5);
  assert.equal(slot.height,1.4);
  shortWallPlan.openings.push({id:'o1',kind:'door',...slot});
  assert.throws(()=>findOpeningSlot(shortWallPlan),/无可用空闲区间/);

  // Floating-point adjacent opening tolerance: [0, 0.1] + [0.1, 0.3] (0.1 + 0.2 = 0.30000000000000004) + [0.3, 7.0]
  const fpPlan={
    ...fixture(),
    rooms:[],
    devices:[],
    walls:[{id:'fp-w',start:[0,0],end:[7,0],height:2.7,thickness:0.15}],
    openings:[
      {id:'op-left',kind:'door',wallId:'fp-w',offset:0,width:0.1,height:2,sillHeight:0},
      {id:'op-right',kind:'window',wallId:'fp-w',offset:0.3,width:6.7,height:1.2,sillHeight:0.8},
    ],
  };
  const fpSlot=findOpeningSlot(fpPlan,'fp-w');
  assert.equal(fpSlot.offset,0.1);
  assert.equal(fpSlot.width,0.2);
  fpPlan.openings.push({id:'op-mid',kind:'door',...fpSlot});
  assert.doesNotThrow(()=>parseFloorplan(fpPlan),'0.1 + 0.2 adjacent opening must pass overlap tolerance');
  // Genuine overlap (> 1e-9) must still be rejected
  const overlappingPlan=JSON.parse(JSON.stringify(fpPlan));
  overlappingPlan.openings[2].width=0.205;
  assert.throws(()=>parseFloorplan(overlappingPlan),/重叠/);

  // Editor narrow-screen guard & dark preview protection: select, input constrained to max-width: calc(100% - 8px)
  assert.match(editor.shadowRoot.innerHTML,/select,input\{[^}]*max-width:calc\(100% - 8px\);box-sizing:border-box/,'editor select/input must set max-width: calc(100% - 8px); box-sizing: border-box');
  assert.match(editor.shadowRoot.innerHTML,/:host\{[^}]*--fp-card-bg:#111e30;--fp-text:#e2e8f0;/,'editor :host must declare --fp-card-bg and --fp-text to protect embedded 3D preview');

  // NB8c: SVG export strips illegal XML ASCII control characters
  assert.equal(stripXmlControlChars('A\u0000B\u0007C\u001fD\u007fE'),'ABCDE');
  const ctrlPlan=fixture();
  ctrlPlan.rooms[0].name='测试\u0000房间\u0007\u001fA';
  editor.doc.commit(ctrlPlan);
  const svgMarkup=editor.svg();
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(svgMarkup));
  assert.ok(svgMarkup.includes('测试房间A'));
  editor.disconnectedCallback();
});

test('B2 & NB1: ihome-cards.js uses versioned floorplan-editor import, guards stale rejection, circuit-breaks hass storms, and clears errors on default switch',async()=>{
  const cardSource=fs.readFileSync(new URL('../custom_components/ihome/frontend/ihome-cards.js',import.meta.url),'utf8');
  assert.match(cardSource,/import\(`\/ihome\/floorplan-editor\.js\?v=\$\{CARD_VERSION\}`\)/,'NB1: dynamic import must include ?v=${CARD_VERSION}');

  // Execute ihome-cards.js in a minimal vm sandbox to exercise IHomeFloorplanCard B2 paths
  const registry=new Map();
  class MockEl {
    constructor(tag='div',classes=[]){
      this.tagName=tag.toUpperCase();
      this.classList={_s:new Set(classes),add(...c){c.forEach(x=>this._s.add(x));},remove(...c){c.forEach(x=>this._s.delete(x));},toggle(c,f){const on=f===undefined?!this._s.has(c):Boolean(f);if(on)this._s.add(c);else this._s.delete(c);return on;},contains(c){return this._s.has(c);}};
      this.style={};
      this.children=[];
      this.parentNode=null;
      this.isConnected=true;
      this.attrs={};
      this.textContent='';
      this.shadowRoot=null;
    }
    set className(v){this.classList._s=new Set(String(v||'').split(/\s+/).filter(Boolean));}
    get className(){return Array.from(this.classList._s).join(' ');}
    setAttribute(k,v){this.attrs[k]=String(v);}
    attachShadow(){this.shadowRoot=new MockEl('shadow');return this.shadowRoot;}
    appendChild(el){el.parentNode=this;this.children.push(el);return el;}
    replaceChildren(...nodes){this.children=[];this.textContent='';for(const n of nodes)this.appendChild(n);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;}
    set innerHTML(val){
      this._html=String(val||'');
      this.children=[];
      const stack=[this];
      const tokenRe=/<(\/?)(div|section|header|button|p|span)\b([^>]*)>/gi;
      let m;
      while((m=tokenRe.exec(this._html))!==null){
        const closing=Boolean(m[1]), tag=m[2].toLowerCase(), attrs=m[3]||'';
        if(closing){
          if(stack.length>1)stack.pop();
        } else {
          const clsMatch=/class="([^"]+)"/.exec(attrs);
          const node=new MockEl(tag,clsMatch?clsMatch[1].split(/\s+/).filter(Boolean):[]);
          stack[stack.length-1].appendChild(node);
          if(!attrs.trim().endsWith('/'))stack.push(node);
        }
      }
    }
    get innerHTML(){return this._html||'';}
    querySelector(sel){
      if(sel.startsWith('.')){
        const cls=sel.slice(1);
        for(const c of this.children){
          if(c.classList.contains(cls))return c;
          const nested=c.querySelector(sel);
          if(nested)return nested;
        }
      }
      return null;
    }
    querySelectorAll(){return [];}
    addEventListener(){}
    removeEventListener(){}
  }
  const sandbox={
    console:{info(){},warn(){},error(){}},
    HTMLElement:MockEl,
    customElements:{get:n=>registry.get(n),define:(n,c)=>registry.set(n,c)},
    document:{
      createElement:tag=>new MockEl(tag),
      body:new MockEl('body'),
      documentElement:new MockEl('html'),
      querySelector:()=>null,
      querySelectorAll:()=>[],
      addEventListener(){},
      removeEventListener(){},
    },
    window:{
      customCards:[],
      location:{pathname:'/'},
      matchMedia:()=>({matches:false}),
      addEventListener(){},
      removeEventListener(){},
    },
    navigator:{userAgent:'node'},
    setTimeout,clearTimeout,
    URL,
  };
  sandbox.window.document=sandbox.document;
  vm.runInNewContext(cardSource,sandbox);

  const CardClass=registry.get('ihome-floorplan-card');
  assert.ok(CardClass);

  // Case 1: Stale import rejection after switching back to default mode must NOT touch active default 3D canvas
  const card=new CardClass();
  let rejectFirst;
  let importCalls=0;
  let defaultSceneDisposed=0;
  card._importFloorplanEditorModule=()=>{importCalls++;return new Promise((_res,rej)=>{rejectFirst=rej;});};
  card._init3D=function(){
    if(this._config.floorplan!==undefined||this._config.floorplan_url!==undefined)return;
    const host=this._stageEl.querySelector('.fp-webgl-host');
    const canvas=new MockEl('canvas',['default-3d-canvas']);
    host.appendChild(canvas);
    this._scene3d={canvas,dispose(){defaultSceneDisposed++;},updateState(){},setAtmosphere(){},resize(){}};
  };
  card.setConfig({floorplan_url:'/ihome/floorplan-example.json',default_fullscreen:false});
  assert.equal(importCalls,1);
  // Switch back to default mode before custom import settles
  card.setConfig({title:'我的家',default_fullscreen:false});
  const host=card._stageEl.querySelector('.fp-webgl-host');
  assert.ok(host.querySelector('.default-3d-canvas'),'default 3D canvas should be mounted');
  rejectFirst(new Error('network boom'));
  await new Promise(r=>setTimeout(r,10));
  assert.equal(defaultSceneDisposed,0);
  assert.ok(host.querySelector('.default-3d-canvas'),'stale rejection must NOT wipe default 3D canvas');
  assert.equal(host.querySelector('.fp-custom-error'),null);

  // Case 2: Failed current revision circuit-breaks repeated hass pushes, allows explicit retry, and clears error on default switch
  const card2=new CardClass();
  let calls2=0;
  let shouldFail=true;
  card2._importFloorplanEditorModule=async()=>{
    calls2++;
    if(shouldFail)throw new Error('500 error');
  };
  card2._init3D=function(){
    if(this._config.floorplan!==undefined||this._config.floorplan_url!==undefined)return;
    const h=this._stageEl.querySelector('.fp-webgl-host');
    h.appendChild(new MockEl('canvas',['default-3d-canvas']));
    this._scene3d={dispose(){},updateState(){},setAtmosphere(){},resize(){}};
  };
  card2.setConfig({floorplan:fixture(),default_fullscreen:false});
  await new Promise(r=>setTimeout(r,10));
  assert.equal(calls2,1);
  const host2=card2._stageEl.querySelector('.fp-webgl-host');
  assert.ok(host2.querySelector('.fp-custom-error'),'error node should be shown');

  // Repeated hass pushes must NOT re-trigger import()
  for(let i=0;i<5;i++)card2.hass={states:{},themes:{darkMode:true}};
  await new Promise(r=>setTimeout(r,10));
  assert.equal(calls2,1,'hass updates must be circuit-broken for failed revision');

  // Switching from failed custom mode back to default mode clears residual error before mounting default 3D
  card2.setConfig({title:'我的家',default_fullscreen:false});
  assert.equal(host2.querySelector('.fp-custom-error'),null,'error placeholder must be cleared when switching to default mode');
  assert.ok(host2.querySelector('.default-3d-canvas'),'default 3D canvas mounted cleanly');

  // Explicit retry button clears circuit breaker and succeeds when module recovers
  card2.setConfig({floorplan:fixture(),default_fullscreen:false});
  await new Promise(r=>setTimeout(r,10));
  assert.equal(calls2,2);
  const retryBtn=host2.querySelector('.fp-custom-retry');
  assert.ok(retryBtn,'retry button should be present');
  shouldFail=false;
  const origCreate=sandbox.document.createElement;
  sandbox.document.createElement=tag=>{
    const el=origCreate(tag);
    if(tag==='ihome-configured-floorplan')el.setSource=cfg=>{el._src=cfg;};
    return el;
  };
  retryBtn.onclick();
  await new Promise(r=>setTimeout(r,10));
  assert.equal(calls2,3,'explicit retry should re-attempt import');
  assert.ok(card2._customElement,'retry recovery should mount custom element');

  // UI defect guards: default -> custom switch clears stage.style.background, applies adaptive non-clipping class,
  // and styles .fp-custom-error / .fp-custom-retry with high-contrast dark-safe surfaces
  assert.match(cardSource,/\.fp-stage\.is-custom-floorplan\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*680px;/);
  assert.match(cardSource,/\.fp-stage\.is-custom-floorplan\s+\.fp-webgl-host\s*\{[^}]*position:\s*relative;[^}]*height:\s*auto;/);
  assert.match(cardSource,/\.fp-custom-error\s*\{[^}]*background:\s*#[0-9a-fA-F]{6};[^}]*color:\s*#[0-9a-fA-F]{6};/);
  assert.match(cardSource,/\.fp-custom-retry\s*\{[^}]*background:\s*#[0-9a-fA-F]{6};[^}]*color:\s*#[0-9a-fA-F]{6};/);

  const card3=new CardClass();
  card3._importFloorplanEditorModule=async()=>{};
  card3._init3D=function(){
    if(this._config.floorplan!==undefined||this._config.floorplan_url!==undefined)return;
    this._scene3d={dispose(){},updateState(){},setAtmosphere(){},resize(){}};
  };
  // First render in default mode -> sets sunny/night inline background on stage
  card3.setConfig({title:'我的家',default_fullscreen:false});
  card3.hass={states:{},themes:{darkMode:false}};
  assert.ok(card3._stageEl.style.background,'default mode should set atmosphere inline background');
  assert.equal(card3._stageEl.classList.contains('is-custom-floorplan'),false);
  // Switch to configured mode -> clears inline background and switches to adaptive class (no 680px inline clamp)
  card3.setConfig({floorplan:fixture(),default_fullscreen:false});
  await new Promise(r=>setTimeout(r,10));
  assert.equal(card3._stageEl.style.background,'','configured mode must reset stage.style.background');
  assert.equal(card3._stageEl.style.height,'','configured mode must not hardcode inline height: 680px');
  assert.equal(card3._stageEl.classList.contains('is-custom-floorplan'),true,'configured mode must enable adaptive stage class');
  // Switch back to default mode -> removes custom class and restores atmosphere background
  card3.setConfig({title:'我的家',default_fullscreen:false});
  assert.equal(card3._stageEl.classList.contains('is-custom-floorplan'),false);
  assert.ok(card3._stageEl.style.background,'returning to default mode should restore atmosphere background');

  // Verify <ihome-configured-floorplan> host background/color fallback chain and empty alert margin reset
  const {IHomeConfiguredFloorplan}=await loadEditorModule();
  const viewer=new IHomeConfiguredFloorplan();
  viewer.setSource({floorplan:fixture()});
  assert.match(viewer.shadowRoot.innerHTML,/:host\{[^}]*background:var\(--fp-card-bg,var\(--ha-card-background,var\(--card-background-color,#111e30\)\)\);color:var\(--fp-text,var\(--primary-text-color,#e2e8f0\)\)/);
  assert.match(viewer.shadowRoot.innerHTML,/\[role="alert"\]:empty\{[^}]*margin:0/);
  viewer.disconnectedCallback();
});

test('HA stock light theme contrast for standalone viewer and editor embedded 3D preview',async()=>{
  const {IHomeConfiguredFloorplan,IHomeFloorplanEditor}=await loadEditorModule();
  const parseHex=hex=>{const m=/^#([0-9a-f]{6})$/i.exec(hex.trim());assert.ok(m,`expected 6-digit hex color, got ${hex}`);const n=parseInt(m[1],16);return [(n>>16)&255,(n>>8)&255,n&255];};
  const relLum=rgb=>rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;}).reduce((a,c,i)=>a+c*[0.2126,0.7152,0.0722][i],0);
  const contrast=(c1,c2)=>{const l1=relLum(parseHex(c1)),l2=relLum(parseHex(c2));return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);};
  const resolveCssVar=(expr,vars)=>{
    let out=expr.trim();
    while(out.startsWith('var(')&&out.endsWith(')')){
      const inner=out.slice(4,-1);
      let depth=0,comma=-1;
      for(let i=0;i<inner.length;i++){
        if(inner[i]==='(')depth++;
        else if(inner[i]===')')depth--;
        else if(inner[i]===','&&depth===0){comma=i;break;}
      }
      const name=(comma===-1?inner:inner.slice(0,comma)).trim();
      const fallback=comma===-1?'':inner.slice(comma+1).trim();
      out=Object.hasOwn(vars,name)&&vars[name]?vars[name].trim():fallback;
    }
    return out;
  };
  const parseHostDecls=html=>{
    const hostMatch=/:host\{([^}]*)\}/.exec(html);
    assert.ok(hostMatch,'missing :host rule');
    const decls={};
    for(const part of hostMatch[1].split(';')){
      const idx=part.indexOf(':');
      if(idx>0)decls[part.slice(0,idx).trim()]=part.slice(idx+1).trim();
    }
    return decls;
  };

  const viewer=new IHomeConfiguredFloorplan();
  viewer.setSource({floorplan:fixture()});
  const viewerDecls=parseHostDecls(viewer.shadowRoot.innerHTML);
  viewer.disconnectedCallback();

  const editor=new IHomeFloorplanEditor();
  editor.connectedCallback();
  const editorHtml=editor.shadowRoot.innerHTML;
  const editorDecls=parseHostDecls(editorHtml);
  editor.disconnectedCallback();

  // Case 1: HA default light theme (only --card-background-color & --primary-text-color; NO --ha-card-background / --fp-card-bg)
  const haStockLight={'--card-background-color':'#ffffff','--primary-text-color':'#212121'};
  const standaloneBg=resolveCssVar(viewerDecls.background,haStockLight);
  const standaloneFg=resolveCssVar(viewerDecls.color,haStockLight);
  assert.equal(standaloneBg,'#ffffff','standalone viewer must fall back to --card-background-color in HA stock light theme');
  assert.equal(standaloneFg,'#212121','standalone viewer must use --primary-text-color in HA stock light theme');
  assert.ok(contrast(standaloneBg,standaloneFg)>=4.5,`standalone HA light contrast must be >= 4.5, got ${contrast(standaloneBg,standaloneFg).toFixed(2)}`);

  // Case 2: Editor :host declares --fp-card-bg / --fp-text so embedded #preview-host stays dark with high contrast under HA stock light theme
  assert.equal(editorDecls['--fp-card-bg'],'#111e30');
  assert.equal(editorDecls['--fp-text'],'#e2e8f0');
  assert.match(editorHtml,/select,input\{[^}]*max-width:calc\(100% - 8px\)/);
  const editorInheritedVars={...haStockLight,'--fp-card-bg':editorDecls['--fp-card-bg'],'--fp-text':editorDecls['--fp-text']};
  const previewBg=resolveCssVar(viewerDecls.background,editorInheritedVars);
  const previewFg=resolveCssVar(viewerDecls.color,editorInheritedVars);
  assert.equal(previewBg,'#111e30');
  assert.equal(previewFg,'#e2e8f0');
  assert.ok(contrast(previewBg,previewFg)>=4.5,`editor embedded 3D preview contrast must be >= 4.5, got ${contrast(previewBg,previewFg).toFixed(2)}`);
});
