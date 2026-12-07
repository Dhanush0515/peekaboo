import { cue } from "./animation.js";
import { jail } from "../shared/jail.js";
import { walkable } from "../shared/court.js";

import { award } from "./scores.js";
const tuning = {
  shield: 10000,
  cooldown: 60000,
  respawn: 10000,
  guardHP: 250,
  extraHP: 100,
  windup: 850,
  recover: 1450,
  damage: 25,
  reach: 2.15,
  strikeReach: 2.45,
  punch: { damage: 10, delay: 600, recovery: 180 },
  kick: { damage: 20, delay: 1200, recovery: 300 },
  dodgeDelay: 2200,
  dodgeWindow: 450,
  campLimit: 4000,
  exitGrace: 1800,
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const active = (p) => p.role === "hider" && p.status === "active" && !!p.socket;
export function newGuard() {
  return {
    x: jail.postX,
    z: jail.postZ,
    state: "idle",
    hp: 0,
    maxHP: 0,
    until: 0,
    alert: false,
    exitUntil: 0,
    started: 0,
    target: null,
    members: new Set(),
    hits: new Set(),
  };
}
export function rescuePlayer() {
  return {
    shieldUntil: 0,
    shieldReady: 0,
    alertAt: 0,
    lockedUntil: 0,
    strikeReady: 0,
    blockReady: 0,
    dodgeReady: 0,
    dodging: 0,
    blocking: false,
    campTime: 0,
    investigating: false,
    rescues: 0,
    assists: 0,
    jailedAt: 0,
  };
}
function prisoners(room) {
  return [...room.players.values()]
    .filter((p) => p.socket && p.status === "jailed" && !p.rescued)
    .sort((a, b) => a.jailedAt - b.jailedAt);
}
function place(p, x, z) {
  Object.assign(p, {
    slide:null,groundSpeed:0,jumpPrep:0,engagement:null,traversal:null,locker:null,velocityX:0,velocityZ:0,
    x,
    z,
    y: 0,
    vy: 0,
    airborne: false,
    jump: false,
    input: null,
    blocking: false,
    dodging: 0,
  });
}
function stopEncounter(g, now) {
  if (g.alert) g.exitUntil = now + tuning.exitGrace;
  g.alert = false;
  g.members.clear();
  g.hits.clear();
  g.target = null;
  g.started = 0;
}
function regulate(p, g, now) {
  if (p.role !== "seeker" || p.status !== "active") return;
  const d = distance(p, jail);
  if (g.alert) {
    p.investigating = d <= jail.radius;
    p.campTime = 0;
    return;
  }
  if (p.investigating && d < jail.radius && now < g.exitUntil) return;
  p.investigating = false;
  // Standing just outside the restricted circle counts as camping too.
  if (d <= jail.fringe) p.campTime += 50;
  else p.campTime = Math.max(0, p.campTime - 50);
  if (d < jail.radius || p.campTime >= tuning.campLimit) {
    place(p, 6, 7);
    p.campTime = 0;
  }
}
function moveTowards(g, p) {
  const d = distance(g, p),
    step = Math.min(d, 0.14);
  if (!d) return;
  const x = g.x + ((p.x - g.x) * step) / d,
    z = g.z + ((p.z - g.z) * step) / d;
  if (walkable(x, z, 0)) {
    g.x = x;
    g.z = z;
  }
}
export function tickGuard(room, now) {
  if (room.phase !== "seeking") return;
  const g = room.guard,
    all = [...room.players.values()];
  const queue = prisoners(room);
  if (g.state === "respawning" && now >= g.until) {
    Object.assign(g, newGuard());
    cue(g, "Respawn", now);
  }
  const nearby =
    queue.length && g.state !== "respawning"
      ? all.filter(
          (p) =>
            active(p) &&
            now >= p.lockedUntil &&
            distance(p, jail) <= jail.radius,
        )
      : [];
  if (!nearby.length) {
    if (g.started) {
      stopEncounter(g, now);
      g.state = "idle";
      g.hp = 0;
      g.x = jail.postX;
      g.z = jail.postZ;
    }
  } else {
    if (!g.started) {
      g.started = now;
      g.maxHP = g.hp = tuning.guardHP + (nearby.length - 1) * tuning.extraHP;
      g.state = "pursue";
    }
    for (const p of nearby) {
      if (!g.members.has(p.id) && now >= p.shieldReady) {
        p.shieldUntil = now + tuning.shield;
        p.shieldReady = now + tuning.cooldown;
        p.alertAt = p.shieldUntil;
      }
    }
    g.members = new Set(nearby.map((p) => p.id));
    if (nearby.some((p) => now >= p.alertAt)) g.alert = true;
    const nearest = nearby.reduce((a, b) =>
      distance(a, g) <= distance(b, g) ? a : b,
    );
    if (g.state === "windup" && now >= g.until) {
      const target = room.players.get(g.target);
      if (
        target &&
        g.members.has(target.id) &&
        distance(target, g) <= tuning.reach &&
        now >= target.dodging
      ) {
        const block =
          target.blocking && target.input && now - target.input.time < 350;
        target.hp = Math.max(0, target.hp - (block ? 5 : tuning.damage));
        cue(target, target.hp ? "Hit" : "Retreat", now);
        if (!target.hp) {
          place(target, -12, -12);
          target.hp = 10;
          target.lockedUntil = now + 5000;
          target.shieldUntil = 0;
          g.members.delete(target.id);
        }
      }
      g.state = "recover";
      g.until = now + tuning.recover;
    } else if (g.state === "recover" && now >= g.until) g.state = "pursue";
    if (g.state === "pursue") {
      if (distance(nearest, g) > tuning.reach - 0.25) moveTowards(g, nearest);
      else {
        g.swing=(g.swing??0)+1;
        g.state = "windup";
        g.target = nearest.id;
        g.facing = Math.atan2(nearest.x - g.x, nearest.z - g.z);
        g.until = now + tuning.windup;
      }
    }
  }
  for (const p of all) regulate(p, g, now);
}
export function guardAction(room, p, kind, now) {
  const g = room.guard;
  if (
    room.phase !== "seeking" ||
    now >= room.deadline ||
    !active(p) ||
    now < p.lockedUntil ||
    !g.members.has(p.id) ||
    distance(p, jail) > jail.radius ||
    !prisoners(room).length
  )
    return;
  if (kind === "dodge") {
    if (now < p.dodgeReady) return;
    cue(p, "Dodge", now);
    p.dodgeReady = now + tuning.dodgeDelay;
    p.dodging = now + tuning.dodgeWindow;
    p.blocking = false;
    const x = p.x + Math.cos(p.yaw) * 0.8,
      z = p.z - Math.sin(p.yaw) * 0.8;
    if (walkable(x, z, p.y)) {
      p.x = x;
      p.z = z;
    }
    return;
  }
  if (kind !== "punch" && kind !== "kick") return;
  if (
    now < p.strikeReady ||
    now < p.dodging ||
    p.blocking ||
    distance(p, g) > tuning.strikeReach ||
    g.hp <= 0
  )
    return;
  cue(p, kind === "kick" ? "Kick" : "Punch", now);
  cue(g, "Hit", now);
  const strike = tuning[kind];
  p.strikeReady = now + strike.delay;
  p.blockReady = now + strike.recovery;
  g.hp = Math.max(0, g.hp - strike.damage);
  g.hits.add(p.id);
  if (g.hp) return;
  const freed = prisoners(room)[0];
  place(freed, 6, 13);
  Object.assign(freed, {
    hp: 100,
    status: "active",
    rescued: true,
    shieldUntil: 0,
    shieldReady: now + tuning.cooldown,
    alertAt: now,
  });
  cue(freed, "Rescued", now);
  p.rescues++;
  award(room, p, "rescue", freed.id);
  room.scores.captured.delete(freed.id);
  for (const id of g.hits) {
    const q = room.players.get(id);
    if (q && id !== p.id && active(q) && g.members.has(id)) {
      q.assists++;
      award(room, q, "assist", freed.id);
    }
  }
  stopEncounter(g, now);
  cue(g, "Defeat", now);
  g.state = "respawning";
  g.until = now + tuning.respawn;
}
export function jailView(room, p, now) {
  if (room.phase !== "seeking") return null;
  const g = room.guard,
    seeker = p.role === "seeker";
  return {
    prisoners: [...room.players.values()].filter((q) => q.status === "jailed")
      .length,
    alert: g.alert,
    combat: g.members.has(p.id) && p.status === "active",
    shield: Math.max(0, Math.ceil((p.shieldUntil - now) / 1000)),
    rescues: p.rescues,
    assists: p.assists,
    // The guard's pursuit and target cannot act as a tracking beacon for seekers.
    guard: seeker
      ? null
      : {
          cue: g.cue && now - g.cue[1] < 650 ? g.cue : undefined,
          x: g.x,
          z: g.z,
          state: g.state,
          kick:g.swing%2===0 && g.swing>0,
          facing: g.state === "windup" ? g.facing : undefined,
          hp: g.hp,
          maxHP: g.maxHP,
          remaining: Math.max(0, g.until - now),
          targetSelf: g.target === p.id,
        },
  };
}
