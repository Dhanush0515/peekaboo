import { duration } from "../shared/animation.js";

export function cueFrame(cue, time) {
  if (!cue) return null;
  const [name, start, serial] = cue;
  const age = Math.max(0, (time - start) / 1000);
  return age < duration[name] ? { name, age, serial } : null;
}

// Contacts are edges. Walking on a supported upper floor is the same as walking downstairs.
export function motionState() {
  let air = false, landedAt = -Infinity;
  return (pose, speed, time) => {
    if (air && !pose.air) landedAt = time;
    air = !!pose.air;
    const event = cueFrame(pose.cue, time);
    if (pose.frozen) return {name:"Frozen"};
    if (pose.thaw !== undefined) return {name:"Thaw", age:pose.thaw / 1000};
    if (pose.jailed) return event?.name === "Captured" ? event : {name:"Jailed"};
    if(pose.engage && time>=pose.engage[2]){
      const [kind,,start]=pose.engage;
      const name=kind==="enter"?"LockerEnter":kind==="exit"?"LockerExit":"Interact";
      return {name,age:Math.min(duration[name]-.001,Math.max(0,(time-start)/(kind==="door"?920:1060))*duration[name]),serial:start};
    }
    if (pose.traverse) return {name:pose.traverse[0],age:pose.traverse[1]};
    if (event) return event;
    if (pose.stowed) return {name:"Crouch"};
    if(pose.slide!==undefined)return {name:"Slide",age:pose.slide};
    if (pose.block) return {name:"Block"};
    if(pose.prep)return {name:"Takeoff",age:0};
    if (pose.air === 1) return {name:"Takeoff"};
    if (pose.air) return {name:"Airborne"};
    const age = (time - landedAt) / 1000;
    if (age < duration.Land) return {name:"Land",age};
    if (pose.crouch) return {name: speed > .18 ? "Sneak" : "Crouch"};
    return {name: speed > 5.4 ? "Run" : speed > .18 ? "Walk" : "Idle"};
  };
}
