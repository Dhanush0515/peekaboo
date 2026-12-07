import { duration } from "../shared/animation.js";

// Cues are recorded at accepted transitions, then delivered only inside visible poses.
export {cue} from "../shared/animation.js";
export function poseFields(player, now) {
  const fields = {};
  if(player.engagement){const e=player.engagement;fields.engage=[e.kind,e.index,e.start+e.approach,e.anchor,e.side];}
  if (player.traversal) fields.traverse=[player.traversal.clip,player.traversal.time];
  if (player.role === "seeker" && player.lookPitch)
    fields.aim = Math.round(player.lookPitch * 64) / 64;
  if(player.slide)fields.slide=player.slide.time;
  if(player.jumpPrep)fields.prep=true;
  if (player.airborne) fields.air = player.vy > 2 ? 1 : 2;
  if (player.status === "jailed") fields.jailed = true;
  if (player.locker != null) fields.stowed = true;
  if (now < player.frozenUntil) fields.frozen = true;
  else if (player.frozenUntil > 0 && now < player.frozenUntil + duration.Thaw * 1000)
    fields.thaw = now - player.frozenUntil;
  if (player.blocking && player.input && now - player.input.time < 350)
    fields.block = true;
  if (player.cue && now - player.cue[1] < duration[player.cue[0]] * 1000)
    {fields.cue=player.cue;
     if(player.cue[0]==="Pickup")fields.reach=player.pickupAnchor;}
  return fields;
}
