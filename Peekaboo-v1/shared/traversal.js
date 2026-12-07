import {campusLimit} from "./expansion.js";
// Only the simulation selects a surface, direction and landing. Network inputs never carry a destination.
import { duration } from "./animation.js";
const radius = .36;
const vaultable = new Set(["desk","bench","seat","gardenWall"]);
export function footprint(box,x,z){
  const dx=Math.max(0,Math.abs(x-box.x)-box.w/2);
  const dz=Math.max(0,Math.abs(z-box.z)-box.d/2);
  return dx*dx+dz*dz < radius*radius;
}
export function fits(boxes,x,y,z,height){
  return !boxes.some(b=>y<(b.base??0)+b.h-.001 && y+height>(b.base??0)+.001 && footprint(b,x,z));
}
const smooth = t => t*t*(3-2*t);
function sample(a,t){
  // Plant and lift on the approach side, pass above the surface, then settle.
  const across=smooth(Math.max(0,Math.min(1,(t-.29)/.48)));
  const rise=smooth(Math.min(1,t/.29)),drop=smooth(Math.max(0,(t-.77)/.23));
  return [a.x+(a.tx-a.x)*across,a.y+(a.peak-a.y)*rise-(a.peak-a.ty)*drop,a.z+(a.tz-a.z)*across];
}
function supported(boxes,x,y,z){
  return y<.003 || boxes.some(b=>Math.abs((b.base??0)+b.h-y)<.005 && footprint(b,x,z));
}
export function chooseTraversal(p,room,dx,dz){
  if(room.map!=="academy" || p.crouch || p.airborne || Math.hypot(dx,dz)<.0001) return null;
  const boxes=room.solids;
  if(!supported(boxes,p.x,p.y,p.z))return null;
  const axis=Math.abs(dx)>Math.abs(dz)?"x":"z",cross=axis==="x"?"z":"x";
  const dir=Math.sign(axis==="x"?dx:dz),span=axis==="x"?"w":"d",width=cross==="x"?"w":"d";
  for(const b of boxes){
    const mantle=b.type==="reception" || b.type==="ledge";
    if(!mantle && !vaultable.has(b.type))continue;
    const top=(b.base??0)+b.h, lift=top-p.y;
    if(lift<.38 || lift>1.52 || Math.abs(p[cross]-b[cross])>b[width]/2-.17)continue;
    const face=b[axis]-dir*b[span]/2,gap=(face-p[axis])*dir;
    if(gap<radius-.015 || gap>.82 || (!mantle && b[span]>1.48))continue;
    const clip=mantle?"Mantle":"Vault";
    const end=mantle?face+dir*(radius+.05):face+dir*(b[span]+radius+.11);
    const a={clip,x:p.x,y:p.y,z:p.z,tx:p.x,tz:p.z,ty:mantle?top:p.y,peak:top+.06,time:0};
    if(axis==="x")a.tx=end;else a.tz=end;
    if(Math.max(Math.abs(a.tx),Math.abs(a.tz))>campusLimit || !supported(boxes,a.tx,a.ty,a.tz))continue;
    if(Array.from({length:32},(_,i)=>sample(a,(i+1)/32)).every(([x,y,z])=>fits(boxes,x,y,z,1.9)))return a;
  }
  return null;
}
export function advanceTraversal(p,room,dt){
  const a=p.traversal;
  if(!a)return false;
  const prior=sample(a,a.time/duration[a.clip]);
  if(Math.hypot(p.x-prior[0],p.y-prior[1],p.z-prior[2])>.04){p.traversal=null;return false;}
  const end=Math.min(duration[a.clip],a.time+dt);
  for(let t=a.time;t<end;){
    t=Math.min(end,t+.0125);
    const [x,y,z]=sample(a,t/duration[a.clip]);
    if(!fits(room.solids,x,y,z,1.9)){p.traversal=null;p.vy=0;return false;}
    Object.assign(p,{x,y,z});a.time=t;
  }
  p.vy=0;p.airborne=false;p.jump=false;
  if(end===duration[a.clip])p.traversal=null;
  return true;
}
