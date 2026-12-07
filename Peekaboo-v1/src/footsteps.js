// Synthesized locally, with distance attenuation measured in campus metres.
export function createFootsteps() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  const context = new Audio();
  context.resume().catch(() => {});
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.09), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let filtered = 0;
  for (let i = 0; i < samples.length; i++) {
    filtered = 0.8 * filtered + 0.2 * (Math.random() * 2 - 1);
    samples[i] = filtered * Math.sin(Math.PI * i / samples.length) * Math.exp(-4 * i / samples.length);
  }
  return (feet, camera, forward, volume) => {
    if (context.state !== 'running') return;
    const listener = context.listener;
    listener.setPosition(camera.x, camera.y, camera.z);
    listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    const source = context.createBufferSource();
    const gain = context.createGain();
    const pan = context.createPanner();
    pan.distanceModel = 'linear';
    pan.refDistance = 1;
    pan.maxDistance = 12;
    pan.setPosition(feet.x, feet.y + 0.1, feet.z);
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(pan).connect(context.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); pan.disconnect(); };
    source.start();
  };
}
