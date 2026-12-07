import { academy, upper, campusLimit, doorBox, doors } from "./academy.js";
import { limit, furniture } from "./court.js";
import {doorParts} from "./hinges.js";
import { chooseTraversal, advanceTraversal, fits } from "./traversal.js";
const radius = 0.36;
function overlaps(b, x, z, r = radius) {
  const dx = Math.max(0, Math.abs(x - b.x) - b.w / 2),
    dz = Math.max(0, Math.abs(z - b.z) - b.d / 2);
  return dx * dx + dz * dz < r * r;
}
export function obstacles(room) {
  return room.map === "academy"
    ? [
        ...furniture,
        ...academy,
        ...doors.flatMap((_, i) => doorParts(i, room.doorAmounts?.[i] ?? Number(!!room.openDoors?.[i]))),
      ]
    : furniture;
}
// Preserve the exact narrow-phase tests and their authored order. Each cell
// includes every solid touching the player's radius anywhere in that cell.
const cellSize=8, empty=[];
export function indexSolids(boxes){
  const cells=new Map();
  for(const b of boxes){
    const minX=Math.floor((b.x-b.w/2-radius)/cellSize),maxX=Math.floor((b.x+b.w/2+radius)/cellSize);
    const minZ=Math.floor((b.z-b.d/2-radius)/cellSize),maxZ=Math.floor((b.z+b.d/2+radius)/cellSize);
    for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++){
      const key=x+128*z;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(b);
    }
  }
  return cells;
}
export function travel(p, room, nx, nz, dt) {
  if (p.jump && !p.traversal) p.traversal=chooseTraversal(p,room,nx-p.x,nz-p.z);
  if (advanceTraversal(p,room,dt)) return;
  let boxes = room.solids ?? furniture;
  const
    bound = room.map === "academy" ? campusLimit : limit;
  const height = p.crouch ? 1.35 : 1.9;
  function support(x, z, y) {
    let floor = 0;
    for (const b of boxes) {
      const top = (b.base ?? 0) + b.h;
      if (top <= y + 0.001 && top > floor && overlaps(b, x, z)) floor = top;
    }
    return floor;
  }
  const startX=p.x,startZ=p.z;
  if(p.slide){
    const s=p.slide, speed=s.speed*(1-.78*s.time/.48);
    nx=p.x+s.dx*speed*dt;nz=p.z+s.dz*speed*dt;
    s.time+=dt;p.jump=false;
  }
  const cx=Math.floor(p.x/cellSize),cz=Math.floor(p.z/cellSize);
  if(room.solidCells && cx===Math.floor(nx/cellSize) && cz===Math.floor(nz/cellSize))
    boxes=room.solidCells.get(cx+128*cz)??empty;
  const oldFloor = support(p.x, p.z, p.y),
    grounded = p.y <= oldFloor + 0.002;
  function move(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > bound) return;
    let y = p.y;
    if (grounded)
      for (const b of boxes)
        if (b.type === "stair" && b.h <= p.y + 0.23 && overlaps(b, x, z))
          y = Math.max(y, b.h);
    if (
      boxes.some(
        (b) =>
          y < (b.base ?? 0) + b.h - 0.001 &&
          y + height > (b.base ?? 0) + 0.001 &&
          overlaps(b, x, z),
      )
    )
      return;
    p.x = x;
    p.z = z;
    p.y = y;
  }
  move(nx, p.z);
  move(p.x, nz);
  if(grounded && p.jump && !p.crouch && !p.jumpPrep)p.jumpPrep=.085;
  if(p.jumpPrep){
    if(!grounded || p.crouch)p.jumpPrep=0;
    else if((p.jumpPrep=Math.max(0,p.jumpPrep-dt))===0)p.vy=5;
  }
  p.jump = false;
  p.vy -= 14 * dt;
  let next = p.y + p.vy * dt;
  if (p.vy > 0) {
    for (const b of boxes)
      if (
        b.base >= p.y + height - 0.001 &&
        next + height > b.base &&
        overlaps(b, p.x, p.z)
      ) {
        next = b.base - height;
        p.vy = 0;
      }
  } else {
    const floor = support(p.x, p.z, p.y);
    if (next <= floor) {
      next = floor;
      p.vy = 0;
    }
  }
  // Small descents between adjacent stair treads keep the walking pose.
  p.airborne = next > support(p.x, p.z, next) + .002 &&
    (p.airborne === true || p.vy > 0 || p.vy < -2.5);
  p.y = next;
  p.groundSpeed=grounded?Math.hypot(p.x-startX,p.z-startZ)/dt:0;
  if(p.slide && (p.slide.time>=.48 || !grounded || p.groundSpeed<.25))p.slide=null;
}

// Velocity is simulation state. Animation root transforms never alter world position.
export function steer(p,x,z,dt){
  const dx=x-(p.velocityX??0),dz=z-(p.velocityZ??0);
  const rate=x===0&&z===0?36:28;
  const k=Math.min(1,rate*dt/(Math.hypot(dx,dz)||1));
  p.velocityX=(p.velocityX??0)+dx*k;p.velocityZ=(p.velocityZ??0)+dz*k;
}


export function changeStance(p,desired,room){
  if(p.traversal || p.engagement || p.locker!=null)return;
  const v=Math.hypot(p.velocityX??0,p.velocityZ??0);
  if(desired && !p.crouch && !p.airborne && p.groundSpeed>5.4 && v>5.4){
    p.slide={time:0,speed:Math.min(p.groundSpeed,v,7),dx:p.velocityX/v,dz:p.velocityZ/v};
  }
  p.crouch=!!p.slide || desired || (p.crouch && !fits(room.solids,p.x,p.y,p.z,1.9));
}
