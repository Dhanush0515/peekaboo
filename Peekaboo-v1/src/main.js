import { buildCampus } from "./academy.js";
import {resetMap,interaction as targetInteraction,use as engage,tickInteraction,tickDoors} from "../shared/campus-actions.js";
import { doors, lockers } from "../shared/academy.js";
import { furniture } from "../shared/court.js";
import {fits} from "../shared/traversal.js";
import {travel,steer,changeStance} from "../shared/travel.js";
import { graphicsSettings } from "./graphics.js";
import { daylight } from "./surfaces.js";
import * as THREE from "three";
import "./style.css";
import { character, firstPersonTagger, prepareCharacters } from "./cast.js";
import { createFootsteps } from "./footsteps.js";
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9dce7);
scene.fog = new THREE.Fog(0xb9dce7, 65, 155);
const camera = new THREE.PerspectiveCamera(
  68,
  innerWidth / innerHeight,
  0.1,
  180,
);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.querySelector("#game").append(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x718b78, 2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 50, 15);
scene.add(sun);
daylight(scene, renderer, sun);
const graphics = graphicsSettings(renderer, sun);
const campus = buildCampus(scene);
const practice={players:new Map(),phase:"practice"};
resetMap(practice,"academy");
const cameraBoxes = [...campus.bounds, ...furniture.map(b=>new THREE.Box3(
  new THREE.Vector3(b.x-b.w/2,0,b.z-b.d/2),
  new THREE.Vector3(b.x+b.w/2,b.h,b.z+b.d/2)))];
const quality = document.querySelector("#graphicsPreset");
const setCampusQuality = () => campus.setLow(quality.value !== "high");
quality.addEventListener("change",setCampusQuality);
setCampusQuality();
let avatar, drawTagger;
const movement = { walk: 4, sprint: 7, crouch: 2, jump: 5, gravity: 14 };
const pos = new THREE.Vector3(-3.75, 0, 8);
let yaw = 0,
  pitch = -0.12,

  playing = false,
  seeker = false,
  fpp = false,
  crouch = false;
const canvas = renderer.domElement;
const touchDevice = matchMedia("(pointer: coarse)");
const keys = new Set();
const viewButton = document.querySelector("[data-toggle=view]");
const crouchButton = document.querySelector("[data-toggle=crouch]");
const status = document.querySelector("#status");
let jx = 0,
  jy = 0,
  touchSprint = false,
  jumpRequested = false;

const meter=document.querySelector("#stamina"),prompt=document.querySelector("#prompt"),useButton=document.querySelector("#use");
let eyeHeight=1.7;
let hiddenLocker=null,savedView,inspection=0;
function interaction(){
  const target=targetInteraction(practice,pos);
  if(target?.kind==="locker" && !seeker)return {...target,label:"Hide in locker"};
  return target;
}
function use(){
  if(!playing)return;
  if(interaction()?.kind==="locker" && !seeker)savedView={yaw,pitch,fpp,crouch};
  engage(practice,pos,performance.now());
}
useButton.onclick = use;

const sprintTuning = { hider: 8, seeker: 12, recovery: 1.5, restartFraction: .25 };
let stamina, capacity, exhausted = false, footstep, stride = 0;
const audioForward = new THREE.Vector3();

function refresh() {
  document.querySelector("#mode").textContent =
    (seeker ? "SEEKER" : "HIDER") + " · " + (fpp ? "FPP" : "TPP");
  document.querySelector("#cross").style.display = fpp ? "block" : "none";
  viewButton.hidden = seeker || !!hiddenLocker;
  crouchButton.setAttribute("aria-pressed", String(crouch));
  avatar.visible = !fpp;
}

function toggleView() {
  if (seeker || hiddenLocker) return;
  fpp = !fpp;
  refresh();
}

function toggleCrouch() {
  if (hiddenLocker || pos.engagement || pos.traversal || (crouch && !fits(practice.solids,pos.x,pos.y,pos.z,1.9))) return;
  changeStance(pos,!crouch,practice);crouch=pos.crouch;
  refresh();
}

function showControls() {
  const mouse =
    document.pointerLockElement === canvas
      ? "Mouse look"
      : "Drag to look · Click to lock mouse";
  status.textContent =
    mouse +
    " · WASD · Shift sprint · Space jump · C crouch" +
    (seeker ? "" : " · V view");
}

async function lockMouse() {
  if (touchDevice.matches || document.pointerLockElement === canvas) return;
  try {
    await canvas.requestPointerLock?.();
  } catch {
    // Embedded browsers can deny pointer lock. Drag-to-look stays available.
    showControls();
  }
}

function start(asSeeker) {
  avatar = character(asSeeker ? "pulse" : "juniper");
  scene.add(avatar);
  avatar.position.copy(pos);
  avatar.rotation.y = yaw + Math.PI;
  seeker = asSeeker;
  fpp = asSeeker;
  capacity = asSeeker ? sprintTuning.seeker : sprintTuning.hider;
  stamina = capacity;
  meter.max = capacity;
  footstep = createFootsteps();
  Object.assign(pos,{role:asSeeker?"seeker":"hider",status:"active",socket:{emit:()=>{inspection=1.5;}},locker:null});
  practice.players.set("solo",pos);
  playing = true;
  document.body.classList.add("playing");
  document.querySelector("#start").style.display = "none";
  refresh();
  showControls();
  lockMouse();
}
document.querySelector("#play").onclick = () => start(false);
document.querySelector("#seek").onclick = () => start(true);

prepareCharacters(
  [document.querySelector("#play"), document.querySelector("#seek")],
  document.querySelector("#artLoad"), document.querySelector("#retryArt"),
  () => { drawTagger = firstPersonTagger(); renderer.shadowMap.needsUpdate=true; },campus.loadArt
);

addEventListener("keydown", (e) => {
  if (
    !playing ||
    e.target.closest?.("input, textarea, select, [contenteditable=true]")
  )
    return;
  if (e.code === "Space") e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "KeyE") use();
  if (e.code === "Space") jumpRequested = true;
  if (e.code === "KeyV") toggleView();
  if (e.code === "KeyC") toggleCrouch();
});
addEventListener("keyup", (e) => keys.delete(e.code));

function look(dx, dy) {
  if (hiddenLocker) return;
  yaw -= dx * 0.003;
  pitch = THREE.MathUtils.clamp(pitch - dy * 0.003, -1.1, 1.1);
}
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
});

// Each surface owns one finger until release, cancellation or loss of focus.
const resetPointers = [];
function bindPointer(element, onStart, onMove, onEnd) {
  let owner = null;
  function release() {
    if (owner === null) return;
    const id = owner;
    owner = null;
    if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
    onEnd?.();
  }
  element.onpointerdown = (e) => {
    if (!playing || owner !== null || e.button !== 0 || document.pointerLockElement) return;
    owner = e.pointerId;
    element.setPointerCapture(owner);
    onStart(e);
  };
  element.onpointermove = (e) => {
    if (e.pointerId === owner) onMove?.(e);
  };
  element.onpointerup =
    element.onpointercancel =
    element.onlostpointercapture =
      (e) => {
        if (e.pointerId === owner) release();
      };
  resetPointers.push(release);
}

function bindLook(element) {
  let lastX, lastY;
  bindPointer(
    element,
    (e) => {
      lastX = e.clientX;
      lastY = e.clientY;
    },
    (e) => {
      if (!document.pointerLockElement)
        look(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
    },
  );
}
bindLook(canvas);
bindLook(document.querySelector("#look"));
canvas.onclick = lockMouse;
const stick = document.querySelector("#stick");
const knob = document.querySelector("#knob");
function joystick(e) {
  const r = stick.getBoundingClientRect();
  const x = (e.clientX - r.left - r.width / 2) / 40;
  const y = (e.clientY - r.top - r.height / 2) / 40;
  const length = Math.max(1, Math.hypot(x, y));
  jx = x / length;
  jy = y / length;
  knob.style.transform = `translate(${jx * 34}px,${jy * 34}px)`;
}
bindPointer(stick, joystick, joystick, () => {
  jx = jy = 0;
  knob.style.transform = "";
});
bindPointer(
  document.querySelector("[data-key=ShiftLeft]"),
  () => {
    touchSprint = true;
  },
  null,
  () => {
    touchSprint = false;
  },
);
bindPointer(document.querySelector("[data-key=Space]"), () => {
  jumpRequested = true;
});
viewButton.onclick = toggleView;
crouchButton.onclick = toggleCrouch;

function resetInput() {
  keys.clear();
  jumpRequested = false;
  for (const reset of resetPointers) reset();
}
addEventListener("blur", resetInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) resetInput();
});
document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement) resetInput();
  showControls();
});

const clock = new THREE.Clock();
const forward = new THREE.Vector3(),
  right = new THREE.Vector3(),
  dir = new THREE.Vector3(),
  target = new THREE.Vector3();
const view = new THREE.Vector3();
const aim = new THREE.Vector3();
const boom = new THREE.Vector3();
const cameraRay = new THREE.Ray();
const cameraObstacle = new THREE.Box3();
const contact = new THREE.Vector3();

function positionCamera() {
  const eye=eyeHeight;
  target.set(pos.x, pos.y + eye, pos.z);
  view.set(
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  );
  camera.position.copy(target);
  aim.copy(target).addScaledVector(view, fpp ? 1 : 2);
  if (!fpp) {
    boom.copy(view).multiplyScalar(-4.5);
    boom.y += 0.65;
    let distance = boom.length();
    cameraRay.set(target, boom.normalize());
    // Sweep enough space for the near plane, including its corners in landscape.
    const halfHeight =
      camera.near * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const padding = Math.hypot(
      camera.near,
      halfHeight,
      halfHeight * camera.aspect,
    );
    for (const box of cameraBoxes) {
      cameraObstacle.copy(box).expandByScalar(padding);
      if (cameraObstacle.containsPoint(target)) {
        distance = 0;
        break;
      }
      if (cameraRay.intersectBox(cameraObstacle, contact)) {
        distance = Math.min(distance, target.distanceTo(contact));
      }
    }
    camera.position.addScaledVector(boom, distance);
  }
  camera.lookAt(aim);
}
function frame() {
  requestAnimationFrame(frame);
  const elapsed = Math.min(clock.getDelta(), 0.2);
  if (playing) {
    const time=performance.now(),busy=!!pos.engagement;
    tickDoors(practice,elapsed);
    if(busy){tickInteraction(practice,pos,time);yaw=pos.yaw??yaw;}
    campus.update(practice.doorAmounts);
    const e=pos.engagement,engagePose=e?[e.kind,e.index,e.start+e.approach,e.anchor,e.side]:null;
    campus.animate(elapsed,time,[{engage:engagePose}]);
    const inside=pos.locker!=null?lockers[pos.locker]:null;
    if(inside!==hiddenLocker){
      hiddenLocker=inside;
      if(inside){yaw=Math.PI;pitch=0;fpp=true;crouch=false;}
      else if(savedView)({yaw,pitch,fpp,crouch}=savedView);
      document.body.classList.toggle("in-locker",!!inside);refresh();
    }
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const x = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + jx,
      z = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) - jy;
    dir.copy(forward).multiplyScalar(z).addScaledVector(right, x);
    if (dir.length() > 1) dir.normalize();
    const wantsSprint = !hiddenLocker && !crouch && dir.lengthSq() > 0 &&
      (touchSprint || keys.has("ShiftLeft") || keys.has("ShiftRight"));
    pos.crouch=crouch;
    pos.jump=jumpRequested && !hiddenLocker;
    pos.vy ??= 0;
    jumpRequested = false;
    // Cover elapsed time on slower frames without taking a single large collision step.
    const steps = Math.max(1, Math.ceil(elapsed / (1 / 60)));
    for (let i = 0; i < steps; i++) {
      const dt = elapsed / steps;
      const running = wantsSprint && !exhausted;
      const speed = hiddenLocker ? 0 : crouch ? movement.crouch : running ? movement.sprint : movement.walk;
      const oldX = pos.x, oldZ = pos.z;
      steer(pos,dir.x*speed,dir.z*speed,dt);
      const nx=pos.x+pos.velocityX*dt,nz=pos.z+pos.velocityZ*dt;
      if (!busy && !hiddenLocker) travel(pos,practice,nx,nz,dt);
      const distance = Math.hypot(pos.x-oldX,pos.z-oldZ);
      if (running && distance > 0) {
        stamina = Math.max(0, stamina - dt);
        if (stamina === 0) exhausted = true;
      } else {
        stamina = Math.min(capacity, stamina + sprintTuning.recovery * dt);
        if (stamina >= capacity * sprintTuning.restartFraction && !wantsSprint) exhausted = false;
      }
      if (!pos.airborne) stride += distance;
    }
    const speed = Math.hypot(pos.x - avatar.position.x, pos.z - avatar.position.z) / Math.max(.001, elapsed);
    avatar.position.copy(pos);
    avatar.userData.pose(elapsed, Math.min(movement.sprint, speed), {crouch,slide:pos.slide?.time,prep:!!pos.jumpPrep,engage:engagePose,cue:pos.cue, traverse:pos.traversal?[pos.traversal.clip,pos.traversal.time]:null, air: pos.airborne ? (pos.vy > 2 ? 1 : 2) : 0});
    if (busy) avatar.rotation.y=yaw+Math.PI;
    else if (dir.lengthSq() > 0.01) avatar.rotation.y += Math.atan2(Math.sin(Math.atan2(dir.x,dir.z)-avatar.rotation.y),Math.cos(Math.atan2(dir.x,dir.z)-avatar.rotation.y))*(1-Math.exp(-14*elapsed));
    eyeHeight=THREE.MathUtils.damp(eyeHeight,hiddenLocker?1.61:crouch?1.1:1.7,16,elapsed);
    positionCamera();
    const stepLength = crouch ? 1.1 : 1.85;
    if (stride >= stepLength) {
      stride %= stepLength;
      footstep?.(pos, camera.position, camera.getWorldDirection(audioForward), crouch && !seeker ? .12 : .55);
    }
    meter.value = stamina;
    document.querySelector("#rest").hidden = !exhausted;
    inspection = Math.max(0, inspection - elapsed);
    const action = interaction();
    const label = action?.label ?? "";
    const message = inspection ? "Locker empty" : action && !touchDevice.matches ? "E · " + label : "";
    if (prompt.textContent !== message) prompt.textContent = message;
    useButton.hidden = !action;
    if (useButton.textContent !== label) useButton.textContent = label;
  } else {
    camera.position.set(-15.8,6.9,18.8);
    camera.lookAt(1,3.75,-14);
  }
  if(!graphics.ready())return;
  graphics.sample(performance.now());
  renderer.render(scene, camera);
  if (playing && seeker) drawTagger.render(renderer,camera.aspect,0,false,graphics.reduced,{speed:Math.hypot(pos.velocityX??0,pos.velocityZ??0),yaw,contact:pos.engagement?[pos.engagement.kind,pos.engagement.index,pos.engagement.start+pos.engagement.approach]:null,time:performance.now()});
  graphics.submitted();
}
frame();
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
