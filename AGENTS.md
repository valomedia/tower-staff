# AGENTS.md – Tower Staff

## Project Snapshot

- `tower-staff` is a React 18 + TypeScript staff web app for Tower Assistance.
- The app lets staff handle Tower calls,
  use Azure Communication Services,
  and exchange data-channel messages with the caller apps.
- Application code lives in `src/`.
- Webpack, Jest, environment loading, and dev-server configuration live in `config/`.
- Script entry points live in `scripts/` and use CommonJS.
- Static browser assets live in `public/`.
- Ambient shared declarations live in `types/`.

## Commands

- Use Node.js 24.11 or newer in the Node 24 line,
  matching the dev container and CI's Node 24 toolchain.
  Babel 8 requires Node.js `^22.18.0 || >=24.11.0`.
- Install dependencies with `npm ci`.
- Start the development server with `npm start`.
- Run the Jest suite with `CI=true npm test -- --watchAll=false`.
- Install Chromium with `npx playwright install --with-deps chromium`.
  Run browser integration tests and their typecheck with `npm run test:integration`.
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can select an existing Chromium executable.
- Run ESLint and its configuration regression tests with `npm run lint`.
- Build production assets with `npm run build`.
- CI uses the shared `valomedia/github-workflows` Node/npm workflow without overriding its default Node.js version.
  The shared workflow installs dependencies with `npm ci --include=dev`,
  then runs `npm run build`,
  `npm run lint`,
  and its default npm test command.
  This repository also enables the shared integration-test job with Chromium installation.
- There is no separate app typecheck npm script at the moment;
  `npm run build` exercises the webpack, ESLint plugin, and TypeScript checker path.

## Environment and Secrets

- The app reads React-style environment variables through `config/env.js`.
- Use ignored local override files such as `.env.local`,
  `.env.development.local`,
  `.env.test.local`,
  or `.env.production.local` for machine-specific values.
- Do not commit real API keys,
  tokens,
  customer data,
  or other secrets.
- The Google Maps key is expected as `REACT_APP_MAPS_API_KEY` for local or deployed use.
- `REACT_APP_TOWER_API_ENDPOINT` can override the backend API endpoint.
- `TOWER_PROXY_TARGET` configures the development server backend proxy target.

## Source Layout

- `src/index.tsx` creates the React root and router.
- `src/Routes/App.tsx` owns app-wide context and the ACS call-client providers.
- `src/Components/` contains UI components and matching SCSS files.
- `src/Hooks/` contains reusable React hooks,
  including ACS calling-stack and device-selection hooks.
- `src/Api/` contains backend API wrappers and their tests.
- `src/Models/` contains TypeScript models and data-channel message types.
- `src/Lib/` contains small parsing and reviver helpers.
- `src/setupTests.ts` is the Jest setup file.

## Call Completion

- Preserve the backend `meeting` from `beginAssistance` for `endAssistance`;
  it is not the ACS call or group ID.
- Billing state and its 60-second deadline belong in `App`'s `useAssistanceBilling` hook,
  outside ACS providers that unmount during forced teardown.
- Time spent answering the billing prompt intentionally counts toward call duration.
  Submit only on selection or timeout;
  timeout is non-billable.
  Completion is fire-and-forget with no retries or save confirmation.
- Pause launch polling, ringing, acceptance, and token-expiry reload while billing is pending.
  Lifecycle tests mock ACS in `src/Routes/App.test.tsx`;
  browser integration tests still exclude successful calls.

## Code Conventions

- Keep React app code in TypeScript and TSX.
- Use function components and React hooks,
  matching the existing component style.
- Use the automatic React JSX runtime;
  do not add unnecessary `import React` lines solely for JSX.
- Preserve the repository's existing four-space indentation style.
- Keep model and component filenames in the existing PascalCase style.
- Keep hook filenames in the existing `useThing.ts` style.
- Prefer explicit exported model types for data-channel messages and backend payloads.
- Keep data-channel message shapes aligned with the README protocol documentation.
- Place unit tests next to the code they cover as `*.test.ts` or `*.test.tsx`.
- Place Playwright specs in `tests/integration/*.spec.ts` and import their `test`/`expect` from `fixtures.ts`.
  The fixture mocks the Tower HTTP boundary, blocks external traffic,
  and leaves app modules and the ACS SDK intact.
  Call success is outside this suite's scope;
  its deliberately invalid ACS token keeps acceptance disabled.
- Integration tests start their own server on `localhost:4173` and never reuse a running server.
  `scripts/start-integration.js` supplies a sanitized environment,
  skips `.env*` loading with `SKIP_DOTENV=true`, and disables backend proxying.
  Use `localhost`, not `127.0.0.1`, because the ACS SDK rejects plain HTTP on the latter.

## Config and Scripts

- `config/` and `scripts/` are Node.js files using CommonJS `require` and `module.exports`.
- Keep those files in CommonJS unless the whole toolchain is intentionally migrated.
- ESLint 10 uses `eslint.config.mjs` for both CLI and webpack linting.
  This file is ESM because `@eslint-react/eslint-plugin` v5 is import-only;
  the rest of the tooling stays CommonJS.
  React rules are explicitly mapped from the previous policy,
  with the original two `react-hooks` rules retained.
  Do not enable the broader recommended/compiler presets as an incidental dependency update.
  `scripts/test-eslint.js` verifies lint coverage with valid and invalid snippets.
- The custom webpack config is based on Create React App conventions;
  inspect existing helpers before changing build behavior.
- Keep `onlyRemoveTypeImports: false` in the TypeScript presets
  in both `config/webpack.config.js` and `config/jest/babelTransform.js`.
  Existing source imports interfaces without `import type`;
  Babel 8's default would retain those imports at runtime.
- Nested Babel 7 dependencies are still needed by tools such as SVGR.
  Do not force all transitive Babel packages onto Babel 8.
- Do not hand-edit generated output under `build/`,
  `coverage/`,
  or dependency directories.

## Deployment Notes

- `npm run build` writes production assets to `build/`.
- Deploy by uploading the contents of `build/` to the target web server.
- If `REACT_APP_TOWER_API_ENDPOINT` is relative,
  the hosting server must proxy that path to the backend.
- If `REACT_APP_TOWER_API_ENDPOINT` points directly to the backend domain,
  the backend must allow the required cross-origin requests.
