import {doors,lockers} from "./academy.js";
export const doorSpeed=1/.72;
export function leafPose(frame,side,amount,locker=false){
  const width=frame.w/2;
  const angle=-side*amount*(locker?-1:1)*Math.PI*.485;
  const hingeX=frame.x+side*width;
  const hingeZ=frame.z+(locker?frame.d/2+.025:0);
  return {angle,hingeX,hingeZ,width};
}
export function leafPoint(leaf,side,fraction){
  const length=-side*leaf.width*fraction;
  return {x:leaf.hingeX+length*Math.cos(leaf.angle),z:leaf.hingeZ-length*Math.sin(leaf.angle)};
}
// Narrow conservative segments keep the collision outline and sightline cover on the turning panel.
export function doorParts(index,amount){
  const frame=doors[index],parts=[];
  const count=Math.abs(amount)>0&&Math.abs(amount)<1?8:Math.abs(amount)===1?4:1;
  for(const side of [-1,1]){
    const leaf=leafPose(frame,side,amount);
    const c=Math.abs(Math.cos(leaf.angle)),s=Math.abs(Math.sin(leaf.angle));
    for(let i=0;i<count;i++){
      const point=leafPoint(leaf,side,(i+.5)/count);
      parts.push({...point,w:leaf.width/count*c+frame.d*s,d:leaf.width/count*s+frame.d*c,h:frame.h,base:0,type:"door",index});
    }
  }
  return parts;
}
export function handleAt(kind,index,side,amount,face=1){
  const locker=kind!=="door",frame=(locker?lockers:doors)[index],leaf=leafPose(frame,side,amount,locker);
  const p=leafPoint(leaf,side,.86);
  const depth=locker?.08:.18*face;
  return [p.x+Math.sin(leaf.angle)*depth,(frame.base??0)+1.05,p.z+Math.cos(leaf.angle)*depth];
}
