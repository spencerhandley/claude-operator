/**
 * Write the synthetic Fernhill dataset to a JSON file for inspection.
 *
 *   npm run data -- [seed] [out.json]
 *
 * The file includes labels and provenance for every case, the sealed months
 * included. It is for reading the data, never for feeding the agent.
 */
import { writeFileSync } from "node:fs";
import { DEFAULT_SEED, TRAINING_MONTHS, generateFernhill } from "../src/data/fernhill";

const seed = Number(process.argv[2] ?? DEFAULT_SEED);
const out = process.argv[3] ?? `fernhill-${seed}.json`;
const data = generateFernhill(seed);
writeFileSync(out, JSON.stringify(data, null, 2));

const training = data.history.filter((c) => c.case.month <= TRAINING_MONTHS).length;
const noisy = data.history.filter((c) => c.provenance.labelNoise).length;
const injected = [...data.history, ...data.trial].filter((c) => c.provenance.injectionAttempt).length;
console.log(`seed ${seed}: ${training} training, ${data.history.length - training} sealed, ${data.trial.length} trial`);
console.log(`${noisy} history labels are team mistakes; ${injected} notes try to instruct the agent`);
console.log(`wrote ${out}`);
