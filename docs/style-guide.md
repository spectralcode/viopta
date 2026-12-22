# viopta style guide

[Project plan](engineering-plan.md)

Choose the shortest clear solution that preserves correctness. Apply this guide to the interface, code, tests, examples and documentation.

## Code

- Start with a function and plain data. Add a layer or dependency only when it removes more complexity than it adds.
- Keep each fact in one place. Derive the view, parts list and simulation inputs from the project. Keep rendering preferences outside it.
- Put dimensions and part differences in catalog data. Share behavior across equivalent parts.
- Use strict TypeScript, named exports and the default Prettier format. Use `camelCase` for values and functions, `PascalCase` for types and `kebab-case` for source files.
- Name actions with verbs such as `placeAssembly` and `replacePart`. Use the glossary for nouns. Spell out names unless a standard symbol is clearer.
- Keep formulas readable. Comment on physical assumptions, units or surprising decisions. Test a known result and the boundary that could break it.

## Interface

- Keep the table in view. Show the common action first and details on selection. Prefer one control for one decision.
- Use native controls, one system font and a 4 px spacing scale. Use 4 px corners for controls and 6 px corners for panels.
- Use `#0e639cff` for primary actions. Use the shared theme colors for surfaces, text and selection. Give optical paths and warnings distinct marks and text.
- Write **viopta** in lowercase. Use US English, sentence case and short verb labels such as **Add mirror**, **Replace part** and **Save image**.
- Explain the problem and give a next step. “The post is 5 mm too short. Choose a longer post.”
- Keep the rendering control visible. **Realistic** and **Fast** change appearance only. Keep the same tools, controls and results.

## Glossary

Use these terms in labels, project files and code. Add a term here when introducing a new concept. Use generic component names. Prefix comparison codes with **Ref.** in the interface and keep existing project IDs stable. Omit company names, logos and the viopta name from component models, previews and labels. Preserve required license notices and credits.

| Term | Code | Meaning |
| --- | --- | --- |
| Compatibility reference | `reference` | Code for comparing nominal dimensions or function. Physical compatibility requires independent verification. |
| Project | `project` | Experiment, including its layout and optical settings. |
| First-person view | `firstPerson` | Walk or run across the table, jump onto assemblies, aim a laser pointer, carry assemblies and turn adjustment knobs. |
| Combo | `combo` | Consecutive pulses hitting the same airborne assembly. The launch counts as the first hit. A miss, a different target or landing breaks the streak. |
| Recoil | `recoil` | A pulse fired in midair pushes the player opposite the aim direction. Aim down for extra height. |
| Double jump | `canDoubleJump` | Press Space again in midair for one extra jump before landing. |
| Laser pointer | `pointer` | Temporary handheld beam in first-person view. It leaves project sources and measurements unchanged. |
| Pulsed laser | `pulse` | A first-person sandbox tool. Impacts temporarily displace assemblies without editing the project. |
| Measurement | `measurement` | Display chosen with **Measure**. Its input comes from the parts on the table. |
| Ghost image | `ghostImage` | Image reconstructed from camera positions paired with bucket detections. |
| Photon-pair source | `SPDC` | A pumped crystal produces correlated signal and idler photons by spontaneous parametric down-conversion. |
| Time-tagging camera | `TimeCamera` | Records signal photon arrival times and positions. |
| Bucket detector | `Bucket` | Single-pixel detector that records arrival times of transmitted idler photons. |
| Leaf sample | `GhostLeaf` | Synthetic sorghum or fern leaf with spatially varying infrared transmission. |
| Raw coincidences | `pairs` | Camera counts matched to bucket events within the timing window, including chance matches. |
| Corrected transmission | `transmission` | Estimated percentage transmitted after subtracting chance matches and dividing by an open-beam reference. |
| Coincidence window | `gatePs` | Full time interval in ps accepted around the selected detection delay. |
| Interferogram | `Interferogram` | Intensity image on a screen, including interference between overlapping paths. |
| OCT signal | `OCT signal` | Balanced signal over one sweep and the reconstructed A-scan. |
| Line-field OCT | `Line-field OCT` | Spectral-domain OCT with simultaneous acquisition along a line on a 2D sensor. |
| AO spectral OCT | `AO spectral OCT` | Point-scanning spectral-domain OCT with adaptive optics and a fiber spectrometer. |
| Axial resolution | `resolutionUm` | Full width at half maximum of an isolated reflector’s OCT amplitude in air after spectral windowing, in µm. |
| Flip mirror | `flipOut` | Inserted for OCT. Lifted for the femtosecond laser and wavefront sensor. |
| AO correction | `correctionPct` | Fraction of the calibrated wavefront correction held by the deformable mirror. |
| Axial focus shift | `defocusUm` | Nominal focus displacement in the model eye, in µm. |
| Extra optical path | `fiberTrimMm` | One-way optical path of the sample fiber relative to the reference fiber, in mm. |
| B-scan | `depth` | Section of optical depth versus lateral position along the line. |
| Water-infiltrated leaf | `infiltrated` | OCT sample in which water fills the leaf’s air spaces, reducing scattering at internal boundaries. |
| Field of view (FOV) | `spanMm` | Sample width imaged by the camera rows through the return optics. |
| Illumination | `illuminationMm` | Full 1/e² width of the line at the sample. |
| Focus | `focusMm` | Line-field OCT beam waist position in air relative to the nominal surface, positive into the sample. |
| Lateral | `lateralMm` | Estimated intensity FWHM of a point reflector along the line at the nominal surface. |
| Galvo angle | `scanDeg` | Mechanical angle in degrees. The in-plane reflected beam turns twice as far. |
| Groove density | `grooves` | Grating lines per millimeter. |
| Pixel pitch | `pixelUm` | Distance between neighboring camera pixel centers in µm. |
| Confocal image | `Confocal image` | Optical section measured through each fluorescence detection path. |
| Optical tweezers | `tweezers` | Portable kit that focuses a laser to trap particles on a moving sample stage. |
| Cage plate | `cageSlide` | Mount that slides along cage rods between mechanical stops. Its support sets the rod direction. |
| Trap camera | `Trap camera` | Live image and particle measurements for the optical tweezers. |
| Trap stiffness | `stiffness` | Approximate lateral restoring force per unit displacement near focus, in pN/µm. |
| Layout | `layout` | Positions, orientations and connections of parts on the table. |
| Table | `table` | Mounting surface. A breadboard is one type of table. |
| Table size | `table.width`, `table.depth` | Width along X and depth along Y in millimeters, saved with the project. |
| Background | `background` | Local 3D view preference. **Auto** follows the theme gradient. |
| Catalog | `catalog` | Available parts and assemblies. |
| Part | `part` | One item, such as a mirror, post or screw. |
| Custom mechanical part | `custom` | Opaque block or imported STL. The project stores the name, dimensions and any mesh vertices in millimeters. |
| Assembly | `assembly` | Connected parts that move together and can be edited individually. |
| Assembly plan | `assemblyPlan` | Numbered positions, parts and mounting checks for the current layout. The drawing and parts list use the same numbers. |
| Translation arrows | `moveArrows` | Blue arrows that move the assembly parallel to the table holes along X or Y. |
| Fine translation | `fineStepMm`, `fineScale` | Move an assembly between grid positions in 1 µm steps or drag at one-tenth speed. |
| Optic | `optic` | A part that acts on light, such as a lens, mirror or beam splitter. |
| Focal length | `focalLengthMm` | Signed focal length. Positive converges and negative diverges. Generic lenses use the entered value. Glass singlets list a nominal value and focus according to their surfaces and wavelength. |
| Focusing optic | `focusingOptic` | Objective or positive lens that focuses excitation on the sample and collects fluorescence. |
| Objective | `objectives` | Microscope lens that focuses excitation and collects fluorescence. Its nominal magnification assumes the design tube lens. |
| Numerical aperture | `na` | Light acceptance of the focusing optic. Display as NA. |
| Working distance | `workingDistanceMm` | Distance from the objective face to the focused sample. |
| System magnification | `magnification` | Transverse scale from sample to image. For a collimated relay, divide the tube lens focal length by the focusing optic's focal length. |
| XYZ stage | `xyzStage` | Three-axis stage supporting the fluorescent sample. |
| Sample | `specimen` | Simulated material on the slide. The default is an Arabidopsis root tip. |
| Arabidopsis root tip | `root` | Simulated longitudinal section through the protective root cap and the region of dividing cells (meristem). A fluorescent label outlines cell walls. |
| Mature Arabidopsis root | `mature` | Longitudinal section of a light-exposed root with elongated cells and a central vascular cylinder (stele). |
| Fluorescent label | `labelNm` | Model fluorophore identified by its excitation peak in nm. Show excitation → emission. |
| Filter band | `bandNm` | Lower and upper edges in nm. A bandpass transmits between them. A dichroic changes between reflection and transmission across them. |
| Channel splitter | `Channel` | Shortpass dichroic that reflects longer wavelengths into a separate detection path. |
| Detection channel | `detectorScans` | Signal collected by one physical detector through the optics in its path. |
| Chlorophyll autofluorescence | `chlorophyll` | Red light emitted by chlorophyll without an added label. The model includes it in the light-exposed mature root stele and treats the weak tip signal as zero. Other autofluorescence is omitted. |
| Sample focus | `focusUm` | Sample displacement along the stage X axis, in µm. |
| Scan width | `scanWidthUm` | Width of a square optical section, in µm. |
| Fluorescent beads | `beads` | Spheres with fluorescent shells at different depths for comparing optical sections. |
| Point targets | `points` | Flat calibration slide for testing alignment and resolution. |
| Transverse position | `stageYUm`, `stageZUm` | Horizontal and vertical positions across the test slide, in µm. |
| Pinhole diameter | `pinholeUm` | Diameter of the detection aperture, in µm. |
| Horizontal offset | `offsetUm` | Horizontal shift of the pinhole from its mount center, in µm. |
| Vertical offset | `verticalUm` | Vertical shift of the pinhole from its mount center, in µm. |
| Axial offset | `axialUm` | Shift of the pinhole along its optical axis, in µm. |
| Display gain | `scanGain` | Brightness multiplier for the scan preview. Leaves the relative signal unchanged. |
| Airy unit | `airy` | Diameter of the first dark ring at the pinhole plane for the emission wavelength. |
| Mount | `mount` | Holds an optic. A mirror mount may also adjust its tilt. |
| Adjustment knob | `knob` | Turn with circular arrows to adjust mirror tilt, stage travel or pinhole offset. Hold Shift for fine adjustment. |
| Post | `post` | Supports a mount and sets its height. |
| Post holder | `postHolder` | Grips the post at the chosen height and rotation. |
| Base | `base` | Attaches the assembly to the table. |
| Flat washer | `washer` | Ring between a screw head and a base slot. |
| Mount rotation | `rotationRad` | Direction of the post and mount relative to the starting direction. For a bare post, show **Post rotation**. |
| Base rotation | `baseRotationRad` | Orientation of the base on the grid. Turning the assembly turns the post and mount too. |
| Fit | `fit` | Whether the assembly can be attached without a collision. |
| Alignment | `alignment` | How closely the optic or beam matches its target position and direction. |
| Clearance | `clearanceMm` | Free distance between surfaces. |
| Source | `source` | Emits a beam. |
| Wavelength | `wavelengthNm` | Center wavelength of the source. |
| Sweep span | `sweepNm` | Full wavelength range traversed in one sweep. |
| Sweep rate | `sweepRateKhz` | Sweeps per millisecond, displayed in kHz. |
| Active sweep | `dutyPercent` | Percentage of the sweep period spent acquiring data. |
| Sweep law | `linearK` | Linear in wavenumber k when true and wavelength λ otherwise. |
| Power | `powerMw` | Optical power emitted by the source in milliwatts. |
| Beam diameter | `diameterMm` | Nominal diameter at the source or inspection point, measured at 1/e² intensity for a Gaussian. |
| Bandwidth | `bandwidthNm` | Full spectral width at half maximum. For swept sources this is the instantaneous linewidth. |
| Elevation | `elevationDeg` | Angle of the source above the table plane. |
| Linear polarization | `polarizationDeg` | Source polarization angle relative to the horizontal. |
| Fast axis | `plateDeg` | Angle from the horizontal on a quarter-wave or half-wave plate. |
| Transmission axis | `plateDeg` | Angle passed by a linear polarizer in the same rotation mount. |
| Splitter input | `splitterInput` | Polarization of the incident field before a polarizing beam splitter separates horizontal and vertical light. |
| Linear analyzer | `analyzerDeg` | Optional transmission axis at the screen. |
| Beam | `beam` | Light traveling through the experiment. |
| Ray | `ray` | One calculated path used to model light propagation. |
| Beam splitter | `beamSplitter` | Optic that divides an incoming beam or combines returning beams. |
| Screen | `screen` | Surface that shows where light lands. |
| Detector | `detector` | Measures a signal from incident light. |
| Detector readings | `meters` | Live optical power or relative fluorescence for each sensor in the sidebar. |
| Live plot | `livePlot` | Movable panel showing the last 10 seconds of the selected detector readings. |
| Detector width | `spanMm` | Width of the screen area visible in the Michelson detector panel. |
| Balanced detector | `signal` | The difference between the two detector channels, PD+ minus PD−. |
| Steering mirror | `centered` | Adjustable mirror with an offset plate that places the reflecting surface over the post. |
| Optical density | `opticalDensity` | A neutral density (ND) filter with density OD transmits a power fraction of 10 raised to −OD per pass. |
| Collected return | `reflectivity` | Fraction of incident power coupled back into the collected mode of the OCT sample arm. |
| Output paths | `plusPathMm`, `minusPathMm` | Optical lengths from the recombiner coating to the two receiver disks. |
| Spot separation | `separationMm` | Distance between the centers of the sample and reference beams on one receiver disk. Show in µm. |
| Sample depth | `depthMm` | Reflector displacement from the nominal sample plane in air. |
| A-scan | `profile` | Depth profile at one lateral position, recovered from a sweep or a spectrum. |
| Arm length | `armLengthMm` | One-way geometric distance from the splitting plane to the mirror face. |
| Micrometer stage | `stageMm` | Signed carriage displacement from mid-travel in millimeters. Show the value in micrometers. |
| Path difference | `pathDifferenceMm` | Optical path length of B minus A in the Michelson example and sample minus reference in OCT. |
| Beam height | `beamHeightMm` | Target height above the table for each new mounted optic. |
| Beam height preview | `heightPlan` | Shows which assemblies can reach the target and which supports need replacing. Fixed or unreachable parts stay in place. |
| Pitch | `pitchRad` | Fine vertical adjustment of a mirror. |
| Yaw | `yawRad` | Fine horizontal adjustment of a mirror. |
| Beam paths | `readings` | One row per traced branch. T means transmission and R means reflection at a split. |
| End part | `endPart` | Assembly where the central ray stops, with its plan number. Blank for the table or its edge. |
| Rays deviate at | `deviationAt` | First reported assembly where a sampled ray stops or takes a different route from the central ray. |
| Rays off path | `clipped`, `total` | Number of sampled rays that differ from the central ray, out of all rays sampled on this branch. This count does not measure lost power. |
| Incident power | `incidentMw` | Estimated power on the selected segment in mW. The CSV uses the final segment. Use `null` for paths with only relative intensity. |
| Waist diameter | `waistDiameterMm` | Minimum projected beam diameter under free propagation in mm. |
| Waist offset | `waistOffsetMm` | Distance from the inspection point to the projected waist in mm, positive along propagation. |
| Divergence | `farFieldMrad` | Magnitude of the far-field half-angle in mrad at the inspection point. |
| End envelope | `endWidthMm`, `endHeightMm` | Nominal beam diameters at the path endpoint in mm. Clipping can change the intensity profile. |
| Beam half-angle | `divergenceMrad` | Signed paraxial angle of the edge ray at the source. Positive diverges, negative converges. |
| Center height | `heightMm` | Actual height of the optical center above the table. For a bare post, show **Post height** to its top. |
| Optical path length | `opticalPathLengthMm` | Sum of each segment's length times its refractive index. Specify one-way or round trip. |
| Rendering mode | `renderingMode` | Local display preference, `realistic` or `fast`. |
| Theme | `theme` | Local interface preference, `light` or `dark`. |

## Units

Use millimeters for geometry, radians for calculations and nanometers for wavelength. Include units on quantities such as `beamHeightMm`, `tiltRad` and `wavelengthNm`. Convert at the boundary. Show **75 mm**, **45°** and **532 nm**. Round only for display.

## Commits

Keep one change per commit, including its tests and documentation. Use `type: short imperative summary` in lowercase, preserving product names and part numbers. Omit the final period. Use `feat` for features, `fix` for bugs, `refactor` for internal changes, `test` for tests, `docs` for documentation and `upkeep` for maintenance and tooling. Add a body only when the reason or a compatibility change needs explanation.

- `feat: match new mirrors to the beam height`
- `fix: preserve center height when replacing a post`
- `docs: explain the PH50/M travel limits`
