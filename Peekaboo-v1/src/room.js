import {voiceChat} from "./voice.js";
import { graphicsSettings } from "./graphics.js";
import { tagImpact } from "./effects.js";
import { daylight } from "./surfaces.js";
import { createFootsteps } from "./footsteps.js";
import { character, playerVariant, prepareCharacters, firstPersonTagger } from "./cast.js";
import { buildCampus } from "./academy.js";
import { zone, campusLimit } from "../shared/academy.js";
import { pickupDisplay, miniMap, scoreTable } from "./field.js";
import { guardDisplay } from "./guard.js";
import * as T from "three";
import { io } from "socket.io-client";
import { limit, furniture } from "../shared/court.js";

const el = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(65, 1, 0.08, 140);
scene.background = new T.Color(0xb9dce7);
const renderer = new T.WebGLRenderer({ antialias: true });
el("court").append(renderer.domElement);
scene.add(new T.HemisphereLight(0xfff6de, 0x78918b, 2.1));
const sun = new T.DirectionalLight(0xffe6c6, 2);
sun.position.set(12, 25, 8);
scene.add(sun);
daylight(scene,renderer,sun);
const graphics = graphicsSettings(renderer, sun);
const cameraObstacles = [];
function box(x, y, z, w, h, d, color) {
  const m = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshStandardMaterial({ color }),
  );
  m.position.set(x, y, z);
  m.receiveShadow=true;
  m.castShadow=h>.12;
  scene.add(m);
  if (h > 0.1)
    cameraObstacles.push(new T.Box3().setFromObject(m).expandByScalar(0.24));
  return m;
}
box(0, -0.3, 0, 110, 0.5, 110, 0x8eb792);
box(0, -0.08, 0, 35, 0.16, 35, 0xd8c7a3);
box(0, 0.006, 0, 5, 0.012, 35, 0xd9dfcc);
const classicFurniture = furniture.map(b=>box(b.x,b.h/2,b.z,b.w,b.h,b.d,b.color));
const legacyStart = scene.children.length,
  legacyBoundsStart = cameraObstacles.length;
for (const side of [-1, 1]) {
  box(side * (limit + 0.5), 0.5, 0, 0.4, 1, 35, 0xc5aa8a);
  box(0, 0.5, side * (limit + 0.5), 35, 1, 0.4, 0xc5aa8a);
  box(side * 13, 3, -23, 14, 6, 7, 0xd9a675);
  box(side * 13, 6, -23, 15, 0.5, 8, 0x638983);
  for (let i = -2; i <= 2; i++)
    box(side * 13 + i * 2.4, 3.5, -19.45, 1.65, 2, 0.1, 0x698f99);
}
const legacyMeshes = scene.children.slice(legacyStart),
  legacyBounds = cameraObstacles.splice(legacyBoundsStart);
const campus = buildCampus(scene),
  baseBounds = [...cameraObstacles];
const presetControl = el("graphicsPreset");
const updateCampusQuality = () => campus.setLow(presetControl.value !== "high");
presetControl.addEventListener("change", updateCampusQuality);
updateCampusQuality();
let campusMode;
function showMap(isCampus) {
  if (campusMode === isCampus) return;
  campusMode = isCampus;
  renderer.shadowMap.needsUpdate=true;
  campus.group.visible = isCampus;
  for (const m of [...legacyMeshes,...classicFurniture]) m.visible = !isCampus;
  cameraObstacles.splice(
    0,
    cameraObstacles.length,
    ...baseBounds,
    ...(isCampus ? campus.bounds : legacyBounds),
  );
}
showMap(true);
// Blue holding pad at the southeast corner.
box(13, 0.022, 14, 5, 0.04, 4, 0x557da2);
const models = new Map(),
  target = new T.Vector3(),
  eye = new T.Vector3(),
  front = new T.Vector3();
const socket = io({ path: "/v07/socket.io", autoConnect: false });
const voice=voiceChat(socket);
let id,
  room,
  poses = [],
  role = "guest",
  yaw = 0,
  pitch = -0.12,
  first = false,
  crouch = false,
  jump = false,
  run = false;
const showPickups = pickupDisplay(scene);
let canFreeze = false;
const focusRay = new T.Raycaster(),
  screenCenter = new T.Vector2();
function tryFreeze() {
  if (!canFreeze || !socket.connected) return;
  let direction = { yaw, pitch };
  if (!first) {
    // Aim through the screen reticle in third person, then trace from the hider's eyes on the server.
    focusRay.setFromCamera(screenCenter, camera);
    const seekers = poses
      .filter((p) => p.role === "seeker")
      .map((p) => models.get(p.id))
      .filter(Boolean);
    const point =
      focusRay.intersectObjects(seekers, true)[0]?.point ??
      focusRay.ray.at(12, new T.Vector3());
    const me = poses.find((p) => p.id === id);
    if (!me) return;
    const delta = point
      .clone()
      .sub(new T.Vector3(me.x, me.y + 1.65 * (me.crouch ? 0.7 : 1), me.z))
      .normalize();
    direction = {
      yaw: Math.atan2(-delta.x, -delta.z),
      pitch: Math.asin(delta.y),
    };
  }
  socket.emit("freeze", direction);
}
el("freeze").onclick = tryFreeze;
socket.on("freezeResult", (success) => {
  el("feedback").textContent = success
    ? "Seeker frozen"
    : "Aim at a nearby unfrozen seeker";
  feedbackUntil = performance.now() + 1200;
});
const renderGuard = guardDisplay(scene);
let combat = false,
  blockHeld = false;
function action(kind) {
  if (combat && socket.connected) socket.emit("guardAction", kind);
}
for (const kind of ["punch", "kick", "dodge"])
  el(kind).onclick = () => action(kind);
function block(on) {
  blockHeld = on;
  el("block").setAttribute("aria-pressed", String(on));
}
el("block").onpointerdown = (e) => {
  el("block").setPointerCapture(e.pointerId);
  block(true);
};
el("block").onpointerup =
  el("block").onpointercancel =
  el("block").onlostpointercapture =
    () => block(false);
renderer.domElement.addEventListener("contextmenu", (e) => {
  if (combat) e.preventDefault();
});
renderer.domElement.addEventListener("pointerdown", (e) => {
  if (combat && e.button === 2) block(true);
});
addEventListener("pointerup", (e) => {
  if (e.button === 2) block(false);
});
let playerStatus = "active",
  flying = false;
const observer = new T.Vector3();
const pulse = new T.Line(
  new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
  new T.LineBasicMaterial({ color: 0x2cfff1 }),
);
pulse.frustumCulled = false;
pulse.visible = false;
scene.add(pulse);
const impact = tagImpact(scene);
let pulseUntil = 0,
  feedbackUntil = 0;
socket.on("pulse", (shot) => {
  const origin = drawTagger.muzzle(camera);
  const a = pulse.geometry.attributes.position;
  a.setXYZ(0, origin.x, origin.y, origin.z);
  a.setXYZ(1, ...shot.end);
  a.needsUpdate = true;
  pulse.visible = true;
  if (!graphics.reduced) impact.show(shot.end, performance.now());
  pulseUntil = performance.now() + 120;
  el("feedback").textContent = shot.captured
    ? "Captured"
    : shot.hit
      ? "Tag confirmed"
      : "";
  feedbackUntil = performance.now() + 700;
});
function fire() {
  if (
    room?.phase === "seeking" &&
    role === "seeker" &&
    playerStatus === "active"
  )
    socket.emit("fire", { yaw, pitch });
}
function release() {
  if (id) socket.emit("release");
}
el("fire").onpointerdown = (e) => {
  el("fire").setPointerCapture(e.pointerId);
  fire();
};
el("fire").onpointerup = el("fire").onpointercancel = release;
el("fire").onclick = (e) => {
  if (!e.detail) {
    fire();
    release();
  }
};
el("next").onclick = () => socket.emit("next");
for (const field of ["hide", "seekTime", "rounds"])
  el(field).onchange = () =>
    socket.emit("settings", {
      hide: +el("hide").value,
      seek: +el("seekTime").value,
      rounds: +el("rounds").value,
    });
let sx = 0,
  sz = 0,
  seq = 0,
  token = sessionStorage.getItem("peekabooMatch07"),
  pending = null;
const keys = new Set(),
  touch = matchMedia("(pointer:coarse)").matches;
function enter(data) {
  socket.timeout(6000).emit("enter", data, (err, result) => {
    pending = null;
    if (err || result.error) {
      voice.stop();
      token = null;
      sessionStorage.removeItem("peekabooMatch07");
      el("message").textContent =
        result?.error || "Room request timed out. Try again.";
      el("create").disabled = el("join").disabled = false;
      return;
    }
    id = result.id;
    voice.entered(id);
    token = result.token;
    sessionStorage.setItem("peekabooMatch07", token);
    el("entry").hidden = true;
    el("room").hidden = false;
    el("touch").hidden = !touch;
    el("connection").textContent = "";
    el("help").textContent = touch
      ? "Swipe to look"
      : "WASD move · Drag to look · Shift run · Space jump · C crouch · V view";
  });
}
socket.on("connect", () => {
  if (token) enter({ resume: token });
  else if (pending) enter(pending);
});
socket.on("connect_error", () => {
  el("message").textContent = "Connecting to room server…";
});
function clearModels() {
  renderer.shadowMap.needsUpdate = true;
  for (const g of models.values()) g.userData.dispose();
  models.clear();
  poses = [];
  impact.clear();
  pulse.visible=false; pulseUntil=0;
  document.body.classList.remove("shielded","frozen","jail-alert");
}
socket.on("disconnect", () => {
  if (document.pointerLockElement) document.exitPointerLock();
  clearModels();
  resetInput();
  el("reticle").hidden = true;
  combat = false;
  renderGuard.snapshot(null, 0);
  el("slit").hidden = true;
  room = null;
  canFreeze = false;
  showPickups([]);
  el("minimap").hidden = true;
  id = null;
  el("room").hidden = el("touch").hidden = true;
  el("entry").hidden = false;
  el("message").textContent = "Connection lost. Rejoining…";
});
el("entryForm").onsubmit = (e) => {
  e.preventDefault();
  const create = e.submitter?.id !== "join",
    code = el("code").value.trim().toUpperCase();
  if (!create && !/^[A-Z]{6}$/.test(code)) {
    el("message").textContent = "Enter the six-letter room code.";
    return;
  }
  pending = { create, code, name: el("guest").value.trim() };
  el("create").disabled = el("join").disabled = true;
  el("message").textContent = "Connecting…";
  if (socket.connected) enter(pending);
  else socket.connect();
};
el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(room.code);
    el("copy").textContent = "Copied";
  } catch {
    el("copy").textContent = "Select the code above";
  }
};
el("vote").onchange = (e) => socket.emit("vote", e.target.value);
el("use").onclick = () => socket.emit("use");
socket.on("useMessage", (msg) => {
  if (msg?.openBallot) {
    document.querySelector("#room details").open = true;
    el("vote").focus();
    return;
  }
  el("feedback").textContent = msg;
  feedbackUntil = performance.now() + 1200;
});
el("ready").onclick = () => socket.emit("ready");
el("count").onchange = (e) => socket.emit("seekers", Number(e.target.value));
el("startRound").onclick = () => socket.emit("start");
el("back").onclick = () => socket.emit("return");
el("leave").onclick = () => {
  voice.stop();
  el("leave").disabled = true;
  sessionStorage.removeItem("peekabooMatch07");
  socket.timeout(1500).emit("leave", () => location.reload());
};
socket.on("roster", (r) => {
  if (!room || room.phase !== r.phase) {
    // The hiding countdown releases the same actors into seeking. Keep their
    // mixers, transforms and local camera orientation across this transition.
    const released=room?.phase==="hiding" && r.phase==="seeking";
    if(!released)clearModels();
    document.querySelector("#room details").open =
      r.phase === "lobby" || r.phase === "results";
    if(!released){first = false; crouch = false; resetInput();}
  }
  room = r;
  showMap(r.map === "academy");
  el("ballot").hidden = r.phase !== "lobby";
  el("vote").value = r.players.find((p) => p.id === id)?.vote ?? "";
  el("tally").textContent =
    "Academy " +
    r.players.filter((p) => p.vote === "academy").length +
    " · Courtyard " +
    r.players.filter((p) => p.vote === "courtyard").length +
    " · " +
    (r.choice === "academy" ? "Academy" : "Courtyard") +
    " leads";
  scoreTable(el("scores"), r.result);
  const host = r.host === id,
    lobby = r.phase === "lobby";
  el("roomCode").textContent = r.code;
  el("people").replaceChildren(
    ...r.players.map((p) => {
      const li = document.createElement("li");
      li.textContent =
        p.name +
        (p.id === id ? " (you)" : "") +
        (p.id === r.host ? " · host" : "") +
        (!p.online ? " · reconnecting" : p.ready && lobby ? " · ready" : "");
      return li;
    }),
  );
  el("count").replaceChildren(
    ...Array.from(
      { length: Math.max(1, r.players.length - 1) },
      (_, i) => new Option(i + 1, i + 1),
    ),
  );
  el("count").value = r.seekers;
  el("setting").hidden = !host || !lobby;
  el("timing").hidden = !host || !lobby;
  el("hide").value = r.settings.hide;
  el("seekTime").value = r.settings.seek;
  el("rounds").value = r.settings.rounds;
  el("next").hidden =
    !host || r.phase !== "results" || r.round >= r.settings.rounds;
  el("next").disabled =
    r.players.length < 2 || r.players.some((p) => !p.online);
  el("result").textContent = r.result
    ? (r.result.winner === "Draw" ? "Draw" : r.result.winner + " win") +
      " · " +
      r.result.survivors +
      "/" +
      r.result.original +
      " hiders survived · " +
      r.result.captures +
      " captures"
    : "";
  if (lobby) {
    flying = false;
    el("feedback").textContent = "";
  }
  el("ready").hidden = !lobby;
  el("ready").textContent = r.players.find((p) => p.id === id)?.ready
    ? "Cancel ready"
    : "Ready";
  el("startRound").hidden = !host || !lobby;
  el("startRound").disabled =
    r.players.length < 2 || !r.players.every((p) => p.ready && p.online);
  el("back").hidden = !host || lobby;
  el("back").textContent =
    r.phase === "results" ? "Return to lobby" : "End match early";
});
function setHud(id,text){
  const element=el(id);
  if(element.textContent!==text)element.textContent=text;
}
socket.on("snapshot", (s) => {
  if (!id || !room) return;
  if (role !== s.role) {
    yaw = s.role === "seeker" ? Math.PI : 0;
    role = s.role;
  }
  serverOffset = s.time - performance.now();
  playerStatus = s.status;
  campus.update(s.doorAmounts);
  if (el("slit").hidden && s.locker != null) {
    yaw = Math.PI;
    pitch = 0;
  }
  el("slit").hidden = s.locker == null;
  el("use").hidden = !s.interaction;
  setHud("use", s.interaction || "Use");
  setHud("context", s.interaction
    ? (touch ? "" : "E · ") + s.interaction
    : "");
  const local = s.players.find((p) => p.id === id);
  setHud("zone", local && campusMode ? zone(local.x, local.y, local.z) : "Classic courtyard");
  const j = s.jail;
  document.body.classList.toggle("shielded", (j?.shield ?? 0)>0);
  document.body.classList.toggle("frozen",s.frozenMs>0);
  document.body.classList.toggle("jail-alert",role==="seeker" && !!j?.alert);
  combat = !!j?.combat;
  if (!combat && blockHeld) block(false);
  el("melee").hidden = !combat;
  renderGuard.snapshot(j, s.time);
  setHud("jailInfo", j
    ? "In jail: " +
      j.prisoners +
      (j.shield ? " · Hidden from seekers " + j.shield + "s" : "") +
      (role === "seeker"
        ? j.alert
          ? " · Jail under attack: investigate"
          : " · Keep clear of jail"
        : "")
    : "");
  const g = j?.guard;
  setHud("guardInfo", g?.state === "respawning"
      ? "Guard returns in " + Math.ceil(g.remaining / 1000) + "s"
      : combat
        ? "Guard " +
          g.hp +
          "/" +
          g.maxHP +
          " HP · " +
          (g.state === "windup"
            ? g.targetSelf
              ? "Brace!"
              : "Winding up"
            : g.state === "recover"
              ? "Recovering"
              : "Approaching")
        : j?.prisoners && role === "hider" && s.status === "active"
          ? "Rescue at the gold ring in the southeast"
          : "");

  const free = s.status === "spectator" || room.phase === "results";
  if (free && !flying) {
    const own = s.players.find((p) => p.id === id);
    observer.set(own?.x ?? 0, 3, own?.z ?? 0);
  }
  flying = free;
  poses = s.players;
  const visible = new Set(poses.map((p) => p.id));
  for (const [key, g] of models)
    if (!visible.has(key)) {
      if(presetControl.value==="high")renderer.shadowMap.needsUpdate=true;
      g.userData.dispose();
      models.delete(key);
    }
  for (const p of poses) {
    if (!models.has(p.id)) {
      const g = character(playerVariant(p));
      g.rotation.y = p.yaw + Math.PI;
      scene.add(g);
      g.position.set(p.x, p.y, p.z);
      models.set(p.id, g);
    }
    const state = models.get(p.id).userData;
    const last = state.lastSample;
    const elapsed = last ? s.time - last.time : 0;
    const distance = last ? Math.hypot(p.x - last.x, p.z - last.z) : 0;
    state.speed = elapsed > 0 && elapsed < 500 && distance < 2.5 ? 1000 * distance / elapsed : 0;
    if(distance>.018 && distance<2.5)state.travelAngle=Math.atan2(p.x-last.x,p.z-last.z);
    state.lastSample = { x:p.x, z:p.z, time:s.time };
  }
  setHud("role", role === "guest"
      ? "Courtyard lobby"
      : role.toUpperCase() +
        (flying ? " · Free camera" : s.status === "jailed" ? " · In jail" : ""));
  const live = room.phase === "seeking" || room.phase === "hiding";
  setHud("clock", live
    ? `Round ${room.round}/${room.settings.rounds} · ${room.phase === "hiding" ? "Hide" : "Seek"} ${Math.floor(s.seconds / 60)}:${String(s.seconds % 60).padStart(2, "0")}`
    : "");
  setHud("health", !live
    ? ""
    : role === "hider"
      ? s.hp + " HP"
      : s.captures + " captures");
  setHud("hint", s.hint ? "Hint · " + s.hint : "");
  const armed = role === "seeker" && room.phase === "seeking";
  canFreeze =
    s.locker == null &&
    room.phase === "seeking" &&
    role === "hider" &&
    s.status === "active" &&
    !s.freezeUsed;
  el("fire").hidden = !armed;
  el("reticle").hidden = !armed && !canFreeze;
  el("freeze").hidden = !canFreeze;
  setHud("ability", s.frozenMs > 0
      ? "Frozen · " + (s.frozenMs / 1000).toFixed(1) + " s"
      : live && role === "hider"
        ? s.freezeUsed
          ? "Freeze spent"
          : canFreeze
            ? touch
              ? "Freeze ready"
              : "F · Freeze ready"
            : ""
        : "");
  setHud("points", live ? s.points + " points" : "");
  showPickups(s.pickups);
  el("minimap").hidden = !live || s.status === "spectator";
  if (!el("minimap").hidden)
    miniMap(el("minimap"), s.players, id, role, yaw, campusMode);
  setHud("help", flying
    ? "Free camera · move and look up or down to fly"
    : combat
      ? touch
        ? "Move close to strike · Hold Block to defend"
        : "Move close · Click punch · Q kick · Hold right mouse to block · Ctrl dodge"
      : room.phase === "hiding" && role === "seeker"
        ? "Wait for the hiding countdown"
        : armed
          ? touch
            ? "Swipe to aim · Tap Tag"
            : "Drag to aim · Click to tag hiders"
          : s.status === "jailed"
            ? "Captured · A teammate can defeat the guard to free you"
            : touch
              ? "Swipe to look"
              : "WASD move · Drag to look · Shift run · Space jump · C crouch · V view");
  el("energy").max = role === "seeker" ? 12 : 8;
  el("energy").value = s.stamina;
  el("view").hidden = role === "seeker";
});
function resetInput() {
  keys.clear();
  block(false);
  sx = sz = 0;
  run = jump = false;
  el("stick").firstElementChild.style.transform = "";
}
addEventListener("blur", resetInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) resetInput();
});
function toggleCrouch() {
  crouch = !crouch;
  el("duck").setAttribute("aria-pressed", crouch);
}
function toggleView() {
  if (role !== "seeker") first = !first;
}
addEventListener("keydown", (e) => {
  if (!id || e.target.matches("input,select") || e.repeat) return;
  if (e.code === "Space" && e.target.matches("button,summary")) return;
  if (e.code === "Space") {
    e.preventDefault();
    jump = true;
  }
  keys.add(e.code);
  if (e.code === "KeyE") socket.emit("use");
  if (e.code === "KeyF") tryFreeze();
  if (e.code === "KeyQ") action("kick");
  if (e.code === "ControlLeft" || e.code === "ControlRight") action("dodge");
  if (e.code === "KeyC") toggleCrouch();
  if (e.code === "KeyV") toggleView();
});
addEventListener("keyup", (e) => keys.delete(e.code));
function drag(node, down, move, end) {
  let owner = null;
  node.onpointerdown = (e) => {
    if (owner !== null) return;
    owner = e.pointerId;
    if (!document.pointerLockElement) node.setPointerCapture(owner);
    down(e);
  };
  node.onpointermove = (e) => {
    if (owner === e.pointerId) move(e);
  };
  node.onpointerup =
    node.onpointercancel =
    node.onlostpointercapture =
      (e) => {
        if (owner === e.pointerId) {
          owner = null;
          end();
        }
      };
}
const sensitivity = el("sensitivity");
sensitivity.value = localStorage.getItem("peekabooSensitivity") || "100";
sensitivity.oninput = () => localStorage.setItem("peekabooSensitivity", sensitivity.value);
function turnCamera(dx, dy) {
  if (!el("slit").hidden) return;
  const scale = Number(sensitivity.value) * .00004;
  yaw -= dx * scale;
  pitch = T.MathUtils.clamp(pitch - dy * scale, -1, 1);
}
const lockMouse = el("lockMouse");
lockMouse.hidden = touch || !renderer.domElement.requestPointerLock;
lockMouse.onclick = async () => {
  try { await renderer.domElement.requestPointerLock(); }
  catch { el("connection").textContent = "Drag to aim while mouse lock is unavailable."; }
};
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === renderer.domElement) {
    document.querySelector("#room details").open = false;
    lockMouse.blur();
  }
});
document.addEventListener("mousemove", event => {
  if (document.pointerLockElement === renderer.domElement) turnCamera(event.movementX, event.movementY);
});
let lastX,
  lastY,
  dragDistance = 0;
renderer.domElement.addEventListener("click", (e) => {
  if (!touch && e.button === 0 && dragDistance < 5) {
    if (combat) action("punch");
    else {
      fire();
      release();
    }
  }
});
drag(
  renderer.domElement,
  (e) => {
    dragDistance = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    document.activeElement.blur();
  },
  (e) => {
    dragDistance += Math.hypot(e.clientX - lastX, e.clientY - lastY);
    if (!document.pointerLockElement) turnCamera(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
  },
  () => {},
);
function stick(e) {
  const r = el("stick").getBoundingClientRect();
  const x = (e.clientX - r.left - r.width / 2) / 32,
    z = (r.top + r.height / 2 - e.clientY) / 32,
    n = Math.max(1, Math.hypot(x, z));
  sx = x / n;
  sz = z / n;
  el("stick").firstElementChild.style.transform =
    "translate(" + sx * 29 + "px," + -sz * 29 + "px)";
}
drag(el("stick"), stick, stick, () => {
  sx = sz = 0;
  el("stick").firstElementChild.style.transform = "";
});
drag(
  el("run"),
  () => (run = true),
  () => {},
  () => (run = false),
);
el("jump").onclick = () => (jump = true);
el("duck").onclick = toggleCrouch;
el("view").onclick = toggleView;
let lastInput, lastInputAt=0;
setInterval(() => {
  if (!room || !socket.connected) {lastInput=null;return;}
  const input={
    block: blockHeld,
    x: sx + Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
    z: sz + Number(keys.has("KeyW")) - Number(keys.has("KeyS")),
    yaw,
    ...(role === "seeker" ? { pitch } : {}),
    run: run || keys.has("ShiftLeft") || keys.has("ShiftRight"),
    jump,
    crouch,
  };
  const now=performance.now();
  if(!jump && !blockHeld && lastInput && now-lastInputAt<180 && Object.keys(input).every(k=>input[k]===lastInput[k]))return;
  (jump ? socket : socket.volatile).emit("input",{...input,seq:++seq});
  lastInput=input;lastInputAt=now;
  jump = false;
}, 50);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
resize();
addEventListener("resize", resize);
const sight = new T.Ray(),
  hit = new T.Vector3(),
  boom = new T.Vector3();
let footstep;
const soundToggle = el("footstepSound");
soundToggle.checked = localStorage.getItem("peekabooFootsteps") !== "off";
soundToggle.onchange = () => {
  localStorage.setItem("peekabooFootsteps", soundToggle.checked ? "on" : "off");
};
function enableSound() {
  if (soundToggle.checked && !footstep) footstep = createFootsteps();
}
addEventListener("pointerup", enableSound);
addEventListener("keydown", enableSound);
const listeningDirection = new T.Vector3();
let previous = performance.now(),eyeHeight=1.65;
let serverOffset = 0;
function draw(now) {
  if ((!room && now - previous < 180) || !graphics.ready()) {
    requestAnimationFrame(draw);
    return;
  }
  const dt = Math.min(0.08, Math.max(0, now - previous) / 1000);
  graphics.sample(now);
  impact.frame(now);
  showPickups.frame(now,graphics.reduced);
  if (now > pulseUntil) pulse.visible = false;
  if (feedbackUntil && now > feedbackUntil) {el("feedback").textContent = "";feedbackUntil=0;}
  const blend = 1 - Math.exp((-18 * Math.max(0, now - previous)) / 1000);
  previous = now;
  for (const p of poses) {
    const g = models.get(p.id);
    const dx = p.x - g.position.x,
      dz = p.z - g.position.z,
      dist = Math.hypot(dx, dz) * blend;
    const warped = Math.hypot(dx, dz) > 2.5;
    g.position.lerp(target.set(p.x, p.y, p.z), warped ? 1 : blend);
    const gaze=(p.id===id && !p.engage?yaw:p.yaw)+Math.PI;
    const facing=p.role!=="seeker" && !p.engage && g.userData.speed>.3 ? (g.userData.travelAngle??gaze) : gaze;
    p.lookOffset=Math.atan2(Math.sin(gaze-facing),Math.cos(gaze-facing));
    p.renderBody=p.id!==id || flying || !(first || role==="seeker" || p.stowed);
    p.near=p.renderBody && camera.position.distanceToSquared(g.position)<144;
    const turn = Math.atan2(Math.sin(facing - g.rotation.y), Math.cos(facing - g.rotation.y));
    if (!p.frozen) g.rotation.y += turn * blend;
    const clip = g.userData.pose(dt, warped ? 0 : g.userData.speed, p, now + serverOffset);
    if (warped || !["Walk", "Run", "Sneak"].includes(clip) || p.air || document.hidden) {
      g.userData.stepDistance = 0;
    } else {
      const cadence = clip === "Sneak" ? .96 : clip === "Run" ? 1.95 : 1.55;
      g.userData.stepDistance = (g.userData.stepDistance ?? 0) + dist;
      if (g.userData.stepDistance >= cadence) {
        g.userData.stepDistance %= cadence;
        if (soundToggle.checked && camera.position.distanceToSquared(g.position) < 144)
          footstep?.(g.position, camera.position, camera.getWorldDirection(listeningDirection), p.crouch ? .11 : .45);
      }
    }

  }
  if(campusMode)campus.animate(dt,now+serverOffset,poses);
  renderGuard.frame(dt, now + serverOffset,camera.position);
  const me = models.get(id);
  if (flying && room) {
    const side = sx + Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
      forward = sz + Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
    front.set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    observer.addScaledVector(front, forward * dt * 6);
    observer.x += Math.cos(yaw) * side * dt * 6;
    observer.z -= Math.sin(yaw) * side * dt * 6;
    observer.clamp(
      new T.Vector3(-campusLimit, 0.6, -campusLimit),
      new T.Vector3(campusLimit, 18, campusLimit),
    );
    camera.position.copy(observer);
    camera.lookAt(eye.copy(observer).add(front));
  } else if (me) {
    const fp = !el("slit").hidden || first || role === "seeker";
    me.visible = !fp;
    eye.copy(me.position);
    eyeHeight=T.MathUtils.damp(eyeHeight,poses.find(p=>p.id===id)?.crouch?1.155:1.65,16,dt);
    eye.y+=eyeHeight;
    front.set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    camera.position.copy(eye);
    if (!fp) {
      camera.position.addScaledVector(front, -4);
      camera.position.y += 0.65;
      camera.position.y = Math.max(0.3, camera.position.y);
      boom.copy(camera.position).sub(eye);
      let distance = boom.length();
      sight.set(eye, boom.normalize());
      for (const box of cameraObstacles) {
        if (box.containsPoint(eye)) {
          distance = 0;
          break;
        }
        if (sight.intersectBox(box, hit))
          distance = Math.min(distance, eye.distanceTo(hit));
      }
      camera.position.copy(eye).addScaledVector(boom, distance);
    }
    camera.lookAt(eye.addScaledVector(front, 2));
  } else {
    camera.position.set(-15.8, 6.9, 18.8);
    camera.lookAt(1, 3.75, -14);
  }
  renderer.render(scene, camera);
  if (drawTagger && me && !flying && room?.phase === "seeking" && role === "seeker" && playerStatus === "active")
    drawTagger.render(renderer, camera.aspect, Math.max(0, (pulseUntil - now) / 120), poses.find(p => p.id === id)?.frozen, graphics.reduced,{speed:me.userData.speed,yaw,contact:poses.find(p=>p.id===id)?.engage,time:now+serverOffset});
  graphics.submitted();
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
let drawTagger;
prepareCharacters([el("create"), el("join")], el("message"), el("retryArt"), () => {
  renderer.shadowMap.needsUpdate=true;
  drawTagger = firstPersonTagger();
  if (token) socket.connect();
}, campus.loadArt);
