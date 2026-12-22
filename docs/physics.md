# Optical models

## Reading a beam path

Open **Measure → Beam paths** and choose a branch. Drag the slider or enter a distance in millimeters from the source. The ring marks the point on the central ray. The arrows step between traced points, including optical surfaces and sampled waists. At a splitter, the reading is for the incoming beam. Step past it to see the power in the selected branch.

**Export all path endpoints as CSV** always saves the final reading on every branch at full numerical precision. Moving the ring leaves the export unchanged. Branches can share a segment. Adding their powers on that segment would count it twice.

- **Total path length** covers the full branch. **Optical path here** runs to the ring and includes refractive index and modeled element delays. A glass plate of thickness `t` and index `n` at normal incidence adds `(n − 1)t` relative to air. Interference also depends on phase changes at splitters and through focus.
- **Beam diameter** gives the nominal width perpendicular to propagation at the ring. Paired values show horizontal and vertical sizes in the local beam frame. For a Gaussian beam these are the 1/e² intensity diameters of the underlying envelope. A clipped or diffracted intensity profile can have a different width.
- **Waist diameter** and **waist offset** project the local envelope through free space. Positive offsets lie ahead of the ring and negative ones behind it. Another optic can change that prediction. **Divergence** is the paraxial far-field half-angle in mrad. The model samples the entrance and exit of a glass lens or objective and omits internal beam sizes.
- **Incident power** estimates the power in the selected segment. It includes upstream transmission and aperture losses. Fluorescence and the retinal return use relative intensities. Their incident power is omitted from the readout and left blank in CSV. A detector can intercept only part of that beam or combine several coherent paths.
- **Stops** use the optical surface and projected housing. Round mounts and square frames clip the field before focusing, filtering, dispersing or reflecting it. The turning mirror uses an elliptical pupil. Physical receivers terminate paths. Line cameras integrate power on their pixels. Housing silhouettes approximate finite thickness and omit small details such as screw and rod holes.
- **Rays off path** counts sampled rays that follow a different sequence of components or reach a different stop. The bundle samples a disk on a regular grid. It does not weight samples by optical power. The part number follows assembly order. The first sampled deviation identifies a changed encounter, which can include a missed optic. A total of zero in the CSV means only the central ray was traced.

For swept and broadband sources these values describe the center wavelength. Display colors, guide rays, beam brightness and the fade beyond the table edge never enter the exported values.

## Matching interferometer arms

Select a screen and choose **Match arm lengths**. For two returning paths through the same splitter, viopta previews one end-mirror move at a time. It uses the optical paths to the screen, including mirror offsets and glass delays. It tries the stage first when it can provide the full movement. Otherwise it moves the assembly. Check the fasteners after an off-grid move. Only moves that fit and reduce the residual difference to 2 µm or less are offered. Equal optical path does not guarantee matching wavefront curvature or polarization.

## Clear apertures

A round plate and a rectangular dichroic clip the beam differently. The tracer uses the opening in the [catalog](../src/catalog.ts) for both the central ray and the beam profile. A beam centered on the rim can still transmit light. For flat optics the tracer follows the beam up to one projected beam radius beyond the opening. It omits weaker tails farther out. The fiber relay estimates transmitted Gaussian power without propagating a clipped wavefront.

## Filters

**Excitation filter** and **Emission filter** are editable bandpass filters. Both pass wavelengths from the lower through the upper edge in either direction. A dichroic reflects the short wavelengths and transmits the long ones. A channel splitter does the opposite. Both reject the transition interval. Each pass through an ideal neutral density filter multiplies power by 10⁻ᴼᴰ.

In **Confocal microscope**, try a filter between the dichroic and objective. The default excitation filter passes 488 nm toward the sample and blocks 520 nm on return. Widen it to include both wavelengths to restore the scan. A part inside the objective barrel invalidates the path.

The tracer intersects the passbands along each branch, including the cage filters and the built-in filters on the bucket detector and time-tagging camera. It integrates Gaussian broadband power or the fraction of time inside a sweep. OCT uses the surviving band at each sampled wavelength. Geometry and fluorescence excitation efficiency still use the nominal wavelength. The screen uses the source coherence envelope and the fraction common to both arms. The model omits spectral phase, coating leakage and angle-dependent edge shifts.

## Polarization

Open **More → Experimental → Polarization**. A 5 mW horizontally polarized laser passes through two [wave plates](https://interactivetextbooks.tudelft.nl/interactive-optics/content/Chap4_Polarisation/Polarization_2022_01Clean.html). Leave the quarter-wave plate at 0°. Setting the half-wave plate to θ sends cos²(2θ) of the power to detector 1 and sin²(2θ) to detector 2. At 22.5° the field traces a diagonal line. Set the quarter-wave plate to ±45° and the field traces a circle. Both detectors now stay at 2.5 mW as the half-wave plate turns.

**Measure → Polarization** works on any table. It plots the normalized electric field for the first polarized beam traced into a polarizing splitter. H and V show the fractions of incident power. Δφ is the phase of V relative to H. The detectors measure the power that reaches them after any losses.

In **Michelson**, choose **Add → Polarization → Quarter-wave plate**. Place it between the splitter and the fixed mirror. Set **Fast axis** to 45°. The light crosses the plate twice, so the two returns are orthogonally polarized. The rings disappear while both beams still reach the screen. Enable the screen’s **Linear analyzer** at 45° to recover the rings. At −45°, bright and dark rings exchange places. A half-wave plate in the same arm restores the initial polarization after two passes.

[Polarization](../src/polarization.ts) uses one normalized Jones vector per beam in the local horizontal and vertical beam axes. Michelson and all OCT measurements use the same [complex overlap](https://mpl.mpg.de/fileadmin/user_upload/Chekhova_Research_Group/Lecture_4_4.pdf#page=2) between returns. Its magnitude scales the fringe amplitude and its phase shifts the fringes. Orthogonal returns contribute intensity but no interference. Ideal plates retard the slow component by π/2 or π per pass, with no common glass delay or wavelength dependence. The polarizing splitter reflects horizontal and transmits vertical. The 50/50 cube and 4% pickoff are modeled as symmetric lossless splitters. Their reflected fields acquire a π/2 phase shift relative to transmission. Ideal mirrors reverse the tangential electric field and project it onto the outgoing beam axes. A [non-coplanar sequence of reflections](https://arxiv.org/abs/2109.10169) can rotate linear polarization even when the beam returns to its original direction. The four-mirror reference in Appendix B is tested in the solver. Physical mount controls retain their travel limits. Coating dispersion, oblique-incidence effects and spatial variation across the pupil are omitted. Fluorescence starts unpolarized, so an ideal polarizing splitter directs half its power to each output. Both outputs are traced to the detectors.

In **AO OCT**, place a quarter-wave plate on a direct mount between the reference collimator and the ND filter. With the default horizontal input, a double pass reduces the depth peak to about 71% at 22.5° and removes it at 45°. The raw spectrum still shows the background. The model eye returns a coherent, polarization-preserving echo for OCT. The laser wavefront sensor collects diffuse light modeled as initially unpolarized. The fibers preserve their local axes. If there are multiple paths, the AO model uses the first illuminated probe path and the first detected return in each arm. The model omits fiber birefringence and tissue depolarization in the coherent signal. It predicts polarization fading in conventional OCT and does not reconstruct [polarization-sensitive OCT](https://pmc.ncbi.nlm.nih.gov/articles/PMC5480584/) contrast.

## Optical tweezers

The 658 nm trap laser follows the same surfaces as an ordinary source. Try a neutral density filter before the beam expander. At OD 1, the modeled stiffness falls to a tenth of its original value. A pickoff can send the reflected branch to a photodetector.

The sample reading includes estimated pupil loss and 78% objective transmission. The trap model uses the first illuminated focus with a two-lens expander. Stiffness is an illustrative harmonic approximation. The camera uses a separate imaging model and the LED sets its brightness.

## Model limits

[Ray tracing](../src/interference.ts) follows the nearest interaction and branches at splitters. The tracer allows up to six branching decisions and 24 interactions per path (40 for a reference collimator). A limit can truncate a return path. Generic lenses, lens wheel positions and cage lenses use the same thin-lens approximation. At distance `r` from the axis, a lens of focal length `f` adds `−r²/(2f)` to the optical path relative to the center. A cylindrical lens uses only the coordinate along its focusing axis. Glass singlets use spherical or planar surfaces and a wavelength-dependent refractive index.

[Wave propagation](../src/wave.ts) uses a scalar paraxial field on a 128 × 128 grid, refined to 256 × 256 for a flat source or a first pupil smaller than 0.6 beam radii. Edge cells use 8 × 8 coverage samples. Screens sum fields pairwise within each source and add independent sources in power. Broad or filtered spectra use finite wavenumber bins for temporal coherence. The beam geometry, polarization and display color still use the center wavelength. OCT receivers retain their separate two-arm processing. Check sampling and aperture sensitivity before drawing quantitative conclusions.

A small standalone pinhole in a nearly normally incident Gaussian beam uses a grid centered on the opening. The model preserves the local wavefront slope. Already sampled fields and tilted or line-shaped beams retain their existing grid, which can miss subpixel holes. The confocal scan integrates the emission separately for each specimen point.

A vertical slit in a round Gaussian beam changes the horizontal sampling scale at the blades. Horizontal and vertical fields propagate with separate Gouy phases. For nearly uniform illumination, the [first dark bands](https://openstax.org/books/university-physics-volume-3/pages/4-2-intensity-in-single-slit-diffraction) in the far field lie about λL/w either side of center for distance L and slit width w. The fixed grid limits accuracy in the sidelobes. Previously sampled fields and line beams use the integrated slit transmission. The line spectrometer also accounts for the slit in its transfer function.

[Confocal images](../src/microscope.ts) combine a depth-dependent excitation and pinhole response with a synthetic sample. The signal is relative. The [OCT](../src/oct.ts) sweep holds spatial modes and dispersion fixed at the center wavelength. Sample structure and scattering in the examples are illustrative.

## Quantitative validation

Run `npm test -- validation.test.mjs` offline to print the prediction, reference and signed relative error for each [benchmark](../tests/validation.test.mjs). The full suite includes these checks. Tolerances guard against software regressions. Experimental uncertainties and model limitations are separate.

### Analytical checks

- The beam diameter at one Rayleigh range is √2 times the waist diameter. A plano-convex lens must match Snell’s law at both surfaces for rays 1 and 10 mm off axis.
- Two equal Michelson arms without a lens give fringe spacing `λ / |sin(2θ)|` on a screen normal to the untilted beam. At three mirror tilts, the measured spacing must agree within 0.1%. The slit test locates both first minima and recovers the opening from `λ / sin(θ)` within 0.5%. Both tests sample power before display exposure.
- For a Gaussian spectrum the axial amplitude FWHM in air approaches `(2 ln 2 / π) λ₀² / Δλ` at narrow bandwidth. Check at 512 and 2048 pixels. For flat power per wavenumber bin with a Hann window the width is `2π / Δk`, where Δk spans the detector. Both checks allow 0.1%.

### Published measurements

| Experiment | Inputs and comparison | Observed difference |
| --- | --- | --- |
| [Lee et al. (2010), §III, Fig. 2 and Table I](https://doi.org/10.1119/1.3230035) | Use microscope measurements of three slits to predict the widths inferred from diffraction at 1 m. Assume a 632.8 nm He–Ne beam with a 3 mm diameter. | −0.42% to +4.82%. The smallest slit differs by 4.25 µm, more than one microscope pixel (2.63 µm) plus the reported ±1.3 µm. |
| [Hu et al. (2021), Tables 1–2](https://doi.org/10.3390/s21072421) | Compare the nominal index at 632.8 nm with the mean bidirectional measurements for N-BK7 lenses 2–4. | +0.00049 to +0.00059, larger than the repeatability scatter. viopta assumes air index 1 and uses nominal glass dispersion. |
| [Zhang et al. (2023), Figs. 1b and 3b](https://doi.org/10.1038/s41598-023-37646-4) | A 1920-column camera covers 796–879 nm. Measured mirror width 8.3 µm. | 8.18 µm with the AO OCT taper and 10.95 µm with the line-field Hann window. |
| [Yang et al. (2025), §§2–3, Fig. 3c](https://doi.org/10.1016/j.optlaseng.2024.108631) | Assume the 816-column camera spans 53.4 nm centered at 838 nm. Measured mirror width 9.0 µm. | 9.77 µm with the AO OCT taper and 14.25 µm with the line-field Hann window. |

The OCT checks isolate the spectral reconstruction. They use the published camera sampling in place of the default 512 columns, approximate each source as Gaussian, assume uniform wavelength spacing and measure the Fourier amplitude at half height. Both experiments used Gaussian fits. Yang reports a Tukey window without specifying its fraction. We apply the same existing 20% Tukey taper to both instruments and report the full Hann window separately. The Hann predictions exceed both measurements by over 30%. A wider peak means poorer axial resolution.

For the published measurements we chose regression limits of 10% for slit and Tukey widths and 0.1% for the glass index. The Hann comparison reports sensitivity to processing. The tests check its analytical width and broadening separately.

Zhang informed the original layout. We used no measured widths or indices from these checks to fit the models. The AO wavefront endpoints and ghost coincidence contrast are calibration targets. Accuracy of complete instruments and biological images remains unverified.

## Experiment checks

[Run the reference scans](../tests/validation.test.mjs) with `npm test -- validation.test.mjs`. They exercise editable example layouts. Analytical errors check the calculation. Experimental differences also include instrument and model differences.

- **Michelson.** Equal arms, no input lens, 632.8 nm illumination. The central pixel was sampled every 2 nm of mirror travel. Twice the mirror travel gave the optical delay, fringe visibility was 0.999992 and interpolation of the first minimum recovered 632.800 nm. [Modjtahedzadeh, §3.1](https://arxiv.org/pdf/2001.02066#page=5) measured 630.6 ± 7.9 nm by counting fringes. The difference is +0.35%. The input wavelength is known in the simulation. This checks the stage, phase and screen together.
- **Swept OCT.** The mirror at 1 mm reconstructs within 0.07 µm. For an assumed 1300 nm center, the [VCSEL experiment, Figs. 6 and 9](https://pmc.ncbi.nlm.nih.gov/articles/PMC5330579/) reports 135 and 170 µm widths at 5 and 40 kHz with 10 and 7 nm spans. viopta gives 169.7 and 241.7 µm (+25.7% and +42.2%). Half-amplitude width approximates the reported −6 dB power width. A flat sweep in wavenumber and a Hann window agree with their analytical widths within 0.5%. **The model does not reproduce the measured widths.** The measured spectrum, processing and instrument dispersion are not reproduced. A separate Gaussian linewidth check gives half the fringe amplitude at 2 mm optical delay.
- **Confocal.** Scan a point at 488 nm excitation and 520 nm emission through the 0.4 NA objective. At 0.2, 1 and 2 Airy units, lateral FWHM is 0.460, 0.598 and 0.612 µm. Axial FWHM is 2.89, 3.07 and 3.40 µm. [De Luca et al., Table 1](https://doi.org/10.1364/BOE.4.002644) measured 184, 220 and 246 nm laterally with fluorescent beads and a 1.40 NA oil objective in conventional confocal mode. Relative to the 2 AU width, deviations are +0.4% and +9.4%. This checks the pinhole trend only. Absolute resolution and axial widths still need measurements on matching optics.
