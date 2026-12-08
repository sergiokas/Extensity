# Building Extensity

## Prerequisites

- Node.js 20.11+
- `make` and `zip`

Install the tooling (uglify-js, sass and Playwright) locally:

```
npm run setup
```

## Building

The extension source lives in `src/`; load that folder with *Load unpacked* on `chrome://extensions` during
development. To build the distributable version (`dist/` and `dist/dist.zip`) from it, run:

```
npm run build
```

(`make` works too; it uses the tools from `node_modules/.bin`, falling back to globally installed ones.)

## Checking and testing

```
npm run check        # static checks: manifest, file references, MV3 CSP rules
npm test             # end-to-end tests in headless Chromium
npm run test:headed  # same, with visible browser windows
npm run test:dist    # build, then run the tests against dist/
```

See [AGENTS.md](AGENTS.md) for details on the test setup and project conventions, and its *Releasing* section
for the release checklist.
