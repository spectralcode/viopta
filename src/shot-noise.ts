// Repeat a stationary exposure exactly while orbiting or returning to a scan.
export function shotNoise() {
  let seed = 193;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const normal = () =>
    Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  function poisson(mean: number) {
    if (mean > 40)
      return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal()));
    const limit = Math.exp(-mean);
    let n = 0;
    for (let p = random(); p > limit; p *= random()) n++;
    return n;
  }
  return { normal, poisson };
}
