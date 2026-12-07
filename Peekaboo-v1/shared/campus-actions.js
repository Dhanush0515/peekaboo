import { cue } from "./animation.js";
import { Box3, Vector3 } from "three";
import { obstacles,indexSolids } from "./travel.js";
import { doors, lockers, voteKiosk } from "./academy.js";
import {doorParts,doorSpeed,handleAt} from "./hinges.js";
import {footprint,fits} from "./traversal.js";
function toBox(b){
  return new Box3(new Vector3(b.x-b.w/2,b.base??0,b.z-b.d/2),
    new Vector3(b.x+b.w/2,(b.base??0)+b.h,b.z+b.d/2));
}
export function rebuild(room) {
  room.solids=obstacles(room);
  room.cover=room.solids.map(toBox);
  room.solidCells=indexSolids(room.solids);
  room.doorStart=room.solids.findIndex(b=>b.type==="door");
}
export function tickDoors(room,dt){
  if(room.map!=="academy")return;
  let changed=false;
  for(const [i,old] of room.doorAmounts.entries()){
    const target=room.openDoors[i]?room.doorSigns[i]:0;
    if(old===target)continue;
    const step=Math.min(Math.abs(old-target),dt*doorSpeed)*Math.sign(target-old);
    const next=Math.abs(target-old)<=dt*doorSpeed?target:old+step;
    const swept=[...doorParts(i,old+step*.5),...doorParts(i,next)];
    if([...room.players.values()].some(p=>p.status==="active" && p.y<doors[i].h && swept.some(b=>footprint(b,p.x,p.z))))continue;
    room.doorAmounts[i]=next;changed=true;
  }
  if(changed){
    const panels=doors.flatMap((_,i)=>doorParts(i,room.doorAmounts[i]));
    room.solids.splice(room.doorStart,Infinity,...panels);
    room.cover.splice(room.doorStart,Infinity,...panels.map(toBox));
    room.solidCells=indexSolids(room.solids);
  }
}
export function mapChoice(room) {
  let courtyard = 0,
    academy = 0;
  for (const p of room.players.values()) {
    if (p.vote === "courtyard") courtyard++;
    if (p.vote === "academy") academy++;
  }
  return courtyard > academy ? "courtyard" : "academy";
}
export function resetMap(room, map) {
  room.map = map;
  room.openDoors = doors.map(() => false);
  room.doorSigns=doors.map(()=>1);
  room.doorAmounts=doors.map(()=>0);
  rebuild(room);
}
export function interaction(room, p) {
  if (
    p.engagement || p.slide || p.traversal || p.airborne || room.map !== "academy" ||
    !["hiding", "seeking", "lobby","practice"].includes(room.phase) ||
    p.status !== "active" ||
    (room.phase === "hiding" && p.role === "seeker")
  )
    return null;
  if (room.phase === "lobby" && p.y < .4 && Math.hypot(p.x-voteKiosk.x,p.z-voteKiosk.z)<2.2)
    return {kind:"ballot",label:"Vote for a map"};
  if (p.locker != null)
    return { kind: "exit", index: p.locker, label: "Exit locker" };
  for (const [i, b] of lockers.entries())
    if (
      Math.abs(p.y - b.base) < 0.3 &&
      p.z > b.z + 0.5 &&
      Math.hypot(p.x - b.x, p.z - b.z) < 2.45
    ) {
      return {
        kind: "locker",
        index: i,
        label: p.role === "seeker" ? "Inspect locker" : "Enter locker",
      };
    }
  for (const [i, b] of doors.entries())
    if (p.y < 0.35 && [-1,1].some(side=>{
      const [x,,z]=handleAt("door",i,side,room.doorAmounts[i],p.z<b.z?-1:1);
      return Math.hypot(p.x-x,p.z-z)<2.45;
    }))
      return {
        kind: "door",
        index: i,
        label: room.openDoors[i] ? "Close door" : "Open door",
      };
  return null;
}
export function use(room, p, now) {
  if (now < p.frozenUntil || now < p.useAfter) return;
  const a = interaction(room, p);
  if (!a) return;
  p.useAfter = now + 300;
  if (a.kind === "ballot") return {openBallot:true};
  const door=a.kind==="door", frame=(door?doors:lockers)[a.index];
  const kind=door?"door":a.kind==="exit"?"exit":p.role==="seeker"?"inspect":"enter";
  const others=[...room.players.values()].filter(q=>q!==p);
  if(others.some(q=>q.engagement?.index===a.index && (q.engagement.kind==="door")===door))return "In use";
  if(door && Math.abs(room.doorAmounts[a.index])!==Number(room.openDoors[a.index]))return "Door moving";
  if(kind==="enter" && others.some(q=>q.locker===a.index))return "Locker occupied";
  const face=door && p.z<frame.z?-1:1;
  let side=p.x<frame.x?-1:1;
  if(door && room.openDoors[a.index]){
    // Either leaf can close the pair. Use the one nearest the player.
    side=[-1,1].sort((a,b)=>distance(a)-distance(b))[0];
  }
  function distance(side){
    const [x,,z]=handleAt(kind,a.index,side,door?room.doorAmounts[a.index]:0,face);
    return Math.hypot(x-p.x,z-p.z);
  }
  const anchor=handleAt(kind,a.index,side,door?room.doorAmounts[a.index]:0,face);
  const open=door && room.openDoors[a.index];
  const stageX=door?anchor[0]-(open?side*.64:0):frame.x+(kind==="inspect"?side*.75:0);
  const stageZ=door?anchor[2]+(open?-room.doorSigns[a.index]*.82:face*.46):frame.z+frame.d/2+.43;
  const ignored=kind==="exit"?room.solids.filter(b=>b!==frame):room.solids;
  for(let i=1;i<=20;i++){
    const q=i/20;
    if(!fits(ignored,p.x+(stageX-p.x)*q,p.y,p.z+(stageZ-p.z)*q,1.9))return "Approach from the handle side";
  }
  if(door && room.openDoors[a.index] && [...room.players.values()].some(q=>q.status==="active" && q.y<frame.h && Math.abs(q.x-frame.x)<2.36 && Math.abs(q.z-frame.z)<.54))return "Doorway blocked";
  const approach=kind==="exit"?0:Math.max(140,Math.hypot(p.x-stageX,p.z-stageZ)*320);
  p.engagement={kind,index:a.index,side,face,anchor,start:now,approach,stageX,stageZ,x:p.x,z:p.z,operated:false};
  p.jumpPrep=0;p.jump=false;p.velocityX=p.velocityZ=0;
}
export function actionPhase(e,now){
  return Math.max(0,Math.min(1,(now-e.start-e.approach)/(e.kind==="door"?920:1060)));
}
export function lockerAngle(t){
  return Math.min(1,Math.max(0,(t-.06)/.25),Math.max(0,(1-t)/.28));
}
export function tickInteraction(room,p,now){
  const e=p.engagement;
  if(!e)return;
  const door=e.kind==="door", frame=(door?doors:lockers)[e.index];
  if(!p.socket || p.status!=="active" || room.phase==="results" || now<p.frozenUntil){
    if(!door && p.status==="active" && e.arrived){p.x=p.locker==null?e.stageX:frame.x;p.z=p.locker==null?e.stageZ:frame.z;}
    p.engagement=null;return;
  }
  const approach=e.approach?Math.min(1,(now-e.start)/e.approach):1;
  if(e.kind!=="exit"){
    const x=e.x+(e.stageX-e.x)*approach,z=e.z+(e.stageZ-e.z)*approach;
    if(approach<1 || !e.arrived){
      if(!fits(room.solids,x,p.y,z,1.9)){p.engagement=null;return;}
      p.x=x;p.z=z;e.arrived=approach===1;
    }
  }
  const t=actionPhase(e,now);
  if(door)e.anchor=handleAt(e.kind,e.index,e.side,room.doorAmounts[e.index],e.face);
  else e.anchor=handleAt(e.kind,e.index,e.side,lockerAngle(t));
  p.yaw=Math.atan2(p.x-e.anchor[0],p.z-e.anchor[2]);
  if(approach===1 && !e.cued){
    cue(p,door||e.kind==="inspect"?"Interact":e.kind==="enter"?"LockerEnter":"LockerExit",now);
    e.cued=true;
  }
  if(t>=.20 && !e.operated){
    e.operated=true;
    if(door){if(!room.openDoors[e.index])room.doorSigns[e.index]=e.face;room.openDoors[e.index]=!room.openDoors[e.index];}
    if(e.kind==="inspect"){
      const prisoner=[...room.players.values()].find(q=>q.locker===e.index);
      if(prisoner && !fits(room.solids,frame.x,p.y,e.stageZ,1.9)){p.engagement=null;return;}
      if(prisoner){
        prisoner.locker=null;prisoner.x=frame.x;prisoner.z=e.stageZ;prisoner.useAfter=now+1500;
        cue(prisoner,"LockerExit",now);
      }
      p.socket.emit?.("useMessage",prisoner?"Hider found":"Locker empty");
    }
  }
  if(e.kind==="enter" || e.kind==="exit"){
    const stride=Math.max(0,Math.min(1,(t-.31)/.37));
    if(approach===1){
      const inside=e.kind==="enter"?stride:1-stride;
      const nextZ=e.stageZ+(frame.z-e.stageZ)*inside;
      const obstructed=room.solids.some(b=>b!==frame && footprint(b,e.stageX,nextZ) &&
        p.y<(b.base??0)+b.h-.001 && p.y+1.9>(b.base??0)+.001);
      if(obstructed){
        if(e.kind==="exit"){p.locker=e.index;p.x=frame.x;p.z=frame.z;}
        else {p.x=e.stageX;p.z=e.stageZ;}
        p.engagement=null;return;
      }
      p.x=e.stageX;p.z=nextZ;
      if(e.kind==="exit" && stride>.96)p.locker=null;
    }
  }
  if(t>=1){
    if(e.kind==="enter")p.locker=e.index;
    p.engagement=null;p.useAfter=now;
  }
}
