// Coordinates of structural footprints and furniture are shared by collision, art and QA.
// Each fixture faces +local Z. Its sheltered side has at least two ways back into the room.
export const campusLimit=48;
export const wingRooms=["West classroom","Science lab","Cafeteria kitchen","Art studio","Seminar classroom","Supply store"];
export const expansionSolids=[], fixtures=[], structures=[], newLockers=[];
const peach=0xe4ba91, ivory=0xffe4b8, wood=0xb57549, navy=0x446575, teal=0x45817c;
function solid(x,z,w,d,h,base,color,type="extension"){
  const b={x,z,w,d,h,base,color,type};
  expansionSolids.push(b);return b;
}
function wall(x,z,w,d,h=3.65,base=0,color=peach){
  structures.push(solid(x,z,w,d,h,base,color));
}
// Two parallel exterior walks, through-doorways between neighbouring rooms and rear exits.
for(let i=0;i<6;i++){
  const x=-35+i*14;
  for(const z of [-38.4,-46]){
    for(const side of [-1,1])wall(x+side*4.25,z,5.5,.26);
    wall(x,z,3,.26,.70,2.95,ivory);
  }
  structures.push(solid(x,-42.2,14,7.87,.21,3.65,0x886d73,"roof"));
}
for(let i=0;i<=6;i++){
  const x=-42+i*14;
  for(const z of [-39.60,-44.80])wall(x,z,.26,2.40);
  wall(x,-42.20,.26,2.80,.68,2.97,ivory);
}
// The library deck has two openings into the existing upstairs room.
structures.push(solid(-16,-41,16,10,.24,3.76,0xba9878,"deck"));
structures.push(solid(-16,-41,16.45,10.35,.23,7.76,0x795e70,"roof"));
wall(-16,-46,16,.28,3.76,4);
for(const x of [-24,-8])wall(x,-41,.28,10,3.76,4);

export function fixturePoint(f,u,v){
  return {x:f.x+u*f.cos+v*f.sin,z:f.z-u*f.sin+v*f.cos};
}
function fixture(kind,x,z,turn=0,base=0,theme="campus"){
  const cos=[1,0,-1,0][turn],sin=[0,1,0,-1][turn];
  const f={kind,x,z,turn,base,cos,sin,theme,parts:[]};
  fixtures.push(f);
  function box(u,v,w,d,h,b,color,type){
    const p=fixturePoint(f,u,v);
    const item=solid(p.x,p.z,sin?d:w,sin?w:d,h,base+b,color,type);
    f.parts.push(item);return item;
  }
  let back;
  switch(kind){
    case "desk": case "table":
      box(0,0,3.35,2.10,.16,1.58,wood);
      box(0,.97,3.29,.16,1.59,0,kind==="desk"?teal:navy);
      for(const side of [-1,1])box(side*1.50,-.90,.15,.17,1.58,0,navy);
      back=0;break;
    case "shelf":
      box(0,0,3.2,.87,2.30,0,wood);back=-1.04;break;
    case "cupboard":
      box(0,0,2.60,1.04,2.13,0,teal);back=-1.12;break;
    case "crates":
      box(-.67,0,1.34,1.25,1.04,0,wood);
      box(.68,0,1.34,1.25,1.04,0,0xbf8961);
      box(.02,0,1.77,1.17,.84,1.04,0xc29162);back=-1.22;break;
    case "hedge":
      box(0,0,3.45,1.17,.37,0,0xc49f7a);
      box(0,0,3.33,1.10,1.46,.37,0x538255);back=-1.19;break;
    case "shed":
      box(0,1.14,3.15,.19,2.58,0,teal);
      for(const side of [-1,1])box(side*1.44,-.99,.17,.24,2.58,0,wood);
      box(0,0,3.38,2.70,.20,2.58,0x91626f);back=.12;break;
    case "locker":{
      const b=box(0,0,1.4,1.1,2.1,0,0x497f97,"locker");
      newLockers.push(b);back=1.06;break;
    }
    default:throw Error("Unknown campus fixture "+kind);
  }
  f.hide=fixturePoint(f,0,back);
  return f;
}

for(let i=0;i<6;i++){
  const x=-35+i*14,t=wingRooms[i];
  fixture(["desk","table","table","table","desk","crates"][i],x-3.75,-41.4,0,0,t);
  fixture(["cupboard","cupboard","cupboard","shelf","shelf","cupboard"][i],x+(i===4?4.4:3.85),-41.15,0,0,t);
  fixture(["shelf","crates","crates","cupboard","desk","crates"][i],x,-43.4,i===4?2:0,0,t);
}
for(const x of [-21.2,-16,-10.8])fixture("shelf",x,-41.7,1,4,"Library stacks");
fixture("desk",-18.6,-37.8,2,4,"Library stacks");
// Additional concealment in the original rooms and outdoor quadrants.
fixture("cupboard",-10,-30,1,0,"Classroom");
fixture("crates",20.3,-29,1,0,"Gym equipment");
fixture("table",12.5,-27,0,0,"Gym equipment");
fixture("cupboard",20.5,-25.2,2,4,"Storage");
fixture("shelf",-.2,-33.5,0,4,"Upper classroom");
fixture("desk",-3.5,-25,2,0,"Cafeteria");
for(const [kind,x,z,r] of [
  ["shed",-40,9,1],["hedge",-35,1,1],["crates",-39,-8,1],["hedge",-31,14,0],
  ["shed",-43,26,1],["table",-37,35,1],["hedge",-26,41,0],["crates",-18,41,0],
  ["shed",-8,43,0],["hedge",0,39,2],["table",8,43,0],["hedge",17,40,2],
  ["shed",28,42,0],["crates",38,36,3],["hedge",42,26,3],["table",40,17,3],
  ["crates",43,6,3],["hedge",43,-5,3],["shed",37,-21,3],["hedge",-39,-24,1]
])fixture(kind,x,z,r,0,z>23?"South garden":x<0?"Playground garden":"East grounds");
for(const x of [-32,32])fixture("locker",x,-35,0,0,"North arcade");

export function extensionZone(x,y,z){
  if(y>=3.7 && x>=-24 && x<=-8 && z< -36 && z>=-46.2)return "Library stacks";
  if(z<=-38.3 && z>=-46.2 && Math.abs(x)<=42.2)return wingRooms[Math.min(5,Math.max(0,Math.floor((x+42)/14)))];
  if(z<=-36 && Math.abs(x)<43)return "North arcade";
  if(z>37)return "South garden";
  if(x< -36)return "Playground garden";
  if(x>36)return "East grounds";
  return null;
}

export function playerSpawn(role,index){
  const row=Math.floor(index/6);
  return {x:((index%6)-2.5)*1.5,z:role==="seeker"?-11+row*1.35:8+row*2};
}
