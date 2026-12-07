// Resolution and decorative effects are local. Gameplay geometry and snapshots are shared.
const presets = {
  low: { cap: 1, floor: .65, shadow: 0 },
  medium: { cap: 1.3, floor: .65, shadow: 512 },
  high: { cap: 2, floor: 1, shadow: 2048 },
};

export function graphicsSettings(renderer, sun) {
  const selector = document.getElementById("graphicsPreset");
  const reduce = document.getElementById("reduceEffects");
  const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let preset, cap, start = 0, frames = 0, fastWindows = 0;
  let nextShadow = 0;
  renderer.shadowMap.autoUpdate = false;
  function reset() { start = frames = fastWindows = 0; }
  function apply() {
    preset = presets[selector.value];
    cap = Math.min(devicePixelRatio, preset.cap);
    renderer.setPixelRatio(cap);
    renderer.shadowMap.enabled = Boolean(preset.shadow);
    if (preset.shadow && sun.shadow.mapSize.x !== preset.shadow) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.setScalar(preset.shadow);
    }
    renderer.shadowMap.needsUpdate = true;
    reset();
  }
  const stored = localStorage.getItem("peekabooGraphics");
  selector.value = Object.hasOwn(presets, stored) ? stored :
    matchMedia("(pointer: coarse)").matches ? "low" : "medium";
  selector.onchange = () => { localStorage.setItem("peekabooGraphics", selector.value); apply(); };
  reduce.checked = localStorage.getItem("peekabooReduceEffects") === "on";
  reduce.onchange = () => localStorage.setItem("peekabooReduceEffects", reduce.checked ? "on" : "off");
  document.addEventListener("visibilitychange", reset);
  apply();
  // A second tab can otherwise enqueue seconds of work on a shared software or mobile GPU.
  const gl = renderer.getContext();
  let fence = null;
  renderer.domElement.addEventListener("webglcontextlost", () => { fence = null; reset(); });
  renderer.domElement.addEventListener("webglcontextrestored", () => { nextShadow = 0; reset(); });
  return {
    ready() {
      if (gl.isContextLost()) return false;
      if (!fence) return true;
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(fence);
      fence = null;
      return true;
    },
    submitted() {
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    get reduced() { return reduce.checked || systemMotion.matches || selector.value === "low"; },
    sample(now) {
      if (document.hidden) return;
      if (selector.value === "high" && now >= nextShadow) {
        renderer.shadowMap.needsUpdate = true;
        nextShadow = now + 64;
      }
      if (!start) { start = now; return; }
      frames++;
      const elapsed = now - start;
      if (elapsed < 2400) return;
      const ms = elapsed / frames;
      let next = renderer.getPixelRatio();
      fastWindows = ms < 18 ? fastWindows + 1 : 0;
      if (ms > 37) next = Math.max(Math.min(preset.floor, cap), next - .15);
      else if (fastWindows >= 3) { next = Math.min(cap, next + .1); fastWindows = 0; }
      if (Math.abs(next - renderer.getPixelRatio()) > .001) renderer.setPixelRatio(next);
      frames = 0;
      start = now;
    },
  };
}
