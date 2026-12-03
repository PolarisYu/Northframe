# Known upstream issues and workarounds

## Next.js 16 static export on Windows

- Issue: https://github.com/vercel/next.js/issues/85374
- Pending fix: https://github.com/vercel/next.js/pull/99058
- Affected Northframe build host: Windows
- Production Linux builds are not affected.

Next.js 16 can write RSC payload files as nested paths such as
`archive/__next.archive/__PAGE__.txt`, while the browser requests
`archive/__next.archive.__PAGE__.txt`. This breaks prefetch and client navigation
even though direct HTML navigation works.

`apps/web` runs `scripts/normalize-static-export.mjs` after every `next build`.
The script has a fixture test and flattens only files beneath generated `__next.*`
directories; unrelated output is untouched. Remove the workaround after the
upstream fix is merged, released, and verified against Northframe's production
build and browser navigation tests.
