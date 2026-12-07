import * as T from "three";
// Work on the three hand-chain bones only during nearby, visible contacts.
export function secondaryMotion(root){
  const bone=name=>root.getObjectByName(name);
  const eyes=[bone("eyeL"),bone("eyeR")].filter(Boolean),pack=bone("pack"),neck=bone("neck");
  const arm=bone("armR"),elbow=bone("forearmR"),hand=bone("handR");
  const target=new T.Vector3(),from=new T.Vector3(),to=new T.Vector3(),origin=new T.Vector3();
  const inv=new T.Quaternion(),delta=new T.Quaternion(),offset=new T.Quaternion();
  const rest=new Map([arm,elbow,neck,pack].filter(Boolean).map(n=>[n,new T.Quaternion()]));
  const legs=["L","R"].map(s=>[bone("shin"+s),bone("thigh"+s),bone("foot"+s)]);
  for(const [shin,thigh] of legs){rest.set(shin,new T.Quaternion());rest.set(thigh,new T.Quaternion());}
  let applied=false;
  function pointChain(chain,end,weight){
    for(let pass=0;pass<2;pass++)for(const joint of chain){
      joint.getWorldPosition(origin);joint.getWorldQuaternion(inv).invert();
      end.getWorldPosition(from).sub(origin).normalize().applyQuaternion(inv);
      to.copy(target).sub(origin).normalize().applyQuaternion(inv);
      delta.setFromUnitVectors(from,to);offset.identity().slerp(delta,weight*.82);
      joint.quaternion.multiply(offset);
    }
  }
  function restore(){
    if(!applied)return;
    for(const [n,q] of rest)n.quaternion.copy(q);
    applied=false;
  }
  return {restore,apply(p,state,speed,time,near){
    for(const eye of eyes)eye.scale.y=near?1-.94*Math.max(0,1-Math.abs((time%3460)-150)/86):1;
    if(!near)return;
    for(const [n,q] of rest)q.copy(n.quaternion);
    applied=true;
    if(pack)pack.rotation.x+=Math.sin(time*.012)*Math.min(speed,7)*.012;
    if(neck){neck.rotation.y+=T.MathUtils.clamp(p.lookOffset??0,-.65,.65);neck.rotation.x-=T.MathUtils.clamp(p.aim??0,-.6,.6)*.25;}
    if(Math.abs(Math.abs(root.position.x)-21)<1.42 && root.position.z< -6 && root.position.z> -14 && !p.air){
      for(const [shin,thigh,foot] of legs){
        foot.getWorldPosition(target);
        const tread=.2*T.MathUtils.clamp(Math.floor((-6-target.z)/.4)+1,0,20);
        const lift=tread+.118-target.y;
        if(lift>.015 && lift<.24){target.y+=lift;pointChain([shin,thigh],foot,.7);}
      }
    }
    const e=p.engage,anchor=e?.[3]??p.reach;
    if(!anchor||(!e && state!=="Pickup"))return;
    const phase=e?(time-e[2])/(e[0]==="door"?920:1060):0.36;
    if(phase<=.01 || phase>=.64)return;
    const weight=Math.min(1,phase/.13,(.64-phase)/.19);
    target.fromArray(anchor);
    // Clamp to actual limb reach by rotating joints only; keep the planted body rigid.
    pointChain([elbow,arm],hand,weight);
  }};
}
