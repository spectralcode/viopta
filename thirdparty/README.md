# Third-party materials

The MIT license in the project root covers original viopta work. Other authors retain their own licenses. Run `npm run build` after dependency changes to refresh the [complete package inventory](packages.md) from the lockfile and copy notices into the static build.

- [Three.js](https://threejs.org/) provides WebGL rendering, OrbitControls, Reflector, BufferGeometryUtils for smoothing screw heads and lighting environment tools. See the [MIT notice](three-LICENSE.txt).
- [cannon-es](https://www.npmjs.com/package/cannon-es) handles temporary rigid bodies in first-person view. See the [MIT notice](cannon-es-LICENSE.txt).
- [Vite](https://vite.dev/) builds the site and may include runtime helpers. See its [license and bundled notices](vite-LICENSE.md).
- TypeScript and the remaining development packages are build tools. Their exact versions and license identifiers are in the inventory.
- Local development checks also used Prettier 3.6.2 (MIT) and Playwright Core 1.56.1 (Apache-2.0) with a headless browser. These tools are outside the public build.
- [fft.js 4.0.4](https://www.npmjs.com/package/fft.js/v/4.0.4) performs the Fourier transforms for diffraction. See the [MIT notice](fft-LICENSE.txt). The optical calculations use [fractional Fourier propagation](https://www.ee.bilkent.edu.tr/~haldun/publications/ozaktas121.pdf) in a Gaussian reference frame.
- The swept-source OCT example also uses fft.js for the A-scan. The model follows [complementary optical powers and depth reconstruction](https://pmc.ncbi.nlm.nih.gov/articles/PMC11563341/) and [uniform wavenumber sampling in swept-source OCT](https://pmc.ncbi.nlm.nih.gov/articles/PMC2830822/). The layout, adapter, swept source, sample and paired detector heads are original planning models. No external OCT data or code is bundled.

## Distribution

- Ship the static site with its license and notice files or the standalone HTML with its embedded notices. Keep these notices intact, including copyright holders' names. For a source release, include the project license and this directory.
- viopta generates its own geometry, finishes, icons, previews, sample images and simulations. Catalog codes identify comparison points for nominal size or function. Check interfaces and optical specifications independently. There is no manufacturer affiliation or endorsement.
- Keep supplier files outside the release. This includes photos, logos, drawings, CAD, lens files, manuals, copied descriptions and catalog exports. The references below document design inputs. They confer no redistribution rights. Obtain appropriate permission before including external material.

## Optical models

- The ten 25.4 mm N-BK7 singlets use nominal focal lengths, radii of curvature and center thicknesses at the precision given in the [biconvex](https://www.thorlabs.com/catalogpages/V21/676.PDF), [plano-convex](https://www.thorlabs.com/images/Catalog/V20/V20_3_Optics.pdf#page=9) and [plano-concave](https://www.thorlabs.com/catalogpages/710.pdf#page=3) tables. The mesh and ray tracer share these dimensions. Rounding and glass dispersion can shift the focus from the nominal value.
- No supplier design files are bundled. The optional `node --experimental-strip-types scripts/lenses.mjs <folder>` compares two profiles against local `LB1471.zmx` and `LB1676.zmx` files and prints differences. It writes no files and runs separately from the build.
- The six crown glass Sellmeier coefficients match the N-BK7 formula 2 record in the [refractiveindex.info database](https://refractiveindex.info/) ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). The application computes dispersion and paraxial propagation locally.

## Mechanical references

- The first-person table uses the nominal skin thickness and support positions from drawing 25598-E0W revision A (Ref. T1225QK). The body and isolators scale to fit compact setups. The finish and leveling hardware are illustrative.
- Mirror mount and lens mount drawings (KM100, LMR1/M, 0002-E0W), base dimensions (V21 p. 88), post options (ESK03/M p. 2) and the interferometer parts list (EDU-MINT1 p. 5) informed the layout. Published photographs of mounts, bases, posts and holders informed the procedural finishes.
- The cage screw uses a 2 mm socket, an M4 × 0.7 thread and a 5 mm length (CP01/M, SS4MS5C and HW-KIT3/M). Washer dimensions follow ISO 7089 for M6. The screw profile and socket depth are illustrative.
- The linear stage envelope, hole pattern and travel follow drawing 2824-E0W revision K (Ref. PT1). Micrometer settings use 150-811ST as a reference. Rails, fasteners, scale and mounting are approximate.

## Optical tweezers

- Cage plates use the 30 mm rod pattern, chamfers, locks and flexures from drawings TTN189114-E0W and TTN189020-E0W. The sample stage follows the assembly in the EDU-OT3 guide (revision C, pp. 40–42) and the carriage dimensions in TTN330845-E0W and TTN050823-E0W. Brackets, actuators and adapters are simplified.
- The turning mirrors use nominal housing, port and rod dimensions from drawing TTN051748-E0W, revision B (Ref. KCB1EC/M). The carrier, adjusters and retaining clip are illustrative.
- The portable kit specification (Ref. EDU-OT3/M) informed the component choices, layout and stage motion. Camera scale uses a 100 mm tube lens with an objective rated at 63× for 165 mm (EDU-OT3 guide, revision C, pp. 71–72).
- The [Leiden optical tweezers manual](https://home.physics.leidenuniv.nl/~eliel/Optical%20Tweezers%20Manual.pdf#page=6) covers drag and escape. Coupling efficiency, spring strength, capture radius and droplet buoyancy are illustrative.

## Adaptive optics OCT

Ben Matthias, *Optische Kohärenztomografie und adaptive Optik für die bildgestützte Augenlaserchirurgie* (2019), §5.2.7, pp. 102–104, Figs. 5.20–5.21, and [Matthias et al., J. Biomed. Opt. 21, 121512 (2016)](https://doi.org/10.1117/1.JBO.21.12.121512), §§2.1–2.4, informed the optical sequence, nominal spectra, pupil, model eye and sensor specifications. The flip mirror and lens wheel identify this earlier system. The later instrument in Fig. 3.5 uses a different injection path and a liquid lens.

The layout, hardware geometry, wavefront and tissue are original approximations. The one-way sample fiber offset of 622.087 mm balances the chosen relay and fold distances with about 0.4 mm left to the film. The fiber connections are automatic for one circuit. The Zernike mix reproduces the reported uncorrected and corrected RMS and approximate 800 nm Strehl values. No dissertation pages, images, raw data or proprietary control software are bundled. Reconstruction reuses fft.js.

## Line-field OCT

The [Fourier-domain OCT treatment](https://qiweb.tudelft.nl/aoi/opticalcoherencetomography/opticalcoherencetomography/) provides the Gaussian axial resolution reference for both spectrometer models. The simulations integrate the source spectrum over the detector pixels and account for spectral windowing.

The [line-field Fourier-domain OCT design](https://doi.org/10.1038/s41598-023-37646-4) informed the line illumination, single-axis scanning and slit spectrometer. The prism fold, mechanical layout, optical model and synthetic leaf sections are original. The reconstruction uses the existing fft.js dependency. The [validation tests](../docs/physics.md#quantitative-validation) use selected numerical values from publications. The app bundles no experimental data, paper figures or hardware files.

The focus model draws on studies of [line-field confocality](https://www.nature.com/articles/s41598-024-73402-y) and [coherent imaging with defocus](https://pmc.ncbi.nlm.nih.gov/articles/PMC10368066/). Both synthetic leaf presets use [the index measured for an infiltrated leaf by de Wit et al.](https://doi.org/10.1364/AO.408384) to estimate focus inside the tissue.

## Quantum ghost imaging

[Ryan et al., Optica 11, 1261–1267 (2024)](https://doi.org/10.1364/OPTICA.527982) and the [open methods manuscript](https://doi.org/10.21203/rs.3.rs-4145415/v1) informed the near-field optical layout, nominal wavelengths, timing response, detector efficiencies and ghost image processing. Figure 5 compares sorghum images at 15 ns and 500 ps. The [live sorghum example](https://www.genomicscience.energy.gov/abstract/quantum-ghost-imaging-of-water-content-and-plant-health-with-entangled-photon-pairs/) informed the rows of bright regions. [Table 1 of the sorghum anatomy study](https://www.frontiersin.org/journals/plant-science/articles/10.3389/fpls.2023.1218076/full#T1) informed the illustrative pore density and length. [Time-resolved detectors for quantum ghost imaging (2025)](https://doi.org/10.1140/epjp/s13360-025-06393-y) describes how timing and accidental detections affect contrast. All 3D models, the simulated transmission maps and the reconstruction code are original. No paper figures, experimental images, data files or additional dependencies are distributed.

## Swept-source OCT 2

- The balanced receiver uses nominal sensor geometry, spectral range, bandwidth and saturation values (Ref. PDB210A/M, V21 p. 1584). Housing details and the first-order response are approximate. The adjustable attenuator uses a generic 2 mm glass delay and constant transmission across the sweep.
- [Plant OCT review](https://doi.org/10.3390/s25082467) and [leaf A-scans](https://pmc.ncbi.nlm.nih.gov/articles/PMC13341754/) informed the choice of epidermal and mesophyll echoes. Depths, strengths, scatterer positions, geometry and the 3D leaf are original illustrations. No instrument files or measured tissue data are bundled.

## Confocal microscope

- Reference data include the green filter bands (MDF-GFP2), the nominal objective specifications (MY5X-802 pp. 16–17) and the XYZ stage layout and travel (OTKB-FLS p. 4, MAX341 p. 4, MAX311D/M drawings). The objective barrels, slide adapter and stage geometry are original approximations.
- The 405, 532, 561 and 640 nm filter sets, channel splitter and 660–710 nm bandpass are generic planning models. Their ideal edges and fluorescent labels are original examples.
- The standard lens model uses [Gaussian beam propagation](https://www.physics.utoronto.ca/~phy485/LaserPhysics/dloads/ModOptNotes2010.pdf#page=159) for the excitation waist and the return focus. The [confocal resolution overview](https://evidentscientific.com/en/microscope-resource/knowledge-hub/techniques/confocal/resolutionintro) describes the effects of aperture and pinhole size on resolution.
- The pinhole readout uses the Airy disk diameter. The simulation includes the displaced detection response described in [Pinhole shifting lifetime imaging microscopy](https://pmc.ncbi.nlm.nih.gov/articles/PMC2743888/).
- [Kobayashi et al. on root greening in Arabidopsis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3336121/) report weak chlorophyll fluorescence near root tips and stronger signals in inner tissues of mature roots. [Kodama on chloroplast autofluorescence](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0152484) describes excitation at 488 nm and red emission around 680 nm, as well as shorter-wavelength background. viopta approximates the weak tip signal as zero. For the light-exposed mature root, it models a single 680 nm line from simulated chloroplasts in the stele. Excitation strengths are illustrative. Other sources of autofluorescence are omitted. No biological images or spectral datasets are bundled.
- The synthetic *Arabidopsis thaliana* root uses original procedural geometry. [Root tissue organization](https://pmc.ncbi.nlm.nih.gov/articles/PMC3243349/), [optical sections of root zones](https://doi.org/10.3390/ijms21176385) and [longitudinal root-tip images](https://pmc.ncbi.nlm.nih.gov/articles/PMC3180798/figure/fig7/) informed the appearance. The bright cell outlines represent a generic fluorescent label on the cell walls. Cell dimensions and label brightness are illustrative.

Document the source, version, license and shipped files here when adding any other dependency, data source or asset.
