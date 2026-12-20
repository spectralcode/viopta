# viota — Virtual Optical Table

Arrange optical assemblies on a metric table in your browser and explore a Michelson interferometer. Open `dist/viota.html` after building for a standalone version that runs locally with WebGL 2.

## Try it

1. Drag the mounted mirror to another grid position. Drag the height label or edit **Center height**. Select the post under **Parts** to compare replacements.
2. Set **Beam height**, then choose **Add** and select a mirror or lens. Pick a support and click on the table. You can also place a base or post assembly first and use **Add optic to this assembly**.
3. Use **Mount rotation** to turn the head in 45° steps, drag the slider or enter an angle. Press **R** or **Shift+R** for a quarter turn of the whole assembly, including during placement. The base stays on the 25 mm grid.
4. Choose **Add → Light source**. Click a wavelength preset or enter one from 350 to 2000 nm. Adjust power, profile, diameter and beam half-angle. Open **Direction and spectrum** for elevation, spectral bandwidth and linear polarization. **Beam path** hides or shows the light in air while keeping the spots.
5. Open **Michelson**. An LB1471 focuses the beam before the splitter. The unequal arms return waves with different curvatures, creating concentric fringes. Drag a mirror knob in the inspector or on the back of the mount. Hold Shift for finer motion. Set mirror B's Y position to 337.5 mm with zero tilt to compare equal arms.
6. Increase **Beam diameter** beside the detector to see where clipping starts. Try **Edit source** to change color and fringe spacing. Select the screen to add a linear analyzer. **Reset demo** restores the example. **Exit demo** returns to the previous table.

Drag empty space to orbit, right drag to pan and scroll to zoom. **F** frames the selection. Arrow keys move one grid step. Escape cancels placement. Switch between **Realistic** and **Fast** at any time. **Save image** downloads a PNG. Only the rendering mode persists across reloads.

## Run locally

Use Node.js 22.16 or later in the 22.x line and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for the mechanical and optical checks. `npm run build` type-checks and writes a static site to `dist/`. Use `npm run preview` to test that build. The relative asset URLs support a GitHub Pages project path.

## Model limits

- The table has a 25 mm grid and a 12.5 mm border. A slotted base includes two M6 × 20 mm screws and two ISO 7089 flat washers. Only base footprints are checked for collisions. Hardware, screws, post travel and clamp motion are approximate. Check thread engagement and physical clearances separately.
- The free table traces each source independently through spherical lenses and plane mirrors, up to 24 encounters. A source reports rays that meet different parts or end differently from the center ray. Only the Michelson detector combines fields. Realistic mode uses single-bounce mirror reflections in perspective view. The glow in air and the spot brightness are illustrative. Wavelengths outside 380–780 nm use false color.
- Gaussian diameter is measured at 1/e² intensity at the emitting aperture. The half-angle is the signed geometric slope at that radius. Zero gives a flat wavefront and negative values converge. The Gaussian envelope includes diffraction in free space. The uniform profile uses geometric propagation. Clipping samples 317 geometric rays across the specified diameter, excluding Gaussian tails. Small objects can fall between samples.
- The Michelson example follows one output of an ideal 50/50 splitter. It uses paraxial propagation through both surfaces of the input lens, wavefront curvature, optical path and phase at the screen. Geometric rays use Snell's law and wavelength-dependent N-BK7 dispersion. Multiple lens passes or a partially clipped beam with a blocked center switch the detector to ray hits.
- Bandwidth is the full width at half maximum of a narrow Gaussian spectrum. Zero gives full coherence. An optional ideal analyzer projects a common linear polarization. The model omits vector propagation, coating phase, aperture diffraction and the other output port. Detector brightness is relative.

## Project

See the [plan](PLAN.md), [engineering notes](docs/engineering-plan.md), [style and commit guide](STYLE.md) and [third-party inventory](thirdparty/README.md). Original work is available under the [MIT license](LICENSE).
