// Writes src/schema.data.ts from the specification, so that the reader goes by the schema that everybody else has.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (path) => new URL(path, import.meta.url);
const schema = JSON.parse(readFileSync(at('../../spec/ayr.schema.json'), 'utf8'));
writeFileSync(
  at('src/schema.data.ts'),
  `// Made from spec/ayr.schema.json by make.mjs.
import type { Schema } from './schema.js';

export const SCHEMA = ${JSON.stringify(schema)} as unknown as Schema;
`
);
