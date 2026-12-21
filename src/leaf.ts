// A synthetic broadleaf in sample coordinates. Distances are in mm.
// Interpolate a fixed field so moving the galvo revisits the same tissue.
function texture(x: number, y: number, layer: number) {
  const corner = (i: number, j: number) => {
    let v =
      Math.imul(i, 374761393) ^
      Math.imul(j, 668265263) ^
      Math.imul(layer, 1274126177);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return (v ^ (v >>> 16)) / 2147483648;
  };
  const i = Math.floor(x),
    j = Math.floor(y);
  const mix = (a: number, b: number, t: number) =>
    a + (b - a) * t * t * (3 - 2 * t);
  return mix(
    mix(corner(i, j), corner(i + 1, j), x - i),
    mix(corner(i, j + 1), corner(i + 1, j + 1), x - i),
    y - j,
  );
}

// One-way optical depth in air. The origin is a blade section beside the midrib.
export function leafSection(x: number, y: number) {
  const local = (pitch: number, layer = 0) =>
    texture(x / pitch, y / pitch, layer);
  const rib = (y - 0.21 - 0.09 * x - 0.05 * local(0.7)) / 0.2;
  const vein = Math.max(0, 1 - rib * rib) ** 2;
  const surface = 0.023 * local(0.41) + 0.004 * local(0.054) - 0.012 * vein;
  const thickness = 0.25 + 0.018 * local(0.27) + 0.19 * vein;
  const epidermis = 0.026 + 0.006 * local(0.046);
  const palisade = 0.105 + 0.017 * local(0.026);
  const echoes: number[][] = [];
  let power = 0;
  function add(z: number, amplitude: number) {
    // Deeper returns lose amplitude on the round trip through the blade.
    const a = amplitude * Math.exp(-3.2 * z);
    echoes.push([surface + z, a]);
    power += a * a;
  }
  add(0, 0.72 + 0.28 * local(0.033, 1));
  add(epidermis, -0.36 + 0.16 * local(0.05, 2));
  // Closely packed palisade cells above the more porous spongy mesophyll.
  add(palisade, 0.32 * (1 - vein));
  for (let i = 1; i <= 6; i++) {
    const z =
      epidermis + ((palisade - epidermis) * (i + 0.48 * local(0.024, i))) / 7;
    add(z, 0.28 * local(0.021, i + 10) * (1 - vein));
  }
  // Opposite signs at the two interfaces of each air space. A section
  // near its edge cuts a shorter chord or misses the cavity entirely.
  for (let i = 0; i < 4; i++) {
    const z =
      palisade +
      ((thickness - 0.02 - palisade) * (i + 0.5 + 0.26 * local(0.05, i + 20))) /
        4;
    const chord = Math.sqrt(Math.max(0, 0.47 + local(0.052, i + 30)));
    if (chord && vein < 1) {
      const a = (1 - vein) * (0.28 + 0.15 * local(0.022, i + 40));
      add(z - 0.013 * chord, a);
      add(z + 0.013 * chord, -a);
    }
    add(z, 0.24 * local(0.018, i + 50));
  }
  // The vascular bundle sits inside the thicker, less porous midrib.
  if (vein) {
    const radius = 0.065 * Math.sqrt(Math.max(0, 1 - (rib / 0.58) ** 2));
    if (radius) {
      add(0.16 - radius, 0.26);
      add(0.16 + radius, -0.32);
    }
    for (let i = 0; i < 14; i++) {
      const z =
        0.07 +
        ((thickness - 0.09) * (i + 0.5 + 0.48 * local(0.03, i + 60))) / 14;
      const strength = Math.abs(z - 0.16) < radius ? 0.6 : 0.38;
      add(z, strength * vein * local(0.02, i + 80));
    }
  }
  add(thickness - 0.018 + 0.004 * local(0.04), 0.22);
  add(thickness, -0.42 + 0.23 * local(0.05, 80));
  // The sample's collected return sets total mean power.
  for (const echo of echoes) echo[1] /= Math.sqrt(power);
  return echoes;
}
