// Academy courtyard furniture, in metres. Client and server use the same footprints.
export const limit = 17;
export const furniture = [
  { x: -8, z: 0, w: 6, d: 0.5, h: 3, color: 0x759a92 },
  { x: 8, z: 0, w: 6, d: 0.5, h: 3, color: 0x759a92 },
  { x: 0, z: 12, w: 5, d: 0.5, h: 3, color: 0xc09272 },
  { x: -7, z: -4, w: 4, d: 1.4, h: 1.15, color: 0xc2865e },
  { x: 7, z: -4, w: 4, d: 1.4, h: 1.15, color: 0xc2865e },
  { x: -7, z: 4, w: 2.4, d: 2.4, h: 1.4, color: 0x658b76 },
  { x: 7, z: 4, w: 2.4, d: 2.4, h: 1.4, color: 0x658b76 },
];
export function walkable(x, z, y) {
  return (
    Math.max(Math.abs(x), Math.abs(z)) <= limit &&
    furniture.every((b) => {
      const dx = Math.max(0, Math.abs(x - b.x) - b.w / 2);
      const dz = Math.max(0, Math.abs(z - b.z) - b.d / 2);
      return y >= b.h || dx * dx + dz * dz >= 0.36 ** 2;
    })
  );
}
