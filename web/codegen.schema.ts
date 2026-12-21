import type { CodegenConfig } from '@graphql-codegen/cli';

// Introspects the running Suwayomi server and writes the SDL that the rest of the
// project is typed against. Re-run whenever SUWAYOMI_TAG changes, and commit the result.
const endpoint = process.env.SUWAYOMI_GRAPHQL_URL ?? 'http://localhost:4567/api/graphql';

const config: CodegenConfig = {
  schema: endpoint,
  generates: {
    'src/graphql/schema.graphql': {
      plugins: ['schema-ast'],
      config: { includeDirectives: true, sort: false },
    },
  },
};

export default config;
