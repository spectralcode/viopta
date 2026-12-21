# viopta — Virtual Optical Table

Arrange optical assemblies on an optical table in your browser. The [standalone build](#run-locally) runs offline with WebGL 2.

**Independent models.** All components are viopta simulations for planning. “Ref.” and part numbers in project files identify nominal sizes or functions for comparison. No manufacturer supplies, certifies or endorses these models. Verify fit and optical performance against the hardware you intend to use.

## Try it

1. Drag the mounted mirror to another grid position. Drag the height label or edit **Center height**. Select the post under **Parts** to compare replacements.
2. Set **Beam height** for new optics. Choose **Add**, pick a mounted optic and click on the table. Use **Match beam height** to adjust an existing assembly, or **Add optic to this assembly** to complete a support.
3. Choose **Add → Light source**. Set the wavelength (350–2000 nm), power, profile, diameter and half-angle. Open **Direction and spectrum** for elevation, bandwidth and polarization. **Beam path** toggles the light in air while keeping the spots.
4. Drop a lens on a beam to align its axis. For a lens already on the table, select **Align lens to beam**.

Open the **ⓘ** beside an example's name to see how it works. On smaller screens, choose the setup from **Examples**. Each example is editable. **Reset demo** restores the example. **Exit demo** returns to the previous table.

## Position and alignment

Search **Add** by part number or name. Choose **Generic lens** to enter a nonzero focal length in mm, then edit it in the inspector. Positive values converge and negative values diverge. This is an ideal thin lens with illustrative glass. **Flip lens** reverses a plano-convex or plano-concave singlet.

- Drag a **blue arrow** along a row of holes or drag the assembly freely. Click an arrow or use the keyboard arrows for 25 mm steps. Hold **Shift** for 1 µm steps.
- Drag a **red arrow** to rotate the assembly. Select the post to turn only the post and mount. Click an arrow for a 90° assembly turn or a 45° post turn. **Shift+click** turns either by 0.1°. **R** and **Shift+R** turn the assembly by a quarter turn, including during placement.
- Hold **Shift** to place between holes or drag at one-tenth speed. Enter precise X and Y coordinates in mm (three decimal places) or an angle under **Mount rotation**. Ordinary moves preserve fine offsets.

Select a mirror knob, a linear or XYZ stage micrometer, or either pinhole offset knob. Drag the circular arrows to turn that knob, or click the right arrow to increase the setting and the left to decrease it. Hold **Shift** for fine adjustment. The arrows turn dashed while Shift is down. You can still drag the knob directly. If a knob is hard to reach, select its dial or rotation icon in the sidebar.

One full turn moves the linear stage (Ref. PT1) by 635 µm. The simulated XYZ drives use 500 µm per turn, the pinhole uses 50 µm and mirror tilt changes by about 9.67 mrad. These are simulation settings. Fine mode reduces the motion per turn so you can resolve small changes in the detector.

An **Off grid** position lets you simulate alignment between holes. Table screws stay centered on reachable holes as the base moves or rotates. When a screw no longer fits, it and its washer disappear from the 3D view. **Parts** still lists the supplied hardware. **Align to grid** restores the nearest grid position and corrects the base angle if needed.

Drag empty space to orbit and right drag to pan. Scroll to zoom in or out around the pointer in 3D, Top and Side views. **F** frames the selection. Escape cancels placement or a drag.

Click the table dimensions at the bottom left or choose **File → Table and background**. Pick a background color or choose **Auto** to follow the theme. The moon button switches between light and dark themes. Your browser remembers the theme, background and rendering mode independently.

Choose a table size or enter **Width** and **Depth** from 150 to 2400 mm in 25 mm steps. **Apply size** keeps the grid and existing positions wherever possible. If a smaller table requires a shift, viopta shows the distance first and moves all assemblies together by whole grid steps. If the layout cannot fit, choose a larger size. Table dimensions are saved with the project and support **Undo** and **Redo**.

## Michelson interferometer

The 50 mm biconvex lens (Ref. LB1471) and unequal arms produce concentric fringes. Drag a mirror knob to tilt the fringes. For equal arms, set the mirror without a stage to Y = 337.5 mm with zero tilt.

- Increase **Beam diameter** to see clipping. **Edit source** changes color and fringe spacing. Select the screen to add a linear analyzer.
- Scroll or pinch over the detector to zoom and drag to pan. Double-click or double-tap to reset to **1.5×**. At **1×** the full 25.4 mm screen is visible. Keyboard equivalents are **+**, **−** and **0**.
- Select **Mirror · Stage**. Drag the drum, use the slider or enter a displacement in µm. Positive travel lengthens the first path, reducing the path difference. **Center stage** returns to mid-travel.
- At 532 nm, **+λ/4** moves the mirror 0.133 µm and adds 0.266 µm to its round trip. With aligned equal arms the center switches from bright to dark. A second step restores it. These steps are finer than the physical micrometer graduations.

## First-person view

Open **… → First-person view** in the top bar. Aim at a mirror and hold the **left mouse button** to shine a red laser. Follow the reflected beam or try a lens and beam splitter. The pointer uses the optical tracer and leaves the saved sources and measurements unchanged.

- Use **WASD** to walk and hold **Shift** to run at twice the speed. Press **Space** to jump onto a stage. Release and press **Space** again near the top of the jump to reach a mirror mount. Landing restores the double jump. Hold **C** to crouch. Look around with the mouse or arrow keys. If the browser blocks mouse capture, drag with the right button to look.
- **Right-click** or press **E** to pick up the assembly under the crosshair. Blue means you can place it. Red marks a blocked position. Aim higher to move it away or lower to bring it closer. Turn the wheel or press **Q / R** to rotate. Click or press **E** to place. Cage plates stay on their rods.
- **F** starts an adjustment. Aim at a knob to select it directly, or aim anywhere on the assembly and use **Tab** or **1–3** to choose a knob. Turn the wheel or press **Q / R** to adjust it. You can still fire the laser to check alignment. Press **E** to apply all changes together.
- While carrying an assembly or adjusting a knob, hold **Shift** for fine control. With mouse capture active, you can also right-drag to rotate a held assembly or turn the selected knob. **X** cancels the current edit. **H** toggles the controls. **Esc** cancels any unfinished edit and returns to the editor. Each placement or adjustment can be undone in one step.

## Build from an empty table

1. Choose **File → New project**. You can undo this action.
2. Select **Measure** and pick a display. Click the suggested part to place it at the indicated coordinates. Each click adds one assembly. You can move it, replace it or undo the placement.
3. Use **Add** at any time for a custom layout. The × beside a suggestion hides the suggestions. Select the measurement again to bring them back.

| Measurement | What to place |
| --- | --- |
| **Interferogram** | Start with a light source and a screen. Split the beam with a 50/50 cube and return both paths to the screen with mirrors. For the Michelson rings, add a 50 mm biconvex lens before the cube and use unequal arm lengths. |
| **OCT signal** | Use two 50/50 cubes, a swept source, a sample and the reference mirror pair. Choose **Detector +** and **Detector −** for separate heads or steer both outputs onto one **Balanced detector**. |
| [**AO spectral OCT**](#adaptive-optics-oct) | Place the fiber interferometer, shared adaptive optics, scanners, model eye and wavefront sensor. Search **Add** for “adaptive optics”. |
| **Line-field OCT** | Follow the 18 suggested placements to build a line illuminator, interferometer and imaging spectrometer. Search **Add** for “spectral” to find the individual optics. |
| **Confocal image** | Use a 488 nm source, excitation filter, dichroic mirror, focusing optic and fluorescent sample. Route the return through an emission filter, tube lens and pinhole to a photodetector. Removing the pinhole opens the detection path. |
| **Trap camera** | Follow the 18 steps for the portable optical tweezers. Search **Add** for “tweezers” or a part number to place individual assemblies. |
| [**Ghost image**](#quantum-ghost-imaging) | Follow the suggestions to place the photon-pair source, leaf, bucket detector and time-tagging camera. |
| **Live plot** | Add a sensor and use **Plot** beside its reading to select the traces. |

**Add → Silver mirror** and **Gold mirror** include a micrometer stage option. The same cube splits or recombines beams. Rotate it 90° to switch the reflected direction. When placing a mirror or detector on a beam, viopta turns its face toward the incoming light. Press **R** to override automatic alignment.

Drag a measurement title to move its panel. Click to collapse it. Select a screen to see its interferogram. One measurement panel and the live plot can be open together. **Measure → Hide measurement** leaves the hardware and readings in place.

Use **Add** to extend any example and **Measure** to change its readout without changing the layout. **File → Save project** saves the current setup as an editable project.

## Save and open projects

Choose **File → Save project** (Ctrl+S) to download an editable `.viopta.json` file. **File → Open project** (Ctrl+O) reads it locally, including offline. On Mac, use Command instead of Ctrl. **File → Save image** downloads a PNG of the current view.

The versioned file contains the active table, assemblies, beam height, optical settings and measurement choice. Saving an edited example includes your changes. The table behind **Exit demo**, undo history, camera and display preferences stay out of the file.

You can still open older `.viota.json` files. Saving downloads a new `.viopta.json` copy. viopta checks the file before replacing your setup. **Undo** brings the previous setup back. On small screens, find **Undo** and **Redo** under **File**.

## Detector readings

Choose **Add → Photodetector** and place it on a beam. **Detector readings** stays above the inspector while you adjust the source or move other optics. Click a reading to select its sensor. Click the heading to collapse the panel.

Check **Plot** beside a reading to follow the last 10 seconds over the table. Drag the **Live plot** title bar or focus it and use the arrow keys to move it. Each trace scales independently. Uncheck **Plot** to clear one trace or close the panel to clear them all.

The horizontal axis shows elapsed time while you work. A steady beam gives a flat line. For OCT, the live plot tracks power at the sweep center. Use the balanced detector display to see the signal within a sweep.

- A photodetector measures optical power through its 4 mm front aperture. The bar shows the fraction of source power collected. Try increasing **Beam diameter** to 6 mm or shifting the detector across the beam. Independent sources add in power. Swept sources use the center wavelength.
- A confocal channel shows relative fluorescence at the center of the scan. **Display gain** only changes the image. When a direct beam hits the same sensor, the sidebar shows its optical power and the scan panel keeps the fluorescence reading separate.
- The Michelson screen estimates power across the full screen, independent of zoom. The OCT heads show separate powers at the sweep center. The balanced display plots their difference over the sweep.

## Optical tweezers

The portable layout (Ref. EDU-OT3/M) uses a 600 × 300 mm breadboard. A 20 mm and a 100 mm lens expand the 658 nm beam fivefold. Two turning mirrors and a dichroic route it down the 63×, NA 0.8 objective. A white LED illuminates the slide from below. The camera looks through the rejection filter and a 100 mm tube lens.

- **Move the sample.** The laser stays fixed. Drag the camera image or click a particle to bring it to the focus. The blue ring marks the tracked particle. The arrows move XY by 5 µm and Z by 1 µm. Hold **Shift** for one-tenth steps. The inspector shows the target and the camera shows the current position.
- **Slide a cage plate.** Drag the plate along its rods or enter a position in the sidebar. The two blue arrows move it by 1 mm, or 1 µm with **Shift**. Moving or rotating the support carries the mounted plates with it. **Restore plate position** returns a plate to its original position on the rods.
- **Test capture.** Start with 3 µm silica beads and 40 mW. Choose **Run 50 µm** at 20 µm/s, then try 300 µm/s. Raise viscosity or lower laser power and repeat. **New beads** starts a fresh sample with one particle at the center.
- **Observe diffusion.** Switch the laser off and compare 1 µm and 3 µm beads. **CSV** saves up to 3,600 simulated samples of the tracked particle, stage and laser power. Picking a particle or changing the sample starts a new trace. Project files keep the settings. Reopening starts a new particle simulation.
- **Adjust focus.** Select **Cream droplets** and release a droplet to see it rise out of focus. Adjust the Z micrometer or the camera focus. Use **Enlarge** to inspect the image. Select the laser or a turning mirror to adjust pitch and yaw. A displaced part offers **Restore kit placement**.

The model follows the kit’s cage path through its actual assembly positions. It uses paraxial lenses, a synthetic 130 × 98 µm field, Brownian motion, Stokes drag and a finite spring near focus. Force, stiffness, brightness and escape speed are illustrative estimates. Mechanical envelopes and mount locations are approximate. One kit fits per project. The simulation omits wiring, separate fasteners, wall corrections, particle collisions and high-NA electromagnetic fields.

## Confocal fluorescence microscope

The 488 nm source illuminates a test slide through an excitation filter, a dichroic mirror and a 20× objective. The 520 nm return passes back through the objective and dichroic mirror, then through an emission filter, a 100 mm generic tube lens and a 15 µm pinhole to a photodiode.

Use **Focusing optic** above the scan to switch between microscope objectives and standard lenses. The three objectives share a focus and assume a 200 mm tube lens. The example uses a 100 mm tube lens, so the system magnification is half the rating. **Scan width** sets the field of view independently.

Try **Generic · 50 mm** for a 2× system. Its wider excitation spot blurs fine detail. Choose **XYZ stage → Point targets** and increase **Display gain** to compare the spots. You can also place a positive lens from **Add** and move the sample to its focus.

Switching to or from a standard lens changes the mount and refocuses the stage and pinhole within their travel. **Undo** restores all three together. A glass lens can focus the 488 nm illumination and 520 nm fluorescence at different distances. After changing wavelength or moving a lens, choose **Refocus** to adjust the axial positions again. Manual adjustments stay in place until you refocus or swap lenses. If the focus lies beyond the adjustment range, move the assembly closer to the required position first.

| Objective | Compatibility reference | Numerical aperture | Working distance | System magnification |
| --- | --- | --- | --- | --- |
| 10× | MY10X-803 | 0.28 | 34 mm | 5× |
| 20× (default) | MY20X-824 | 0.40 | 20 mm | 10× |
| 50× | MY50X-805 | 0.55 | 13 mm | 25× |

Try **Point targets** to compare resolution. The 50× objective clips the default 6 mm beam at its 4.4 mm entrance pupil. Try a 4 mm beam and compare the reading. The 10× and 50× objectives have a 436–656 nm design range. For 680 nm chlorophyll fluorescence, use the 20× objective. Outside the design range viopta flags the result and continues the simulation without modeling coating losses.

**Source** changes the laser wavelength alone. **Filters** lists the installed filters and lets you match the source, fluorescent label and primary filters in one edit. Choose an excitation → emission pair in nm (405 → 450, 488 → 520, 532 → 580, 561 → 610 or 640 → 665). Select a filter to edit its edges independently. The default 488 nm scan survives removal of either bandpass filter because the ideal source and label each emit one wavelength. A mismatched filter can still block the light.

### Optional second detection channel

The confocal example opens with one photodetector and one 520 nm scan. To build a second path yourself, use **Add** to place a **Channel splitter**, **Generic lens**, **Emission filter**, **Pinhole** and **Photodetector**.

1. Choose **Add second channel**, then **Add 680 nm channel**. The sample, stage position and scan width stay the same. With the default slide, the first detector still shows the root tip. The second stays dark because the model treats chlorophyll at the tip as negligible.
2. The channel splitter replaces the emission filter before the tube lens. The original filter moves between its lens and pinhole. The splitter transmits the label signal and reflects the longer wavelength into a second 100 mm lens, 660–710 nm emission filter, 20 µm pinhole and photodetector. Each assembly is editable.
3. To see both channels, select **Mature Arabidopsis root** on the **XYZ stage** and enable **Chlorophyll autofluorescence**. Click the images to enlarge them or select a detector reading to locate its hardware. Try changing the second filter's lower edge to 690 nm. Only its 680 nm signal should disappear.

### Reading the Arabidopsis scans

- **Arabidopsis root tip** shows a longitudinal section. The 520 nm signal comes from a simulated cell boundary label. Short columns of cells form the cap at the rounded end. Above it, narrow central cell files are flanked by the endodermis, cortex and epidermis. Compare the outlines with [the root sections in Figure 5](https://journals.plos.org/plosgenetics/article?id=10.1371/journal.pgen.1006607#pgen.1006607.g005) and the [organization of the ground tissue](https://onlinelibrary.wiley.com/doi/10.1111/j.1365-313X.2009.03839.x). The label color depends on the selected filter set.
- **Mature Arabidopsis root** shows an elongated section of a light-exposed root. The 680 nm spots represent chloroplasts in the stele, the central vascular tissue. A section through the middle cuts across two sides of this region, so the center reading can be low even when both sides are bright. Try moving X to 20 µm and then 45 µm. [Kobayashi et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3336121/#fig2) observed chlorophyll mainly in the mature stele and very little near the tip. viopta treats the tip signal as negligible. Older files with chlorophyll enabled on a root open with the mature sample.

Both samples are synthetic. Cell shapes, dimensions, chloroplast positions and brightness are illustrative. The model uses one excitation source, ideal filter edges, approximate excitation curves and discrete emission lines. When both wavelengths reach one detector, viopta sums their intensities and displays a grayscale scan. Use the scans to explore optical routing and sectioning. They cannot predict quantitative spectral overlap or background in a real specimen.

### Focus and alignment

- Select **XYZ stage**. Drag any of the three micrometers or type a position in µm. Hold **Shift** to drag slowly. X focuses along the optical axis. Y and Z move targets across the scan. The axes turn with the assembly. **Center stage** zeros all three.
- Moving the entire stage also moves the sample. In the example, changing the table Y position by 0.05 mm shifts the image just like turning the Y micrometer by 50 µm. The default field is only 200 µm wide. The center signal can reach zero while part of the root is still visible. If the sample leaves the scan, the display suggests how far to move it back.
- Select **Arabidopsis root tip** and try X = 25 µm and 55 µm to see sections through different cell layers. Change **Scan width** from 200 to 50 µm to inspect the cell outlines. Click the image to enlarge it without changing the scan. The circle marks the signal readout position.
- Choose **Fluorescent beads** under **Sample** to scan spherical shells at different depths. Set Y = −12 µm and **Scan width** to 50 µm to center one bead. Move X from 0 to 12 µm to watch its ring shrink to a spot. Return X to 0 and open the pinhole to see more light from the front and back of the shell.
- Select **Pinhole**. Compare the default 15 µm aperture (about one Airy unit) with 4 µm and 100 µm. Try a **Horizontal offset** of 15 µm to reject most of the in-focus return, or change **Axial offset** to move the aperture along the beam. **Zero offsets** restores all three fine adjustments.
- To move the entire pinhole assembly, try **Shift+↑** or **Shift+↓**. Watch the scan change with each micrometer. **Align to grid** restores the assembly position while keeping the pinhole's internal adjustments.
- Move the whole pinhole assembly clear of the return beam or delete it. The scan stays visible with more light from other depths. Use **Display gain** at 0.1× to inspect bright regions. Gain changes only the preview. Use **Undo** to restore the pinhole.
- Choose **Point targets** under **Sample** to check alignment. Try Y = 3 µm and Z = −1 µm to bring a second target to the center. Try X = 5 µm to defocus.
- To build from scratch, use the 488 nm source with a 6 mm beam. Put the sample center 50 mm beyond the objective post. On the return beam, place the pinhole one focal length beyond the generic lens. Choose **Direct mount** where wide bases would overlap.

Each emitting point contributes its Gaussian excitation intensity times the fraction of fluorescence that passes the aperture. The model integrates scalar diffraction from a uniform circular pupil and approximates the return by a geometric cone far from focus. With the pinhole out of the beam, excitation still defines the scanned spot. The other optics and finite photodiode still limit collection. The model traces those losses separately and neglects diffraction downstream of the pinhole.

The point targets respond to peak excitation irradiance. For the synthetic root and beads, the scan integrates the illuminated area across up to 35 depths per wavelength. Each layer uses a Gaussian approximation with the calculated weight, position and width. Signal is relative to a 5 mW beam, a 0.5 µm reference radius for points and a 5 µm reference thickness for volumes.

Collection scales with the accepted solid angle in air. The model uses the rated NA of an objective or estimates a standard lens's acceptance from its clear aperture. It traces the return at the emission wavelength and uses the object and image cone angles to calculate the paraxial magnification and pinhole scale. Glass singlets include thickness, surface curvature and dispersion. The scan omits aberrations, polarization effects, internal objective elements, fluorescence yield, stray light, detector noise and scan dynamics. Brightness and texture are illustrative.

The XYZ stage (Ref. MAX311D/M) has a custom upright slide adapter for this horizontal layout. Its shape, screw motion and hardware clearances are approximate. Placement reserves the stage and adjuster envelope. The position refers to the moving deck center at mid-travel.

## Swept-source OCT

Select **Swept-source OCT** (or **OCT** on a narrow screen). The first 50/50 cube sends light toward a sample and a folded reference arm. The sample return passes through that cube. Two mirrors turn the reference beam through 90° each. A second cube recombines the fields. Two matched detector heads feed one balanced receiver.

- **Reference · Stage** moves both mirrors together. Each mirror retains its own pitch and yaw. Try **+200 µm** with the default sample. The reference path grows by 400 µm and the A-scan peak moves to zero. At **+1000 µm** the peak appears at 800 µm. The path difference keeps its sign while the A-scan shows absolute depth.
- **Edit source** starts at 850 nm, 30 nm span (835–865 nm) and 20 kHz. At 100% active sweep each record takes 50 µs. Doubling the rate doubles the mean beat frequency at a fixed path difference. Open **Sweep, direction and spectrum** to change the instantaneous linewidth, active fraction, sweep law, direction and samples per sweep.
- **Sample depth** adjusts a single reflector in air. The initial depth is 200 µm and reflectivity is 4%. The detector shows optical powers at the center wavelength, the power difference over time and the A-scan. The time axis zooms into the start of dense fringes. The depth calculation uses the entire sweep.
- **Beam path** uses a logarithmic scale for OCT path losses so you can follow weak returns between the cubes. Set **Reflectivity** to 0% to see the sample return disappear. Detector readings and the A-scan use the original optical powers.
- Either detector head can intercept light anywhere along the beam path. Aim the front disk toward the incoming beam to measure its power. The OCT panel reports when the housing, collar or metal rim blocks a beam. Blocking one arm before the second cube removes the interference peak. Light from the other arm can still reach the outputs.

### Leaf OCT

For the 23-part guided build, choose **File → New project → Measure → OCT signal → Start Leaf OCT with receiver**.

- Two mirrors steer the 2.5 mW swept source through an ideal isolator to the first cube. A folding mirror and a 75 mm lens direct the sample beam onto the leaf. The stage starts at about +8.055 mm to compensate for the second trip through the first cube, both sample lens passes and the reference filter. The cubes and filter use nominal crown glass delay at normal incidence. The **Include glass delay** setting is available on editable cubes.
- Two steering mirrors aim the reference beam through the ND filter onto the reference mirror pair. Two more steer the return into the recombiner. Select a steering mirror and adjust **Pitch** or **Yaw**. Hold **Shift** for fine adjustment. Minimize the spot separation shown at each input and maximize the A-scan peak.
- Each output has two steering mirrors and a 40 mm lens. Each lens sits 39.25 mm from its 5 mm active disk in the balanced receiver (Ref. PDB210A/M). The inputs share one housing and are 50.8 mm apart. **Paths** measures from the coating inside the recombiner to each disk. Both paths are about 317.338 mm including glass. The off-grid mirrors and lenses use the base slots. Snapping them to the nearest hole changes alignment.
- Choose **Leaf depth** to compare an untreated leaf, a water-infiltrated leaf and a single reflector. The beam hits a small vein beside the midrib. The surface is at 120 µm and the lower wall is about 250 µm deeper in optical depth. Water infiltration makes that weak echo easier to see. Advance the stage by 50 µm to move the surface peak to about 70 µm. **Collected return** sets the average power fraction coupled back into the beam.
- **ND filter** adjusts the reference arm. Increasing optical density by 1 reduces reference power tenfold. At the default 2.40 OD, each reference input carries roughly the mean sample power. The individual powers can differ at the sweep center because the two interference signals are complementary. **Plot** tracks their signed difference.

## Adaptive optics OCT

Open **AO OCT** or **Examples → Adaptive optics OCT**. For a guided build, choose **File → New project → Measure → AO spectral OCT**. The 40 assemblies fit a 1325 × 1050 mm table. The two mirrors on the reference stage share one placement.

The layout follows Ben Matthias (2019), §5.2.7, Fig. 5.20 on printed p. 103 and the [associated experiment](https://doi.org/10.1117/1.JBO.21.12.121512). The flip mirror chooses between two modes. Both use the deformable mirror, two galvos, relay lenses, lens wheel and model eye.

1. In **OCT**, the 897.2 nm superluminescent diode (151.7 nm FWHM) feeds a 50/50 fiber coupler. The line camera samples 800–1030 nm on 2048 pixels. The dashed line marks the central A-scan. Click the B-scan to enlarge it or switch the plot to **Raw spectrum**.
2. Select **SLD** and compare **Bandwidth (FWHM)** at 20 and 40 nm. The film surfaces become easier to distinguish as the **Axial** width falls from about 17.8 to 8.9 µm. This is the estimated full width at half maximum of an isolated reflector’s amplitude in air. The default 151.7 nm spectrum gives about 2.9 µm with dispersion compensation.
3. Select **Stage** and enter 100 µm. The folded delay increases the one-way reference path by 200 µm. The main peak moves from about 612 to 414 µm. Try **ND filter** to attenuate the reference twice per round trip.
4. Switch to **Laser / WFS**. The 800 nm beam enters through a half-wave plate and polarizing cube. The return goes to the Shack–Hartmann wavefront sensor. Remove and reapply the mirror correction. Return to **OCT** to compare the image with either correction held fixed.
5. **Mirror** adjusts correction and axial focus. **Wheel** changes vergence in diopters. **X scan** and **Y scan** shift the center of the 2.2 mm section. **Eye** changes the gap between the 11 µm film and the synthetic tissue.

Both spectral OCT examples distribute the set source power over a Gaussian spectrum and integrate the light in each camera pixel. A broader spectrum [narrows the axial response](https://qiweb.tudelft.nl/aoi/opticalcoherencetomography/opticalcoherencetomography/). The reconstruction accounts for the spectral window’s gain and uses a fixed brightness scale. A single reflector’s peak stays nearly constant while the source fits in the detector band. Light outside that band is lost. Closely spaced reflectors can still brighten or dim through interference.

The AO model traces the central rays and assumes a telecentric fast scan around them. It subtracts the background, resamples in wavenumber, applies a cosine taper to the outer 10% at each end and Fourier transforms each line. Depth is optical distance in air. The raw spectrum plot scales to its highest pixel. The synthetic phantom is inspired by Fig. 5.21. Its scatterers, the modal wavefront map and the assumed relay spacings are illustrative. The simulator holds an equivalent correction and does not model individual actuator voltages, pulse propagation or tissue damage.

## Line-field spectral-domain OCT

Click either camera image to enlarge the display.

- A broadband source emits at 850 nm with 35 nm FWHM directly into a 175 mm cylindrical lens. It focuses the vertical axis onto the scanner. The 75 mm sample lens forms a vertical line on the leaf.
- Choose **Leaf depth → Water-infiltrated leaf** and set **Beam diameter** to 8 mm for a shorter depth of focus. The wider beam can overfill the detector. Select **Sample lens** and set **Y** to 162.36 mm to focus near the surface. At 162.2 mm, deeper features brighten relative to the surface. At 163.36 mm, the surface loses fine detail. **Focus** gives the waist position in air relative to the nominal surface, positive into the sample. **Lateral** estimates the width of a point reflector’s image along the line at that surface (intensity FWHM). Camera sampling also limits detail. The default rows are 13.4 µm apart in the sample plane.
- Select **Galvo**. Drag the angle slider to move across the leaf or choose **Run scan** to preview a ±1° sweep. **Hold scan** keeps the displayed angle. The reflected beam turns by twice the mirror angle. **Center scan** returns to zero.
  The single-axis scanner approximates Ref. GVS011/M (drawing 20383-E0W). The 46 mm square bracket and motor are 86 mm tall. A 9.2 mm offset plate centers the mirror over the post and keeps the beam 25.4 mm above the post. Allow 69.8 mm above the beam for the motor.
- The reference mirror sits on a micrometer stage. Light crosses the ND filter twice, so 1 OD transmits 1% on return. A matching glass window balances delay in the sample arm. Choose **Leaf depth → Single reflector** to check the scale. With a 140 µm reflector depth, advancing the stage by 50 µm moves the peak to about 90 µm.
- After recombination a relay images the line onto a vertical slit. A collimator, 1200 lines/mm transmission grating and camera lens form the spectrometer. The 512 × 128 sensor records wavelengths across columns and line positions down rows. Select the grating, slit or camera to edit groove density, slit width or pixel pitch.
- Select **Slit**. At the default 30 µm width, change **Y** from 187.5 to 187.485 mm to pass half the light. At 186.5 mm a blade blocks the beam. At 162.5 mm the entire holder clears the beam and the camera receives an unfiltered return. An image can still form because the relay focuses the line even without the slit.
- Restore **Y** to 187.5 mm and change **X** to 212.5 mm. The slit now sits 25 mm from focus. A faint spectrum remains, but the spectrometer can no longer resolve the leaf fringes. Restore **X** to 187.5 mm to recover the section.
- The **B-scan** shows position along the line across the image and optical depth in air down the image. **Peak** reports the strongest return in the section. Click the depth range to switch between the near half and the full range. The full range appears automatically if a leaf echo would fall outside the closer view. **+ Diffuser** inserts a weak diffuser between the source and cylindrical lens.
- **FOV** is the camera height divided by the absolute magnification from sample to sensor. In the example, 128 rows at 10 µm with 0.745× magnification cover 1.72 mm. **Illumination** gives the 1/e² beam width at the sample. Reducing the source diameter from 4 to 2 mm narrows the illuminated line from 1.71 to 0.86 mm. The same features stay at the same positions and the edges darken. Switching the camera to a 6.5 µm pixel pitch changes the FOV to 1.12 mm.

Choose **Leaf depth → Water-infiltrated leaf** and compare the same scan with **Plant leaf**. In the untreated leaf, air spaces scatter light and obscure the underside. Filling them with water reduces the refractive index contrast. Look for a clearer lower surface and a thicker midrib with a vascular bundle. Both OCT examples share a synthetic broadleaf based on [the Arabidopsis cross-sections in Figures 4 and 7 of de Wit et al.](https://research.tudelft.nl/files/85221834/ao_59_33_10304.pdf#page=6). Scanning back to the same position revisits the same tissue.

The model sums coherent echoes from the cuticle, epidermis, palisade cells, spongy mesophyll and veins. A weak tail of delayed returns approximates the haze below untreated tissue. Infiltration changes attenuation and scattering while holding the geometry fixed in optical depth. To estimate defocus inside both leaves, the model uses [the refractive index of 1.345 measured in infiltrated tissue](https://doi.org/10.1364/AO.408384). The simulation does not solve multiple scattering or predict physical leaf thickness.

[Line-field OCT has confocal sectioning across the line](https://www.nature.com/articles/s41598-024-73402-y). The model estimates that sensitivity from the overlap of Gaussian illumination and collection profiles. Along the line, the return optics spread each echo over neighboring camera rows with a [depth-dependent phase and width](https://pmc.ncbi.nlm.nih.gov/articles/PMC10368066/). The calculation assumes a Gaussian collection pupil matched to the incident beam and approximates pixel integration with a Gaussian of equal variance. Reflectivity, attenuation and interference can keep the strongest echo at the surface even when the focus moves deeper. **Peak** only reports a return above five times the estimated RMS shot noise.

The [entrance slit rejects out-of-focus light](https://web.mit.edu/spectroscopy/doc/papers/2009/improved_yaqoob_09.pdf#page=3). The simulation integrates each arm’s Gaussian intensity over a thin rectangular opening 10 mm tall. The opening clips the imaged rows and limits fringe contrast through diffraction away from focus. The model approximates the lateral spread of delayed leaf echoes by their optical depth. This gives an estimate of the additional haze with the slit removed.

The simulation traces the center wavelength through the placed parts. Blue and red paths after the grating mark the half-maximum wavelengths in false color. The spectrometer uses an ideal first-order grating, paraxial imaging and a Gaussian approximation for spectral blur. The model adds repeatable, intensity-dependent shot noise to the spectrum before background subtraction, uniform wavenumber resampling, windowing and Fourier reconstruction. The spectrum and B-scan use fixed gain so clipping stays visible. The B-scan spans 50 dB. Detector gain, tissue properties, scanner timing and mounts are illustrative. The model omits polarization, higher orders, off-axis aberrations and motor dynamics.

## Quantum ghost imaging

A 401 nm continuous-wave pump illuminates a periodically poled KTP crystal. Spontaneous parametric down-conversion (SPDC) produces position-correlated photon pairs. A dichroic separates the 543 nm signal from the 1527 nm idler. The infrared idler probes a leaf and reaches a single-pixel bucket detector. The visible signal goes to a time-tagging camera. Only the camera provides positions. The 3D view exaggerates the brightness of both paths and shows infrared in false color.

Click the image to enlarge it. All three views use the same setup and exposure.

| Display | What the color means |
| --- | --- |
| **Camera alone** | Counts per bin on the visible camera. Moving the leaf has no effect because only the infrared photons pass through it. |
| **Coincidences · raw** | Camera counts that fall within the timing window of a bucket detection. True pairs, chance matches and uneven illumination all affect brightness. |
| **Transmission · corrected** | Estimated percentage of infrared light transmitted. viopta subtracts counts from a shifted timing window, then divides by the expected counts with no leaf. It smooths both maps slightly before division. Dimly illuminated areas remain noisy. |

Select **Leaf XY** to move the sample or switch between sorghum and rabbit’s foot fern. In the 275 µm field, look for rows of bright regions like those in the [live sorghum image](https://www.genomicscience.energy.gov/abstract/quantum-ghost-imaging-of-water-content-and-plant-health-with-entangled-photon-pairs/). These may be stomata. The fainter elongated texture represents small changes in transmission along the leaf. The pattern is synthetic. Individual cell walls cannot be identified from these images.


- Select **Timing**. Try a delay of 0 ps, then **Match path delay**. The folded layout gives about 1,167 ps of extra travel time in the idler arm. Compare **500 ps** with **15,000 ps** in the raw view. The wider window admits 30 times as many chance matches on average. Correction removes their average contribution but leaves noise. The example simulates a 40-minute exposure. Try a shorter exposure for a noisier image.
- Remove the leaf to measure an open beam. Remove a detector or interrupt either path to lose the paired image. Camera singles remain available if only the idler arm is blocked.

The design follows [Ryan et al., Optica (2024)](https://doi.org/10.1364/OPTICA.527982). The compact table substitutes an ideal 75 mm collimating lens for the parabolic mirror, folds the infrared arm and uses a 25 mm final collection lens in place of 30 mm for grid spacing. Filters and the camera's 40× relay are integrated into their modules. The clocks share an ideal time base.

The simulation propagates correlated positions through the traced optics and bins expected detections with shot noise. It uses a 215 ps timing peak width at half maximum, 8% camera efficiency, 20% bucket efficiency and 4,000 dark counts per second per detector. The idler spot is about 14 µm wide at half maximum. The assumed collection overlap gives roughly the reported 80-to-1 timing peak to background ratio for the default sample. The pair yield, overlap and transmission maps are illustrative. The leaf stays stationary during each simulated exposure. The model omits detector saturation, detailed phase matching and a full quantum-state calculation. A ghost image alone cannot verify entanglement.

## Run locally

Use Node.js 22.16 or later in the 22.x line and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for the mechanical and optical checks. `npm run build` type-checks and writes a static site to `dist/`. Use `npm run preview` to test that build. The relative asset URLs support hosting in a subdirectory.

**Add** and the assembly inspector use bundled previews for standard parts. After changing a model, run `await import("/scripts/thumbnails.mjs")` in the browser console on a fresh dev page. Replace `src/thumbnails.json` with the downloaded file.

## Model limits

- In Realistic mode, a shadow map follows the main light. Screen-space ambient occlusion shades gaps between visible parts, so fine shadows can change as you orbit. viopta captures the first steel post's reflection before displaying it. On larger tables the remaining reflections update in stages. During a drag, viopta reuses the reflections until the parts stop moving. Fast mode skips these effects. Both modes use the same optical calculations.
- Photodetectors report simulated incident optical power. The model omits responsivity, electrical gain, noise and saturation. The Michelson screen estimate integrates the 256 × 256 field before display exposure. Spots smaller than a screen pixel can be undersampled.
- The table has a 25 mm grid and a 12.5 mm border. Slotted bases bolted directly to the table use two M6 × 20 mm screws with ISO 7089 flat washers. Collision checks cover base footprints and the full travel of the stage carriage and drum. Check hardware fit, thread engagement and hand clearance separately.
- The right-hand mirror uses a linear micrometer stage with ±12.7 mm of ideal travel from center. The other mirror sits on a post. The model assumes two recessed M6 table screws and a transverse base (Ref. BA1/M) fastened to the imperial carriage with two 1/4-20 screws and washers. X and Y locate the post at mid-travel. The geometry is approximate and omits backlash, wobble and readout error.
- The OCT reference uses one linear stage with a proposed 75 × 140 × 10 mm adapter plate and four 1/4-20 screws with washers. Two posts 100 mm apart support mirror mounts (Ref. KM100) on offset plates. The coordinates refer to the inner table screw. Verify load, clearances and fastener engagement before using real hardware.
- OCT integrates the fields over two 4 mm disks for the separate heads or two 5 mm disks for the shared receiver. The model assumes constant sweep power, Gaussian instantaneous linewidth and fixed beam geometry, refractive indices and spatial overlap at the center wavelength. It resamples wavelength-linear sweeps uniformly in wavenumber. The A-scan uses background subtraction, a Hann window, a zero-padded Fourier transform and peak interpolation. The peak readout suppresses signals below 0.01% of source power and flags undersampling.
- Swept-source Leaf OCT sums coherent echoes from a single axial section in the collected beam mode. It omits lateral scanning, multiple scattering and tissue dispersion. The shared receiver uses a first-order 1 MHz response for the difference signal. Its range and 920 nm saturation warnings are planning references. The simulation omits clipping by the amplifier, spectral responsivity, noise and polarization losses.
- The simulation follows the geometry of each source, lens, mirror and splitter. A path stops after 24 encounters or six cube passes to bound feedback loops. Each ideal cube divides power equally. The interferogram combines up to two paths from the strongest incident source. OCT uses the first swept source and up to two paths at each balanced detector head. A project supports one balanced pair and one shared pair of reference mirrors.
- A source reports rays that meet different parts or end differently from the center ray. Realistic mode uses single-bounce mirror reflections in perspective view. The glow in air and the spot brightness are illustrative. Wavelengths outside 380–780 nm use false color.
- Realistic mode integrates scattered light through the beam volume. Its width follows the propagated envelope, with a small minimum width for visibility. For clipped and uniform beams the renderer samples the transverse field halfway along each segment. Fast mode uses a single sample and an idealized profile. Both use the same detector calculation.
- Gaussian diameter is measured at 1/e² intensity at the emitting aperture. The half-angle is the signed geometric slope at that radius. Zero gives a flat wavefront and negative values converge. Clipping counts sample 317 geometric rays within the diameter using Snell's law and wavelength-dependent crown glass dispersion. Small objects can fall between samples.
- viopta calculates spherical singlet profiles from the nominal focal length at 587.6 nm and an assumed thickness. Earlier projects still open, but focus, phase and optical path can change. Check alignment when reopening them.
- The Michelson detector combines two complex scalar fields at one output of an ideal 50/50 splitter. Each lens pass includes both surface powers, glass thickness and optical path. Wavefront curvature and Gouy phase follow a Gaussian reference. Uniform profiles and aperture diffraction use scaled Fresnel propagation on a 128 × 128 grid. The detector reduces exposure at tight foci. Fringe contrast fades between four and two display pixels per fringe to prevent moiré. Zooming resamples the fields in the visible area. The 3D screen always shows the full pattern.
- Bandwidth is the full width at half maximum of a narrow Gaussian spectrum. Zero gives full coherence. An optional ideal analyzer projects a common linear polarization. Detector brightness is relative. The paraxial model loses accuracy at large angles, strong aberrations and sharp aperture edges. It omits vector propagation, coating phase and the other output port.

## Project

See the [project plan](docs/engineering-plan.md), [style guide and glossary](docs/style-guide.md) and [commit conventions](docs/style-guide.md#commits).

Original work is available under the [MIT license](LICENSE). See the [third-party inventory](thirdparty/README.md) for dependencies, data sources and distribution notes. Publish the contents of `dist/` together, or share `dist/viopta.html` with its embedded notices intact.
