import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import * as T from "three";
import { academy, upper, campusLimit } from "../shared/academy.js";
import { academySpawns } from "../shared/pickups.js";
import { furniture, limit } from "../shared/court.js";
import { jail } from "../shared/jail.js";

export function pickupDisplay(scene) {
  const casing = new T.MeshStandardMaterial({ color: 0x247b62 }),
    white = new T.MeshStandardMaterial({ color: 0xf2fff5 });
  const shell=new RoundedBoxGeometry(.84,.38,.68,1,.10);
  const handle=new T.TorusGeometry(.14,.032,6,12,Math.PI);
  const models = academySpawns.map((p) => {
    const root = new T.Group();
    const body = new T.Mesh(shell, casing);
    root.add(body);
    const grip=new T.Mesh(handle,casing);
    grip.position.set(0,.16,0);root.add(grip);
    for (const [w, d] of [
      [0.15, 0.51],
      [0.53, 0.15],
    ]) {
      const stripe = new T.Mesh(new T.BoxGeometry(w, 0.025, d), white);
      stripe.position.set(0,.201,.035);
      root.add(stripe);
    }
    root.position.set(p.x, (p.y ?? 0) + 0.27, p.z);
    root.visible = false;
    scene.add(root);
    return root;
  });
  const update = (available) =>
    models.forEach((m, i) => {
      m.visible = available[i] === true;
    });
  update.frame=(now,reduced)=>{
    models.forEach((m,i)=>{
      if(m.visible)m.position.y=(academySpawns[i].y??0)+.27+(reduced?0:.052*(1+Math.sin(now*.0026+i)));
    });
  };
  return update;
}

const minimapFloors = new Map();

export function miniMap(canvas, players, self, role, yaw, campusMode) {
  const ctx = canvas.getContext("2d"),
    size = canvas.width,
    scale = size / (2 * (campusMode ? campusLimit : limit) + 2);
  const at = (v) => size / 2 + v * scale;
  const floor =
    (players.find((p) => p.id === self)?.y ?? 0) >= upper - 0.1 ? upper : 0;
  const key = [size, campusMode, floor].join("/");
  let background = minimapFloors.get(key);
  if (!background) {
    background = document.createElement("canvas");
    background.width = background.height = size;
    const paint = background.getContext("2d");
    paint.fillStyle = "#203c38";
    paint.fillRect(0, 0, size, size);
    if(campusMode){
      paint.fillStyle=floor?"#536265":"#536d65";
      if(floor){
        for(const deck of academy.filter(b=>b.type==="deck"))
          paint.fillRect(at(deck.x-deck.w/2),at(deck.z-deck.d/2),deck.w*scale,deck.d*scale);
      }
      else{
        for(let i=0;i<6;i++)paint.fillRect(at(-42+14*i),at(-46),14*scale,7.6*scale);
        paint.fillStyle="#4f6d4f";paint.fillRect(at(-47),at(37),94*scale,10*scale);
      }
    }
    paint.fillStyle = "#afbaa0";
    const boxes = campusMode
      ? [
          ...(floor ? [] : furniture),
          ...academy.filter(
            (b) =>
              b.type !== "deck" &&
              b.type !== "roof" &&
              b.base <= floor+1.60 &&
              b.base + b.h > floor,
          ),
        ]
      : furniture;
    for (const b of boxes)
      paint.fillRect(
        at(b.x - b.w / 2),
        at(b.z - b.d / 2),
        b.w * scale,
        b.d * scale,
      );
    if (!floor) {
      paint.strokeStyle = "#edbb62";
      paint.beginPath();
      paint.arc(at(jail.x), at(jail.z), jail.radius * scale, 0, 2 * Math.PI);
      paint.stroke();
    }
    minimapFloors.set(key, background);
  }
  ctx.drawImage(background, 0, 0);
  for (const p of players) {
    if (p.role !== role || p.id === self) continue;
    ctx.fillStyle = "#75ddeb";
    ctx.beginPath();
    ctx.arc(at(p.x), at(p.z), 4, 0, 2 * Math.PI);
    if (campusMode && ((p.y ?? 0) >= upper - 0.1) !== Boolean(floor)) {
      ctx.strokeStyle = "#75ddeb";
      ctx.stroke();
    } else ctx.fill();
  }
  const me = players.find((p) => p.id === self);
  if (me) {
    ctx.save();
    ctx.translate(at(me.x), at(me.z));
    ctx.rotate(-yaw);
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function scoreTable(section, result) {
  section.replaceChildren();
  section.hidden = !result;
  if (!result) return;
  const score = result.scores,
    caption = document.createElement("strong"),
    team = document.createElement("p");
  caption.textContent = "Scoreboard";
  team.textContent =
    `Team points (round / match) · Hiders ${score.hiders} / ${score.totalHiders} · Seekers ${score.seekers} / ${score.totalSeekers}` +
    (score.sweep ? " (650 win + 300 sweep)" : "");
  const table = document.createElement("table");
  function line(values, tag) {
    const tr = document.createElement("tr");
    for (const value of values) {
      const cell = document.createElement(tag);
      cell.textContent = value;
      tr.append(cell);
    }
    table.append(tr);
  }
  line(["Player", "Round", "Match"], "th");
  for (const p of score.players) {
    const actions = Object.entries(p.events)
      .map(([event, n]) => n + " " + event)
      .join(", ");
    line([p.name + (actions ? " · " + actions : ""), p.round, p.total], "td");
  }
  section.append(caption, team, table);
}
