import {secondaryMotion} from "./secondary-motion.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

import { duration, roleClips } from "../shared/animation.js";
import { motionState } from "./motion.js";

const assets = new Map();
const loader = new GLTFLoader();
const variants = ["juniper", "marigold", "pulse", "warden", "tagger"];
const locomotion = ["Idle", "Walk", "Run", "Crouch", "Sneak"];

export async function loadCast(progress) {
  const results = await Promise.allSettled(variants.map(async (name) => {
    if (assets.has(name)) return;
    const file = await loader.loadAsync(import.meta.env.BASE_URL + "assets/characters/" + name + ".glb");
    if (name !== "tagger") {
      const required = [...locomotion, ...roleClips(name)];
      for (const clip of required) {
        if (!T.AnimationClip.findByName(file.animations, clip))
          throw new Error(name + " is missing animation " + clip);
      }
    }
    // Most costume vertices follow a single bone. Accumulate a matrix once for
    // both lighting and position, retaining every nonzero influence at joints.
    file.scene.traverse(part=>{
      if(!part.isSkinnedMesh)return;
      part.material.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace("#include <skinbase_vertex>", `
          #ifdef USE_SKINNING
          mat4 weightedBone = getBoneMatrix(skinIndex.x) * skinWeight.x;
          if(skinWeight.y > 0.0) weightedBone += getBoneMatrix(skinIndex.y) * skinWeight.y;
          if(skinWeight.z > 0.0) weightedBone += getBoneMatrix(skinIndex.z) * skinWeight.z;
          if(skinWeight.w > 0.0) weightedBone += getBoneMatrix(skinIndex.w) * skinWeight.w;
          mat4 boundBone = bindMatrixInverse * weightedBone * bindMatrix;
          #endif
        `).replace("#include <skinning_vertex>", `
          #ifdef USE_SKINNING
          transformed = (boundBone * vec4(transformed,1.0)).xyz;
          #endif
        `).replace("#include <skinnormal_vertex>", `
          #ifdef USE_SKINNING
          objectNormal = mat3(boundBone) * objectNormal;
          #ifdef USE_TANGENT
          objectTangent = mat3(boundBone) * objectTangent;
          #endif
          #endif
        `);
      };
    });
    assets.set(name, file);
    progress(assets.size, variants.length);
  }));
  const failed = results.find(result => result.status === "rejected");
  if (failed) throw failed.reason;
}

export function prepareCharacters(buttons, message, retry, ready, loadWorld = async () => {}) {
  async function prepare() {
    retry.hidden = true;
    for (const button of buttons) button.disabled = true;
    message.textContent = "Loading characters…";
    try {
      await Promise.all([loadCast((done, total) => { message.textContent = "Loading characters " + done + "/" + total; }), loadWorld()]);
      message.textContent = "";
      for (const button of buttons) button.disabled = false;
      ready();
    } catch (error) {
      console.error("Character loading failed", error);
      message.textContent = "Game art download interrupted.";
      retry.hidden = false;
    }
  }
  retry.onclick = prepare;
  prepare();
}

export function playerVariant(player) {
  if (player.role === "seeker") return "pulse";
  return parseInt(player.id.replaceAll("-", "").slice(-4), 16) % 2 ? "juniper" : "marigold";
}

const iceHalo = new T.TorusGeometry(.34,.018,6,24);
const iceLight = new T.MeshBasicMaterial({color:0x9aeaf7,transparent:true,opacity:.82});
let footShadowMaterial;
const footShadowGeometry = new T.PlaneGeometry(1.04,.76);
function contactShadow() {
  if (!footShadowMaterial) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    const shade = context.createRadialGradient(32,32,1,32,32,32);
    shade.addColorStop(0,"rgba(57,39,53,.38)");
    shade.addColorStop(.52,"rgba(57,39,53,.17)");
    shade.addColorStop(1,"rgba(57,39,53,0)");
    context.fillStyle = shade;
    context.fillRect(0,0,64,64);
    footShadowMaterial = new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
  }
  const disk = new T.Mesh(footShadowGeometry,footShadowMaterial);
  disk.rotation.x = -Math.PI/2;
  disk.position.y = .072;
  disk.raycast = () => {};
  return disk;
}
export function character(name) {
  const file = assets.get(name);
  const root = clone(file.scene);
  const skinned = [];
  root.traverse(part=>{if(part.isSkinnedMesh)skinned.push(part)});
  function updateShadow(){
    const cast=document.getElementById("graphicsPreset").value==="high";
    skinned.forEach(part=>part.castShadow=cast);
  }
  const preset=document.getElementById("graphicsPreset");
  preset.addEventListener("change",updateShadow);updateShadow();
  const disk = contactShadow();
  root.add(disk);
  const mixer = new T.AnimationMixer(root);
  const clips = file.animations;
  let playing = mixer.clipAction(T.AnimationClip.findByName(clips,"Idle")).play();
  const choose = motionState();
  const looping = new Set([...locomotion, "Airborne", "Jailed"]);
  const nominal = { Walk:4, Run:7, Sneak:2 };
  const aimingArm = name === "pulse" ? root.getObjectByName("armR") : null;
  const frost = aimingArm ? new T.Mesh(iceHalo,iceLight) : null;
  if(frost){
    frost.position.y=.91;frost.rotation.x=1.22;frost.visible=false;
    frost.raycast=()=>{};root.add(frost);
  }
  const authoredRotation = new T.Quaternion();
  let appliedAim = false, aim = 0;
  const secondary=secondaryMotion(root);
  let speed = 0, previousSerial;
  root.userData.pose = (dt, velocity, pose = {}, time = performance.now(), override) => {
    disk.visible = !pose.air && !pose.stowed;
    speed = T.MathUtils.damp(speed, velocity, 10, dt);
    const state = override ?? choose(pose, speed, time);
    if(frost)frost.visible=state.name==="Frozen";
    if(pose.renderBody===false)return state.name;
    const next = playing.getClip().name===state.name ? playing : mixer.clipAction(T.AnimationClip.findByName(clips,state.name));
    if (next !== playing || state.serial !== previousSerial) {
      next.reset();
      next.setLoop(looping.has(state.name) ? T.LoopRepeat : T.LoopOnce, Infinity);
      next.clampWhenFinished = true;
      next.time = Math.min(state.age ?? 0, next.getClip().duration);
      // Short contact poses need to read on the same frame as the server outcome.
      const blend = duration[state.name] ? Math.min(.10, duration[state.name] * .18) : .15;
      next.play();
      if (next !== playing) next.crossFadeFrom(playing, blend, false);
      playing = next;
      previousSerial = state.serial;
    }
    next.setEffectiveTimeScale(nominal[state.name] ? T.MathUtils.clamp(speed / nominal[state.name], .65, 1.35) : 1);
    // Align time-tagged actions to the latest server frame, including after dropped frames.
    if (state.age !== undefined && !looping.has(state.name))
      next.time = Math.max(0, Math.min(next.getClip().duration, state.age) - dt);
    secondary.restore();
    if (appliedAim) aimingArm.quaternion.copy(authoredRotation);
    mixer.update(dt);
    appliedAim = !!aimingArm && state.name !== "Frozen" && state.name !== "Thaw";
    if (appliedAim) {
      authoredRotation.copy(aimingArm.quaternion);
      aim = T.MathUtils.damp(aim, pose.aim ?? 0, 14, dt);
      aimingArm.rotation.x -= aim * .8;
    }
    secondary.apply(pose,state.name,speed,time,root.visible && pose.near!==false);
    return state.name;
  };
  root.userData.dispose = () => {
    preset.removeEventListener("change",updateShadow);
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.traverse(object => { if (object.isSkinnedMesh) object.skeleton.dispose(); });
    root.removeFromParent();
  };
  return root;
}

// Separate depth buffer keeps the short viewmodel clear of doorframes.
export function firstPersonTagger() {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(55, 1, .02, 3);
  const model=clone(assets.get("tagger").scene);
  const wrist=model.getObjectByName("wrist"),fingers=model.getObjectByName("fingers");
  scene.add(model, new T.HemisphereLight(0xfff4df, 0xa39cb1, 1.85));
  const light = new T.DirectionalLight(0xffdfcc, 1.9);
  light.position.set(-2, 3, 1);
  scene.add(light);
  model.rotation.set(.04, Math.PI + .31, -.09);
  model.scale.setScalar(.62);
  const flash = new T.Mesh(new T.IcosahedronGeometry(.063, 0),
    new T.MeshBasicMaterial({color: 0x9fffee, transparent: true, blending: T.AdditiveBlending, depthWrite: false}));
  flash.position.set(0, .016, .28);
  model.add(flash);
  let swing=0,lookLag=0,lastYaw;
  function render(renderer, aspect, kick, frozen = false, reduced = false, motion={}) {
    const now=performance.now()/1000, speed=motion.speed??0, yaw=motion.yaw??0;
    const turn=lastYaw===undefined?0:Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw));
    lastYaw=yaw;
    lookLag=lookLag*.65+T.MathUtils.clamp(turn,-.16,.16)*.35;
    swing=reduced||frozen?0:Math.min(speed/6,1)*Math.sin(now*9)*.014;
    const reach=motion.contact?Math.sin(Math.PI*T.MathUtils.clamp((motion.time-motion.contact[2])/920,0,1)):0;
    wrist.rotation.x=-.22*kick+reach*.22+swing;
    fingers.rotation.x=-.23*kick+reach*.15;
    flash.visible = kick > .35 && !reduced && !frozen;
    flash.scale.setScalar(.5 + kick);
    flash.material.opacity = kick;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    model.rotation.z = frozen ? -.33 : -.09;
    model.rotation.x=.04-kick*.14+swing+reach*.19;
    model.rotation.y=Math.PI+.31+(reduced?0:lookLag);
    model.position.set(Math.min(.24, .145 * aspect), -.118 + kick*.012+swing*.45-reach*.045, -.58 + kick*.045);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = clear;
  }
  function muzzle(worldCamera) {
    // Project the tagger lens through its camera, then back into the world at the same screen point.
    const point = model.localToWorld(new T.Vector3(0, .016, .259)).project(camera);
    point.z = 0;
    return point.unproject(worldCamera);
  }
  return { render, muzzle };
}
