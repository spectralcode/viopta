import {
  isLens,
  isObjective,
  isDetectorHead,
  opticType,
  type Assembly,
  type Optic,
} from "./catalog.ts";
import type { SurfaceHit } from "./interference.ts";

function jokes<T>(lines: T[]) {
  let last: T;
  return () => {
    const choices = lines.filter((line) => line !== last);
    last = choices[Math.floor(Math.random() * choices.length)];
    return last;
  };
}

export const laser = jokes<[string, boolean?]>([
  ["The law of reflection is still valid."],
  ["I have become the detector."],
  ["My personal damage threshold has been exceeded."],
  ["That mirror has excellent reflectivity."],
  ["The return signal was stronger than expected."],
  ["I should have used a beam dump."],
  ["Direct experimental feedback."],
  ["Detector saturated."],
  ["Free LASIK! Woohoo!"],
  ["Ouch! That was the good eye!", true],
  ["I can see the wavelength now."],
  ["Alignment confirmed."],
  ["Retina successfully calibrated."],
  ["New blind spot unlocked!", true],
  ["Who needs a beam profiler anyway?"],
  ["The human eye is a remarkably sensitive detector."],
  ["Safety glasses were in the budget, right?"],
  ["Looks like my career in optics just got a little darker."],
]);

export const trail = jokes([
  "I think my detector has developed some dead pixels.",
  "I can still see the experiment with my eyes closed.",
  "The laser safety goggles were on the other table.",
  "Ah, good old retinal laser surgery.",
  "I smell burnt laser safety goggles.",
]);

export const unlock = jokes([
  "Look at me. I am the laser safety instructor now.",
  "Who gave the PhD student the keys?",
  "The safety briefing was mostly theoretical.",
  "What could possibly go wrong?",
  "The lab is mine after 6 PM.",
  "Maximum power. Minimum responsibility.",
  "Today we investigate irreversible processes.",
  "The risk assessment is currently under review.",
  "I have read and understood the safety instructions. Probably.",
  "Switching from optical engineering to demolition engineering.",
  "Laser safety officer has left the building.",
  "Laser safety is now optional.",
  "Peer review this.",
  "Unsupervised access granted.",
  "The interlock was just a suggestion.",
]);
const boostJoke = jokes([
  "I asked for a raise. This works.",
  "I’m taking my research to new heights.",
  "That’s one way to get above the noise floor.",
  "Laser thruster for the win!",
]);
const impactJoke = jokes([
  "Radiation pressure was stronger than anticipated.",
  "That was supposed to be a non-destructive measurement.",
  "Have you considered reducing the pulse energy?",
  "Another successful ablation experiment.",
  "The manufacturer did mention a maximum power rating.",
  "This will look great in the supplementary video.",
  "The alignment procedure has been significantly accelerated.",
  "I should probably document this.",
  "We can probably still publish this.",
  "Alignment complete.",
  "One less degree of freedom.",
  "Problem removed.",
  "Successfully reduced optical complexity.",
  "This is why we can’t have nice optics.",
  "Manufacturer warranty voided.",
  "Good luck explaining this to your supervisor.",
]);

export const fall = jokes([
  [
    "Finally, a career outside academia!",
    "Your postdoc application was successful.",
  ],
  ["I’m going into consulting!", "You lack industry experience."],
  ["Leaving the academic system!", "Welcome to your second postdoc."],
  ["Finally, some work-life balance!", "Well, that was short."],
  ["Quantum jump to the ground state!", "Excited state restored."],
  ["Industry, here I come!", "Your application was unsuccessful."],
  ["Goodbye, optical engineering!", "Ah, here we go again."],
  ["I quit academia!", "Your contract has been extended."],
  ["I have no results. I’m going home.", "Wait… the conference is WHEN?!"],
  ["I’m leaving this field!", "You are still in the field."],
  ["My PhD ends here!", "Reviewer 2 requests another experiment."],
  [
    "I should have gone into software engineering.",
    "Welcome back to hardware.",
  ],
]);

export const achievement = jokes([
  ["Optical alignment perfected", "No components. No misalignment."],
  [
    "Zero-loss optical system",
    "Measured transmission of the empty table is 100%.",
  ],
  ["Research completed", "You may now begin writing your dissertation."],
  ["Laboratory manager", "You have successfully cleared your workspace."],
  ["Minimalist", "Your optical setup has reached its simplest possible form."],
  ["Absolute darkness", "Finally, a perfect dark measurement."],
  ["Budget exhausted", "Please apply for another research grant."],
  ["End of the optical path", "Thank you for your contribution to science."],
  ["Reproducibility achieved", "Nobody can reproduce this experiment."],
  [
    "Congratulations!",
    "You have successfully eliminated all sources of optical misalignment.",
  ],
]);
export const secret = [
  "High-energy laser ablation",
  "Only dust remains. So much for the cleanroom.",
];

const comboTitles = [
  "Two-photon absorption",
  "Third-harmonic generation",
  "Four-wave mixing",
];
const comboLines = jokes([
  ["Interesting…", "Reproducible!", "Publishable!"],
  [
    "Pump–probe experiment.",
    "Pump–pump–probe experiment.",
    "Where’s the probe?!",
  ],
  [
    "Optical levitation!",
    "Stable optical trapping!",
    "Nobel Prize in Physics!",
  ],
  ["Again!", "AGAIN!", "Please remember this is a scientific instrument."],
  [
    "Two hits.",
    "Three hits.",
    "Have you considered a career in experimental physics?",
  ],
]);

const screwJoke = jokes([
  "Finally got that screw out of there!",
  "Technically, the screw has been removed.",
  "Screw this.",
  "Who needs magnets?",
  "Problem solved at the atomic level.",
  "Your screw is now available in the gas phase.",
  "Successfully converted a mechanical problem into a ventilation problem.",
  "That screw will never bother anyone again.",
  "Somewhere, a mechanical engineer just started crying.",
  "The screw is now everywhere in the laboratory.",
  "No screw left behind. Not even a single atom.",
]);
const departure = jokes([
  "Now THIS is a nonlinear effect.",
  "Successfully increased the working distance.",
  "The component has left the optical axis.",
  "A statistically significant displacement.",
]);

const byOptic: Partial<Record<Optic, string>> = {
  ND: "Apparently, the optical density was insufficient.",
  Pinhole: "Pinhole diameter successfully increased.",
  DM: "Mirror successfully deformed.",
  Polarizer: "The result was highly polarizing.",
  Grating: "Great.",
  Galvo: "Scan range exceeded.",
};

function reaction(a: Assembly) {
  const { optic, kit } = a;
  if (kit === "objective") return "The particles are free!";
  if (kit === "stage") return "Translation complete. Rotation was unexpected.";
  if (kit === "laser" || optic === "Source" || optic === "FsLaser")
    return "There can be only one.";
  if (kit === "camera" || optic === "Camera" || optic === "TimeCamera")
    return "Last image successfully acquired.";
  if (isObjective(optic)) return "Your working distance is now several meters.";
  if (isDetectorHead(a) || optic === "Bucket")
    return "Signal-to-noise ratio is now undefined.";
  if (isLens(a) || optic === "Cylinder") return "We appear to have lost focus.";
  if (a.leaf || optic === "Slide" || optic === "GhostLeaf")
    return "The sample is no longer biologically relevant.";
  if (a.stageMm !== undefined) return "Travel range exceeded.";
  if (opticType(optic) === "Mirror") return "Time for some self-reflection.";
  return optic && byOptic[optic];
}

export function reactions(items: Assembly[]) {
  const mirrors = items.filter((a) => opticType(a.optic) === "Mirror");
  const interferometer =
    mirrors.length === 2 &&
    items.some((a) => a.role === "Beam splitter") &&
    items.some((a) => a.role === "Screen");
  let sequence: string[] = [];
  let misses = 0,
    tableHits = 0,
    fallen = 0,
    loose = 0,
    last = "",
    both = false;
  return {
    shot(hits: SurfaceHit[], dislodged: number, combo = 0, boosted = false) {
      loose = dislodged;
      const targets = hits.filter((h) => h.hit);
      misses = hits.length ? 0 : misses + 1;
      tableHits =
        hits.length === 1 && hits[0].kind === "Table" ? tableHits + 1 : 0;
      if (combo === 2) sequence = comboLines();
      if (combo === 5)
        return ["High-impact research", "Five impacts. Zero citations."];
      if (combo > 1) {
        const i = combo - 2;
        if (comboTitles[i]) return [comboTitles[i], sequence[i]];
        return;
      }
      if (hits.some((h) => h.kind === "Screw")) return screwJoke();
      if (boosted) return boostJoke();
      if (!hits.length)
        return misses % 5 === 0
          ? "Have you tried aligning the laser?"
          : undefined;
      const line =
        targets.length > 1
          ? "Multiphoton destruction."
          : targets.length
            ? reaction(targets[0].hit!)
            : tableHits % 3 === 0
              ? "That’s a very expensive beam dump."
              : undefined;
      last = line && line !== last ? line : impactJoke();
      return last;
    },
    motion(gone: Set<Assembly>, dislodged: number) {
      const chain = dislodged > loose;
      loose = dislodged;
      if (gone.size > fallen) {
        fallen = gone.size;
        if (interferometer && !both && mirrors.every((m) => gone.has(m))) {
          both = true;
          return "No more interference.";
        }
        return departure();
      }
      if (chain) return "Highly efficient energy transfer.";
    },
  };
}
