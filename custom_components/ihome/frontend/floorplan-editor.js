import {loadFloorplan,parseFloorplan,createExample,stripXmlControlChars} from './floorplan-model.js';
import {FloorplanDocument} from './floorplan-document.js';
const SELECTION_KINDS=['rooms','walls','openings','devices'];
const esc=v=>stripXmlControlChars(String(v)).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=v=>JSON.parse(JSON.stringify(v));
function parseEditorJson(text) {
  if (new TextEncoder().encode(text).length > 1048576) throw Error('属性 JSON 超过 1 MiB');
  try { return JSON.parse(text); } catch { throw Error('属性 JSON 格式错误'); }
}
export function findOpeningSlot(plan, preferredWallId = null) {
  if (!plan.walls.length) throw Error('请先新增墙');
  const ordered = preferredWallId
    ? [...plan.walls.filter(w => w.id === preferredWallId), ...plan.walls.filter(w => w.id !== preferredWallId)]
    : plan.walls;
  for (const w of ordered) {
    const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
    if (len < 0.1 - 1e-9 || w.height < 0.1 - 1e-9) continue;
    const spans = plan.openings
      .filter(o => o.wallId === w.id)
      .map(o => [o.offset, o.offset + o.width])
      .sort((a, b) => a[0] - b[0]);
    const free = [];
    let cursor = 0;
    for (const [s, e] of spans) {
      if (s - cursor >= 0.1 - 1e-9) free.push([cursor, s]);
      cursor = Math.max(cursor, e);
    }
    if (len - cursor >= 0.1 - 1e-9) free.push([cursor, len]);
    if (!free.length) continue;
    const chosen = free.find(([a, b]) => b - a >= 0.8 - 1e-9) || free.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    const [start, end] = chosen;
    const startCeil = Math.ceil(start * 100 - 1e-9) / 100;
    const useRounded = end - startCeil >= 0.1 - 1e-9;
    const offset = useRounded ? startCeil : start;
    const maxWidth = end - offset;
    const rawWidth = Math.min(0.8, maxWidth);
    const flooredWidth = Math.floor(rawWidth * 100) / 100;
    const width = flooredWidth >= 0.1 ? flooredWidth : rawWidth;
    if (width < 0.1 - 1e-9 || offset + width > end + 1e-9) continue;
    const rawHeight = Math.min(2, w.height);
    const flooredHeight = Math.floor(rawHeight * 100) / 100;
    const height = flooredHeight >= 0.1 ? flooredHeight : rawHeight;
    if (height < 0.1 - 1e-9 || height > w.height + 1e-9) continue;
    return { wallId: w.id, offset, width, height, sillHeight: 0 };
  }
  throw Error('当前所有墙体均无可用空闲区间，无法新增门窗');
}
function download(content,type,name){  const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export class IHomeConfiguredFloorplan extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this.revision=0;}
  set hass(value){this._hass=value;this.scene?.update(value);this.updateLabels();}
  setSource(config){this.config=config;if(this.isConnected)this.load();}
  connectedCallback(){if(this.config)this.load();}
  disconnectedCallback(){this.revision++;this.abort?.abort();this.scene?.dispose();this.scene=null;}
  async load(){const revision=++this.revision;this.abort?.abort();this.abort=new AbortController();this.scene?.dispose();this.scene=null;this.plan=null;this.shadowRoot.innerHTML='<style>:host{display:block;background:var(--fp-card-bg,var(--ha-card-background,var(--card-background-color,#111e30)));color:var(--fp-text,var(--primary-text-color,#e2e8f0));border-radius:16px}.scene{height:460px;min-height:300px}header,section{padding:12px}section p{margin:6px 0 8px}section div{line-height:1.5;padding:2px 0}button{margin:0 12px 10px;padding:8px 12px;border:1px solid #55677e;border-radius:6px;background:#20344c;color:#eef4fb;cursor:pointer}[role="alert"]{margin:0 12px 8px;padding:8px 12px;border-radius:8px;border:1px solid #ef7a77;background:#2b1218;color:#fecaca;white-space:pre-wrap}[role="alert"]:empty{margin:0;padding:0;border:0;background:transparent}</style><header><strong>配置户型</strong> · 拖动旋转 / 滚轮缩放 · 只读点位</header><p role="alert"></p><button id="retry">重新加载</button><div class="scene"></div><section></section>';
    this.shadowRoot.querySelector('#retry').onclick=()=>this.load();
    try {if(this.config.floorplan!==undefined&&this.config.floorplan_url!==undefined)throw Error('floorplan：内联配置与 URL 不能同时设置');const plan=this.config.floorplan!==undefined?parseFloorplan(this.config.floorplan):await loadFloorplan(this.config.floorplan_url,{signal:this.abort.signal});const {ConfiguredFloorplanScene}=await import('./floorplan-scene.js');if(revision!==this.revision||!this.isConnected)return;this.plan=plan;this.scene=new ConfiguredFloorplanScene(this.shadowRoot.querySelector('.scene'),plan);this.scene.update(this._hass);this.updateLabels();this.dispatchEvent(new CustomEvent('floorplan-loaded',{detail:{name:plan.name},bubbles:true,composed:true}));}catch(e){if(revision!==this.revision||this.abort.signal.aborted)return;this.shadowRoot.querySelector('[role=alert]').textContent=`配置加载失败：${e.message}`;}}
  updateLabels(){if(!this.plan)return;const section=this.shadowRoot.querySelector('section');if(!section)return;section.innerHTML=`<strong>${esc(this.plan.name)}</strong><p>${this.plan.rooms.map(r=>esc(r.name)).join(' · ')}</p>`+this.plan.devices.map(d=>{const s=d.entityId?this._hass?.states?.[d.entityId]:null;return `<div>${esc(d.name||d.id)} (${esc(d.kind)})：${esc(s?.state??'未映射 / 离线')}${s?.attributes?.unit_of_measurement?' '+esc(s.attributes.unit_of_measurement):''}</div>`;}).join('');}
}
export class IHomeFloorplanEditor extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:'open'});
    this.doc=new FloorplanDocument();
    this.selection={kind:'rooms',id:'room-a'};
    this.beforeUnload=e=>{if(this.doc.dirty){e.preventDefault();e.returnValue='';}};
    this.onKeyDown=e=>{if(e.key==='Escape'&&this.drag)this.cancelDrag();};
  }
  setConfig(){/* Deliberately no HA bindings or services in the editor. */}
  set hass(_value){}
  getCardSize(){return 10;}
  connectedCallback(){window.addEventListener('beforeunload',this.beforeUnload);window.addEventListener('keydown',this.onKeyDown);this.render();}
  disconnectedCallback(){window.removeEventListener('beforeunload',this.beforeUnload);window.removeEventListener('keydown',this.onKeyDown);this.drag=null;}
  error(e){const alertEl=this.shadowRoot.querySelector('[role=alert]');if(alertEl)alertEl.textContent=e?.message||'';}
  run(fn){try{fn();this.render();}catch(e){this.error(e);}}
  _syncSelection(){
    if(this.selection&&SELECTION_KINDS.includes(this.selection.kind)&&this.doc.plan[this.selection.kind]?.some(v=>v.id===this.selection.id)){
      return this.selection;
    }
    for(const kind of SELECTION_KINDS){
      const first=this.doc.plan[kind]?.[0];
      if(first){
        this.selection={kind,id:first.id};
        return this.selection;
      }
    }
    this.selection=null;
    return null;
  }
  selected(){if(!this.selection)return undefined;return this.doc.plan[this.selection.kind]?.find(v=>v.id===this.selection.id);}
  cancelDrag(){
    if(!this.drag)return;
    const svg=this.shadowRoot?.querySelector('svg');
    const pointerId=this.drag.pointerId;
    this.drag=null;
    if(svg&&pointerId!==undefined&&typeof svg.hasPointerCapture==='function'&&svg.hasPointerCapture(pointerId)){
      try{svg.releasePointerCapture(pointerId);}catch{}
    }
    this.render();
  }
  svg(){
    const points=[
      ...this.doc.plan.rooms.flatMap(r=>r.polygon),
      ...this.doc.plan.walls.flatMap(w=>[w.start,w.end]),
      ...this.doc.plan.devices.map(d=>d.position),
    ];
    let minX,minY,w,h;
    if(!points.length){
      minX=-1;minY=-1;w=10;h=7;
    } else {
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      minX=Math.min(...xs)-1;minY=Math.min(...ys)-1;
      const maxX=Math.max(...xs)+1,maxY=Math.max(...ys)+1;
      w=Math.max(8,maxX-minX);h=Math.max(5,maxY-minY);
    }
    this.viewBox=[minX,-minY-h,w,h];
    const selId=this.selection?.id;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${this.viewBox.join(' ')}" aria-label="二维户型编辑，拖动圆点修改" role="img">${this.doc.plan.rooms.map(r=>`<polygon data-kind="rooms" data-id="${esc(r.id)}" points="${r.polygon.map(p=>p[0]+','+-p[1]).join(' ')}" fill="${selId===r.id?'#4d7d9e':'#293e55'}" stroke="#8cbad7" stroke-width=".04"/>${r.polygon.map((p,i)=>`<circle data-kind="rooms" data-id="${esc(r.id)}" data-index="${i}" cx="${p[0]}" cy="${-p[1]}" r=".13" fill="#e2e8f0"/>`).join('')}<text x="${r.polygon[0][0]+.2}" y="${-r.polygon[0][1]-.25}" font-size=".25" fill="#cbd5e1">${esc(r.name)}</text>`).join('')}${this.doc.plan.walls.map(w=>`<line data-kind="walls" data-id="${esc(w.id)}" x1="${w.start[0]}" y1="${-w.start[1]}" x2="${w.end[0]}" y2="${-w.end[1]}" stroke="#eef4fb" stroke-width="${w.thickness}"/>`).join('')}${this.doc.plan.openings.map(o=>{const wall=this.doc.plan.walls.find(w=>w.id===o.wallId),dx=wall.end[0]-wall.start[0],dy=wall.end[1]-wall.start[1],len=Math.hypot(dx,dy),a=o.offset/len,b=(o.offset+o.width)/len;return `<line data-kind="openings" data-id="${esc(o.id)}" x1="${wall.start[0]+dx*a}" y1="${-(wall.start[1]+dy*a)}" x2="${wall.start[0]+dx*b}" y2="${-(wall.start[1]+dy*b)}" stroke="${o.kind==='door'?'#fbbf24':'#38bdf8'}" stroke-width=".18"/>`;}).join('')}${this.doc.plan.devices.map(d=>`<circle data-kind="devices" data-id="${esc(d.id)}" cx="${d.position[0]}" cy="${-d.position[1]}" r=".18" fill="${selId===d.id?'#facc15':'#59dfbd'}"/><text x="${d.position[0]+.22}" y="${-d.position[1]}" font-size=".22" fill="#fff">${esc(d.name||d.id)}</text>`).join('')}</svg>`;
  }
  render(){
    this._syncSelection();
    const selected=this.selected(),selKind=this.selection?.kind||'',selId=this.selection?.id||'',hasSelection=Boolean(selected);
    const options=SELECTION_KINDS.flatMap(kind=>this.doc.plan[kind].map(o=>`<option value="${kind}:${esc(o.id)}" ${selKind===kind&&selId===o.id?'selected':''}>${kind} / ${esc(o.name||o.id)}</option>`)).join('');
    this.shadowRoot.innerHTML=`<style>:host{display:block;--fp-card-bg:#111e30;--fp-text:#e2e8f0;background:#111e30;color:#e2e8f0;font:14px system-ui;border-radius:16px;padding:16px}*{box-sizing:border-box}button,select,input,textarea{font:inherit;margin:4px;padding:8px;border:1px solid #55677e;border-radius:6px;background:#20344c;color:#eef4fb}select,input{max-width:calc(100% - 8px);box-sizing:border-box}button{cursor:pointer;min-height:40px}button:disabled,select:disabled,input:disabled,textarea:disabled{opacity:.5;cursor:not-allowed}textarea{width:100%;min-height:220px;font:12px monospace}svg{width:100%;height:400px;touch-action:none;background:#17283e;border-radius:12px}circle{cursor:grab}text{pointer-events:none} [role=alert]{color:#ffa9a4;white-space:pre-wrap}[role=alert]:empty{margin:0}.layout{display:grid;grid-template-columns:minmax(0,2fr) minmax(240px,1fr);gap:12px}aside{min-width:0}.status{color:#8ee4c7}label{display:block}@media(max-width:650px){.layout{display:block}svg{height:320px}}</style><h2>户型配置器 <small>离线 · 不控制设备</small></h2><p class="status">${this.doc.dirty?'有未保存修改':'已保存 / 初始状态'} · 米 / x 向右 / y 向上</p><nav><button id="new">新建空白</button><button id="example">虚构两房</button><button id="import">导入 JSON</button><input type="file" id="file" accept=".json,application/json" hidden><button id="export">保存导出 JSON</button><button id="svg-export">导出 SVG</button><button id="preview">预览 3D</button><button id="undo" ${!this.doc.undoStack.length?'disabled':''}>撤销</button><button id="redo" ${!this.doc.redoStack.length?'disabled':''}>重做</button></nav><p role="alert" aria-live="polite"></p><div class="layout"><div id="drawing">${this.svg()}</div><aside><label>选择对象<select id="select" ${!hasSelection?'disabled':''}>${hasSelection?options:'<option value="">（无对象）</option>'}</select></label><p>拖动房间白色顶点 / 绿色设备点。可直接编辑名称和映射；完整几何属性在下方 JSON 中修改。</p><label>名称<input id="name" value="${esc(selected?.name||'')}" maxlength="128" ${!hasSelection?'disabled':''}></label>${selKind==='devices'?`<label>HA 实体<input id="entity" value="${esc(selected?.entityId||'')}" placeholder="light.example"></label><label>房间 ID<input id="room" value="${esc(selected?.roomId||'')}"></label>`:''}${['rooms','devices'].includes(selKind)?`<label>HA Area ID<input id="area" value="${esc(selected?.areaId||'')}"></label>`:''}<button id="apply-fields" ${!hasSelection?'disabled':''}>应用名称 / 映射</button><textarea id="properties" aria-label="选中对象属性" ${!hasSelection?'disabled':''}>${esc(selected?JSON.stringify(selected,null,2):'')}</textarea><button id="apply" ${!hasSelection?'disabled':''}>应用属性</button><button id="delete" ${!hasSelection?'disabled':''}>删除选中</button><label>新增类型<select id="kind"><option>rooms</option><option>walls</option><option>openings</option><option>devices</option></select></label><button id="add">新增对象</button><details><summary>全局名称 / 单位 / 原点 / 朝向</summary><textarea id="meta" aria-label="全局属性">${esc(JSON.stringify({name:this.doc.plan.name,coordinates:this.doc.plan.coordinates},null,2))}</textarea><button id="apply-meta">应用全局属性</button></details></aside></div><div id="preview-host"></div>`;
    const $=s=>this.shadowRoot.querySelector(s), action=(id,fn)=>$(id).onclick=()=>this.run(fn);
    action('#undo',()=>this.doc.undo());action('#redo',()=>this.doc.redo());
    const replace=plan=>{if(this.doc.dirty&&!window.confirm('有未保存修改，确认替换？'))return;this.doc.commit(plan);this.selection=null;this._syncSelection();};
    action('#new',()=>replace({...createExample(),name:'新建户型',rooms:[],walls:[],openings:[],devices:[]}));action('#example',()=>replace(createExample()));
    $('#import').onclick=()=>$('#file').click();
    $('#file').onchange=async e=>{
      const input=e.target,file=input.files?.[0];
      try{
        if(!file)return;
        if(file.size>1048576){this.error(Error('文件超过 1 MiB'));return;}
        const text=await file.text();
        const plan=parseFloorplan(text);
        replace(plan);
        this.render();
      }catch(err){
        this.error(err);
      }finally{
        input.value='';
      }
    };
    action('#export',()=>{download(this.doc.export(),'application/json','floorplan.json');this.doc.markSaved();});action('#svg-export',()=>download(this.svg(),'image/svg+xml','floorplan.svg'));
    $('#preview').onclick=()=>{const child=document.createElement('ihome-configured-floorplan');child.setSource({floorplan:this.doc.plan});$('#preview-host').replaceChildren(child);};
    $('#select').onchange=e=>{if(!e.target.value){this.selection=null;this.render();return;}const sep=e.target.value.indexOf(':');this.selection={kind:e.target.value.slice(0,sep),id:e.target.value.slice(sep+1)};this.render();};
    action('#apply-fields',()=>{if(!this.selection)throw Error('请选择对象');const next=clone(this.doc.plan),item=next[this.selection.kind].find(o=>o.id===this.selection.id);if(!item)throw Error('请选择对象');if(['rooms','devices'].includes(this.selection.kind)){if($('#name').value.trim())item.name=$('#name').value.trim();else if(this.selection.kind==='devices')delete item.name;const area=$('#area').value.trim();if(area)item.areaId=area;else delete item.areaId;}if(this.selection.kind==='devices'){item.roomId=$('#room').value.trim();const entity=$('#entity').value.trim();if(entity)item.entityId=entity;else delete item.entityId;}this.doc.commit(next);});
    action('#apply',()=>{if(!this.selection)throw Error('请选择对象');const updated=parseEditorJson($('#properties').value),next=clone(this.doc.plan),index=next[this.selection.kind].findIndex(o=>o.id===this.selection.id);if(index<0)throw Error('请选择对象');next[this.selection.kind][index]=updated;this.doc.commit(next);this.selection.id=updated.id;});
    action('#apply-meta',()=>{const meta=parseEditorJson($('#meta').value);if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Error('全局属性必须是 JSON 对象');if(Object.keys(meta).some(k=>!['name','coordinates'].includes(k)))throw Error('仅支持 name/coordinates');this.doc.commit({...this.doc.plan,...meta});});
    action('#delete',()=>{if(!this.selection)throw Error('请选择对象');this.doc.remove(this.selection.kind,this.selection.id);});
    action('#add',()=>{
      const kind=$('#kind').value,next=clone(this.doc.plan);
      let n=1;while(Object.values(next).some(v=>Array.isArray(v)&&v.some(o=>o?.id===`new-${n}`)))n++;
      const id=`new-${n}`,room=(this.selection?.kind==='rooms'&&next.rooms.find(r=>r.id===this.selection.id))||next.rooms[0];
      let value;
      if(kind==='rooms')value={id,name:'新房间',polygon:[[0,0],[3,0],[3,3],[0,3]]};
      if(kind==='walls')value={id,start:[0,0],end:[3,0],height:2.7,thickness:.15};
      if(kind==='openings'){
        const preferredWallId=this.selection?.kind==='walls'?this.selection.id:(this.selection?.kind==='openings'?next.openings.find(o=>o.id===this.selection.id)?.wallId:null);
        const slot=findOpeningSlot(next,preferredWallId);
        value={id,kind:'door',...slot};
      }
      if(kind==='devices'){if(!room)throw Error('请先新增房间');value={id,kind:'light',roomId:room.id,position:clone(room.polygon[0]),elevation:2.4};}
      next[kind].push(value);this.doc.commit(next);this.selection={kind,id};
    });
    const svg=$('svg');
    if(svg){
      svg.onpointerdown=e=>{const target=e.target.closest('[data-kind]');if(!target)return;this.selection={kind:target.dataset.kind,id:target.dataset.id};if(target.tagName.toLowerCase()!=='circle'){this.render();return;}this.drag={...this.selection,index:Number(target.dataset.index),pointerId:e.pointerId,position:null};if(typeof svg.setPointerCapture==='function'){try{svg.setPointerCapture(e.pointerId);}catch{}}e.preventDefault();};
      svg.onpointermove=e=>{if(!this.drag)return;const ctm=typeof svg.getScreenCTM==='function'?svg.getScreenCTM():null;if(!ctm)return;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(ctm.inverse());const x=Math.round(p.x*20)/20,y=Math.round(-p.y*20)/20;this.drag.position=[x,y];const target=svg.querySelector(`circle[data-id="${this.drag.id}"]${this.drag.kind==='rooms'?`[data-index="${this.drag.index}"]`:''}`);target?.setAttribute('cx',x);target?.setAttribute('cy',-y);};
      svg.onpointerup=()=>{if(!this.drag)return;const d=this.drag;this.drag=null;try{if(d.position)this.doc.move(d.kind,d.id,d.index,d.position);this.render();}catch(error){this.render();this.error(error);}};
      svg.onpointercancel=()=>this.cancelDrag();
      svg.onlostpointercapture=()=>this.cancelDrag();
    }
  }
}
if(typeof customElements!=='undefined'){
  if(!customElements.get('ihome-configured-floorplan'))customElements.define('ihome-configured-floorplan',IHomeConfiguredFloorplan);
  if(!customElements.get('ihome-floorplan-editor'))customElements.define('ihome-floorplan-editor',IHomeFloorplanEditor);
}
if(typeof window!=='undefined'){
  window.customCards = window.customCards || [];
  if (!window.customCards.some(card => card.type === 'ihome-floorplan-editor')) {
    window.customCards.push({type:'ihome-floorplan-editor', name:'iHome 离线户型配置器', description:'虚构示例、房间顶点与设备点位编辑，JSON 导入导出；不控制设备', preview:false});
  }
}
