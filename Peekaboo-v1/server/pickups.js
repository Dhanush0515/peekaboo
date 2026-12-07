import {cue} from "../shared/animation.js";
import { healthSpawns, academySpawns } from "../shared/pickups.js";
export function collectHealth(room, now) {
  if (room.phase !== "seeking" || now >= room.deadline) return;
  for (const [i, spot] of (room.map === "academy"
    ? academySpawns
    : healthSpawns
  ).entries()) {
    if (now < room.pickupReady[i]) continue;
    for (const p of room.players.values()) {
      if (
        !p.socket ||
        p.role !== "hider" ||
        p.status !== "active" ||
        p.hp >= 100 ||
        p.locker != null ||
        Math.abs(p.y - (spot.y ?? 0)) > 0.8
      )
        continue;
      if (Math.hypot(p.x - spot.x, p.z - spot.z) > 0.85) continue;
      cue(p,"Pickup",now);p.pickupAnchor=[spot.x,(spot.y??0)+.4,spot.z];
      p.hp = Math.min(100, p.hp + 25);
      room.pickupReady[i] = now + 60000;
      break;
    }
  }
}
