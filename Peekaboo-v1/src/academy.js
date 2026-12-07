import {fixtures,expansionSolids,wingRooms} from "../shared/expansion.js";
import {dressExpansion} from "./expansion-art.js";
import {campusPanels} from "./campus-panels.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {groundFinishes,schoolPrints,roomIllustrations} from "./surfaces.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "three";
import {
  academy,
  doors,
  doorBox,
  lockers,
  campusLimit, voteKiosk,
} from "../shared/academy.js";

export function buildCampus(scene) {
  const group = new T.Group();
  scene.add(group);
  const finishes=groundFinishes(group);
  schoolPrints(group);
  roomIllustrations(group);
  const walls=[];
  const loader=new GLTFLoader();
  const loaded = new Set();
  const scenery = [];
  const bakedMaterial = new T.MeshBasicMaterial({vertexColors:true});
  const sunDirection = new T.Vector3(-25,43,30).normalize();
  let useBaked = false;
  function applyScenery(item) {
    if (useBaked && !item.baked) {
      // Authored campus vertices are already in world space. Reuse their buffers
      // and bake the fixed daylight into just one extra compact colour attribute.
      const geo = item.original;
      const normal = geo.getAttribute("normal"), source = geo.getAttribute("color");
      const shades = new Uint8Array(normal.count * 3);
      const n = new T.Vector3(), c = new T.Color();
      for (let i=0; i<normal.count; i++) {
        n.fromBufferAttribute(normal,i);
        c.fromBufferAttribute(source,i);
        const sky = .68 + .28*(n.y+1)/2;
        const sun = Math.max(0,n.dot(sunDirection))*.72;
        shades[i*3] = 255 * Math.min(1, c.r * (sky+sun));
        shades[i*3+1] = 255 * Math.min(1, c.g * (sky+sun*.91));
        shades[i*3+2] = 255 * Math.min(1, c.b * (sky+sun*.77));
      }
      item.baked = new T.BufferGeometry();
      item.baked.setIndex(geo.index);
      item.baked.setAttribute("position",geo.getAttribute("position"));
      item.baked.setAttribute("color",new T.Uint8BufferAttribute(shades,3,true));
      item.baked.boundingSphere = geo.boundingSphere;
    }
    item.mesh.geometry = useBaked ? item.baked : item.original;
    item.mesh.material = useBaked ? bakedMaterial : item.material;
  }
  function setLow(value) {
    if (useBaked === value) return;
    useBaked = value;
    scenery.forEach(applyScenery);
    finishes.quality(value);
  }
  async function loadArt() {
    await Promise.all(["academy-arcade","academy-interiors","academy-gardens"].map(async name => {
      if (loaded.has(name)) return;
      const file = await loader.loadAsync(import.meta.env.BASE_URL + "assets/environment/" + name + ".glb");
      file.scene.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.castShadow = mesh.receiveShadow = true;
        const item = {mesh, original:mesh.geometry, material:mesh.material};
        scenery.push(item);
        applyScenery(item);
      });
      group.add(file.scene);
      loaded.add(name);
    }));
  }
  const cubes = [],

    bounds = [],
    moving = [];
  const cube = (x, y, z, w, h, d, color) =>
    cubes.push({ x, y, z, w, h, d, color });
  const ground = (x, z, w, d, color) => cube(x, 0.028, z, w, 0.04, d, color);
  function collider(b) {
    return new T.Box3(
      new T.Vector3(b.x - b.w / 2, b.base, b.z - b.d / 2),
      new T.Vector3(b.x + b.w / 2, b.base + b.h, b.z + b.d / 2),
    ).expandByScalar(0.18);
  }
  const signs=[], atlas=document.createElement("canvas");
  atlas.width=1024;atlas.height=1536;
  function sign(text, x, y, z, width, background = "#235c5a", reverse=false) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext("2d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = "#fff1d8";
    ctx.font = "bold 48px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 48, 480);
    const tile=signs.length, col=tile%2, row=Math.floor(tile/2);
    atlas.getContext("2d").drawImage(c,col*512,row*96);
    const plane=new T.PlaneGeometry(width,width*96/512), uv=plane.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(col+.005+.99*uv.getX(i))/2,1-(row+.995-.99*uv.getY(i))/16);
    if(reverse)plane.rotateY(Math.PI);plane.translate(x,y,z);signs.push(plane);
  }
  function mountSigns(){
    const texture = new T.CanvasTexture(atlas);
    texture.colorSpace = T.SRGBColorSpace;
    const m = new T.Mesh(
      mergeGeometries(signs),
      new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide }),
    );
    group.add(m);
  }
  const extension=new Set(expansionSolids);
  dressExpansion(group,fixtures);
  for (const b of academy) {
    if(extension.has(b)){bounds.push(collider(b));continue;}
    if(b.type==="wall") walls.push({x:b.x,y:b.base+b.h/2,z:b.z,w:b.w,h:b.h,d:b.d,color:b.color});
    else if (!["worktop","workleg","railTop","railBase","baluster","stairSide","locker","shelf","crate","chair","chairBack","desk","table","reception","jailPost","jailBar","jailRoof","jailWall","tree","hedge","bench","kiosk","fountain"].includes(b.type))
      cube(b.x, b.base + b.h / 2, b.z, b.w, b.h, b.d, b.color);
    bounds.push(collider(b));
    if (b.type === "hoop") {

      const rim = new T.Mesh(
        new T.TorusGeometry(0.42, 0.045, 6, 16),
        new T.MeshStandardMaterial({ color: 0xe47846 }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(b.x, 2.58, b.z - Math.sign(b.z) * 0.46);
      group.add(rim);
    }
  }
  const panels=campusPanels(group,bounds);
  // Distinct floor finishes help players recognise each wing on either approach.
  ground(0, -25, 47.8, 21.8, 0xd1c5ad);
  ground(16, -29, 15.6, 13.6, 0xc99b70);
  for (const x of [9.2, 22.8]) cube(x, 0.063, -29, 0.09, 0.016, 11.5, 0xffe7b6);
  for (const z of [-34.7, -29, -23.3])
    cube(16, 0.063, z, 13.6, 0.016, 0.09, 0xffe7b6);

  // Small, coloured panels make the playground swing visible from the courtyard.
  for (const z of [3.95, 4.05]) cube(-30, 1.85, z, 2.0, 0.1, 0.1, 0xefb825);
  sign("CAMPUS DIRECTORY",voteKiosk.x,1.57,voteKiosk.z+.31,1.02);
  sign("SECURITY  /  JAIL",12.95,3.00,12.49,3.14,"#65437b",true);
  sign("RECEPTION",8,.76,-19.07,2.25);
  sign("PEEKABOO ACADEMY",0,8.62,-13.36,7.7,"#65437b");
  for (const [i, name] of ["CLASSROOM", "CAFETERIA", "GYMNASIUM"].entries())
    sign(name, doors[i].x, 3.35, -21.8, 3.3);
  for (const [i, name] of ["LIBRARY", "CLASSROOM", "STORAGE"].entries())
    sign(name, doors[i].x, 7.4, -21.8, 3.2);
  for (const x of [-21, 21]) sign("UPSTAIRS", x, 4.6, -13.75, 2.7);
  wingRooms.forEach((name,i)=>sign(name.toUpperCase(),-35+i*14,3.32,-38.235,3.9,"#604e71"));
  sign("LIBRARY STACKS",-16,6.94,-45.83,3.7);
  mountSigns();
  ground(0, -9, 6, 10, 0xd1c5aa);
  ground(-28, 4, 16, 20, 0xe3b078);
  for (const x of [-35.5, -20.5]) ground(x, 4, 0.18, 20, 0xf7dba1);
  for (const x of [-32, -28]) cube(x, 1.9, 4, 0.06, 2.6, 0.06, 0x534b47);
  ground(31, 0, 14.5, 22, 0xb97859);
  for (const x of [24.2, 37.8]) cube(x, 0.06, 0, 0.12, 0.018, 20.5, 0xffe7c6);
  for (const z of [-10, 0, 10]) cube(31, 0.06, z, 13.6, 0.018, 0.12, 0xffe7c6);
  ground(0, 25, 78, 3.5, 0xd4c9ad);
  ground(0, 36, 78, 3.5, 0xd4c9ad);
  for (const x of [-18, 18]) ground(x, 14, 3.2, 46, 0xd4c9ad);
  for (const a of [-1, 1]) {
    cube(a * (campusLimit + 0.5), 0.55, 0, 0.5, 1.1, 2*campusLimit+1, 0xbca387);
    cube(0, 0.55, a * (campusLimit + 0.5), 2*campusLimit+1, 1.1, 0.5, 0xbca387);
  }
  const material = new T.MeshStandardMaterial({ roughness: 0.87 });
  function batch(parts, geo, finish=material) {
    const mesh = new T.InstancedMesh(geo, finish, parts.length),
      tmp = new T.Object3D();
    parts.forEach((p, i) => {
      tmp.position.set(p.x, p.y, p.z);
      tmp.scale.set(p.w, p.h, p.d);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      mesh.setColorAt(i, new T.Color(p.color));
    });
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  batch(walls,new T.BoxGeometry(1,1,1),finishes.brick);
  batch(cubes, new T.BoxGeometry(1, 1, 1));

  return {
    group,
    loadArt,
    setLow,
    bounds,
    update:panels.update,animate:panels.animate,
  };
}
