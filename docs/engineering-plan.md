# viopta project plan

[User guide](../README.md) · [Style guide and glossary](style-guide.md)

**Design goal** — A first-time user can build a Michelson interferometer in five minutes. Moving a mounted mirror takes one gesture. Every part remains editable.

## Architecture

The project owns the layout and settings. Catalog data defines part dimensions. Derive geometry from both. Examples are editable projects that use the same [simulation](../src/simulation.ts) as a blank table.

Placement, rendering and tracing use the project's table size. [Alignment](../src/alignment.ts) uses the tracer to check proposed edits. Loading a project and building its parts list require no ray tracing. The [dependency test](../tests/layers.test.mjs) checks the direction of imports across the app.

Return plain data from the simulation so the same solver can run in a worker. The view can paint an intermediate scan during a drag. Only a completed result for the current layout updates editing controls.

Keep `viopta.html` self-contained. Measure an interaction before adding acceleration. Run the same calculation when workers are unavailable. Document assumptions in [Optical models](physics.md) as models change and add a reference test for each new prediction.

## Usability test

Give five people familiar with optical tables a blank table, a target arm length and a diagram. Offer no instructions about controls. Aim for at least four to place a mounted optic on a beam in 30 seconds and get both returns on the screen in five minutes.

Ask them to identify occupied holes, explain the beam height, fix a collision, replace a post, recover a missed return and export the layout. Resolve common stumbling blocks before expanding the catalog.

## Michelson reference

Use this ideal geometry to test the optics independently of the mounted example. Check fit and alignment separately.

Use a 600 × 450 mm table. The origin is the front left corner of the top surface. X points right, Y toward the back and Z up. These targets share a beam height. Calculate base positions separately.

| Item | X (mm) | Y (mm) | Optical reference and direction |
| --- | ---: | ---: | --- |
| Source | 112.5 | 187.5 | Emitting aperture toward +X |
| Beam splitter | 287.5 | 187.5 | Splitting plane center, transmit toward +X and reflect toward +Y |
| Mirror A | 437.5 | 187.5 | Reflecting face toward −X |
| Mirror B | 287.5 | 337.5 | Reflecting face toward −Y |
| Screen | 287.5 | 62.5 | Active surface facing +Y |

Both ideal arms measure 150 mm. Either geometric path to the screen measures 175 + 300 + 125 = 600 mm. Show light returning toward the source too.

### Compatibility references

Use the former Michelson kit (Ref. EDU-MINT1) for comparison. Check each interface independently before claiming a fit.

| Role | Comparison codes or specifications | Information to establish before marking the assembly checked |
| --- | --- | --- |
| Table | MB4560/M or a generic metric table | Actual tapped sites, first-hole offsets, clearance holes, thickness and edge limits. Distinguish tapped and clearance holes. |
| Mirror, twice | PF10-03-P01 in KM100 | Seat depth, reflective face relative to the post, clear aperture, mounting side, pivot, tilt travel and knob envelope. |
| Beam splitter | CCM1-BS013/M | External envelope, bottom attachment, four port axes, splitting plane orientation, apertures and spectral range. Treat the packaged cube as one purchased item. Verify a current equivalent if necessary. |
| Supports | BA1/M or BA2/M, PH50/M, TR50/M and a second post length | Slot geometry, screw access, post holder bore and depth, usable insertion range, stud removal and hardware for each connection. |
| Source | 532 nm reference emitter, then CPS532-C2 and AD11NT with a compatible mount | Emission origin, housing, adapter retention, cable clearance and axis. Require measured or entered beam parameters for Gaussian results. |
| Observation | Virtual screen with a finite active area, then EDU-VS1/M or a checked alternative | Plane, orientation, usable area, supporting hardware and physical thickness. A virtual plane has no physical footprint or procurement entry. |
| Focusing example | LB1471 and LMR1/M | Lens mounting, retaining ring, thickness and lens orientation. Separate nominal focal length from the full prescription. |

The KM100 has a counterbored interface. Check stud removal, cap screw engagement, head clearance and adjuster access. Choose a beam height within the common range of the assemblies.

## Placement

Match parts by interfaces and dimensions. Never assume a fit from a name, suffix or visible contact. Adding an equivalent post should require only catalog data.

Source critical dimensions from drawings and cross-check samples when available. Mark each as checked, approximate or unknown. Bundle vendor assets only with redistribution rights. Future local imports need separate mechanical and optical definitions.

Derive part positions, surfaces and clearances from the assembly's position, connections and joint values. Keep the intended alignment target separate so a misplaced optic can miss it.

- Position a support on the table or an optical surface on a beam. Check all fasteners together, hole occupancy, threads, seating, insertion, travel and collisions. Allow intended contacts such as a post entering its holder.
- Prefer compatible hardware that preserves alignment. Preview errors and alternatives before applying a change. One edit takes one undo step. Escape cancels.
- If the nearest fit gives a 153 mm arm instead of 150 mm, show the 3 mm error and the ideal 6 mm round-trip difference. Leave the beam splitter and other arm in place until explicitly edited.

## Optical acceptance tests

Run `npm test -- validation.test.mjs` for the [analytical checks and published measurements](physics.md#quantitative-validation).

- **Beam paths** — The reference returns coincide. Moving mirror B away by 5 mm adds 10 mm to its round trip. A 1 mrad tilt deflects its return by 2 mrad in the tilt plane. Blocking one arm leaves one contribution. A smaller aperture can clip the edge while passing the center.
- **Interference** — In the ideal air model, [axial mirror motion doubles the round-trip change](https://web.mit.edu/2.710/OldFiles/Fall06/2.710-wk7-b-sl.pdf#page=65). At 532 nm, moving 133 nm takes a maximum to a minimum and 266 nm restores it. Check conservation across both outputs and loss of modulation with one arm blocked. Label virtual scans independently of mount travel and resolution.
- **Gaussian beams** — At one Rayleigh range, expect √2 times the waist radius. Check thin-lens focus independently. Equal collinear plane waves give uniform intensity. Check fringe spacing for a small crossing angle.
- **Ray bundles** — Check normal incidence, an oblique ray through a parallel plate, the critical angle and independent singlet intercepts. Increase sampling until spot size converges within a documented tolerance.

Check the [beam splitter phase convention](https://www.pas.rochester.edu/~howell/mysite2/Tutorials/Beamsplitter2.pdf) and distinguish [geometric blur](https://wp.optics.arizona.edu/jgreivenkamp/wp-content/uploads/sites/11/2018/12/201-202-25-Aberrations.pdf#page=11) from diffraction and coherent intensity.

## Rendering

| Setting | Realistic | Fast |
| --- | --- | --- |
| Materials | [Physically based materials](https://threejs.org/docs/pages/MeshStandardMaterial.html) with distinct roughness for steel, anodized metal and mirror coatings. Use [transmission](https://threejs.org/docs/pages/MeshPhysicalMaterial.html) on glass. | Simple opaque shading and lightly tinted transparent optics. |
| Lighting | A procedurally lit room, one cached [shadow map](https://threejs.org/manual/pages/shadows.html) and screen-space ambient occlusion on opaque hardware. Refresh steel post reflections after layout edits. | Ambient and directional light. No shadow maps or transmission passes. |
| Detail | Beveled edges, machined recesses, readable adjusters and subtle surface texture. | Keep outlines, mounting holes and clear apertures. Omit cosmetic detail. |
| Resolution | Match the canvas to device pixels with antialiasing and a [cap on total pixels](https://threejs.org/manual/pages/responsive.html) of 3840 × 2160. | Match device pixels up to a total of 2560 × 1440. Keep text at native resolution. |

### Rendering checks

- **Appearance** — Compare a fixed close-up of the first assembly with a reference photo at a similar angle. Check steel highlights, black mount detail, glass edges and contact shadows. In a full-table view check silhouettes, holes and beam readability. Switch examples and check that all posts show their reflections on the first Realistic frame.
- **Consistency** — Toggle modes with a mirror selected. Compare camera, selection, part positions, occupied holes, clearances, beam hits and path lengths. The project file and undo history must stay unchanged.
- **Speed** — Test both modes on the same integrated GPU at 1920 × 1080 with 50 mounted optics and live paths. Record the device and browser. Aim for at least 30 frames/s during a drag in Fast and a path update within 100 ms. Verify a fresh Fast load skips detailed assets and an idle view stops drawing.
- **Confocal image** — Open the example and check that the first frame shows the setup, beams and scan together. Edit the pinhole, exit and reopen. Check that the original scan returns. Drag the XYZ stage, pinhole and tube lens. Change the pinhole diameter and offsets. Check that each adjustment updates the image at the same resolution during movement and at rest. Pause, then release and compare the final scan and center signal with a typed position. Repeat with both channels on the mature root.
- **Add** — In each mode, open the confocal example on a fresh page. The first click on **Add** should show searchable previews without a WebGL draw. Move a pending lens across the return beam. Check the image before placement. Click **Add** again and verify the original scan returns.

## Development checks

While editing, preview visual changes in the browser or run the closest test. Check affected features before finishing. Use `npm test` for changes that span the app. GitHub runs the full suite on pushes and pull requests.

- `npm test -- lenses.test.mjs` runs one file from `tests/`.
- `npm test -- --test-name-pattern="adding a detector" microscope.test.mjs` runs matching tests in one file.
- `npm test -- --watch lenses.test.mjs` reruns the file as you edit.

## Release checks

- Test the Michelson workflow, undo, redo, failed replacements, file recovery and round trips in Chromium, Firefox and WebKit. Check mouse and trackpad behavior on hardware.
- On a phone and tablet, check that Michelson opens with the inspector collapsed. Expand it, change views via **…** and enter first-person view with the pulsed laser. Knock a mirror away and switch lasers twice. Check that the mirror stays displaced until **Restore setup**. Walk while aiming, release each thumb independently and rotate the device. Check placement, fine knob adjustments, cancel and undo. On desktop check the single mirror and laser pointer defaults.
- Run the tests and production build. Verify that a confocal scan gives the same final signal with workers enabled and blocked. Check cold load, file size, all examples, [subdirectory deployment](https://vite.dev/guide/static-deploy) and the offline build.

## Future work

Start with a measurable question. Extend the existing model, check a reference case and expose the result through the same controls for custom projects and examples. During review, identify what the change simplified.

- Compare swept OCT reconstruction with measured spectra and processing settings. Test confocal widths with matched objective and sample data.
- Extend clearance checks to connectors and fixture interfaces as real layouts require them. Validate tolerances separately.
- Benchmark interaction latency on the target device before adding GPU or WebAssembly code.

## Preparing a build

Use **Beam height → Also match existing optics** to preview post and holder swaps. Check fixed or unreachable parts before applying the change.

Use **Add → Custom mechanical part** for an opaque block or a local STL. Use millimeters and Z up. The import centers XY, puts the lowest vertex on the table and embeds the triangles in the saved project. A file can contain up to 10,000 triangles and 5 MB. The editor uses a rotated bounding box for fit. A cached hierarchy of bounding boxes skips distant triangles. Rays still intersect the original faces, including after a move or rotation. A partially obscured beam can deviate without a full wave calculation around the mesh.

Use **File → Assembly plan** for numbered positions, the SVG top view and the parts CSV. Numbers match beam readings. Blue outlines show reserved footprints, including stage travel. Required quantities include fasteners even when the current position leaves a hole unoccupied. Kits are listed as subassemblies. Check the mounting warnings, manufacturer drawings, connector clearance and screw engagement before building.
