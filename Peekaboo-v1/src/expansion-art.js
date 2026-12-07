import * as T from "three";
import {structures,fixturePoint} from "../shared/expansion.js";

// Opaque, spatially batched props. The main silhouette is built from the collision footprints.
export function dressExpansion(group,fixtures){
  const box=new T.BoxGeometry(),bud=new T.IcosahedronGeometry(.5,0);
  const finish=new T.MeshLambertMaterial(), cells=new Map();
  const stamp=new T.Object3D(), tint=new T.Color();
  const teal=0x477e75,ink=0x384c5c,brass=0xf4c074,cream=0xffeccb,oak=0xc68c61;
  function part(x,y,z,w,h,d,color,shape=box,rotation=0){
    const key=Math.floor((x+49)/24)+"/"+Math.floor((z+49)/24)+"/"+shape.type;
    if(!cells.has(key))cells.set(key,{shape,items:[]});
    cells.get(key).items.push([x,y,z,w,h,d,color,rotation]);
  }
  const body=b=>part(b.x,b.base+b.h/2,b.z,b.w,b.h,b.d,b.color);
  for(const b of structures){
    body(b);
    if(b.type==="roof"){
      part(b.x,b.base+b.h,b.z,b.w+.16,.11,b.d+.16,0xc77963);
      continue;
    }
    if(b.base===0 && b.h>3)part(b.x,.32,b.z,b.w+.045,.58,b.d+.045,0xb88777);
  }
  for(let i=0;i<6;i++){
    const x=-35+14*i;
    for(const side of [-1,1]){
      const u=x+side*4.1;
      part(u,2.11,-45.80,3.85,1.39,.10,oak);
      part(u,2.11,-45.72,3.58,1.18,.05,[0x396354,0x40596d,0x86a79b,0xba91a0,0x42645d,0x72838f][i]);
      if(i===1 || i===3){
        for(let j=0;j<5;j++)part(u-1.1+j*.53,2.14+.17*Math.cos(j),-45.67,.30,.32,.05,[brass,0xbd888d,0x8cb6bb][j%3],bud);
      }else{
        for(let j=0;j<3;j++)part(u-.4,2.42-.28*j,-45.67,1.71-j*.31,.035,.027,cream);
      }
      part(u,3.57,-42.25,1.54,.10,.66,cream);
    }
    part(x,3.48,-38.18,13.92,.16,.32,[teal,ink,oak,0xa16e79,teal,ink][i]);
  }
  for(const f of fixtures){
    const place=(u,y,v,w,h,d,col,shape=box,rot=0)=>{
      const p=fixturePoint(f,u,v);
      part(p.x,f.base+y,p.z,w,h,d,col,shape,f.turn*Math.PI/2+rot);
    };
    if(f.kind==="locker"){
      place(0,1.05,-.50,1.4,2.1,.10,0x365974);
      for(const u of [-.68,.68])place(u,1.05,0,.055,2.1,1.1,0x497f97);
      for(const y of [.04,2.06])place(0,y,0,1.4,.08,1.1,0x497f97);
      continue;
    }
    f.parts.forEach(body);
    if(f.kind==="shelf"){
      place(0,1.17,.44,3.01,2.11,.024,0x4a4545);
      for(let row=0;row<3;row++){
        const y=.18+row*.65;
        place(0,y,.45,3.23,.09,.12,oak);
        for(let col=0;col<9;col++){
          const h=.33+.08*((col+row)%3);
          place(-1.28+col*.31,y+.05+h/2,.47,.23,h,.08,[0x708d91,0xdba261,0xa07587,0x788a64][(col+row)%4]);
        }
      }
    }else if(f.kind==="cupboard"){
      for(const side of [-1,1]){
        place(side*.62,1.12,.535,1.17,1.9,.05,0x699b99);
        place(side*.15,1.03,.59,.065,.20,.06,brass);
        for(let i=0;i<3;i++)place(side*.63,1.66+i*.075,.566,.58,.024,.028,ink);
      }
    }else if(f.kind==="crates"){
      for(const u of [-1.13,-.24,.24,1.13])place(u,.52,.636,.11,1.03,.045,ink);
      for(const u of [-.63,.63])place(u,1.46,.596,.12,.82,.044,0x777b75);
      place(0,1.46,.62,.58,.24,.042,cream);
    }else if(f.kind==="hedge"){
      for(let i=0;i<8;i++)place(-1.43+i*.4,1.69+Math.sin(i*2)*.07,.08*Math.cos(i),.65,.50,.95,[0x799c5d,0x8caa68,0x628c5c][i%3],bud,i);
      place(0,.35,0,3.51,.09,1.23,cream);
    }else if(f.kind==="shed"){
      for(let i=0;i<9;i++)place(-1.39+i*.35,1.27,1.25,.035,2.43,.044,0x78a390);
      for(const u of [-1.46,1.46])place(u,1.29,1.26,.12,2.58,.065,cream);
      place(0,2.72,0,3.52,.13,2.82,0xb78279);
      place(0,1.75,1.29,1.2,.64,.06,ink);place(0,1.75,1.33,1.01,.45,.04,0x9dccd1);
    }else{
      place(0,1.61,1.06,3.38,.09,.11,cream);
      if(f.theme==="Science lab" || f.theme==="Cafeteria kitchen"){
        for(const u of [-.78,.08,.86]){
          place(u,1.87,-.28,.28,.32,.29,0x91b8ac,bud);
          place(u,2.03,-.28,.12,.10,.12,ink);
        }
      }else{
        for(let i=0;i<3;i++)place(-.75,1.77+i*.062,-.35,.69,.06,.46,[0xbd7882,cream,0x859eaa][i],box,i*.07);
        place(.92,1.83,-.30,.26,.18,.24,brass);
      }
    }
  }
  for(const {shape,items} of cells.values()){
    const mesh=new T.InstancedMesh(shape,finish,items.length);
    items.forEach(([x,y,z,w,h,d,c,r],i)=>{
      stamp.position.set(x,y,z);stamp.rotation.y=r;stamp.scale.set(w,h,d);stamp.updateMatrix();
      mesh.setMatrixAt(i,stamp.matrix);mesh.setColorAt(i,tint.setHex(c));
    });
    mesh.computeBoundingSphere();
    // The two baked campus lightmaps account for these static structures on Low and Medium.
    mesh.receiveShadow=true;group.add(mesh);
  }
}
