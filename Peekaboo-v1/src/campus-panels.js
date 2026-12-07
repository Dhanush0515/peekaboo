import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {doors,lockers} from "../shared/academy.js";
import {doorParts,leafPose,leafPoint} from "../shared/hinges.js";
import {lockerAngle} from "../shared/campus-actions.js";
function panelGeometry(parts){
  const geometries=parts.map(([x,y,z,w,h,d,color])=>{
    const g=new T.BoxGeometry(w,h,d);g.translate(x,y,z);
    const c=new T.Color(color),rgb=new Float32Array(g.attributes.position.count*3);
    for(let j=0;j<rgb.length;j+=3)c.toArray(rgb,j);
    g.setAttribute("color",new T.BufferAttribute(rgb,3));
    return g;
  });
  return mergeGeometries(geometries);
}
function leafBatches(group,frames,locker){
  const w=frames[0].w/2,h=frames[0].h,d=locker?.06:.25;
  const pieces=[[0,h/2,0,w-.025,h-.045,d,locker?0x69a6b4:0x478484]];
  if(locker){
    for(let i=0;i<4;i++)pieces.push([0,1.54+i*.07,.036,w*.59,.025,.025,0x345966]);
    pieces.push([0,1.30,.045,.17,.08,.021,0xffdfaa]);
  }else for(const sign of [-1,1]){
    pieces.push([0,1.90,sign*.132,w-.20,1.28,.042,0x426474],[0,1.90,sign*.156,w-.30,1.16,.041,0x9ec6c6]);
    pieces.push([0,.53,sign*.132,w-.25,.68,.025,0x538e8a]);
  }
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const leverParts=[[.04,0,0,.15,.045,.06,0xffd787],[0,0,-.025,.055,.09,.09,0xb17c4b]];
  if(!locker)leverParts.push([.04,0,-.36,.15,.045,.06,0xffd787],[0,0,-.33,.055,.09,.09,0xb17c4b]);
  const panels=new T.InstancedMesh(panelGeometry(pieces),material,frames.length*2);
  const handles=new T.InstancedMesh(panelGeometry(leverParts),material,frames.length*2);
  // Enclose both swing directions once. Instances can then be culled without
  // recomputing aggregate bounds as a leaf or handle moves.
  const envelope=new T.Box3();
  for(const f of frames){
    const base=f.base??0,margin=f.w/2+f.d+.3;
    envelope.expandByPoint(new T.Vector3(f.x-f.w-.3,base-.15,f.z-margin));
    envelope.expandByPoint(new T.Vector3(f.x+f.w+.3,base+f.h+.15,f.z+margin));
  }
  for(const mesh of [panels,handles]){
    mesh.boundingSphere=envelope.getBoundingSphere(new T.Sphere());
    group.add(mesh);
  }
  const obj=new T.Object3D(), cache=[];
  return (i,amount,press)=>{
    if(cache[i]?.[0]===amount && cache[i]?.[1]===press)return;
    cache[i]=[amount,press];
    const b=frames[i];
    for(const side of [-1,1]){
      const index=i*2+Number(side>0),leaf=leafPose(b,side,amount,locker);
      const mid=leafPoint(leaf,side,.5),end=leafPoint(leaf,side,.86);
      obj.position.set(mid.x,b.base??0,mid.z);obj.rotation.set(0,leaf.angle,0);
      obj.updateMatrix();panels.setMatrixAt(index,obj.matrix);
      const depth=locker?.08:.18;
      obj.position.set(end.x+Math.sin(leaf.angle)*depth,(b.base??0)+1.05,end.z+Math.cos(leaf.angle)*depth);
      obj.rotation.z=-.64*press;
      obj.updateMatrix();handles.setMatrixAt(index,obj.matrix);
    }
    panels.instanceMatrix.needsUpdate=handles.instanceMatrix.needsUpdate=true;
  };
}
export function campusPanels(group,bounds){
  const door=leafBatches(group,doors,false),locker=leafBatches(group,lockers,true);
  let target=doors.map(()=>0);
  const amounts=doors.map(()=>0), previous=doors.map(()=>NaN);
  const cameraBoxes=doors.map(()=>Array.from({length:16},()=>new T.Box3()));
  bounds.push(...cameraBoxes.flat());
  const latch=new Map();
  function animate(dt,now,poses){
    const doorPress=[],lockerOpen=[],lockerPress=[];
    for(const p of poses){
      if(!p.engage)continue;
      const [kind,index,start]=p.engage;
      const phase=T.MathUtils.clamp((now-start)/(kind==="door"?920:1060),0,1);
      const press=Math.max(0,1-Math.abs(phase-.2)/.17);
      if(kind==="door")doorPress[index]=press;
      else if(now<start+1060)latch.set(index,start);
    }
    for(const [i,start] of latch){
      const t=Math.max(0,(now-start)/1060);
      if(t>=1){latch.delete(i);continue;}
      lockerOpen[i]=lockerAngle(t);lockerPress[i]=Math.max(0,1-Math.abs(t-.2)/.17);
    }
    doors.forEach((b,i)=>{
      const diff=target[i]-amounts[i];
      amounts[i]+=Math.sign(diff)*Math.min(Math.abs(diff),dt*1.8);
      door(i,amounts[i],doorPress[i]??0);
      if(amounts[i]===previous[i])return;
      previous[i]=amounts[i];
      const parts=doorParts(i,amounts[i]);
      cameraBoxes[i].forEach((box,j)=>{
        const part=parts[j];
        if(!part){box.makeEmpty();return;}
        box.min.set(part.x-part.w/2-.10,0,part.z-part.d/2-.10);
        box.max.set(part.x+part.w/2+.10,b.h,part.z+part.d/2+.10);
      });
    });
    lockers.forEach((b,i)=>locker(i,lockerOpen[i]??0,lockerPress[i]??0));
  }
  animate(0,0,[]);
  return {update(values){target=values??doors.map(()=>0);},animate};
}
