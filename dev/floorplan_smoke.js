// Reproducible browser smoke, synthetic data only. Run from the fixture's console:
// await (await import('/dev/floorplan_smoke.js')).runSmoke()
import {createExample,parseFloorplan,serializeFloorplan} from '/ihome/floorplan-model.js';
const assert=(condition,message)=>{if(!condition)throw Error(message);};
// Bounded timer-based poll so background/offscreen tabs do not stall on throttled rAF.
const waitFor=async(predicate,timeoutMs=4000,label='等待场景超时')=>{
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  if(predicate())return;
  throw Error(label);
};

export async function runEditorSmoke(){
  const results=[],editor=document.querySelector('ihome-floorplan-editor');
  assert(editor,'缺少 ihome-floorplan-editor');
  assert(customElements.get('ihome-floorplan-editor'),'全局注册缺少 ihome-floorplan-editor');
  assert(customElements.get('ihome-configured-floorplan'),'全局注册缺少 ihome-configured-floorplan');
  assert(Array.isArray(window.customCards)&&window.customCards.some(c=>c.type==='ihome-floorplan-editor'),'customCards 未注册配置器');
  assert(window.serviceCalls.length===0,'全局模块加载触发了 HA 服务调用');
  results.push('global registration zero side effects');

  const $=sel=>editor.shadowRoot.querySelector(sel);
  const click=id=>$(id).click();
  editor.doc.commit(createExample());
  editor.doc.markSaved();
  editor.selection={kind:'devices',id:'light-a'};
  editor.render();

  $('#entity').value='light.example';
  $('#area').value='example_area';
  click('#apply-fields');
  assert(editor.doc.plan.devices[0].entityId==='light.example','实体表单失败');
  assert(editor.doc.plan.devices[0].areaId==='example_area','Area 表单失败');
  results.push('mapping form');

  // Real PointerEvent drag on SVG device handle + Escape cancel check
  const svg=$('svg');
  const handle=svg.querySelector('circle[data-kind="devices"][data-id="light-a"]');
  assert(handle,'缺少设备 SVG 控制点');
  const ctm=svg.getScreenCTM();
  assert(ctm,'SVG getScreenCTM 不可用');
  const startPt=new DOMPoint(2,-2).matrixTransform(ctm);
  const endPt=new DOMPoint(2.5,-2.5).matrixTransform(ctm);
  handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true,pointerId:1,clientX:startPt.x,clientY:startPt.y}));
  svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,composed:true,pointerId:1,clientX:endPt.x,clientY:endPt.y}));
  svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,composed:true,pointerId:1,clientX:endPt.x,clientY:endPt.y}));
  const movedPos=editor.doc.plan.devices.find(d=>d.id==='light-a').position;
  assert(Math.abs(movedPos[0]-2.5)<0.06&&Math.abs(movedPos[1]-2.5)<0.06,`真实指针拖动未更新坐标: ${movedPos}`);
  click('#undo');
  const restoredPos=editor.doc.plan.devices.find(d=>d.id==='light-a').position;
  assert(Math.abs(restoredPos[0]-2)<0.06&&Math.abs(restoredPos[1]-2)<0.06,'拖动撤销未恢复坐标');
  // Escape cancels drag without committing
  const svg2=$('svg');
  const handle2=svg2.querySelector('circle[data-kind="devices"][data-id="light-a"]');
  handle2.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true,pointerId:2,clientX:startPt.x,clientY:startPt.y}));
  assert(editor.drag,'按下未进入拖动状态');
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  assert(editor.drag===null,'Escape 未取消拖动');
  results.push('pointer drag & escape cancel');

  // B1: add / delete / undo / redo selection & <select> sync
  $('#kind').value='rooms';
  click('#add');
  assert(editor.doc.plan.rooms.length===3,'新增房间失败');
  assert(editor.selection?.id==='new-1'&&$('#select').value==='rooms:new-1','新增后选区未同步');
  click('#delete');
  assert(editor.doc.plan.rooms.length===2,'删除房间失败');
  assert(editor.selection?.id==='room-a'&&$('#select').value==='rooms:room-a','删除后选区与下拉框失步');
  assert($('#name').value==='示例房间 A','删除后名称表单未同步');
  click('#undo');
  assert(editor.doc.plan.rooms.length===3,'撤销删除失败');
  assert($('#select').value===`${editor.selection.kind}:${editor.selection.id}`,'撤销后下拉框失步');
  click('#redo');
  assert(editor.doc.plan.rooms.length===2,'重做删除失败');
  // Add then undo newly added room -> fallback selection synced
  $('#kind').value='rooms';
  click('#add');
  click('#undo');
  assert(editor.selection?.id==='room-a'&&$('#select').value==='rooms:room-a','新增后撤销选区悬空');
  results.push('B1 selection sync add/delete/undo/redo');

  // NB5: #apply-meta rejects null/array with Chinese error
  $('#meta').value='null';
  click('#apply-meta');
  assert($('[role=alert]').textContent.includes('全局属性必须是 JSON 对象'),'NB5 meta 校验失败');
  // NB6: consecutive opening additions find non-overlapping slots
  const openingsBefore=editor.doc.plan.openings.length;
  $('#kind').value='openings';
  click('#add');
  $('#kind').value='openings';
  click('#add');
  assert(editor.doc.plan.openings.length===openingsBefore+2,'NB6 连续新增开口失败');
  results.push('NB5 meta & NB6 smart openings');

  // NB4: file import error -> input.value reset -> same-filename retry succeeds
  const origConfirm=window.confirm;
  window.confirm=()=>true;
  try {
    const fileInput=$('#file');
    const badDt=new DataTransfer();
    badDt.items.add(new File(['{bad-json'],'same-plan.json',{type:'application/json'}));
    fileInput.files=badDt.files;
    fileInput.dispatchEvent(new Event('change',{bubbles:true}));
    await waitFor(()=>$('[role=alert]')?.textContent.includes('JSON 格式'),2000,'等待坏文件报错超时');
    assert(fileInput.value==='','NB4 坏文件导入后未重置 input.value');

    const fixedPlan=createExample();
    fixedPlan.name='同名重试虚构户型';
    const goodDt=new DataTransfer();
    goodDt.items.add(new File([serializeFloorplan(fixedPlan)],'same-plan.json',{type:'application/json'}));
    const fileInput2=$('#file');
    fileInput2.files=goodDt.files;
    fileInput2.dispatchEvent(new Event('change',{bubbles:true}));
    await waitFor(()=>editor.doc.plan.name==='同名重试虚构户型',2000,'等待同名文件重试导入超时');
    assert($('#file').value==='','NB4 成功导入后未重置 input.value');
    results.push('NB4 same-filename import error & recovery');

    // Empty doc & wall-only selection checks
    const wallOnly={...createExample(),rooms:[],openings:[],devices:[],walls:[createExample().walls[0]]};
    editor.doc.commit(wallOnly);
    editor.selection={kind:'rooms',id:'room-a'};
    editor.render();
    assert(editor.selection?.kind==='walls'&&$('#select').value==='walls:wall-a','无房间仅墙体配置未同步到 walls');
    click('#delete');
    assert(editor.selection===null&&$('#delete').disabled&&$('#apply').disabled,'空文档未清空选区或未禁用按钮');
    results.push('B1 wall-only & empty doc');
  } finally {
    window.confirm=origConfirm;
  }

  // Roundtrip & atomic invalid import, then restore clean fictional example for screenshots
  editor.doc.commit(createExample());
  editor.doc.markSaved();
  editor.render();
  const text=editor.doc.export();
  assert(JSON.stringify(parseFloorplan(text))===JSON.stringify(editor.doc.plan),'roundtrip 失败');
  const before=editor.doc.export();
  try{editor.doc.import('{');}catch{}
  assert(editor.doc.export()===before,'坏导入破坏内容');
  results.push('roundtrip & atomic invalid import');
  return results;
}

export async function runCardAnd3DSmoke(){
  const results=[];

  // Configured 3D scene render, PointLight pool cap, rebuild disposal & disconnect disposal
  const child=document.createElement('ihome-configured-floorplan');
  child.setSource({floorplan:createExample()});
  document.body.append(child);
  await waitFor(()=>child.scene&&child.scene.canvas?.width>0,4000,'等待 3D 场景渲染超时');
  assert(child.scene.model.pointLights.length<=8,'B3 PointLight 池超上限');
  const oldScene=child.scene;
  const newer=createExample();
  newer.name='新的虚构配置';
  child.setSource({floorplan:newer});
  await waitFor(()=>child.scene&&child.scene!==oldScene,4000,'等待 3D 场景重建超时');
  assert(oldScene.disposed,'重建未释放旧资源');
  results.push('3D render & rebuild disposal');

  const current=child.scene;
  child.remove();
  assert(current.disposed,'断开未释放资源');
  assert(!current.canvas.isConnected,'canvas 未移除');
  results.push('disconnect disposal');

  // Invalid config -> error -> valid recovery
  const errorChild=document.createElement('ihome-configured-floorplan');
  errorChild.setSource({floorplan:{schemaVersion:9}});
  document.body.append(errorChild);
  await waitFor(()=>errorChild.shadowRoot.querySelector('[role=alert]')?.textContent.includes('失败'),3000,'等待非法配置报错超时');
  errorChild.setSource({floorplan:createExample()});
  await waitFor(()=>errorChild.scene,4000,'等待配置恢复超时');
  assert(errorChild.plan.rooms.length===2,'错误恢复失败');
  errorChild.remove();
  results.push('invalid config recovery');

  // Card async replacement race
  const race=document.createElement('ihome-floorplan-card');
  race.setConfig({floorplan:{schemaVersion:9},default_fullscreen:false});
  document.body.append(race);
  race.setConfig({floorplan:createExample(),default_fullscreen:false});
  await waitFor(()=>race._customElement?.scene,4000,'等待并发配置替换超时');
  assert(race._customElement.plan.name==='虚构两房示例','并发配置覆盖');
  race.remove();
  results.push('card async replacement');

  // B2: stale import rejection must not damage default 3D canvas + circuit breaker + default v1.2.30 regression
  const b2Card=document.createElement('ihome-floorplan-card');
  let rejectStale;
  let importCount=0;
  b2Card._importFloorplanEditorModule=()=>{importCount++;return new Promise((_res,rej)=>{rejectStale=rej;});};
  b2Card.setConfig({floorplan_url:'/ihome/floorplan-example.json',default_fullscreen:false});
  document.body.append(b2Card);
  assert(importCount===1,'B2 首次加载计数异常');
  // Switch back to default v1.2.30 demo before stale import fails
  b2Card.setConfig({title:'我的家',default_fullscreen:false});
  b2Card.hass=window.mockHass;
  await waitFor(()=>b2Card._scene3d&&b2Card._scene3d.canvas?.isConnected,4000,'等待默认 v1.2.30 3D 画布挂载超时');
  const defaultCanvas=b2Card._scene3d.canvas;
  rejectStale(new Error('simulated stale failure'));
  await new Promise(r=>setTimeout(r,60));
  assert(!b2Card._scene3d._disposed,'B2 过期异常导致默认 3D 场景异常释放');
  assert(defaultCanvas.isConnected,'B2 过期异常破坏了默认 3D 画布');
  assert(!b2Card.shadowRoot.querySelector('.fp-custom-error'),'B2 过期异常写入了错误节点');
  const defaultSceneRef=b2Card._scene3d;
  b2Card.remove();
  assert(defaultSceneRef._disposed,'默认 v1.2.30 场景卸载未释放');
  results.push('B2 stale rejection guard & default v1.2.30 regression');

  // B2 circuit breaker + .fp-custom-retry click recovery + clearing error when switching back to default mode
  const breakerCard=document.createElement('ihome-floorplan-card');
  let failCalls=0;
  let shouldFail=true;
  const origImport=breakerCard._importFloorplanEditorModule.bind(breakerCard);
  breakerCard._importFloorplanEditorModule=async()=>{
    failCalls++;
    if(shouldFail)throw new Error('simulated 500');
    return origImport();
  };
  breakerCard.setConfig({floorplan:createExample(),default_fullscreen:false});
  document.body.append(breakerCard);
  await waitFor(()=>breakerCard.shadowRoot.querySelector('.fp-custom-error'),2000,'等待模块加载失败提示超时');
  assert(failCalls===1,'熔断前调用次数异常');
  for(let i=0;i<3;i++)breakerCard.hass=window.mockHass;
  await new Promise(r=>setTimeout(r,60));
  assert(failCalls===1,'B2 hass 推送触发了重复加载风暴');
  // Verify .fp-custom-error contrast & click .fp-custom-retry to recover
  const parseRgb=str=>{const m=String(str).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);return m?[+m[1],+m[2],+m[3]]:null;};
  const relLum=([r,g,b])=>[r,g,b].map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;}).reduce((a,c,i)=>a+c*[0.2126,0.7152,0.0722][i],0);
  const contrast=(c1,c2)=>{const l1=relLum(c1),l2=relLum(c2);return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);};
  const errBox=breakerCard.shadowRoot.querySelector('.fp-custom-error');
  const errMsg=errBox.querySelector('p');
  const errBg=parseRgb(getComputedStyle(errBox).backgroundColor);
  const errFg=parseRgb(getComputedStyle(errMsg).color);
  assert(errBg&&errFg&&contrast(errBg,errFg)>=4.5,`错误提示文字对比度不足: ${errBg} vs ${errFg}`);
  shouldFail=false;
  const retryBtn=breakerCard.shadowRoot.querySelector('.fp-custom-retry');
  assert(retryBtn,'缺少 .fp-custom-retry 重试按钮');
  retryBtn.click();
  await waitFor(()=>breakerCard._customElement?.scene,4000,'点击 .fp-custom-retry 后恢复超时');
  assert(failCalls===2,'点击 .fp-custom-retry 未触发重试');
  // Trigger error again to verify switching back to default mode cleans residual error node
  shouldFail=true;
  breakerCard.setConfig({floorplan:createExample(),default_fullscreen:false});
  await waitFor(()=>breakerCard.shadowRoot.querySelector('.fp-custom-error'),2000,'等待二次失败提示超时');
  breakerCard.setConfig({title:'我的家',default_fullscreen:false});
  breakerCard.hass=window.mockHass;
  await waitFor(()=>breakerCard._scene3d&&breakerCard._scene3d.canvas?.isConnected,4000,'切回默认模式后等待 3D 画布超时');
  assert(!breakerCard.shadowRoot.querySelector('.fp-custom-error'),'B2 切回默认模式未清除残留报错节点');
  // Default -> configured switch resets stage.style.background and avoids clipping
  assert(breakerCard._stageEl.style.background,'默认模式应设置氛围背景');
  shouldFail=false;
  breakerCard.setConfig({floorplan:createExample(),default_fullscreen:false});
  await waitFor(()=>breakerCard._customElement?.scene,4000,'默认切换至配置模式等待超时');
  assert(breakerCard._stageEl.style.background==='','默认切配置未清除 stage.style.background');
  assert(breakerCard._stageEl.classList.contains('is-custom-floorplan'),'配置模式缺少 is-custom-floorplan 样式类');
  breakerCard.remove();
  results.push('B2 hass circuit breaker, retry click & default-to-custom background reset');

  // Verify live page card: high contrast (>= 4.5:1) & all 4 fictional devices unclipped
  const liveCard=document.querySelector('ihome-floorplan-card');
  assert(liveCard,'缺少页面上的 ihome-floorplan-card');
  await waitFor(()=>liveCard._customElement?.scene&&liveCard._customElement.shadowRoot.querySelectorAll('section div').length===4,4000,'等待页面卡片 4 个设备渲染超时');
  const liveStage=liveCard._stageEl;
  assert(liveStage.style.background==='','页面卡片未重置 stage.style.background');
  const liveViewer=liveCard._customElement;
  const hostBg=parseRgb(getComputedStyle(liveViewer).backgroundColor);
  const sectionEl=liveViewer.shadowRoot.querySelector('section');
  const sectionFg=parseRgb(getComputedStyle(sectionEl).color);
  const ratio=hostBg&&sectionFg?contrast(hostBg,sectionFg):0;
  assert(ratio>=4.5,`配置模式卡片对比度不足 (${ratio.toFixed(2)}:1)`);
  const stageRect=liveStage.getBoundingClientRect();
  const deviceRows=Array.from(sectionEl.querySelectorAll('div'));
  assert(deviceRows.length===4,`设备数量应为 4，实测 ${deviceRows.length}`);
  for(const id of ['light-a','climate-a','heating-b','air-b']){
    const row=deviceRows.find(el=>el.textContent.includes(id));
    assert(row,`缺少虚构设备行: ${id}`);
    const rect=row.getBoundingClientRect();
    assert(rect.height>0&&rect.bottom<=stageRect.bottom+2,`设备行 ${id} 被垂直裁切 (${rect.bottom} > ${stageRect.bottom})`);
  }
  results.push(`contrast ${ratio.toFixed(2)}:1 & 4 devices unclipped`);

  // Simulate HA stock light theme (--card-background-color:#ffffff; --primary-text-color:#212121; no --ha-card-background)
  // and measure computed contrast for both standalone <ihome-configured-floorplan> and editor #preview-host 3D preview.
  const rootStyle=document.documentElement.style;
  const trackedVars=['--card-background-color','--primary-text-color','--ha-card-background','--fp-card-bg','--fp-text'];
  const prevVars=Object.fromEntries(trackedVars.map(k=>[k,rootStyle.getPropertyValue(k)]));
  let standaloneLight=null;
  let editorPreviewHost=null;
  try {
    rootStyle.removeProperty('--ha-card-background');
    rootStyle.removeProperty('--fp-card-bg');
    rootStyle.removeProperty('--fp-text');
    rootStyle.setProperty('--card-background-color','#ffffff');
    rootStyle.setProperty('--primary-text-color','#212121');

    standaloneLight=document.createElement('ihome-configured-floorplan');
    standaloneLight.setSource({floorplan:createExample()});
    document.body.append(standaloneLight);
    await waitFor(()=>standaloneLight.scene&&standaloneLight.shadowRoot.querySelector('section div'),4000,'等待浅色主题独立 3D 渲染超时');
    const standaloneBg=parseRgb(getComputedStyle(standaloneLight).backgroundColor);
    const standaloneHeaderFg=parseRgb(getComputedStyle(standaloneLight.shadowRoot.querySelector('header')).color);
    const standaloneSectionFg=parseRgb(getComputedStyle(standaloneLight.shadowRoot.querySelector('section')).color);
    const standaloneHeaderRatio=standaloneBg&&standaloneHeaderFg?contrast(standaloneBg,standaloneHeaderFg):0;
    const standaloneSectionRatio=standaloneBg&&standaloneSectionFg?contrast(standaloneBg,standaloneSectionFg):0;
    assert(standaloneBg&&standaloneBg[0]===255&&standaloneBg[1]===255&&standaloneBg[2]===255,`HA 浅色主题独立卡片背景应为白色，实测 ${standaloneBg}`);
    assert(standaloneHeaderRatio>=4.5&&standaloneSectionRatio>=4.5,`HA 浅色主题独立卡片对比度不足 (header ${standaloneHeaderRatio.toFixed(2)}:1, section ${standaloneSectionRatio.toFixed(2)}:1)`);
    standaloneLight.remove();
    standaloneLight=null;

    const editorEl=document.querySelector('ihome-floorplan-editor');
    assert(editorEl,'缺少页面上的 ihome-floorplan-editor');
    const previewBtn=editorEl.shadowRoot.querySelector('#preview');
    assert(previewBtn,'缺少编辑器 #preview 按钮');
    editorPreviewHost=editorEl.shadowRoot.querySelector('#preview-host');
    assert(editorPreviewHost,'缺少编辑器 #preview-host 容器');
    previewBtn.click();
    await waitFor(()=>{
      const p=editorPreviewHost.querySelector('ihome-configured-floorplan');
      return p&&p.scene&&p.shadowRoot.querySelector('section div');
    },4000,'等待编辑器浅色主题预览 3D 超时');
    const previewChild=editorPreviewHost.querySelector('ihome-configured-floorplan');
    const previewBg=parseRgb(getComputedStyle(previewChild).backgroundColor);
    const previewHeaderFg=parseRgb(getComputedStyle(previewChild.shadowRoot.querySelector('header')).color);
    const previewSectionFg=parseRgb(getComputedStyle(previewChild.shadowRoot.querySelector('section')).color);
    const previewHeaderRatio=previewBg&&previewHeaderFg?contrast(previewBg,previewHeaderFg):0;
    const previewSectionRatio=previewBg&&previewSectionFg?contrast(previewBg,previewSectionFg):0;
    assert(previewBg&&previewBg[0]===17&&previewBg[1]===30&&previewBg[2]===48,`编辑器预览 3D 应保持深色背景 #111e30，实测 ${previewBg}`);
    assert(previewHeaderRatio>=4.5&&previewSectionRatio>=4.5,`编辑器预览 3D 浅色主题下对比度不足 (header ${previewHeaderRatio.toFixed(2)}:1, section ${previewSectionRatio.toFixed(2)}:1)`);
    editorPreviewHost.replaceChildren();
    editorPreviewHost=null;

    results.push(`HA light theme contrast: standalone ${standaloneSectionRatio.toFixed(2)}:1, editor preview ${previewSectionRatio.toFixed(2)}:1`);
  } finally {
    standaloneLight?.remove();
    editorPreviewHost?.replaceChildren();
    for(const [k,v] of Object.entries(prevVars)){
      if(v)rootStyle.setProperty(k,v);
      else rootStyle.removeProperty(k);
    }
  }

  assert(window.serviceCalls.length===0,'测试触发了 HA 服务调用');
  results.push('zero HA calls');
  return results;
}

export async function runSmoke(){
  const editorResults=await runEditorSmoke();
  const cardResults=await runCardAnd3DSmoke();
  const results=[...editorResults,...cardResults];
  return {
    passed:results.length,
    results,
    viewport:{width:innerWidth,height:innerHeight,coarse:matchMedia('(pointer:coarse)').matches},
    serviceCalls:window.serviceCalls.length,
  };
}
