// The Android app writes its GraphQL operations by hand (no codegen). This validates them
// against the committed schema, so a Suwayomi upgrade cannot break the app unnoticed.
//
//   pnpm check:android-graphql
import { readdirSync, readFileSync } from 'node:fs';
import { buildSchema, parse, validate } from 'graphql';

const NETWORK_DIR = new URL(
  '../../android/app/src/main/java/com/lukwn/lectormanga/data/network/',
  import.meta.url,
);
// Same directory, other server.
const IGNORED = /^AniList/;
const KOTLIN_DOLLAR = "${'$'}";
const DOLLAR_PLACEHOLDER = '\u0000';

const schema = buildSchema(readFileSync(new URL('../src/graphql/schema.graphql', import.meta.url), 'utf8'));

let checked = 0;
let failed = 0;
for (const file of readdirSync(NETWORK_DIR)) {
  if (!file.endsWith('.kt') || IGNORED.test(file)) continue;
  const source = readFileSync(new URL(file, NETWORK_DIR), 'utf8');

  const constants = new Map(
    [...source.matchAll(/const val (\w+) = """([\s\S]*?)"""/g)].map((match) => [match[1], match[2]]),
  );
  const strings = [...source.matchAll(/"""([\s\S]*?)"""/g), ...source.matchAll(/query = "([^"\n]+)"/g)];

  for (const [, raw] of strings) {
    if (!/^\s*(query|mutation)\s/.test(raw)) continue;
    const operation = raw
      .replaceAll(KOTLIN_DOLLAR, DOLLAR_PLACEHOLDER)
      .replace(/\$(\w+)/g, (text, name) => constants.get(name) ?? text)
      .replaceAll(DOLLAR_PLACEHOLDER, '$');
    const name = /(?:query|mutation)\s+(\w+)/.exec(operation)?.[1] ?? '(anonymous)';
    checked++;
    let errors;
    try {
      errors = validate(schema, parse(operation));
    } catch (error) {
      errors = [error];
    }
    if (errors.length > 0) {
      failed++;
      console.error(`✗ ${file} · ${name}`);
      for (const error of errors) console.error(`    ${error.message}`);
    }
  }
}

// Guards against the extraction silently finding nothing after a refactor.
if (checked < 15) {
  console.error(`Only ${checked} operations found in the Android app: has the code moved?`);
  process.exit(1);
}
console.log(`${checked} Android operations checked, ${failed} invalid`);
process.exit(failed > 0 ? 1 : 0);
