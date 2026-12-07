import {bindVoice,endVoice,syncVoice} from "./voice.js";
import {playerSpawn} from "../shared/expansion.js";
import { poseFields } from "./animation.js";
import express from "express";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { Server } from "socket.io";
import {fits} from "../shared/traversal.js";
import { travel,steer,changeStance } from "../shared/travel.js";
import { resetMap, mapChoice, interaction, use,tickDoors,tickInteraction } from "./campus.js";

import { advance, visible, press, freeze } from "./match.js";
import {
  newGuard,
  rescuePlayer,
  tickGuard,
  guardAction,
  jailView,
} from "./rescue.js";
import { startScores } from "./scores.js";
import { healthSpawns, academySpawns } from "../shared/pickups.js";
import { collectHealth } from "./pickups.js";
const app = express(),
  http = createServer(app);
// Direct deployments use the HTTP Host. A reverse proxy can pin its public origin.
const originSetting=process.env.PEEKABOO_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
const publicOrigin=originSetting && new URL(originSetting).origin;
function allowedOrigin(request,done){
  const origin=request.headers.origin;
  if(!origin)return done(null,true); // Native and same-origin polling clients may omit Origin.
  try{
    const url=new URL(origin);
    const allowed=["http:","https:"].includes(url.protocol) && url.origin===origin &&
      (publicOrigin ? origin===publicOrigin : url.host===request.headers.host);
    done(null,allowed);
  }catch{done(null,false);}
}
app.disable("x-powered-by");
const io = new Server(http, {
  allowRequest:allowedOrigin,
  path: "/v07/socket.io",
  maxHttpBufferSize: 4096,
});
const rooms = new Map(),
  attempts = new Map(),
  byToken = new Map();
const dev = process.argv.includes("--dev");
if (dev && process.env.NODE_ENV==="production") throw Error("Development mode is disabled in production");
if (dev) {
  app.use("/v07/review", express.static(resolve("review")));
  const { createServer: createVite } = await import("vite");
  const vite = await createVite({
    server: { middlewareMode: true, hmr: { server: http } },
    base: "/v07/",
  });
  app.use(vite.middlewares);
} else {
  app.use((_req,res,next)=>{
    res.set("X-Content-Type-Options","nosniff");
    res.set("Referrer-Policy","same-origin");
    res.set("Permissions-Policy","camera=(), microphone=(self)");
    next();
  });
  app.use("/v07/assets",express.static(resolve("dist/assets"),{index:false}));
  app.get(/^\/v07$/,(_req,res)=>res.redirect("/v07/"));
  app.get(["/v07/","/v07/index.html"],(_req,res)=>res.sendFile(resolve("dist/index.html")));
  app.get("/v07/solo.html",(_req,res)=>res.sendFile(resolve("dist/solo.html")));
}
export {app};
app.get("/", (_req, res) => res.redirect("/v07/"));

function roster(room) {
  io.to(room.code).emit("roster", {
    code: room.code,
    map: room.map,
    choice: mapChoice(room),
    phase: room.phase,
    host: room.host,
    settings: room.settings,
    round: room.round,
    result: room.result,
    seekers: room.seekers,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      vote: p.vote ?? null,
      ready: p.ready,
      online: !!p.socket,
      voiceBlocked: !!p.voiceBlocked,
    })),
  });
}
function spawn(p, role, index) {
  Object.assign(p, {
    ...rescuePlayer(),
    slide:null,groundSpeed:0,jumpPrep:0,engagement:null,traversal:null, velocityX:0, velocityZ:0,
    airborne: false,
    cue: null,
    locker: null,
    useAfter: 0,
    role,
    hp: 100,
    freezeUsed: false,
    frozenUntil: 0,
    status: "active",
    rescued: false,
    held: false,
    nextShot: 0,
    captures: 0,
    ...playerSpawn(role,index),
    y: 0,
    vy: 0,
    lookPitch: 0,
    yaw: role === "seeker" ? Math.PI : 0,
    stamina: role === "seeker" ? 12 : 8,
    exhausted: false,
    crouch: false,
    input: null,
    jump: false,
    seq: -1,
  });
}
function lobby(room) {
  resetMap(room, "academy");
  room.phase = "lobby";
  room.result = null;
  room.round = 0;
  room.matchTotals = null;
  room.scores = null;
  room.pickupReady = null;
  room.hint = null;
  let i = 0;
  for (const p of room.players.values()) {
    spawn(p, "guest", i++);
    p.ready = false;
  }
}
function remove(room, p) {
  clearTimeout(p.timer);
  byToken.delete(p.token);
  room.players.delete(p.id);
  if (!room.players.size) {
    rooms.delete(room.code);
    return;
  }
  if (room.host === p.id)
    room.host = (
      [...room.players.values()].find((q) => q.socket) ??
      room.players.values().next().value
    ).id;
  room.seekers = Math.min(room.seekers, Math.max(1, room.players.size - 1));
  advance(room, Date.now());
  roster(room);
}
function begin(room) {
  const players = [...room.players.values()];
  for (let i = players.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [players[i], players[j]] = [players[j], players[i]];
  }
  players.forEach((q, i) => spawn(q, i < room.seekers ? "seeker" : "hider", i));
  resetMap(room, room.round ? room.map : mapChoice(room));
  room.guard = newGuard();
  room.phase = "hiding";
  room.round++;
  startScores(room);
  room.pickupReady = (
    room.map === "academy" ? academySpawns : healthSpawns
  ).map(() => 0);
  room.original = players.length - room.seekers;
  room.captures = 0;
  room.deadline = Date.now() + room.settings.hide * 1000;
  room.hint = null;
  room.result = null;
}
function freshCode() {
  let code;
  do {
    code = Array.from({ length: 6 }, () =>
      String.fromCharCode(65 + randomInt(26)),
    ).join("");
  } while (rooms.has(code));
  return code;
}
io.on("connection", (socket) => {
  let room,
    p,
    windowStart = Date.now(),
    count = 0, voiceCount = 0;
  bindVoice(socket,()=>({room,p}));
  socket.use((packet, next) => {
    if (Date.now() - windowStart > 1000) {
      count = voiceCount = 0;
      windowStart = Date.now();
    }
    if (packet[0] === "voice:signal") {
      if (++voiceCount <= 180) next();
      return;
    }
    if (++count <= 80) next();
  });
  socket.on("enter", (data, ack) => {
    if (typeof ack !== "function" || !data || typeof data !== "object" || p)
      return;
    const ip = socket.handshake.address;
    let budget = attempts.get(ip);
    if (!budget || Date.now() - budget.start > 60000) {
      budget = { start: Date.now(), n: 0 };
      attempts.set(ip, budget);
    }
    if (++budget.n > 100)
      return ack({ error: "Too many attempts. Try again in a minute." });
    if (data.resume) {
      const entry = byToken.get(data.resume);
      if (!entry || entry.p.socket)
        return ack({ error: "Room session expired." });
      ({ room, p } = entry);
      clearTimeout(p.timer);
    } else {
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (!name || name.length > 20 || /[\x00-\x1f]/.test(name))
        return ack({ error: "Use a guest name of 1–20 characters." });
      if (data.create === true) {
        const code = freshCode();
        room = {
          code,
          players: new Map(),
          phase: "lobby",
          seekers: 1,
          settings: { hide: 30, seek: 480, rounds: 1 },
          round: 0,
        };
        resetMap(room, "academy");
        rooms.set(code, room);
      } else room = rooms.get(data.code);
      if (!room || room.phase !== "lobby" || room.players.size >= 12)
        return ack({
          error: "Room unavailable, full, or in a match.",
        });
      if (
        [...room.players.values()].some(
          (q) => q.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return ack({ error: "That name is taken in this room." });
      p = { id: randomUUID(), token: randomUUID(), name, ready: false };
      spawn(p, "guest", room.players.size);
      room.players.set(p.id, p);
      room.host ??= p.id;
      byToken.set(p.token, { room, p });
    }
    p.socket = socket;
    p.seq = -1;
    socket.join(room.code);
    ack({ id: p.id, token: p.token });
    roster(room);
  });
  socket.on("vote", (value) => {
    if (
      !p ||
      room.phase !== "lobby" ||
      !["academy", "courtyard"].includes(value)
    )
      return;
    if(p.vote===value)return;
    p.vote = value;
    roster(room);
  });
  socket.on("use", () => {
    if (p) {
      const msg = use(room, p, Date.now());
      if (msg) socket.emit("useMessage", msg);
    }
  });
  socket.on("ready", () => {
    if (p && room.phase === "lobby") {
      p.ready = !p.ready;
      roster(room);
    }
  });
  socket.on("seekers", (n) => {
    if (
      p &&
      room.host === p.id &&
      room.phase === "lobby" &&
      Number.isInteger(n) &&
      n >= 1 &&
      n < room.players.size
    ) {
      room.seekers = n;
      roster(room);
    }
  });
  socket.on("start", () => {
    if (
      !p ||
      room.host !== p.id ||
      room.phase !== "lobby" ||
      room.players.size < 2
    )
      return;
    const players = [...room.players.values()];
    if (!players.every((q) => q.ready && q.socket)) return;
    begin(room);
    roster(room);
  });
  socket.on("settings", (d) => {
    if (!p || room.host !== p.id || room.phase !== "lobby" || !d) return;
    if (
      ![
        [d.hide, 3, 120],
        [d.seek, 10, 900],
        [d.rounds, 1, 10],
      ].every(([v, min, max]) => Number.isInteger(v) && v >= min && v <= max)
    )
      return;
    if(Object.keys(room.settings).every(k=>room.settings[k]===d[k]))return;
    room.settings = { hide: d.hide, seek: d.seek, rounds: d.rounds };
    roster(room);
  });
  socket.on("next", () => {
    if (
      !p ||
      room.host !== p.id ||
      room.phase !== "results" ||
      room.round >= room.settings.rounds ||
      room.players.size < 2 ||
      [...room.players.values()].some((q) => !q.socket)
    )
      return;
    begin(room);
    roster(room);
  });
  socket.on("freeze", (aim) => {
    if (p) socket.emit("freezeResult", freeze(room, p, aim, Date.now()));
  });
  socket.on("guardAction", (kind) => {
    if (p) guardAction(room, p, kind, Date.now());
  });
  socket.on("release", () => {
    if (p) p.held = false;
  });
  socket.on("fire", (aim) => {
    if (!p) return;
    const now = Date.now(),
      shot = press(room, p, aim, now);
    if (shot) {
      socket.emit("pulse", shot);
      if (advance(room, now)) roster(room);
    }
  });
  socket.on("return", () => {
    if (p && p.id === room.host && room.phase !== "lobby") {
      lobby(room);
      roster(room);
    }
  });
  socket.on("input", (d) => {
    if (
      !p ||
      !d ||
      ![d.x, d.z, d.yaw].every(Number.isFinite) ||
      !Number.isSafeInteger(d.seq) ||
      d.seq <= p.seq
    )
      return;
    p.blocking =
      room.phase === "seeking" &&
      room.guard.members.has(p.id) &&
      d.block === true &&
      Date.now() >= p.blockReady &&
      Date.now() >= p.dodging;
    p.seq = d.seq;
    p.input = {
      x: Math.max(-1, Math.min(1, d.x)),
      z: Math.max(-1, Math.min(1, d.z)),
      run: d.run === true,
      time: Date.now(),
    };
    if(p.engagement)return;
    p.yaw = d.yaw % (Math.PI * 2);
    if (p.role === "seeker" && Number.isFinite(d.pitch))
      p.lookPitch = Math.max(-1, Math.min(1, d.pitch));
    changeStance(p,d.crouch===true,room);
    p.jump ||= d.jump === true;
  });
  socket.on("leave", (ack) => {
    if (p) {
      endVoice(room,p);
      socket.leave(room.code);
      remove(room, p);
      p = null;
    }
    if (typeof ack === "function") ack();
  });
  socket.on("disconnect", () => {
    if (p) {
      p.input = null;
      p.jump = false;
      endVoice(room,p);
      p.socket = null;
      p.held = false;
      p.blocking = false;
      p.timer = setTimeout(() => remove(room, p), 15000);
      roster(room);
    }
  });
});
function step(p, room) {
  const input = p.input && Date.now() - p.input.time < 350 ? p.input : null;
  const x = input?.x ?? 0,
    z = input?.z ?? 0,
    n = Math.max(1, Math.hypot(x, z));
  const wants = !!input?.run && !p.crouch && (x !== 0 || z !== 0),
    run = wants && !p.exhausted;
  const speed=(p.crouch?2:run?7:4)/n;
  steer(p,(x*Math.cos(p.yaw)-z*Math.sin(p.yaw))*speed,(-x*Math.sin(p.yaw)-z*Math.cos(p.yaw))*speed,.05);
  const nx=p.x+p.velocityX*.05,nz=p.z+p.velocityZ*.05;
  const oldX = p.x,
    oldZ = p.z;
  travel(p, room, nx, nz, 0.05);
  const cap = p.role === "seeker" ? 12 : 8;
  if (run && (oldX !== p.x || oldZ !== p.z)) {
    p.stamina = Math.max(0, p.stamina - 0.05);
    if (!p.stamina) p.exhausted = true;
  } else {
    p.stamina = Math.min(cap, p.stamina + 0.075);
    if (!wants && p.stamina >= cap / 4) p.exhausted = false;
  }
}
setInterval(() => {
  for (const room of rooms.values()) {
    const now = Date.now();
    if (advance(room, now)) roster(room);
    tickDoors(room,.05);
    for (const p of room.players.values()) {
      if(p.engagement){tickInteraction(room,p,now);continue;}
      if (
        p.locker == null &&
        now >= p.frozenUntil &&
        p.status === "active" &&
        room.phase !== "results" &&
        !(room.phase === "hiding" && p.role === "seeker")
      )
        step(p, room);
      else {
        p.slide=null;p.groundSpeed=0;p.jumpPrep=0;p.traversal=null;p.velocityX=p.velocityZ=0;
        p.jump = false;
        p.input = null;
      }
    }
    tickGuard(room, now);
    collectHealth(room, now);
    syncVoice(room, now);
    if (room.hint && now < room.players.get(room.hint.subject)?.shieldUntil)
      room.hint = null;
    const players=[...room.players.values()];
    const poses=new Map(players.map(q=>[q,{
      id: q.id,
      x: q.x,
      y: q.y,
      z: q.z,
      yaw: q.yaw,
      role: q.role,
      crouch: q.crouch,
      ...poseFields(q, now),
    }]));
    if(room.phase==="lobby"){
      const state=JSON.stringify([[...poses.values()],room.doorAmounts,players.map(p=>!!p.socket)]);
      if(room.lobbyState===state && now-room.lobbySent<195)continue;
      room.lobbyState=state;room.lobbySent=now;
    }else room.lobbyState=null;
    for (const p of players) {
      if (!p.socket) continue;
      const inView = players.filter(
        (q) => (q.socket || room.phase !== "lobby") && visible(room, p, q, now),
      );
      p.socket.volatile.emit("snapshot", {
        time: now,
        interaction: interaction(room, p)?.label,
        locker: p.locker,
        openDoors: room.openDoors, doorAmounts:room.doorAmounts,
        role: p.role,
        freezeUsed: p.freezeUsed,
        frozenMs: Math.max(0, p.frozenUntil - now),
        points: room.scores?.players.get(p.id)?.round ?? 0,
        pickups:
          room.phase === "seeking" ? room.pickupReady.map((t) => now >= t) : [],
        jail: jailView(room, p, now),
        stamina: p.stamina,
        status: p.status,
        hp: p.hp,
        captures: p.captures,
        seconds: Math.max(0, Math.ceil((room.deadline - now) / 1000)) || 0,
        hint:
          p.role === "seeker" && now < room.hint?.until ? room.hint.zone : null,
        players: inView.map(q=>poses.get(q)), 
      });
    }
  }
}, 50);
setInterval(() => {
  for (const [ip, b] of attempts)
    if (Date.now() - b.start > 60000) attempts.delete(ip);
}, 60000).unref();
const port = Number(process.env.PORT || 3000);
http.listen(port, "0.0.0.0", () =>
  console.log("Peekaboo: http://localhost:" + port + "/v07/"),
);
