# viota — Virtual Optical Table

[Style guide and glossary](STYLE.md) · [Engineering plan](docs/engineering-plan.md)

Plan an experiment in a browser. Place mounted optics on a 3D table, check the space they need and follow the light. Take a dimensioned layout and a parts list to the lab.

**Design goal** — A first-time user can build a Michelson interferometer in five minutes. Moving a mounted mirror takes one gesture. Every part remains editable.

## First session

1. **Open a table.** Choose a blank table or an editable Michelson example. Both use the same tools. No account, install or setup wizard.
2. **Place a source.** Preview the assembly, choose a reachable beam height and aim with the pointer or a numeric angle.
3. **Add a beam splitter.** Hover over the beam to center the cube. Flip the reflected arm if needed. The preview shows the mounting holes that would be used.
4. **Build both arms.** Select an outgoing beam and choose **Add return mirror**. Drag along the beam or type an arm length. Use **Match other arm** for the second mirror. Preview the achievable position and any error.
5. **Check the returns.** Place a screen at the output. Show arm A, arm B or both. Compare the positions and angles of the two returns. Follow a missed beam to the point where it was lost.
6. **Check the layout.** Inspect the footprint, overhangs and clearances. Export a top view and parts list. Save the project to open in another browser.

## Editing

Selecting a mirror or lens opens a choice of standard assemblies. Rank options that reach the table's beam height first. Choose the post length and insertion automatically. A later adjustment affects only that assembly. The catalog also offers a base, a post holder with a post and a complete post assembly.

Select a mounted mirror to move the assembly. Open **Parts** to highlight the mirror, mount, fasteners, post, post holder or base. **Replace part** shows compatible choices first and explains why another part would fail. Individual parts can also be assembled by hand.

| Action | Expected behavior |
| --- | --- |
| Place a mirror on a beam | Position the reflective face, then find mounting holes and adjustments that support it. |
| Move a base | Try to keep the optic fixed using available travel. Preview any beam displacement. |
| Match the other arm | Measure to the mirror faces. Move only the selected mirror and respect locks. |
| Change beam height | Preview affected assemblies together. Identify posts that need replacing. |
| Replace a mount | Preserve optical position, orientation and table connections where possible. Show remaining error. |
| Add a custom part | Place a box or cylinder with dimensions, optional sensor plane and connector clearance. Flag unknown mounting details. |

Report **fit** and **alignment** separately. A mounted mirror can miss the beam. A floating mirror can be aligned. Allow clearly marked drafts. Each edit, including a change to several parts, has one undo step.

## Workspace

Keep the 3D table central. Switch between angled, top and side views without losing the selection. Open the **Catalog** to browse pictures or search by name or part number. Show recent items and mounted optics first.

Show relevant actions on selection and precise values in a collapsible inspector. During placement, show the snap target and the requested and achievable values. Selecting a warning frames the affected part. Provide visible controls for placement, measurement, duplicate, delete, lock, frame selection and undo/redo. Support keyboard nudging and Escape to cancel.

### Rendering

Keep **Realistic** and **Fast** one click apart. Default to Realistic and remember the choice in this browser. Offer Fast before detailed assets load.

- **Realistic** should look like a well-lit laboratory photograph. Show machined edges, brushed steel, black anodized mounts, coated glass, reflections and soft shadows where parts touch.
- **Fast** keeps placement responsive on integrated graphics. Simplify shading and fine detail while preserving the visible shape, holes, optical surfaces and readable labels.

Switching modes keeps the camera, selection, measurements, fit, alignment and simulation results. Use arrows and line styles to distinguish outgoing and returning beams. **Save image** exports the current view as a PNG with optional overlays.

## Delivery order

| Milestone | Scope | Exit test |
| --- | --- | --- |
| 0 · One mounted mirror | Validate one Thorlabs assembly. Snap its base, adjust height, inspect the parts and replace a post. Build both rendering modes. | The mirror holds its target through a feasible replacement. An impossible height shows a remedy. The same close-up works in both modes. |
| 1 · Layout planner | Table presets and custom sizes, five Michelson items, manual assembly, measurements, collision and edge checks, undo, local save and export. | Find a deliberate collision and reopen with identical connections. |
| 2 · First public demo | Live beam paths, sampled clipping checks, geometric lengths, screen hits, top view, parts CSV and GitHub Pages build. | Both arms return. Tilting a mirror separates the spots. Matching arms respects locks. |
| 3 · Interference | Optical path difference, ideal coherent signal and a fine displacement scan. | A half-wavelength mirror translation produces one signal period in the ideal case. |
| 4 · Gaussian optics | Beam radius, waist position, focus, thin lenses and spatial interference. | Compare propagation and focus with analytic results. Flag unsupported cases. |
| 5 · Ray bundles | Refracting surfaces, dispersion and detector spot diagrams. | Compare a known lens prescription with an independent reference at several field angles. |

Later, add imperial hardware, cages, rails, stages, reusable assemblies, other manufacturers and local CAD import as experiments need them. Polarization, diffraction, partial coherence and tolerances each need separate validation.

## First usability test

Give five people familiar with optical tables a blank table, a target arm length and a diagram. Offer no instructions about controls. Aim for at least four to place a mounted optic on a beam in 30 seconds and get both returns on the screen in five minutes.

Ask them to identify occupied holes, explain the beam height, fix a collision, replace a post, recover a missed return and export the layout. Resolve common stumbling blocks before expanding the catalog.

## Proposed defaults

Begin with a 600 × 450 mm metric breadboard, a cube beam splitter, mouse and trackpad controls and local saves. Choose the initial beam height after checking the common range of the assemblies. Verify dimensions, asset rights and the project license before publication.
