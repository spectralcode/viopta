// A fixed field in sample coordinates so scanning revisits the same tissue.
export function texture(x: number, y: number, layer: number) {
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

// Synthetic broadleaf in mm of one-way optical depth. The scan follows x
// along the midrib, y across the blade. See de Wit et al., Figs. 4 and 7.
export function leafSection(
  x: number,
  y: number,
  infiltrated = false,
  diffuseField?: (depth: number) => number,
) {
  const local = (pitch: number, layer = 0) =>
    texture(x / pitch, y / pitch, layer);
  const dome = (r: number) => Math.max(0, 1 - r * r) ** 2;
  const rib = y - 0.21 - 0.06 * x - 0.06 * local(0.7);
  const midrib = Math.exp(-((rib / 0.128) ** 2));
  const side = x + 0.57 * y + 0.052 * local(0.18);
  const vein = dome((side - Math.round(side / 0.87) * 0.87) / 0.083);
  const bundle = Math.max(midrib, vein);
  const surface =
    0.082 * y +
    0.024 * local(0.48) +
    0.007 * local(0.046) -
    0.012 * dome(rib / 0.21);
  const thickness =
    0.19 +
    0.017 * local(0.28) +
    0.006 * local(0.048) +
    Math.max(0.24 * midrib, 0.06 * vein);
  const epidermis = 0.026 + 0.008 * local(0.044);
  const palisade = 0.105 + 0.018 * local(0.026);
  const echoes: number[][] = [];
  let power = 0;
  // Air spaces scramble deeper returns. Water reduces their index contrast.
  const loss = infiltrated ? 3.4 : 10.5 + 2.4 * local(0.062, 2);
  function add(z: number, amplitude: number) {
    const a = amplitude * Math.exp(-loss * z);
    echoes.push([surface + z, a]);
    power += a * a;
  }

  // Unresolved cuticle and epidermal walls interfere at the surface.
  add(0, 0.49 + 0.35 * local(0.022, 1));
  add(0.0015 + 0.0007 * local(0.018), -0.38);
  add(epidermis, -0.33 + 0.25 * local(0.043, 3));
  const column = 0.5 + 0.48 * local(0.024, 4);
  for (let i = 0; i < 7; i++) {
    const z =
      epidermis +
      ((palisade - epidermis) * (i + 0.6 + 0.58 * local(0.021, i + 5))) / 7;
    add(z, (0.18 + 0.38 * column) * local(0.017, i + 12));
  }
  add(palisade, 0.28 * (1 - 0.7 * bundle) + 0.22 * local(0.024, 19));

  // Shorter chords at the margins of irregular air spaces. The two
  // boundaries have opposite signs and fade as the cavities fill with water.
  for (let i = 0; i < 3; i++) {
    const chord = Math.sqrt(Math.max(0, 0.32 + local(0.056, 20 + i)));
    if (!chord) continue;
    const z =
      palisade +
      (thickness - palisade - 0.018) * (0.5 + 0.32 * local(0.052, 23 + i));
    const a = (infiltrated ? 0.14 : 0.46) * (1 - bundle) * chord;
    add(z - 0.021 * chord, a);
    add(z + 0.021 * chord, -a);
  }

  // Compact cells in the vascular bundle replace the porous mesophyll.
  const vascular = Math.max(dome(rib / 0.092), 0.43 * vein);
  for (let i = 0; palisade + 0.011 * i < thickness; i++) {
    const z = palisade + 0.011 * (i + 0.5 + 0.49 * local(0.027, i + 30));
    if (z >= thickness) break;
    const core = vascular * dome((z - 0.156) / 0.093);
    add(z, (0.26 + 0.38 * core) * local(0.015, i + 70));
  }
  add(thickness - 0.019 + 0.006 * local(0.04), 0.19);
  add(thickness, -(infiltrated ? 0.46 : 0.11) * (1 + 0.92 * local(0.025, 109)));

  // Delayed diffuse returns approximate the haze below untreated tissue.
  if (!infiltrated)
    for (let i = 0; i < 10; i++) {
      const z = 0.1 + 0.027 * (i + 0.5 + 0.49 * local(0.012, i + 110));
      add(z, 0.21 * local(0.013, i + 120) * (diffuseField?.(z) ?? 1));
    }
  const norm = Math.sqrt(power);
  for (const echo of echoes) echo[1] /= norm;
  return echoes;
}
