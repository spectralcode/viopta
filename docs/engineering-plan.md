# viota engineering plan

[Product plan](product-plan.md) · [Style guide and glossary](style-guide.md)

## 1. Reference experiment

Keep two Michelson projects. The ideal one tests the optics independently of catalog revisions. The physical one tests fit and alignment with actual parts.

Use a 600 × 450 mm table. The origin is the front left corner of the top surface. X points right, Y toward the back and Z up. These targets share a beam height. Calculate base positions separately.

| Item | X (mm) | Y (mm) | Optical reference and direction |
| --- | ---: | ---: | --- |
| Source | 112.5 | 187.5 | Emitting aperture toward +X |
| Beam splitter | 287.5 | 187.5 | Splitting plane center, transmit toward +X and reflect toward +Y |
| Mirror A | 437.5 | 187.5 | Reflecting face toward −X |
| Mirror B | 287.5 | 337.5 | Reflecting face toward −Y |
| Screen | 287.5 | 62.5 | Active surface facing +Y |

Both ideal arms measure 150 mm. Either geometric path to the screen measures 175 + 300 + 125 = 600 mm. Show light returning toward the source too.

### Candidate Thorlabs catalog

The [archived Michelson kit](https://www.thorlabs.com/catalogpages/obsolete/2018/EDU-MINT1.pdf#page=5) was discontinued. Verify each candidate with the proposed table and supports.

| Role | Candidate parts | Information to establish before marking the assembly checked |
| --- | --- | --- |
| Table | MB4560/M or a generic metric table | Actual tapped sites, first-hole offsets, clearance holes, thickness and edge limits. The [breadboard catalog](https://www.thorlabs.com/catalogPages/119.pdf#page=2) distinguishes tapped and clearance holes. |
| Mirror, twice | PF10-03-P01 in KM100 | Seat depth, reflective face relative to the post, clear aperture, mounting side, pivot, tilt travel and knob envelope. Check the [mount family](https://www.thorlabs.com/images/Catalog/V19_02_Optomech.pdf#page=66). |
| Beam splitter | CCM1-BS013/M | External envelope, bottom attachment, four port axes, splitting plane orientation, apertures and spectral range. Treat the packaged cube as one purchased item. Verify a current equivalent if necessary. |
| Supports | BA1/M or BA2/M, PH50/M, TR50/M and a second post length | Slot geometry, screw access, post holder bore and depth, usable insertion range, stud removal and hardware for each connection. Compare [base dimensions](https://www.thorlabs.com/catalogpages/V21/88.PDF) and [post options](https://www.thorlabs.com/catalogpages/obsolete/2018/ESK03_M.pdf#page=2). |
| Source | 532 nm reference emitter, then CPS532-C2 and AD11NT with a compatible mount | Emission origin, housing, adapter retention, cable clearance and axis. Require measured or entered beam parameters for Gaussian results. |
| Observation | Virtual screen with a finite active area, then EDU-VS1/M or a checked alternative | Plane, orientation, usable area, supporting hardware and physical thickness. A virtual plane has no physical footprint or procurement entry. |
| Focusing example | LB1471 and LMR1/M | [Lens mounting](https://www.thorlabs.com/catalogPages/154.pdf), retaining ring, thickness and lens orientation. Separate nominal focal length from the full prescription. |

**First check** — Start with the mirror face and work down to the table. The KM100 has a [counterbored interface](https://www.thorlabs.com/catalogpages/v20/295.pdf). Account for stud removal and a cap screw where required. Check thread, length, head clearance, engagement and adjuster access. Repeat for the beam splitter, source and screen. Choose a beam height all assemblies can reach. Change supports if their ranges do not overlap.

## 2. Catalog

Start with only the fields needed by the first real assembly. Add the rest as the experiments require them.

| Data | Record |
| --- | --- |
| Identity | Stable ID, revision, manufacturer, part number, aliases, drawing reference, review status and asset rights. |
| Display | Original geometry in a common scale, local axes, material and optional licensed detail. Generate thumbnails from the same model. |
| Mechanics | Contact surfaces, hole patterns, slots, threads, bores, seats, connection points, joint limits, pivots, locks and required fasteners. |
| Space | Bounding box, tighter solids where needed, intended contacts and access space for tools, fingers and cables. |
| Optics | Surface positions, normals, clear apertures, port roles, supported models, wavelength data, valid ranges and assumptions. |
| Assembly | Editable parts, connections, included hardware, quantities and alternatives. |

Match parts by interfaces and dimensions. Never assume a fit from a name, suffix or visible contact. Adding an equivalent post from another manufacturer should require only catalog data.

Source critical dimensions from drawings and cross-check samples when available. Mark each as checked, approximate or unknown. Bundle vendor assets only with redistribution rights. Future local imports need separate mechanical and optical definitions.

## 3. Placement

Derive part positions, surfaces and clearances from the assembly's position, connections and joint values. Keep the intended alignment target separate so a misplaced optic can miss it.

1. **Target.** A table drop positions the support. A beam drop positions the optical center or mirror face. A part drop targets a compatible connection. Show the target and let the user cycle through nearby choices.
2. **Fit.** Work back from the target. Try allowed orientations, free holes and mounting patterns. Solve slot travel, post insertion and rotations within their ranges. Start with direct geometry for the first assembly.
3. **Check.** Check all fasteners together, hole occupancy, threads, seating, insertion, travel, locks and collisions. Leave fit unchecked if a required dimension is missing.
4. **Rank.** Honor locks and constraints. Minimize beam offset and angular error for a beam drop or base error for a table drop. Break ties by retaining hardware and minimizing movement. Keep the preview stable.
5. **Preview.** Highlight holes, distances and angular error. If needed, offer the nearest fit, alternate hardware or a marked draft. Apply as one edit. Escape cancels.

If the nearest fit gives a 153 mm arm instead of 150 mm, show the 3 mm error and the ideal 6 mm round-trip difference. Leave the beam splitter and other arm in place until explicitly edited.

Check bounding boxes first, then tighter solids. Allow only intended contacts such as a post entering its post holder. Distinguish confirmed collisions, possible overlaps, blocked access, overhangs and unknowns. Report occupied width, depth, height, edge margins and selected clearances. Show bases and access space in the top view.

## 4. Simulation and acceptance tests

### Live beam paths

Trace to the nearest forward optical surface or obstruction. Start with an ideal splitting plane, finite apertures and plane mirrors. Keep source, branch history, direction, distance and termination reason. Trace both outputs on each pass through the beam splitter. Ignore immediate numerical self-hits while allowing real returns. Limit depth and branch count and report truncation.

Sample the beam center, edge and interior to flag possible clipping. Highlight the limiting aperture or obstruction. Continue tracing a missed target without redirecting the ray. Show the two screen positions, separation, relative angle and paths even when the hits coincide.

**Tests** — The reference returns coincide. Moving mirror B away by 5 mm adds 10 mm to its round trip. A 1 mrad tilt deflects its return by 2 mrad in the tilt plane. Blocking one arm leaves one contribution. A smaller aperture can clip the edge while passing the center.

### Ideal coherent signal

Calculate optical path length per branch. Document medium, wavelength and phase conventions. Combine complex amplitudes with a consistent [lossless beam splitter model](https://www.pas.rochester.edu/~howell/mysite2/Tutorials/Beamsplitter2.pdf) and mirror phases. Report normalized intensity only for overlapping monochromatic beams of equal polarization until other cases are supported.

**Tests** — In the ideal air model, [axial mirror motion doubles the round-trip change](https://web.mit.edu/2.710/OldFiles/Fall06/2.710-wk7-b-sl.pdf#page=65). At 532 nm, moving 133 nm takes a maximum to a minimum and 266 nm restores it. Check conservation across both outputs and loss of modulation with one arm blocked. Label virtual scans independently of mount travel and resolution.

### Gaussian propagation and spatial interference

Propagate a circular fundamental Gaussian with specified wavelength, waist radius and position using [ABCD matrices](https://www.rp-photonics.com/abcd_matrix.html). Show the 1/e² intensity radius, waist position and Rayleigh range. Flag visual exaggeration, truncation and unsupported off-axis or astigmatic cases. Account for amplitude, relative phase, tilt, curvature and Gouy phase in spatial fringes.

**Tests** — At one Rayleigh range, expect √2 times the waist radius. Check thin-lens focus independently. Equal collinear plane waves give uniform intensity. Check fringe spacing for a small crossing angle.

### Ray bundles and real lenses

Use surface prescriptions and dispersion. Trace refraction, total internal reflection and apertures. Show intercepts, centroid and RMS spot radius at a named detector plane. Keep [geometric blur](https://wp.optics.arizona.edu/jgreivenkamp/wp-content/uploads/sites/11/2018/12/201-202-25-Aberrations.pdf#page=11) separate from diffraction and coherent intensity.

**Tests** — Check normal incidence, an oblique ray through a parallel plate, the critical angle and independent singlet intercepts. Increase sampling until spot size converges within a documented tolerance.

## 5. Browser and rendering

Start with TypeScript, Vite, native HTML controls, CSS and one Three.js [WebGL 2 renderer](https://threejs.org/docs/pages/WebGLRenderer.html). Explain how to enable WebGL 2 if unavailable. Both modes require it. Add a UI framework only if it simplifies the actual interface.

Use one project, one scene and one camera. Apply two small sets of rendering options to the same parts. Keep the simulation and fit calculations in plain functions using full precision. Use the same selection geometry in both modes. Keep preview state separate from committed edits. Move expensive ray calculations to a worker only if measured latency warrants it. Discard stale results.

| Setting | Realistic | Fast |
| --- | --- | --- |
| Materials | [Physically based materials](https://threejs.org/docs/pages/MeshStandardMaterial.html) with distinct roughness for steel, anodized metal and mirror coatings. Use [transmission](https://threejs.org/docs/pages/MeshPhysicalMaterial.html) on glass. | Simple opaque shading and lightly tinted transparent optics. |
| Lighting | A procedurally lit room, one cached [shadow map](https://threejs.org/manual/pages/shadows.html) and screen-space ambient occlusion on opaque hardware. Refresh steel post reflections after layout edits. | Ambient and directional light. No shadow maps or transmission passes. |
| Detail | Beveled edges, machined recesses, readable adjusters and subtle surface texture. | Keep outlines, mounting holes and clear apertures. Omit cosmetic detail. |
| Resolution | Antialiased image with a [cap on total pixels](https://threejs.org/manual/pages/responsive.html). | Render at most one pixel per CSS pixel. Keep text at native resolution. |

Share repeated meshes and [instance table holes](https://threejs.org/docs/pages/InstancedMesh.html). [Render on demand](https://threejs.org/manual/pages/rendering-on-demand.html). Read the browser preference before requesting detailed assets. Skip those downloads in Fast and release unused GPU resources on a switch. Use Fast if detailed assets fail to load. Keep the control visible.

Use environmental reflections first. They approximate the room. A mirror needs a separate [reflection pass](https://threejs.org/docs/pages/Reflector.html) to show nearby parts accurately. Evaluate that cost on the first mirror before extending it. Visual reflections never drive optical calculations. Export the current view as PNG without editor controls. Let the user hide beam and measurement overlays.

### Rendering checks

- **Appearance** — Compare a fixed close-up of the first assembly with a reference photo at a similar angle. Check steel highlights, black mount detail, glass edges and contact shadows. In a full-table view check silhouettes, holes and beam readability.
- **Consistency** — Toggle modes with a mirror selected. Compare camera, selection, part positions, occupied holes, clearances, beam hits and path lengths. The project file and undo history must stay unchanged.
- **Speed** — Test both modes on the same integrated GPU at 1920 × 1080 with 50 mounted optics and live paths. Record the device and browser. Aim for at least 30 frames/s during a drag in Fast and a path update within 100 ms. Verify a fresh Fast load skips detailed assets and an idle view stops drawing.
- **Add** — In each mode, open the confocal example on a fresh page. The first click on **Add** should show searchable previews without a WebGL draw. Start placing a post assembly and click **Add** again. Verify that only the pending assembly disappears and the original scan returns.

## 6. Files and release

- Save versioned `.viota.json` files with table, part revisions, instance IDs, dimensions, joints, connections, locks, optical inputs, annotations and custom definitions. Validate before replacing a project. Flag missing parts or changed dimensions. Autosave locally with [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology) and report failures.
- Group parts CSV by manufacturer and number. Distinguish included hardware, unresolved fittings and virtual items. Annotate the top view with scale, axes, holes and units. Include assumptions and skipped checks in layout reports.
- Test the optics above, incompatible threads, hole occupancy, slot and insertion limits, locks, allowed contact, collisions and catalog revisions. Test the Michelson workflow, undo/redo, failed replacements, file recovery and round trips in Chromium, Firefox and WebKit. Check mouse and trackpad behavior on hardware.
- Build a static site for [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). Set the [Vite base](https://vite.dev/guide/static-deploy) to the repository path, e.g. `/viota/`. Bundle the catalog locally. Use URL fragments for examples. Keep runtime free of backend services, vendor requests and secrets.
- Run type checks, tests, catalog validation and a production build. Check cold load, asset size, examples, workers and reload under the repository path. Publish the tested build with [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) when ready.
