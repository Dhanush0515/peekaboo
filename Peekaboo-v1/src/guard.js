import * as T from "three";
import { cueFrame } from "./motion.js";
import { duration } from "../shared/animation.js";
import { jail } from "../shared/jail.js";
import { character } from "./cast.js";

export function guardDisplay(scene) {
  const ring = new T.Mesh(
    new T.RingGeometry(jail.radius - .08, jail.radius, 64),
    new T.MeshBasicMaterial({ color: 0xe2b350, side: T.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(jail.x, .068, jail.z);
  ring.visible = false;
  scene.add(ring);
  let avatar, guard, lastHP, flashUntil = 0, stageEnd = 0;
  const destination = new T.Vector3();
  return {
    snapshot(info, now) {
      ring.visible = !!info;
      guard = info?.guard;
      if (!guard || (guard.state === "respawning" && !cueFrame(guard.cue, now))) {
        if (avatar) avatar.visible = false;
        lastHP = undefined;
        return;
      }
      if (!avatar) {
        avatar = character("warden");
        avatar.scale.set(1.12, 1.23, 1.1);
        // Only this NPC flashes. Player clones share immutable materials.
        avatar.traverse(node => {
          if (node.isSkinnedMesh) {
            node.material = node.material.clone();
            avatar.userData.coat = node.material;
          }
        });
        scene.add(avatar);
      }
      stageEnd = now + guard.remaining;
      destination.set(guard.x, 0, guard.z);
      if (lastHP === undefined) avatar.position.copy(destination);
      if (guard.hp < lastHP) flashUntil = now + 140;
      lastHP = guard.hp;
      avatar.visible = true;
    },
    frame(dt, now, viewer) {
      if (!avatar?.visible) return;
      const dx = destination.x - avatar.position.x, dz = destination.z - avatar.position.z;
      const blend = 1 - Math.exp(-18 * dt);
      if (Math.hypot(dx, dz) > .012) avatar.rotation.y = Math.atan2(dx, dz);
      avatar.position.lerp(destination, blend);
      const remaining = Math.max(0, (stageEnd - now) / 1000);
      let state = cueFrame(guard.cue, now);
      if (guard.state === "respawning" && !state) {
        avatar.visible = false;
        return;
      }
      if (guard.state === "windup") {
        state = { name:"Windup", age:duration.Windup - remaining };
        if (Number.isFinite(guard.facing)) avatar.rotation.y = guard.facing;
      } else if (guard.state === "recover" && state?.name !== "Hit") {
        const elapsed = Math.max(0, duration.Strike + duration.Recover - remaining);
        state = elapsed < duration.Strike ? {name:guard.kick?"GuardKick":"Strike", age:elapsed}
          : {name:"Recover", age:elapsed - duration.Strike};
      }
      avatar.userData.pose(dt, Math.hypot(dx, dz) * blend / Math.max(.001,dt), {near:viewer.distanceToSquared(avatar.position)<144}, now, state);

      avatar.userData.coat.emissive.setHex(now < flashUntil ? 0x954924 : 0);
    }
  };
}
