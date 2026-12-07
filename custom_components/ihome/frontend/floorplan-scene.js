import * as THREE from './three.module.min.js';
import { parseFloorplan, toWorld, deviceStates } from './floorplan-model.js';

export const MAX_POINT_LIGHTS = 8;

// Geometry is derived exclusively from validated configuration, with no household presets.
export function buildFloorplanGeometry(input) {
  const plan=parseFloorplan(input), group=new THREE.Group(), devices=new Map(), pointLights=[];
  const material=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:0.65,...extra});
  const floorMat=material(0x526d86,{side:THREE.DoubleSide}), wallMat=material(0xc9d9e3), glassMat=material(0x7dd3fc,{transparent:true,opacity:0.25});
  for(const room of plan.rooms){const shape=new THREE.Shape();room.polygon.forEach((p,i)=>{const [x,,z]=toWorld(plan,p);i?shape.lineTo(x,-z):shape.moveTo(x,-z);});shape.closePath();const geo=new THREE.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,floorMat);mesh.userData={roomId:room.id};group.add(mesh);}
  function wallBox(w,from,to,bottom,top,mat=wallMat){if(to-from<1e-6||top-bottom<1e-6)return;const a=toWorld(plan,w.start),b=toWorld(plan,w.end),length=Math.hypot(b[0]-a[0],b[2]-a[2]);const mesh=new THREE.Mesh(new THREE.BoxGeometry(to-from,top-bottom,w.thickness),mat);const mid=(from+to)/2;mesh.position.set(a[0]+(b[0]-a[0])*mid/length,(top+bottom)/2,a[2]+(b[2]-a[2])*mid/length);mesh.rotation.y=-Math.atan2(b[2]-a[2],b[0]-a[0]);mesh.userData={wallId:w.id};group.add(mesh);}
  for(const w of plan.walls){const len=Math.hypot(w.end[0]-w.start[0],w.end[1]-w.start[1]);let cursor=0;const holes=plan.openings.filter(o=>o.wallId===w.id).sort((a,b)=>a.offset-b.offset);for(const o of holes){wallBox(w,cursor,o.offset,0,w.height);wallBox(w,o.offset,o.offset+o.width,0,o.sillHeight);wallBox(w,o.offset,o.offset+o.width,o.sillHeight+o.height,w.height);if(o.kind==='window')wallBox({...w,thickness:0.025},o.offset,o.offset+o.width,o.sillHeight,o.sillHeight+o.height,glassMat);cursor=o.offset+o.width;}wallBox(w,cursor,len,0,w.height);}
  const colors={light:0xffd479,climate:0x60cffa,heating:0xfb8967,air_sensor:0x68e1c0};
  let lightDeviceCount=0;
  for(const d of plan.devices){const mat=material(colors[d.kind]);const geo=d.kind==='light'?new THREE.SphereGeometry(.11,12,8):new THREE.BoxGeometry(.22,.18,.16);const mesh=new THREE.Mesh(geo,mat);mesh.position.set(...toWorld(plan,d.position,d.elevation));mesh.userData={deviceId:d.id,entityId:d.entityId||null,roomId:d.roomId};group.add(mesh);if(d.kind==='light')lightDeviceCount++;devices.set(d.id,{mesh,kind:d.kind,light:null});}
  const poolSize=Math.min(lightDeviceCount,MAX_POINT_LIGHTS);
  for(let i=0;i<poolSize;i++){const light=new THREE.PointLight(0xffd8a0,0,7,2);light.userData={pooledPointLight:true};group.add(light);pointLights.push(light);}
  group.userData.ownedMaterials = [floorMat, wallMat, glassMat];
  return {plan,group,devices,pointLights};
}
export function updateFloorplanDevices(model,hass) {
  const pool=model.pointLights||[];
  let poolIndex=0;
  for(const light of pool)light.intensity=0;
  for(const d of deviceStates(model.plan,hass)){
    const node=model.devices.get(d.id);
    if(!node)continue;
    const on=Boolean(d.state&&!['off','unavailable','unknown'].includes(d.state.state));
    if(d.kind==='light'){
      node.mesh.material.emissive.setHex(on?0xd69b42:0);
      if(on&&poolIndex<pool.length){
        const light=pool[poolIndex++];
        light.position.copy(node.mesh.position);
        light.intensity=4;
        node.light=light;
      } else {
        node.light=null;
      }
    } else {
      node.mesh.material.emissive.setHex(on?0x324958:0);
    }
  }
}
export function disposeTree(root) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(o=>{for(const m of o.userData.ownedMaterials || [])materials.add(m);if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}o.shadow?.map?.dispose?.();if(o.isLight)o.dispose?.();});
  for(const t of textures)t.dispose();for(const m of materials)m.dispose();for(const g of geometries)g.dispose();
}
export class ConfiguredFloorplanScene {
  constructor(container,plan){this.container=container;this.disposed=false;this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0x111e30);this.renderer=new THREE.WebGLRenderer({antialias:true});this.model=buildFloorplanGeometry(plan);this.scene.add(this.model.group);this.scene.add(new THREE.HemisphereLight(0xcceaff,0x3e4b55,2.5));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(1,8,5);this.scene.add(sun);const bounds=new THREE.Box3().setFromObject(this.model.group);this.center=bounds.isEmpty()?new THREE.Vector3():bounds.getCenter(new THREE.Vector3());const span=bounds.isEmpty()?8:Math.max(...bounds.getSize(new THREE.Vector3()).toArray(),4);this.radius=span*1.7;this.angle=.65;this.phi=.8;this.camera=new THREE.PerspectiveCamera(40,1,.05,1500);this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));this.canvas=this.renderer.domElement;this.canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none';container.append(this.canvas);this.events=new AbortController();const options={signal:this.events.signal};this.canvas.addEventListener('pointerdown',e=>{this.drag=[e.clientX,e.clientY];this.canvas.setPointerCapture(e.pointerId);},options);this.canvas.addEventListener('pointermove',e=>{if(!this.drag)return;this.angle-=(e.clientX-this.drag[0])*.008;this.phi=Math.max(.2,Math.min(1.35,this.phi+(e.clientY-this.drag[1])*.008));this.drag=[e.clientX,e.clientY];this.render();},options);for(const event of ['pointerup','pointercancel','lostpointercapture'])this.canvas.addEventListener(event,()=>this.drag=null,options);this.canvas.addEventListener('wheel',e=>{e.preventDefault();this.radius=Math.min(span*6,Math.max(span*.6,this.radius*Math.exp(e.deltaY*.001)));this.render();},{...options,passive:false});this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);this.resize();}
  resize(){if(this.disposed)return;const w=Math.max(this.container.clientWidth,1),h=Math.max(this.container.clientHeight,1);this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.render();}
  update(hass){if(this.disposed)return;updateFloorplanDevices(this.model,hass);this.render();}
  render(){if(this.disposed)return;this.camera.position.set(this.center.x+Math.sin(this.angle)*Math.sin(this.phi)*this.radius,this.center.y+Math.cos(this.phi)*this.radius,this.center.z+Math.cos(this.angle)*Math.sin(this.phi)*this.radius);this.camera.lookAt(this.center);this.renderer.render(this.scene,this.camera);}
  dispose(){if(this.disposed)return;this.disposed=true;this.events.abort();this.observer.disconnect();disposeTree(this.scene);for(const light of this.model.pointLights||[]){light.intensity=0;light.dispose?.();light.removeFromParent?.();}if(this.model.pointLights)this.model.pointLights.length=0;for(const node of this.model.devices.values())node.light=null;this.renderer.dispose();this.renderer.forceContextLoss();this.canvas.remove();}
}
