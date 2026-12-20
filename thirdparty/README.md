# Third-party materials

The MIT license in the project root covers original viota work. Other authors retain their own licenses. Run `npm run build` after dependency changes to refresh the [complete package inventory](packages.md) from the lockfile and copy notices into the static build.

- [Three.js](https://threejs.org/) provides WebGL rendering, OrbitControls, Reflector, BufferGeometryUtils for smoothing screw heads and lighting environment tools. See the [MIT notice](three-LICENSE.txt).
- [Vite](https://vite.dev/) builds the site and may include runtime helpers. See its [license and bundled notices](vite-LICENSE.md).
- TypeScript and the remaining development packages are build tools. Their exact versions and license identifiers are in the inventory.
- Local development checks also used [Prettier 3.6.2](https://github.com/prettier/prettier/tree/3.6.2) (MIT) and [Playwright Core 1.56.1](https://github.com/microsoft/playwright/tree/v1.56.1) (Apache-2.0) with Chrome. These tools are outside the public build.

## Optical data

- [fft.js 4.0.4](https://www.npmjs.com/package/fft.js/v/4.0.4) performs the Fourier transforms for diffraction. See the [MIT notice](fft-LICENSE.txt). The optical calculations use [fractional Fourier propagation](https://www.ee.bilkent.edu.tr/~haldun/publications/ozaktas121.pdf) in a Gaussian reference frame.
- The swept-source OCT example also uses fft.js for the A-scan. The model follows [complementary optical powers and depth reconstruction](https://pmc.ncbi.nlm.nih.gov/articles/PMC11563341/) and [uniform wavenumber sampling in swept-source OCT](https://pmc.ncbi.nlm.nih.gov/articles/PMC2830822/). The layout, adapter, swept source, sample and paired detector heads are original planning models. No external OCT data or code is bundled.

The two N-BK7 lenses use numeric parameters extracted from the manufacturer's Zemax files. The source files remain external. Download **Zemax (ZMX)** under Support Documents on [LB1471](https://www.thorlabs.com/item/LB1471) (3361-S03.zmx) and [LB1676](https://www.thorlabs.com/item/LB1676) (3364-S03.zmx). Name the downloads `LB1471.zmx` and `LB1676.zmx`, then run `node scripts/lenses.mjs <folder>`. The script verifies the two standard spherical surfaces and generates the dimensions in `src/lenses.json`. The [catalog](https://www.thorlabs.com/catalogpages/V21/676.PDF) rounds the center thicknesses.

The [Thorlabs plano-convex catalog](https://www.thorlabs.com/images/Catalog/V19_08_Optics.pdf#page=56) and [plano-concave catalog](https://www.thorlabs.com/catalogpages/710.pdf#page=3) supply the rounded radii and center thicknesses for LA1422, LA1131, LA1608, LA1509, LA1433, LA1708, LC1715 and LC1120. These models use a plane and a spherical surface with N-BK7 dispersion. The generic thin lens uses no manufacturer prescription.

The meshes, materials and icons are original. No vendor CAD, product photos, logos or original lens files are included. Thorlabs part numbers identify nominal reference products. No manufacturer endorsement is implied.

The refractive index at each source wavelength is calculated from the Sellmeier coefficients in the [SCHOTT N-BK7 data sheet](https://media.schott.com/api/public/content/41e799d0bf874807a0bb8e702fbb75b5?v=54856406). The [Gaussian beam propagation reference](https://www.edmundoptics.com/knowledge-center/application-notes/lasers/gaussian-beam-propagation/) describes the paraxial model. viota implements these calculations locally.

- [Mount drawing](https://lenlasers.ru/upload/iblock/6ec/ktbnusqapocokwjy9ap56lzyq7yvgjx0/KM100_AutoCADPDF.pdf), [lens mount drawing](https://thin01mstroc282prod.dxcloud.episerver.net/globalassets/items/l/lm/lmr/lmr1_m/0002-e0w.pdf), [mirror catalog](https://www.thorlabs.com/images/Catalog/V21/V21_3_Optics.pdf#page=113)
- [Mounting bases](https://www.thorlabs.com/catalogpages/V21/88.PDF), [post options](https://www.thorlabs.com/catalogpages/obsolete/2018/ESK03_M.pdf#page=2), [interferometer parts](https://www.thorlabs.com/catalogpages/obsolete/2018/EDU-MINT1.pdf#page=5)
- [Thorlabs 30 mm cage plates](https://www.thorlabs.com/catalogpages/obsolete/2020/CP01_M.pdf#page=4) use M4 locking setscrews with a 2 mm hex socket. For the loose screw, viota uses the [M4 × 0.7 thread](https://www.thorlabs.com/catalogpages/Obsolete/2021/SS4MS5C.pdf#page=4) and a 5 mm length from the [HW-KIT3/M kit](https://www.thorlabs.com/Images/PDF/Vol18_099.pdf). The thread profile and socket depth are illustrative.
- [BelMetric M6 ISO 7089 flat washer drawing](https://belmetric.com/content/A-PDF_Drawings/WFHV-ISO7089-6-SS.pdf) supplies the nominal washer dimensions. The generic M6 × 20 mm screws are a planning choice.
- The [Thorlabs PT1 drawing, 2824-E0W, revision K](https://media.thorlabs.com/globalassets/items/p/pt/pt1/pt1/2824-e0w.pdf) gives the nominal envelope, hole pattern and 25.4 mm travel. The [150-811ST micrometer specifications](https://www.thorlabs.com/catalogpages/obsolete/2016/150-801ST.PDF#page=1) give 0.025 in per turn and 0.001 in per division. viota treats the illustrated length as mid-travel. The rails, fasteners, scale and transverse BA1/M mounting arrangement are approximate.

## Confocal microscope references

- [Kobayashi et al. on root greening in Arabidopsis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3336121/) report weak chlorophyll fluorescence near root tips and stronger signals in inner tissues of mature roots. [Kodama on chloroplast autofluorescence](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0152484) describes excitation at 488 nm and red emission around 680 nm, as well as shorter-wavelength background. viota uses a single 680 nm line, synthetic spatial distribution and illustrative excitation strengths. It omits the shorter-wavelength background. No biological images or spectral datasets are bundled.
- The 405, 532, 561 and 640 nm filter sets, channel splitter and 660–710 nm bandpass are generic planning models. Their ideal edges and fluorescent labels are original examples.

- The original detection model uses the [pinhole effect in confocal microscopy](https://www.leica-microsystems.com/en/science-lab/life-science/pinhole-effect-in-confocal-microscopes) and the displaced detection response described in [Pinhole shifting lifetime imaging microscopy](https://pmc.ncbi.nlm.nih.gov/articles/PMC2743888/). No code or images from these references are included.
- The [Thorlabs MDF-GFP2 table](https://www.thorlabs.com/catalogpages/Obsolete/2019/TLV-QFXL-GFP2.pdf#page=3) supplies nominal filter bands. The pinhole readout uses the [Airy disk diameter](https://www.microscopyu.com/tutorials/imageformation-airyna).
- The Thorlabs tables for [Mitutoyo MY10X-803 and MY50X-805](https://www.thorlabs.com/catalogpages/Obsolete/2024/MY5X-802.pdf#page=16) and [MY20X-824](https://www.thorlabs.com/catalogpages/Obsolete/2024/MY5X-802.pdf#page=17) supply the nominal magnification, numerical aperture, working distance, design wavelength range, 95 mm parfocal length and 200 mm tube lens reference. viota derives the entrance pupil diameter from the focal length and numerical aperture. The barrels, color bands, clamp and previews are original approximations.
- The [Thorlabs sample stage](https://www.thorlabs.com/catalogpages/Obsolete/2020/OTKB-FLS.pdf#page=4) pairs a MAX311D/M with a slide holder. The [NanoMax specifications](https://www.thorlabs.com/catalogpages/Obsolete/2018/MAX341.pdf#page=4) give 4 mm travel and a 62.5 mm deck height. The [MAX311D drawing](https://www.meetoptics.com/docs/webp/thorlabs/e3465e682d455d5d61d124f4e2c143fa_b9074b83_840_649_.webp), [metric NanoMax drawing](https://www.meetoptics.com/docs/webp/thorlabs/074066d521967cd02a0ebd82eeeb7639_a076ff9e_1920_1483_.webp) and [stage photo](https://azimp.ru/upload/iblock/266/8ittdh82kp9iiw40fit9ejzwyd7psjck.jpg) guided the original geometry. The upright slide adapter is a viota design.

- The synthetic *Arabidopsis thaliana* root uses original procedural geometry. [Root tissue organization](https://pmc.ncbi.nlm.nih.gov/articles/PMC3243349/), [optical sections of root zones](https://www.mdpi.com/1422-0067/21/17/6385) and [longitudinal root-tip images](https://pmc.ncbi.nlm.nih.gov/articles/PMC3180798/figure/fig7/) informed the appearance. Cell dimensions and green wall brightness are illustrative.

These are external references. No manufacturer drawing, photograph, CAD file or measured fluorescence data ships with viota.

Document the source, version, license and shipped files here when adding any other dependency, data source or asset.
