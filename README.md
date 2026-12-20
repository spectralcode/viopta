# viota — Virtual Optical Table

Arrange optical assemblies on a metric table in your browser and explore a Michelson interferometer. Open `dist/viota.html` after building for a standalone version that runs locally with WebGL 2.

## Try it

1. Drag the mounted mirror to another grid position. Drag the height label or edit **Center height**. Select the post under **Parts** to compare replacements.
2. Set **Beam height**, then choose **Add** and select a mirror or lens. Pick a support and click on the table. You can also place a base or post assembly first and use **Add optic to this assembly**.
3. Switch between **Realistic** and **Fast** at any time. Drag empty space to orbit, right drag to pan and scroll to zoom. **F** frames the selection. Arrow keys move one grid step. Escape cancels placement.
4. Open **Michelson** for the separate example. The two aligned mirrors return spherical waves with different curvatures, creating concentric rings. Drag the pitch or yaw knob in the inspector or on the back of a mounted mirror. Hold Shift for finer motion. Set mirror B's Y position to 337.5 mm with both tilts zero to compare equal arms.
5. Increase **Beam half-angle** to see clipping at the beam splitter and screen. **Reset demo** restores the example. **Exit demo** returns to the previous table.
6. **Save image** downloads a clean PNG. Only the rendering mode persists across reloads. Project file saving is planned.

## Run locally

Use Node.js 22.16 or later in the 22.x line and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for the mechanical and optical checks. `npm run build` type-checks and writes a static site to `dist/`. Use `npm run preview` to test that build. The relative asset URLs support a GitHub Pages project path.

## Model limits

- The table has a 25 mm grid and a 12.5 mm border. The base center snaps to grid points. Only base footprints are checked for collisions. The drawing-based models and post travel limits are approximate. Verify fasteners and physical clearances before building.
- The example follows the detector port of an ideal 50/50 splitter. It samples 317 rays per arm from an expanding coherent 532 nm point source. Clipping counts are geometric samples. Small obstructions may fall between samples. Other hardware uses approximate outlines.
- The screen sums two spherical fields using the reflected source positions. It assumes equal polarization and coherence. Diffraction, coating phase and partial coherence are omitted. Tilt is an angle control, with illustrative knob rotation.
- When a catalog lens intercepts the beam, viota traces the two spherical N-BK7 surfaces with a refractive index of 1.51947 at 532 nm. The display switches to ray hits because the two-source phase model no longer applies. The simulation runs in the Michelson example. The free table is for layout.

## Project

See the [plan](PLAN.md), [engineering notes](docs/engineering-plan.md), [style and commit guide](STYLE.md) and [third-party inventory](thirdparty/README.md). Original work is available under the [MIT license](LICENSE).
