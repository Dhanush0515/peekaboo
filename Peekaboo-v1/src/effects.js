import * as T from "three";

// Only the shooter's accepted pulse creates an impact. No global target messages.
export function tagImpact(scene) {
  const geometry = new T.BufferGeometry();
  const points = new Float32Array(24);
  geometry.setAttribute("position", new T.BufferAttribute(points,3));
  const material = new T.PointsMaterial({color:0xffdfad,size:.07,transparent:true,depthWrite:false});
  const burst=new T.Points(geometry,material);
  burst.frustumCulled=false;
  burst.visible=false;
  scene.add(burst);
  let start=0;
  return {
    show(position,now){
      burst.position.fromArray(position);
      start=now;burst.visible=true;
    },
    frame(now){
      if(!burst.visible)return;
      const t=(now-start)/270;
      if(t>=1){burst.visible=false;return}
      for(let i=0;i<8;i++){
        const a=i*2.4, r=(.06+.26*t);
        points[i*3]=Math.cos(a)*r;
        points[i*3+1]=(.35+(i%3)*.3)*t-t*t*.45;
        points[i*3+2]=Math.sin(a)*r;
      }
      material.opacity=1-t;geometry.attributes.position.needsUpdate=true;
    },
    clear(){burst.visible=false}
  };
}
