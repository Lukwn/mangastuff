import type { CodegenConfig } from '@graphql-codegen/cli';

// Generates typed documents from the committed schema (no live server needed).
// Unknown fields/arguments in operations/*.graphql make this fail, by design.
const config: CodegenConfig = {
  schema: 'src/graphql/schema.graphql',
  documents: ['src/graphql/operations/**/*.graphql'],
  ignoreNoDocuments: false,
  generates: {
    'src/graphql/generated/': {
      preset: 'client',
      presetConfig: {
        // Plain documents; no fragment-masking helpers.
        fragmentMasking: false,
      },
      config: {
        // Operations are emitted as typed strings (TypedDocumentString): our fetch
        // wrapper sends them as-is, so the `graphql` runtime is not shipped to the browser.
        documentMode: 'string',
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        // Custom scalars declared in schema.graphql (Suwayomi v2.4.2539).
        scalars: {
          // 64-bit integer serialized as a string (ids of sources, timestamps in ms).
          LongString: 'string',
          Cursor: 'string',
          // ISO-8601 duration string.
          Duration: 'string',
          Upload: 'File',
        },
      },
    },
  },
};

export default config;
