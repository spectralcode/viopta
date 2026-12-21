# Optical models

## Reading a beam path

Open **Measure → Beam paths**. Each row follows one branch from its source to the last traced point. **Export all paths as CSV** saves the same measurements at full numerical precision. Two paths can share an initial segment. Adding their powers along that shared segment would count it twice.

- **Path length** sums the distances traveled by the central ray. **Optical path** includes refractive index and modeled element delays. A glass plate of thickness `t` and index `n` at normal incidence adds `(n − 1)t` relative to air. Interference also depends on phase changes at splitters and through focus.
- **End envelope** gives the nominal diameters perpendicular to propagation. For a Gaussian beam these are the 1/e² intensity diameters of the underlying envelope. A clipped or diffracted intensity profile can have a different width.
- **Incident power** estimates the power in the last traced segment before the last interaction. It includes upstream transmission and aperture losses. Fluorescence and the retinal return use relative intensities. Their incident power is omitted from the readout and left blank in CSV. A detector can intercept only part of that beam or combine several coherent paths.
- **Rays off path** counts sampled rays that follow a different sequence of components or reach a different stop. The bundle samples a disk on a regular grid. It does not weight samples by optical power. A total of zero in the CSV means only the central ray was traced.

For swept and broadband sources these values describe the center wavelength. Display colors, guide rays, beam brightness and the fade beyond the table edge never enter the exported values.

## Model limits

[Ray tracing](../src/interference.ts) follows the nearest interaction and branches at splitters. The tracer allows up to six branching decisions and 24 interactions per path (40 for a reference collimator). A limit can truncate a return path. Generic lenses use the thin-lens approximation. Glass singlets use spherical or planar surfaces and a wavelength-dependent refractive index.

[Wave propagation](../src/wave.ts) uses a scalar paraxial field sampled on a 128 × 128 grid when an aperture or source profile requires it. The interferogram combines up to two paths from the strongest incident source and suppresses unresolved fringes. Check sampling and aperture sensitivity before drawing quantitative conclusions.

[Confocal images](../src/microscope.ts) combine a depth-dependent excitation and pinhole response with a synthetic sample. The signal is relative. The [OCT](../src/oct.ts) sweep holds spatial modes and dispersion fixed at the center wavelength. Sample structure and scattering in the examples are illustrative.

See the [optical acceptance tests](engineering-plan.md#optical-acceptance-tests) for reference calculations. Numerical agreement with a reference case establishes accuracy only within the tested conditions.
