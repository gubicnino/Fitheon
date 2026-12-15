import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { artModule, artProblems } from './artFiles';

const app = new URL('../../../apps/mobile/', import.meta.url);
const root = fileURLToPath(new URL('assets/sprites', app));

const problems = artProblems(root);
if (problems.length > 0) {
  console.error(`The art is not usable, nothing was written:\n${problems.map(p => `- ${p}`).join('\n')}`);
  process.exitCode = 1;
} else {
  writeFileSync(fileURLToPath(new URL('src/gym/art.generated.ts', app)), artModule(root));
  console.log('Wrote apps/mobile/src/gym/art.generated.ts');
}
