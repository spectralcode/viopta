# viota — Virtual Optical Table

Arrange optical assemblies on a metric table in your browser and explore a Michelson interferometer. Open `dist/viota.html` after building for a standalone version that runs locally with WebGL 2.

## Try it

1. Drag the mounted mirror to another grid position. Drag the height label or edit **Center height**. Select the post under **Parts** to compare replacements.
2. Set **Beam height**, then choose **Add** and select a mirror or lens. Pick a support and click on the table. You can also place a base or post assembly first and use **Add optic to this assembly**.
3. Use **Mount rotation** to turn the head in 45° steps, drag the slider or enter an angle. Press **R** or **Shift+R** for a quarter turn of the whole assembly, including during placement. The base stays on the 25 mm grid.
4. Choose **Add → Light source**. Click a wavelength preset or enter one from 350 to 2000 nm. Adjust power, profile, diameter and beam half-angle. Open **Direction and spectrum** for elevation, spectral bandwidth and linear polarization. **Beam path** hides or shows the light in air while keeping the spots.
5. Open **Michelson**. An LB1471 focuses the beam before the splitter. The unequal arms return waves with different curvatures, creating concentric fringes. Drag a mirror knob in the inspector or on the back of the mount. Hold Shift for finer motion. Set mirror B's Y position to 337.5 mm with zero tilt to compare equal arms.
6. Increase **Beam diameter** beside the detector to see where clipping starts. Try **Edit source** to change color and fringe spacing. Select the screen to add a linear analyzer. **Reset demo** restores the example. **Exit demo** returns to the previous table.
7. Drop a lens on the beam to align its axis automatically. For a lens already on the table, select **Align lens to beam**. **Fit beam** magnifies small spots and fine fringes in the detector. Turn it off to see the entire 25.4 mm screen.
8. Select **Mirror A · PT1** in the detector. The micrometer faces the right table edge, away from the beam splitter. Drag the drum, use the slider or enter a displacement in µm. Hold Shift while dragging for fine motion. **Center stage** returns to mid-travel. Positive travel lengthens arm A, reducing the displayed B − A path difference.

At 532 nm, **+λ/4** moves the mirror 0.133 µm and adds 0.266 µm to its round trip. With aligned equal arms the center switches from bright to dark. A second step restores the bright center. The simulation permits finer steps than the physical micrometer graduations.

Drag empty space to orbit, right drag to pan and scroll to zoom. **F** frames the selection. Arrow keys move one grid step. Escape cancels placement. Switch between **Realistic** and **Fast** at any time. **Save image** downloads a PNG. Only the rendering mode persists across reloads.

## Run locally

Use Node.js 22.16 or later in the 22.x line and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for the mechanical and optical checks. `npm run build` type-checks and writes a static site to `dist/`. Use `npm run preview` to test that build. The relative asset URLs support a GitHub Pages project path.

## Model limits

- The table has a 25 mm grid and a 12.5 mm border. Slotted bases bolted directly to the table use two M6 × 20 mm screws with ISO 7089 flat washers. Collision checks cover base footprints and the full travel of the PT1 carriage and drum. Check hardware fit, thread engagement and hand clearance separately.
- Mirror A uses the standard Thorlabs PT1 with ±12.7 mm of ideal travel from center. Mirror B stays fixed. The model assumes two recessed M6 table screws and a transverse BA1/M base fastened to the imperial carriage with two 1/4-20 screws and washers. X and Y locate the post at mid-travel. The geometry is approximate and omits backlash, wobble and readout error.
- The free table traces each source independently through spherical lenses and plane mirrors, up to 24 encounters. A source reports rays that meet different parts or end differently from the center ray. Only the Michelson detector combines fields. Realistic mode uses single-bounce mirror reflections in perspective view. The glow in air and the spot brightness are illustrative. Wavelengths outside 380–780 nm use false color.
- Realistic mode integrates scattered light through the beam volume. Its width follows the propagated envelope, with a small minimum width for visibility. For clipped and uniform beams the renderer samples the transverse field halfway along each segment. Fast mode uses a single sample and an idealized profile. Both use the same detector calculation.
- Gaussian diameter is measured at 1/e² intensity at the emitting aperture. The half-angle is the signed geometric slope at that radius. Zero gives a flat wavefront and negative values converge. Clipping counts sample 317 geometric rays within the diameter using Snell's law and wavelength-dependent N-BK7 dispersion. Small objects can fall between samples.
- The Michelson detector combines two complex scalar fields at one output of an ideal 50/50 splitter. Each lens pass includes both surface powers, glass thickness and optical path. Wavefront curvature and Gouy phase follow a Gaussian reference. Uniform profiles and aperture diffraction use scaled Fresnel propagation on a 128 × 128 grid. The screen averages fine fringes over a finite pixel and reduces exposure at tight foci.
- Bandwidth is the full width at half maximum of a narrow Gaussian spectrum. Zero gives full coherence. An optional ideal analyzer projects a common linear polarization. Detector brightness is relative. The paraxial model loses accuracy at large angles, strong aberrations and sharp aperture edges. It omits vector propagation, coating phase and the other output port.

## Project

See the [plan](PLAN.md), [engineering notes](docs/engineering-plan.md), [style and commit guide](STYLE.md) and [third-party inventory](thirdparty/README.md). Original work is available under the [MIT license](LICENSE).
