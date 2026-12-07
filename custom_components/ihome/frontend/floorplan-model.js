/* REQ-011: offline, side-effect-free declarative floorplan contract. */
export const LIMITS = Object.freeze({ bytes: 1048576, depth: 12, nodes: 30000, rooms: 64, walls: 512, openings: 256, devices: 256, vertices: 64 });
export class FloorplanError extends Error {
  constructor(path, message) { super(`${path}：${message}`); this.name = 'FloorplanError'; this.path = path; }
}
const fail = (p, m) => { throw new FloorplanError(p, m); };
const bytes = s => new TextEncoder().encode(s).length;
function inspect(root) {
  const stack = [[root, '$', 0]], seen = new Set(); let nodes = 0, stringBytes = 0;
  while (stack.length) {
    const [v, p, depth] = stack.pop();
    if (++nodes > LIMITS.nodes || depth > LIMITS.depth) fail(p, '输入节点过多或嵌套过深');
    if (typeof v === 'number' && !Number.isFinite(v)) fail(p, '必须是有限数值');
    if (typeof v === 'string') { stringBytes += bytes(v); if (stringBytes > LIMITS.bytes) fail(p, '文本超过输入预算'); }
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) continue;
    if (typeof v !== 'object' || (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) fail(p, '只接受普通 JSON 数据');
    if (seen.has(v)) fail(p, '不接受循环或共享对象引用'); seen.add(v);
    if (Reflect.ownKeys(v).some(k => typeof k !== 'string')) fail(p, '不接受符号属性');
    const keys = Reflect.ownKeys(v).filter(k => !(Array.isArray(v) && k === 'length'));
    if (keys.length > LIMITS.nodes || (Array.isArray(v) && v.length > LIMITS.nodes)) fail(p, '输入集合过大');
    if (Array.isArray(v) && keys.length !== v.length) fail(p, '数组不接受空缺项或额外属性');
    for (const k of keys) {
      if (['__proto__', 'constructor', 'prototype', 'toJSON'].includes(k)) fail(`${p}.${k}`, '不允许的属性');
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d) || !d.enumerable) fail(`${p}.${k}`, '不接受访问器或隐藏属性');
      if (Array.isArray(v) && !/^(0|[1-9][0-9]*)$/.test(k)) fail(`${p}.${k}`, '数组不接受额外属性');
      stack.push([d.value, `${p}.${k}`, depth + 1]);
    }
  }
}
const shape = (o, p, required, optional = []) => {
  if (!o || Array.isArray(o) || typeof o !== 'object') fail(p, '必须是对象');
  for (const k of required) if (!Object.hasOwn(o, k)) fail(`${p}.${k}`, '缺少必填字段');
  for (const k of Object.keys(o)) if (![...required, ...optional].includes(k)) fail(`${p}.${k}`, '不支持的字段');
};
const number = (v, p, min = -100, max = 100) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(p, `必须是 ${min} 到 ${max} 的有限数值`); };
const text = (v, p, pattern = null) => { if (typeof v !== 'string' || !v.length || v.length > 128 || (pattern && !pattern.test(v))) fail(p, '文本为空、过长或格式不合法'); };
const point = (v, p) => { if (!Array.isArray(v) || v.length !== 2) fail(p, '坐标必须是 [x, y]'); v.forEach((n, i) => number(n, `${p}[${i}]`)); };
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function intersects(a,b,c,d) {
  const on = (a,b,c) => Math.abs(cross(a,b,c)) < 1e-9 && c[0] >= Math.min(a[0],b[0])-1e-9 && c[0] <= Math.max(a[0],b[0])+1e-9 && c[1] >= Math.min(a[1],b[1])-1e-9 && c[1] <= Math.max(a[1],b[1])+1e-9;
  return (cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0) || on(a,b,c) || on(a,b,d) || on(c,d,a) || on(c,d,b);
}
export function containsPoint(poly, p) {
  let inside = false;
  for (let i=0,j=poly.length-1;i<poly.length;j=i++) { const a=poly[i],b=poly[j];
    if (Math.abs(cross(a,b,p))<1e-8 && p[0]>=Math.min(a[0],b[0]) && p[0]<=Math.max(a[0],b[0]) && p[1]>=Math.min(a[1],b[1]) && p[1]<=Math.max(a[1],b[1])) return true;
    if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  } return inside;
}
export function parseFloorplan(input) {
  if (typeof input === 'string') { if (bytes(input)>LIMITS.bytes) fail('$','文件超过 1 MiB'); try { input=JSON.parse(input); } catch(e) { fail('$','JSON 格式错误'); } }
  inspect(input);
  if (bytes(JSON.stringify(input))>LIMITS.bytes) fail('$','文件超过 1 MiB');
  shape(input,'$',['schemaVersion','name','coordinates','rooms','walls','openings','devices']);
  if(input.schemaVersion!==1) fail('schemaVersion','仅支持版本 1'); text(input.name,'name');
  shape(input.coordinates,'coordinates',['unit','origin','northDegrees']);
  if(input.coordinates.unit!=='m') fail('coordinates.unit','仅支持米 m');
  point(input.coordinates.origin,'coordinates.origin'); number(input.coordinates.northDegrees,'coordinates.northDegrees',0,360);
  const ids=new Set(), rooms=new Map(), walls=new Map();
  for(const kind of ['rooms','walls','openings','devices']) {
    const list=input[kind]; if(!Array.isArray(list)||list.length>LIMITS[kind]) fail(kind,`必须是数组且不超过 ${LIMITS[kind]} 项`);
    list.forEach((o,i)=>{ const p=`${kind}[${i}]`; if(!o||typeof o!=='object') fail(p,'必须是对象'); text(o.id,`${p}.id`,/^[a-z][a-z0-9_-]*$/); if(ids.has(o.id)) fail(`${p}.id`,'标识重复'); ids.add(o.id); });
  }
  input.rooms.forEach((r,i)=>{const p=`rooms[${i}]`; shape(r,p,['id','name','polygon'],['areaId']); text(r.name,`${p}.name`); if(r.areaId!==undefined) text(r.areaId,`${p}.areaId`,/^[a-zA-Z0-9_-]+$/);
    const poly=r.polygon; if(!Array.isArray(poly)||poly.length<3||poly.length>LIMITS.vertices) fail(`${p}.polygon`,'多边形需要 3 到 64 个顶点'); poly.forEach((v,j)=>point(v,`${p}.polygon[${j}]`));
    let area=0; for(let a=0;a<poly.length;a++){const b=(a+1)%poly.length; if(Math.hypot(poly[a][0]-poly[b][0],poly[a][1]-poly[b][1])<0.01) fail(`${p}.polygon[${a}]`,'相邻顶点过近'); area+=poly[a][0]*poly[b][1]-poly[b][0]*poly[a][1];
      for(let c=a+1;c<poly.length;c++){const d=(c+1)%poly.length;if(b===c||d===a)continue;if(intersects(poly[a],poly[b],poly[c],poly[d]))fail(`${p}.polygon`,'多边形自交或重叠');}}
    if(Math.abs(area)<0.02)fail(`${p}.polygon`,'多边形面积过小'); rooms.set(r.id,r);
  });
  input.walls.forEach((w,i)=>{const p=`walls[${i}]`;shape(w,p,['id','start','end','height','thickness']);point(w.start,`${p}.start`);point(w.end,`${p}.end`);number(w.height,`${p}.height`,0.1,10);number(w.thickness,`${p}.thickness`,0.02,1);if(Math.hypot(w.end[0]-w.start[0],w.end[1]-w.start[1])<0.05)fail(p,'墙长度不得小于 0.05 米');walls.set(w.id,w);});
  const occupied=new Map();
  input.openings.forEach((o,i)=>{const p=`openings[${i}]`;shape(o,p,['id','kind','wallId','offset','width','height','sillHeight']);if(!['door','window'].includes(o.kind))fail(`${p}.kind`,'仅支持 door/window');const w=walls.get(o.wallId);if(!w)fail(`${p}.wallId`,'引用的墙不存在');number(o.offset,`${p}.offset`,0,300);number(o.width,`${p}.width`,0.1,20);number(o.height,`${p}.height`,0.1,10);number(o.sillHeight,`${p}.sillHeight`,0,10);if(o.offset+o.width>Math.hypot(w.end[0]-w.start[0],w.end[1]-w.start[1])+1e-8||o.height+o.sillHeight>w.height+1e-8)fail(p,'开口超出墙体范围');const spans=occupied.get(w.id)||[];if(spans.some(s=>o.offset<s[1]-1e-9&&o.offset+o.width>s[0]+1e-9))fail(p,'同墙开口不得重叠');spans.push([o.offset,o.offset+o.width]);occupied.set(w.id,spans);});
  input.devices.forEach((d,i)=>{const p=`devices[${i}]`;shape(d,p,['id','kind','roomId','position','elevation'],['name','entityId','areaId']);if(!['light','climate','heating','air_sensor'].includes(d.kind))fail(`${p}.kind`,'不支持的设备类型');const room=rooms.get(d.roomId);if(!room)fail(`${p}.roomId`,'引用的房间不存在');point(d.position,`${p}.position`);if(!containsPoint(room.polygon,d.position))fail(`${p}.position`,'点位不在所属房间内');number(d.elevation,`${p}.elevation`,0,10);if(d.name!==undefined)text(d.name,`${p}.name`);if(d.areaId!==undefined)text(d.areaId,`${p}.areaId`,/^[a-zA-Z0-9_-]+$/);if(d.entityId!==undefined){text(d.entityId,`${p}.entityId`,/^[a-z_]+\.[a-z0-9_]+$/);const domain=d.entityId.split('.')[0], allowed={light:['light','switch'],climate:['climate'],heating:['climate','switch'],air_sensor:['sensor']};if(!allowed[d.kind].includes(domain))fail(`${p}.entityId`,'实体域与设备类型不匹配');}});
  return JSON.parse(JSON.stringify(input));
}
export function toWorld(plan, [x,y], elevation=0) {
  const a=plan.coordinates.northDegrees*Math.PI/180, [ox,oy]=plan.coordinates.origin;
  return [ox+x*Math.cos(a)+y*Math.sin(a),elevation,-(oy-x*Math.sin(a)+y*Math.cos(a))];
}
export function deviceStates(plan,hass) { return plan.devices.map(d=>({...d,state:d.entityId?hass?.states?.[d.entityId]||null:null})); }
export function serializeFloorplan(plan) { return JSON.stringify(parseFloorplan(plan),null,2)+'\n'; }
export function validateLocalPath(path) {
  if(typeof path!=='string'||!/^\/(?:local|ihome)\/[a-zA-Z0-9_/-]+\.json$/.test(path)||path.includes('//')||path.split('/').includes('..'))fail('floorplan_url','仅支持 /local/ 或 /ihome/ 下的本地 JSON 路径');return path;
}
export const stripXmlControlChars = v => String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
function createRequestSignal(signal, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const reason = typeof DOMException === 'function' ? new DOMException('请求超时', 'TimeoutError') : new Error('请求超时');
    controller.abort(reason);
  }, timeoutMs);
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  };
  return { signal: controller.signal, cleanup };
}
export async function loadFloorplan(path,{signal,fetcher=fetch,timeoutMs=10000}={}) {
  validateLocalPath(path);
  const req = createRequestSignal(signal, timeoutMs);
  try {
    const response=await fetcher(path,{signal:req.signal,redirect:'error',credentials:'same-origin'});
    if(!response.ok)fail('floorplan_url',`加载失败 HTTP ${response.status}`);
    if(response.redirected)fail('floorplan_url','不允许重定向');
    if(Number(response.headers.get('content-length'))>LIMITS.bytes)fail('floorplan_url','文件超过 1 MiB');
    if(!response.body?.getReader)fail('floorplan_url','浏览器不支持安全流式加载');
    const reader=response.body.getReader(), chunks=[];let size=0;
    try { while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMITS.bytes)fail('floorplan_url','文件超过 1 MiB');chunks.push(value);} } catch(e){await reader.cancel().catch(()=>{});throw e;} finally{reader.releaseLock();}
    const buffer=new Uint8Array(size);let offset=0;for(const c of chunks){buffer.set(c,offset);offset+=c.length;}
    return parseFloorplan(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
  } finally {
    req.cleanup();
  }
}
export function createExample() { return {schemaVersion:1,name:'虚构两房示例',coordinates:{unit:'m',origin:[0,0],northDegrees:0},rooms:[{id:'room-a',name:'示例房间 A',polygon:[[0,0],[4,0],[4,4],[0,4]]},{id:'room-b',name:'示例房间 B',polygon:[[4,0],[7,0],[7,4],[4,4]]}],walls:[{id:'wall-a',start:[0,0],end:[7,0],height:2.7,thickness:0.15},{id:'wall-b',start:[4,0],end:[4,4],height:2.7,thickness:0.15}],openings:[{id:'door-a',kind:'door',wallId:'wall-b',offset:1,width:0.9,height:2.1,sillHeight:0},{id:'window-a',kind:'window',wallId:'wall-a',offset:1,width:1.4,height:1.2,sillHeight:1}],devices:[{id:'light-a',kind:'light',roomId:'room-a',position:[2,2],elevation:2.4},{id:'climate-a',kind:'climate',roomId:'room-a',position:[1,3],elevation:2.2},{id:'heating-b',kind:'heating',roomId:'room-b',position:[5,2],elevation:0.03},{id:'air-b',kind:'air_sensor',roomId:'room-b',position:[6,3],elevation:1.2}]}; }
