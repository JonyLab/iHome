// Reproducible browser smoke, synthetic data only. Run from the fixture's console:
// await (await import('/dev/floorplan_smoke.js')).runSmoke()
import {createExample,parseFloorplan} from '/ihome/floorplan-model.js';
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const waitFor=async predicate=>{for(let i=0;i<120;i++){if(predicate())return;await new Promise(resolve=>requestAnimationFrame(resolve));}throw Error('等待场景超时');};
export async function runSmoke(){
  const results=[],editor=document.querySelector('ihome-floorplan-editor');
  const click=id=>editor.shadowRoot.querySelector(id).click();
  editor.doc.markSaved();
  editor.selection={kind:'devices',id:'light-a'};editor.render();
  editor.shadowRoot.querySelector('#entity').value='light.example';
  editor.shadowRoot.querySelector('#area').value='example_area';
  click('#apply-fields');assert(editor.doc.plan.devices[0].entityId==='light.example','实体表单失败');assert(editor.doc.plan.devices[0].areaId==='example_area','Area 表单失败');results.push('mapping form');
  click('#add');assert(editor.doc.plan.rooms.length===3,'新增房间失败');results.push('new room');
  click('#delete');assert(editor.doc.plan.rooms.length===2,'删除房间失败');
  click('#undo');assert(editor.doc.plan.rooms.length===3,'撤销删除失败');
  click('#redo');assert(editor.doc.plan.rooms.length===2,'重做删除失败');results.push('delete/undo/redo');
  const text=editor.doc.export();assert(JSON.stringify(parseFloorplan(text))===JSON.stringify(editor.doc.plan),'roundtrip 失败');results.push('roundtrip');
  const before=editor.doc.export();try{editor.doc.import('{');}catch{}assert(editor.doc.export()===before,'坏导入破坏内容');results.push('atomic invalid import');
  const child=document.createElement('ihome-configured-floorplan');child.setSource({floorplan:createExample()});document.body.append(child);await waitFor(()=>child.scene);
  const oldScene=child.scene;const newer=createExample();newer.name='新的虚构配置';child.setSource({floorplan:newer});await waitFor(()=>child.scene&&child.scene!==oldScene);assert(oldScene.disposed,'重建未释放旧资源');results.push('rebuild disposal');
  const current=child.scene;child.remove();assert(current.disposed,'断开未释放资源');assert(!current.canvas.isConnected,'canvas 未移除');results.push('disconnect disposal');
  const errorChild=document.createElement('ihome-configured-floorplan');errorChild.setSource({floorplan:{schemaVersion:9}});document.body.append(errorChild);await waitFor(()=>errorChild.shadowRoot.querySelector('[role=alert]')?.textContent.includes('失败'));errorChild.setSource({floorplan:createExample()});await waitFor(()=>errorChild.scene);assert(errorChild.plan.rooms.length===2,'错误恢复失败');errorChild.remove();results.push('invalid config recovery');
  const race=document.createElement('ihome-floorplan-card');race.setConfig({floorplan:{schemaVersion:9},default_fullscreen:false});document.body.append(race);race.setConfig({floorplan:createExample(),default_fullscreen:false});await waitFor(()=>race._customElement?.scene);assert(race._customElement.plan.name==='虚构两房示例','并发配置覆盖');race.remove();results.push('card async replacement');
  assert(window.serviceCalls.length===0,'编辑触发 HA 服务');results.push('zero HA calls');
  return {passed:results.length,results,viewport:{width:innerWidth,coarse:matchMedia('(pointer:coarse)').matches}};
}
