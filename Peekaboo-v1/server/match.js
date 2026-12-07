import { cue } from "./animation.js";
import { Box3, Ray, Vector3 } from "three";
import { randomInt } from "node:crypto";
import { zone } from "../shared/academy.js";
import { furniture } from "../shared/court.js";

import { award, settleScores } from "./scores.js";
const cover = furniture.map(
  (b) =>
    new Box3(
      new Vector3(b.x - b.w / 2, 0, b.z - b.d / 2),
      new Vector3(b.x + b.w / 2, b.h, b.z + b.d / 2),
    ),
);
const eye = (p) => new Vector3(p.x, p.y + 1.65 * (p.crouch ? 0.7 : 1), p.z);
function nearestCover(ray, range, boxes) {
  const contact = new Vector3();
  for (const box of boxes ?? cover)
    if (ray.intersectBox(box, contact))
      range = Math.min(range, contact.distanceTo(ray.origin));
  return range;
}
export function visible(room, p, q, now = Date.now()) {
  if (p === q) return true;
  if (q.locker != null && p.role !== q.role) return false;
  if (q.status === "spectator") return false;
  if (room.phase === "lobby" || p.status === "spectator") return true;
  if (p.status === "jailed") return q.status === "jailed";
  if (p.role === "seeker" && now < q.shieldUntil) return false;
  if (q.role === p.role) return true;
  if (room.phase !== "seeking" || q.status !== "active") return false;
  const from = eye(p),
    delta = eye(q).sub(from),
    distance = delta.length();
  return (
    nearestCover(new Ray(from, delta.normalize()), Infinity, room.cover) >=
    distance - 0.01
  );
}
function traceAim(room, p, aim, now, targetRole, maxRange) {
  const { yaw, pitch } = aim,
    from = eye(p);
  const ray = new Ray(
    from,
    new Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    ),
  );
  let range = nearestCover(ray, maxRange, room.cover),
    target = null;
  for (const q of room.players.values()) {
    if (
      q.role !== targetRole ||
      q.status !== "active" ||
      !visible(room, p, q, now)
    )
      continue;
    const box = new Box3(
      new Vector3(q.x - 0.35, q.y, q.z - 0.35),
      new Vector3(q.x + 0.35, q.y + 1.9 * (q.crouch ? 0.7 : 1), q.z + 0.35),
    );
    const contact = ray.intersectBox(box, new Vector3());
    if (contact && contact.distanceTo(from) < range) {
      range = contact.distanceTo(from);
      target = q;
    }
  }
  const end = ray.at(range, new Vector3()).toArray();
  return { target, end };
}
export function freeze(room, p, aim, now) {
  if (
    room.phase !== "seeking" ||
    now >= room.deadline ||
    p.role !== "hider" ||
    p.status !== "active" ||
    p.locker != null ||
    p.freezeUsed ||
    !Number.isFinite(aim?.yaw) ||
    !Number.isFinite(aim?.pitch) ||
    Math.abs(aim.pitch) > 1.1
  )
    return false;
  const { target } = traceAim(room, p, aim, now, "seeker", 8);
  if (!target || !target.socket || now < target.frozenUntil) return false;
  p.freezeUsed = true;
  target.frozenUntil = now + 3000;
  target.input = null;
  target.jump = false;
  award(room, p, "freeze", 1);
  return true;
}
export function press(room, p, aim, now) {
  if (p.held) return null;
  p.held = true;
  if (
    room.phase !== "seeking" ||
    now >= room.deadline ||
    p.role !== "seeker" ||
    p.status !== "active" ||
    now < p.nextShot ||
    now < p.frozenUntil ||
    !Number.isFinite(aim?.yaw) ||
    !Number.isFinite(aim?.pitch) ||
    Math.abs(aim.pitch) > 1.1
  )
    return null;
  p.nextShot = now + 800;
  cue(p, "Fire", now);
  const { target, end } = traceAim(room, p, aim, now, "hider", 32);
  if (target) {
    target.hp = Math.max(0, target.hp - 40);
    cue(target, target.hp ? "Hit" : "Captured", now);
    if (!target.hp) {
      target.jailedAt = room.captures + 1;
      target.shieldUntil = 0;
      target.blocking = false;
      target.status = target.rescued ? "spectator" : "jailed";
      Object.assign(target, {
        slide:null,groundSpeed:0,jumpPrep:0,engagement:null,traversal:null,locker:null,velocityX:0,velocityZ:0,
        x: 13,
        y: 0,
        z: 14,
        input: null,
        jump: false,
        vy: 0,
        airborne: false,
      });
      p.captures++;
      room.captures++;
      award(room, p, "capture", room.captures);
      room.scores.captured.add(target.id);
      room.hint = null;
      room.nextHint = now + 45000;
    }
  }
  return { end, hit: !!target, captured: target?.hp === 0 };
}
export function advance(room, now) {
  if (!["hiding", "seeking"].includes(room.phase)) return false;
  const players = [...room.players.values()];
  const active = players.filter(
    (p) => p.role === "hider" && p.status === "active",
  );
  const noSeekers = !players.some((p) => p.role === "seeker");
  if (
    noSeekers ||
    !active.length ||
    (room.phase === "seeking" && now >= room.deadline)
  ) {
    const margin = 2 * active.length - room.original;
    const winner = noSeekers
      ? "Hiders"
      : margin > 0
        ? "Hiders"
        : margin < 0
          ? "Seekers"
          : "Draw";
    room.result = {
      winner,
      scores: settleScores(room, active, winner),
      survivors: active.length,
      original: room.original,
      captures: room.captures,
    };
    room.phase = "results";
    room.hint = null;
    return true;
  }
  if (room.phase === "hiding" && now >= room.deadline) {
    room.phase = "seeking";
    room.deadline = now + room.settings.seek * 1000;
    room.nextHint = now + 45000;
    return true;
  }
  if (room.phase === "seeking" && now >= room.nextHint) {
    const eligible = active.filter((p) => !(now < p.shieldUntil));
    if (!eligible.length) {
      room.hint = null;
      room.nextHint = now + 1000;
      return false;
    }
    const q = eligible[randomInt(eligible.length)];
    room.hint = {
      subject: q.id,
      zone:
        room.map === "academy"
          ? zone(q.x, q.y, q.z)
          : (q.z < 0 ? "North" : "South") +
            (q.x < 0 ? "west" : "east") +
            " courtyard",
      until: now + 5000,
    };
    room.nextHint = now + 45000;
  }
  return false;
}
