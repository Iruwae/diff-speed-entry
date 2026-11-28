// diff-speed-01 entry driver (program/v1, node22): answers every case in
// /input/cases.json with solve.js's run() and writes /output/answers.json.
//
// The V8 flag must be set BEFORE solve.js is imported, so solve.js is
// loaded with a dynamic import after setFlagsFromString runs; static
// imports here are node built-ins only.

import { setFlagsFromString } from 'node:v8';
setFlagsFromString('--no-incremental-marking');

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { run } = (await import('./solve.js')) as { run: (input: unknown) => string };

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8')) as {
  id: string;
  input: unknown;
}[];
const answers = cases.map((c) => run(c.input));

mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));
