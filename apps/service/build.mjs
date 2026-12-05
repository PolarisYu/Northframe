import { build } from 'esbuild'

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  jsx: 'automatic',
  sourcemap: false,
  minify: false,
  legalComments: 'eof',
  banner: {
    js: "import { createRequire as __northframeCreateRequire } from 'node:module'; const require = __northframeCreateRequire(import.meta.url);",
  },
  external: [
    'fastify',
    '@fastify/static',
    '@fastify/cookie',
    '@fastify/multipart',
    'sharp',
  ],
})
