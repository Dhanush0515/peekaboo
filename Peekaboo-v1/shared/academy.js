// All dimensions use metres. Boxes store the height of their bottom face.
import {expansionSolids,newLockers,extensionZone} from "./expansion.js";
export {campusLimit} from "./expansion.js";
export const upper = 4;
export const academy = [],
  steps = [],
  doors = [],
  lockers = [];
const brick = 0xddad83,
  plaster = 0xf4dfb2,
  teal = 0x518d8b,
  wood = 0xb58056;
function piece(x, z, w, d, h, base, color, type = "wall") {
  const b = { x, z, w, d, h, base, color, type };
  academy.push(b);
  return b;
}
function span(z, left, right, gaps, h, base, color) {
  let start = left;
  for (const [lo, hi] of [...gaps, [right, right]]) {
    if (lo > start)
      piece((start + lo) / 2, z, lo - start, 0.32, h, base, color);
    start = hi;
  }
}
export const facadePiers = [-23.8,-18.7,-12.3,-7.7,-2.3,2.3,7.7,12.3,18.7,23.8];
export const facadeSpans = [];
for (const x of facadePiers)piece(x,-14,.46,.46,8,0,brick,"pier");
for (const y of [0, upper]) {
  const frontGaps = y
    ? [
        [-22.8, -19.2],
        [19.2, 22.8],
      ]
    : [
        [-12, -8],
        [-2, 2],
        [8, 12],
      ];
  let left=-24;
  for(const [start,end] of [...frontGaps,[24,24]]) {
    const w=start-left;
    if(w>0){
      const x=(left+start)/2;
      facadeSpans.push([x,w,y]);
      piece(x,-14,w,.35,.30,y,plaster,"railBase");
      piece(x,-14,w,.15,.12,y+1.04,teal,"railTop");
      for(let px=left+.21;px<start-.12;px+=.45)piece(px,-14,.064,.064,.78,y+.28,teal,"baluster");
    }
    left=end;
  }
  piece(0,-14,48,.4,.45,y+3.55,plaster);
  span(
    -36,
    -24,
    24,
    y
      ? [[-22.5,-19.5],[-12.5,-9.5]]
      : [
          [-18, -14],
          [-2, 2],
          [14, 18],
        ],
    4,
    y,
    brick,
  );
  for (const side of [-1, 1]) piece(side * 24, -25, 0.32, 22, 4, y, brick);
  span(
    -22,
    -24,
    24,
    [
      [-18, -14],
      [-2, 2],
      [14, 18],
    ],
    3.9,
    y,
    plaster,
  );
  for (const side of [-1, 1]) {
    piece(side * 8, -25, 0.28, 6, 3.9, y, plaster);
    piece(side * 8, -34, 0.28, 4, 3.9, y, plaster);
  }
}
export const deck = piece(0, -25, 48, 22, 0.24, upper - 0.24, 0xc9bda6, "deck");
export const roof = piece(0, -25, 48.8, 22.7, 0.35, 8, teal, "roof");
for (const x of [-21, 21]) {
  // Shallow walkable treads share the exact same boxes with drawing and shot tests.
  for (let i = 0; i < 20; i++)
    steps.push(
      piece(
        x,
        -6 - (i + 0.5) * 0.4,
        3.5,
        0.4,
        (i + 1) * 0.2,
        0,
        0xd1a16f,
        "stair",
      ),
    );
}
for (const step of steps)
  for (const side of [-1,1])
    {
      piece(step.x+side*1.7,step.z,.12,.4,.13,step.h+.85,teal,"stairSide");
      if (steps.indexOf(step)%20%3===0)
        piece(step.x+side*1.7,step.z,.096,.096,.88,step.h,teal,"stairSide");
    }
for (const x of [-16, 0, 16])
  doors.push({
    x,
    z: -22,
    w: 4,
    d: 0.25,
    h: 2.8,
    base: 0,
    color: teal,
    type: "door",
  });
export function doorBox(i, open) {
  const b = doors[i];
  return { ...b, x: b.x + (open ? 4.1 : 0) };
}
for (const [x, y] of [
  [-5, 0],
  [5, 0],
  [-4, 4],
  [4, 4],
]) {
  lockers.push(piece(x, -21.2, 1.4, 1.1, 2.1, y, 0x497f97, "locker"));
}
for (const x of [-20, -13]) {
  for (const z of [-27, -32]) piece(x, z, 2.3, 1.3, 1.05, 0, wood, "desk");
  for (const z of [-28, -33]) piece(x, z, 3, 1, 2.15, upper, 0x9a6749, "shelf");
}
for (const x of [-4, 3]) {
  if(x<0)piece(x,-30,3,2,1.1,0,0xb97959,"table");
  else{
    piece(x,-30,3,2,.16,1.44,wood,"worktop");
    for(const side of [-1,1])for(const end of [-1,1])
      piece(x+side*1.31,-30+end*.81,.14,.14,1.44,0,teal,"workleg");
  }
  piece(x, -29, 2, 1.4, 1.1, upper, wood, "desk");
}
for (const x of [-4, 3])
  for (const z of [-31.35, -28.65])
    piece(x, z, 2.8, 0.5, 0.46, 0, 0x7f9a8b, "seat");
for (const x of [12, 18])
  piece(x, -32, 2.4, 2.4, 2.2, upper, 0xb48a5e, "crate");
for (const x of [-31, -25, 25, 32])
  for (const z of [21, 32]) piece(x, z, 0.8, 0.8, 2.8, 0, wood, "tree");
for (const x of [-9, 0, 9]) piece(x, 31, 5, 2, 1.5, 0, 0x648f6c, "hedge");
for (const x of [-33, -27]) piece(x, 4, 0.5, 0.5, 3.2, 0, teal, "playpost");
piece(-30, 4, 6.5, 0.55, 0.35, 3.1, 0xe5aa59, "beam");
piece(-30, 4, 2.5, 1.6, 0.65, 0, 0xdd855e, "playseat");
for (const z of [-8, 8]) piece(32, z, 0.45, 0.45, 3.2, 0, 0x6a7b80, "hoop");

// A reading table beside the east library wall uses the same solid as the desk model.
piece(-10.25,-32.7,2.3,1.3,1.05,upper,wood,"desk");
for (const b of academy.filter(p=>p.type==="desk")) {
  piece(b.x+.48,b.z+1.12,.63,.57,.48,b.base,teal,"chair");
  piece(b.x+.48,b.z+1.39,.63,.10,.5,b.base+.47,teal,"chairBack");
}
piece(8,-19.75,4,1.25,1.15,0,wood,"reception");
piece(12.95,16.38,5.2,.24,1.05,0,brick,"jailWall");
for(const x of [10.42,15.48]){
  piece(x,15.5,.24,2.05,1.05,0,brick,"jailWall");
  for(const z of [13,16.38])piece(x,z,.31,.31,3.02,0,teal,"jailPost");
}
for(let i=0;i<13;i++)piece(10.6+i*.39,16.38,.075,.075,1.82,1.05,teal,"jailBar");
piece(12.95,14.70,5.52,3.88,.23,3.02,teal,"jailRoof");

for (const [x,z] of [[-11,8],[11,-8],[-16,-8],[16,-10],[-32,-12],[30,-14],[-32,11],[34,14]])
  piece(x,z,.76,.76,2.8,0,wood,"tree");
for (const [x,z] of [[-8,-8],[9,-8],[-14,21],[22,20]])piece(x,z,2.95,.72,1.06,0,wood,"bench");
// A low masonry border at the edge of the garden is accessible from both sides.
piece(-9,27,3.5,.44,.77,0,plaster,"gardenWall");
export const voteKiosk=piece(5.8,6.05,1.12,.56,1.82,0,teal,"kiosk");
for(let row=-3;row<=3;row++){
  const z=row*.40;
  piece(1.2,z,2*Math.sqrt(1.44**2-z*z),.40,.64,0,plaster,"fountain");
}
piece(1.2,0,.60,.60,.5,.64,plaster,"fountain");
piece(1.2,0,1.28,1.28,.29,1.14,plaster,"fountain");
academy.push(...expansionSolids);
lockers.push(...newLockers);
export function zone(x, y, z) {
  const extension=extensionZone(x,y,z);
  if(extension)return extension;
  if (Math.abs(x) <= 24.2 && z <= -14 && z >= -36) {
    if (z > -22) return y >= 3.7 ? "Upper gallery" : "Entrance hall";
    if (y >= 3.7)
      return x < -8 ? "Library" : x > 8 ? "Storage" : "Upper classroom";
    return x < -8 ? "Classroom" : x > 8 ? "Gymnasium" : "Cafeteria";
  }
  if (z > 20) return "Garden paths";
  if (x < -20) return "Playground";
  if (x > 20) return "Basketball court";
  if (Math.hypot(x - 13, z - 14) < 5.5) return "Jail";
  return (z < 0 ? "North" : "South") + (x < 0 ? "west" : "east") + " courtyard";
}
