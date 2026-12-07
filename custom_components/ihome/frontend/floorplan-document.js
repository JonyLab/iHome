import {createExample,parseFloorplan,serializeFloorplan} from './floorplan-model.js';
export class FloorplanDocument {
  constructor(plan=createExample()){this.plan=parseFloorplan(plan);this.saved=serializeFloorplan(this.plan);this.undoStack=[];this.redoStack=[];}
  get dirty(){return serializeFloorplan(this.plan)!==this.saved;}
  commit(next){const valid=parseFloorplan(next);if(serializeFloorplan(valid)===serializeFloorplan(this.plan))return;this.undoStack.push(this.plan);if(this.undoStack.length>60)this.undoStack.shift();this.redoStack=[];this.plan=valid;}
  undo(){if(!this.undoStack.length)return;this.redoStack.push(this.plan);this.plan=this.undoStack.pop();}
  redo(){if(!this.redoStack.length)return;this.undoStack.push(this.plan);this.plan=this.redoStack.pop();}
  import(text){this.commit(parseFloorplan(text));}
  export(){return serializeFloorplan(this.plan);}
  markSaved(){this.saved=this.export();}
  move(kind,id,index,position){
    if(kind!=='rooms'&&kind!=='devices')throw Error('仅支持房间顶点与设备拖动');
    const next=JSON.parse(this.export()),item=next[kind].find(x=>x.id===id);
    if(!item)throw Error('选择项不存在');
    if(kind==='rooms'){
      if(!Number.isInteger(index)||index<0||index>=item.polygon.length)throw Error('顶点索引越界');
      item.polygon[index]=position;
    } else {
      item.position=position;
    }
    this.commit(next);
  }
  remove(kind,id){
    if(!['rooms','walls','openings','devices'].includes(kind))throw Error('不支持的对象类型');
    const next=JSON.parse(this.export());
    if(kind==='rooms'&&next.devices.some(d=>d.roomId===id))throw Error('房间仍被设备引用，请先删除或移动设备');
    if(kind==='walls'&&next.openings.some(o=>o.wallId===id))throw Error('墙仍被门窗引用，请先删除门窗');
    next[kind]=next[kind].filter(x=>x.id!==id);
    this.commit(next);
  }
}
