import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createExample,parseFloorplan,serializeFloorplan,toWorld,deviceStates,loadFloorplan,validateLocalPath,LIMITS} from '../custom_components/ihome/frontend/floorplan-model.js';
import {FloorplanDocument} from '../custom_components/ihome/frontend/floorplan-document.js';
import {buildFloorplanGeometry,disposeTree} from '../custom_components/ihome/frontend/floorplan-scene.js';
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
