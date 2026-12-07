import {campusLimit} from "../shared/expansion.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
const url=name=>import.meta.env.BASE_URL+"assets/textures/"+name+".jpg";
const loader=new T.TextureLoader();
const textures=new Map();
function painted(name,repeat=false){
  if(textures.has(name))return textures.get(name);
  const tex=loader.load(url(name));tex.colorSpace=T.SRGBColorSpace;
  if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.anisotropy=4;textures.set(name,tex);return tex;
}
export function daylight(scene,renderer,sun){
  const sky=painted("sky");sky.mapping=T.EquirectangularReflectionMapping;scene.background=sky;
  scene.fog=new T.FogExp2(0xc9e1da,.008);
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  sun.position.set(-25,43,24);sun.target.position.set(0,0,-6);scene.add(sun.target);
  sun.intensity=2.55;sun.color.set(0xffdfb4);sun.castShadow=true;
  sun.shadow.camera.left=sun.shadow.camera.bottom=-38;sun.shadow.camera.right=sun.shadow.camera.top=38;
  sun.shadow.camera.near=1;sun.shadow.camera.far=105;sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.035;sun.shadow.bias=-.00035;
}
export function groundFinishes(group){
  const tiles=new Map(), floors=[];
  function surface(name,x,y,z,w,d,period){
    const key=name+period;
    if(!tiles.has(key))tiles.set(key,new T.MeshStandardMaterial({map:painted(name,true),roughness:.93}));
    const geo=new T.PlaneGeometry(w,d);geo.rotateX(-Math.PI/2);
    const uv=geo.attributes.uv,pos=geo.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+x)/period,(pos.getZ(i)+z)/period);
    const mesh=new T.Mesh(geo,tiles.get(key));mesh.position.set(x,y,z);mesh.receiveShadow=true;group.add(mesh);
    const uv2 = new Float32Array(pos.count*2);
    for(let i=0;i<pos.count;i++){
      uv2[2*i]=.5+(x+pos.getX(i))/(campusLimit*2+4);
      uv2[2*i+1]=.5-(z+pos.getZ(i))/(campusLimit*2+4);
    }
    geo.setAttribute("uv1",new T.BufferAttribute(uv2,2));
    const light=painted("campus-light-"+(y>3?4:0));light.channel=1;
    const baked=new T.MeshBasicMaterial({map:mesh.material.map,lightMap:light,lightMapIntensity:1.35});
    floors.push({mesh,lit:mesh.material,baked});
  }
  surface("grass",0,-.048,0,campusLimit*2+2,campusLimit*2+2,4);
  surface("terrazzo",0,.025,-42.15,84,7.7,3.4);
  surface("pavers",0,.025,-37.2,86,2.3,5.3);
  surface("parquet",-16,4.011,-41,15.8,9.86,3.6);
  surface("pavers",0,.052,0,35,35,5.3);
  surface("terrazzo",0,.058,-25,47.7,21.7,3.4);
  surface("parquet",-16,.064,-29,15.5,13.6,3.2);
  surface("parquet",16,.061,-29,15.6,13.6,4);
  surface("parquet",0,4.011,-29.1,47.6,13.6,3.6);
  surface("terrazzo",0,4.01,-18,47.6,7.7,3.4);
  const brick=new T.MeshStandardMaterial({map:painted("brick",true),roughness:.94});
  // World-scaled masonry has the same course height on every wall module.
  brick.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`#include <uv_vertex>
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      vMapUv=abs(normal.x)>.5?p.zy/4.:abs(normal.y)>.5?p.xz/4.:p.xy/4.;`);
  };
  return {brick, quality(baked){
    for(const floor of floors)floor.mesh.material=baked?floor.baked:floor.lit;
  }};
}
export function schoolPrints(group){
  const planes=[];
  function print(i,x,y,z,w,h,back=false){
    const g=new T.PlaneGeometry(w,h);
    const uv=g.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setXY(j,(i%3+(4+248*uv.getX(j))/256)/3,(1-Math.floor(i/3)+(4+248*uv.getY(j))/256)/2);
    if(back)g.rotateY(Math.PI);g.translate(x,y,z);planes.push(g);
  }
  for(const [x,z,w,k] of [[-8,0,6,0],[8,0,6,3],[0,12,5,3]])
    for(let i=0;i<3;i++)for(const side of [-1,1])
      print((k+i+(side<0?1:0))%6,x+(i-1)*w*.29,1.52+.085*Math.sin(i+1),z+side*.37,w*.24,1.84,side<0);
  for(const [i,x,y] of [[4,-17,6.14],[3,-15.6,6.14],[0,-3.2,2.06],[1,4.2,6.12],[2,21,2.05]])
    print(i,x,y,-35.81,1.2,1.62);
  group.add(new T.Mesh(mergeGeometries(planes),new T.MeshBasicMaterial({map:painted("print-atlas")})));
}

export function roomIllustrations(group){
  const planes=[];
  function tile(index,x,y,z,width,height,rotation=0){
    const g=new T.PlaneGeometry(width,height), uv=g.attributes.uv;
    for(let j=0;j<uv.count;j++){
      uv.setXY(j,(index%2+.003+.994*uv.getX(j))/2,(1-Math.floor(index/2)+.003+.994*uv.getY(j))/2);
    }
    g.rotateY(rotation);g.translate(x,y,z);planes.push(g);
  }
  for(const floor of [0,4])for(const z of [-26.2,-32.1])tile(0,-23.80,floor+2.12,z,4.5,2.39,Math.PI/2);
  tile(1,-19.9,1.95,-35.79,4.7,2.45);
  tile(3,-19.9,5.95,-35.79,3.50,2.22);
  tile(2,12.93,.62,16.11,2.12,.70,Math.PI);
  group.add(new T.Mesh(mergeGeometries(planes),new T.MeshBasicMaterial({map:painted("academy-art")})));
}
