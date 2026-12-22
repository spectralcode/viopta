import { test } from "node:test";
import assert from "node:assert/strict";
import { aoTaper, axialWidth, pixels } from "../src/adaptive.ts";
import { scan } from "../src/oct.ts";
import { microscope } from "../src/microscope.ts";
import { assemblyFor, michelson, oct, confocal } from "../src/builder.ts";
import {
  defaultTable,
  lensData,
  screenWidthMm,
  sensor,
} from "../src/catalog.ts";
import {
  fluorescence,
  pattern,
  screenData,
  trace,
  traceFree,
} from "../src/interference.ts";
import { inspectBeam, simulate } from "../src/simulation.ts";
import { defaults, glassIndex } from "../src/source.ts";
import { octSpectrum } from "../src/spectral.ts";

// See docs/physics.md for measurement sources, conventions and limits.
function compare(t, label, predicted, reference, tolerance) {
  const error = predicted / reference - 1;
  const percent = Number((100 * error).toPrecision(3));
  const result = `${label} · ${predicted.toPrecision(6)} vs ${reference.toPrecision(6)} (${percent}%)`;
  t.diagnostic(result);
  assert.ok(Math.abs(error) <= tolerance, result);
}

test("a free Gaussian beam expands by √2 at one Rayleigh range", (t) => {
  const light = { ...defaults, diameterMm: 0.4 };
  const source = { ...assemblyFor("Source", "direct"), light, xMm: 62.5 };
  const [beam] = simulate({ assemblies: [source], table: defaultTable }).paths;
  const z =
    (Math.PI * (light.diameterMm / 2) ** 2) / (light.wavelengthNm * 1e-6);
  compare(
    t,
    "Diameter (mm)",
    inspectBeam(beam, z).horizontal.diameterMm,
    light.diameterMm * Math.SQRT2,
    1e-10,
  );
});

// Find adjacent dark bands using pixel power before display exposure.
function spacing(assemblies, axis, step, table = defaultTable) {
  const fields = screenData(trace(assemblies, table));
  const pixel = new Uint8ClampedArray(4);
  function minimum(sign) {
    const area = { spanMm: step, xMm: 0, zMm: 0 };
    let peak = 0,
      last = 0;
    for (let i = 0; i * step < screenWidthMm / 2; i++) {
      area[axis] = sign * i * step;
      const value = pattern(fields, pixel, 1, area);
      if (value > last && last < peak / 2) return (i - 1) * step;
      peak = Math.max(peak, value);
      last = value;
    }
    assert.fail("Missing dark band on the screen");
  }
  return minimum(-1) + minimum(1);
}

test("Michelson fringe spacing follows the transverse wave vector difference", (t) => {
  const [stage, mirror, source, cube, screen] = michelson();
  mirror.yMm = 337.5;
  for (const [wavelengthNm, tilt] of [
    [405, -0.0005],
    [532, 0.001],
    [850, 0.002],
  ]) {
    stage.pitchRad = tilt;
    source.light = { ...defaults, diameterMm: 6, wavelengthNm };
    const pitch = spacing([stage, mirror, source, cube, screen], "zMm", 0.0001);
    const expected = (wavelengthNm * 1e-3) / Math.sin(2 * Math.abs(tilt));
    compare(
      t,
      `${wavelengthNm} nm, ${1000 * tilt} mrad (µm)`,
      1000 * pitch,
      expected,
      0.001,
    );
  }
});

test("Lee et al. · microscope widths predict the diffraction minima independently", (t) => {
  const part = (id, xMm) => ({
    ...assemblyFor(id, "BA1/M"),
    xMm,
    rotationRad: Math.PI / 2,
  });
  const light = { ...defaults, diameterMm: 3, wavelengthNm: 632.8 };
  const source = { ...part("Source", 87.5), rotationRad: 0, light };
  const slit = part("Slit", 187.5),
    distance = 1000;
  const screen = part("Screen", slit.xMm + distance);
  // Microscope widths from Fig. 2 and §III, diffraction widths from Table I (µm).
  const pixel = 100 / 38;
  for (const [input, measured] of [
    [35 * pixel, 88.2],
    [53 * pixel, 139],
    [157.9, 159.1],
  ]) {
    slit.slitUm = input;
    const band = spacing([source, slit, screen], "xMm", 0.001, {
      ...defaultTable,
      width: 1300,
    });
    const angle = Math.atan(band / (2 * distance));
    const width = (light.wavelengthNm * 1e-3) / Math.sin(angle);
    compare(t, "Single-slit law (µm)", width, input, 0.005);
    compare(t, "Lee et al. (µm)", width, measured, 0.1);
  }
});

test("N-BK7 index and refraction at both surfaces of a plano-convex lens", (t) => {
  const lens = assemblyFor("LA1131", "BA1/M");
  lens.rotationRad = Math.PI / 2;
  const light = { ...defaults, wavelengthNm: 632.8, diameterMm: 0.5 };
  const source = { ...assemblyFor("Source", "BA1/M"), xMm: 62.5, light };
  const n = glassIndex(light.wavelengthNm);
  // Hu et al., Table 2, mean of the two rotation directions for each N-BK7 lens.
  for (const [j, measured] of [1.5146, 1.5145, 1.5146].entries())
    compare(t, `Hu et al. sample ${j + 2}, n`, n, measured, 0.001);
  const { radiusMm } = lensData(lens);
  for (const offset of [1, 10]) {
    source.yMm = lens.yMm + offset;
    const { exit } = traceFree(source, [lens], defaultTable, true);
    const angle = Math.asin(offset / radiusMm);
    const inside = angle - Math.asin(Math.sin(angle) / n);
    const expected = Math.asin(n * Math.sin(inside));
    compare(
      t,
      `Exit angle at ${offset} mm (rad)`,
      Math.atan2(-exit.y, exit.x),
      expected,
      1e-10,
    );
  }
});

test("Hann window width for a flat spectrum in wavenumber", (t) => {
  const span = 1000; // rad/mm
  const n = sensor.columns;
  const k = Float64Array.from(
    { length: n },
    (_, i) => 8000 - (span * i) / (n - 1),
  );
  const spectrum = octSpectrum(k, {
    ...defaults,
    wavelengthNm: 840,
    bandwidthNm: 40,
  });
  // At one cycle across the window, the cosine term gives half the DC amplitude.
  const flat = k.map(() => 1);
  compare(
    t,
    "Hann FWHM (µm)",
    axialWidth(spectrum, flat),
    (2 * Math.PI * 1000) / span,
    0.001,
  );
});

test("OCT mirror width in air with finite detector coverage", (t) => {
  function width(wavelengthNm, bandwidthNm, n, low, high, taper) {
    const k = Float64Array.from(
      { length: n },
      (_, i) => (2 * Math.PI * 1e6) / (low + ((high - low) * (i + 0.5)) / n),
    );
    const response = octSpectrum(
      k,
      { ...defaults, wavelengthNm, bandwidthNm },
      taper,
    );
    assert.equal(response.status, "");
    return axialWidth(response, response.power);
  }
  const nm = 900,
    bandwidth = 20;
  const ideal = (((2 * Math.LN2) / Math.PI) * nm ** 2) / bandwidth / 1000;
  for (const n of [sensor.columns, pixels])
    compare(
      t,
      `Gaussian ${n} pixels (µm)`,
      width(nm, bandwidth, n, 785, 1015, aoTaper),
      ideal,
      0.001,
    );
  // Center and bandwidth (nm), columns, detector band (nm), measured mirror FWHM (µm).
  for (const [name, nm, bandwidth, n, low, high, measured] of [
    ["Zhang", 833, 40, 1920, 796, 879, 8.3],
    ["Yang", 838, 49, 816, 811.3, 864.7, 9],
  ]) {
    const tukey = width(nm, bandwidth, n, low, high, aoTaper);
    const hann = width(nm, bandwidth, n, low, high);
    compare(t, `${name} et al., Tukey (µm)`, tukey, measured, 0.1);
    // A different window changes resolution. Report the mismatch separately.
    t.diagnostic(
      `${name} et al., line-field Hann · ${hann.toFixed(3)} µm (${(100 * (hann / measured - 1)).toFixed(1)}% wider than measured)`,
    );
    assert.ok(hann > tukey && Number.isFinite(hann));
  }
});

test("Michelson · recover the HeNe wavelength from a stage scan", (t) => {
  const items = michelson().slice(0, 5);
  const [stage, mirror, source, , screen] = items;
  mirror.yMm = 337.5;
  source.light = { ...defaults, wavelengthNm: 632.8, diameterMm: 6 };
  const values = [];
  for (let nm = 0; nm <= 400; nm += 2) {
    stage.stageMm = nm * 1e-6;
    const r = trace(items, defaultTable, screen, true);
    assert(
      Math.abs(
        Math.abs(r.b.opticalLength - r.a.opticalLength) - 2 * stage.stageMm,
      ) < 1e-9,
    );
    values.push(
      pattern(r, new Uint8ClampedArray(4), 1, {
        spanMm: 0.001,
        xMm: 0,
        zMm: 0,
      }),
    );
  }
  const min = Math.min(...values),
    max = Math.max(...values);
  compare(t, "Visibility", (max - min) / (max + min), 1, 0.001);
  const trough = values.indexOf(min);
  const y = values[trough];
  const fraction =
    (values[trough - 1] - values[trough + 1]) /
    (2 * (values[trough - 1] + values[trough + 1] - 2 * y));
  const nm = 4 * 2 * (trough + fraction);
  compare(t, "Inferred wavelength (nm)", nm, 632.8, 1e-5);
  compare(t, "Modjtahedzadeh (nm)", nm, 630.6, 7.9 / 630.6);
});

test("swept OCT · mirror depth, amplitude width and linewidth roll-off", (t) => {
  const items = oct();
  const { light } = items.find((a) => a.optic === "Source");
  for (const a of items) if (a.stageMm !== undefined) a.stageMm = -0.8;
  for (const [sweepRateKhz, sweepNm, measured] of [
    [5, 10, 135],
    [40, 7, 170],
  ]) {
    Object.assign(light, {
      wavelengthNm: 1300,
      sweepNm,
      sweepRateKhz,
      bandwidthNm: 0,
    });
    const { profile, binMm, peakMm } = scan(items);
    compare(t, "Depth (mm)", peakMm, 1, 0.0001);
    const max = Math.max(...profile);
    const edge = (step) => {
      let j = profile.indexOf(max);
      while (profile[j] > max / 2) j += step;
      return (
        j - (step * (max / 2 - profile[j])) / (profile[j - step] - profile[j])
      );
    };
    const width = 1000 * binMm * (edge(1) - edge(-1));
    compare(
      t,
      "Hann amplitude FWHM (µm)",
      width,
      (1300 ** 2 - (sweepNm / 2) ** 2) / sweepNm / 1000,
      0.005,
    );
    t.diagnostic(
      sweepRateKhz +
        " kHz · " +
        measured +
        " µm measured · " +
        (100 * (width / measured - 1)).toFixed(1) +
        "% mismatch",
    );
    // For a Gaussian instantaneous linewidth, set visibility to 1/2 at 2 mm OPD.
    light.bandwidthNm = (2 * Math.LN2 * 1300 ** 2) / (2e6 * Math.PI);
    compare(
      t,
      "Amplitude ratio",
      Math.max(...scan(items).profile) / max,
      0.5,
      0.0001,
    );
  }
});

test("confocal · scan a point through focus and compare pinhole-dependent widths", (t) => {
  const items = confocal(),
    [source, , , , slide, , , hole] = items;
  slide.specimen = "points";
  function signal(stageYUm = 0, focusUm = 0) {
    Object.assign(slide, { stageYUm, focusUm });
    const beam = traceFree(source, items, defaultTable, true);
    return microscope(beam, fluorescence(beam, items)).signal;
  }
  const emission = fluorescence(
    traceFree(source, items, defaultTable, true),
    items,
  );
  const airy =
    (1.22 * emission.magnification * emission.light.wavelengthNm) /
    1000 /
    emission.na;
  let last = 0;
  const widths = [];
  for (const au of [0.2, 1, 2]) {
    hole.pinholeUm = au * airy;
    const peak = signal();
    assert(peak > last);
    last = peak;
    function width(axial) {
      let lo = 0,
        hi = axial ? 3 : 0.6;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if ((axial ? signal(0, m) : signal(m)) > peak / 2) lo = m;
        else hi = m;
      }
      return lo + hi;
    }
    widths.push(width(false));
    const z = width(true);
    t.diagnostic(
      au +
        " AU · lateral / axial FWHM (µm) " +
        widths.at(-1).toFixed(4) +
        " / " +
        z.toFixed(4),
    );
    assert(z > 2.8 && z < 3.5);
  }
  for (const [i, nm] of [184, 220].entries())
    compare(t, "Width relative to 2 AU", widths[i] / widths[2], nm / 246, 0.12);
});
