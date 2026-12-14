# AGENTS.md – Tower Staff

## Commands

- `npm ci && npx playwright install --with-deps chromium` - install dependencies.
- `npm start` - start the development server.
- `npm run lint` - run lint.

## Testing

- `CI=true npm test -- --watchAll=false` - run the normal test suite.
- `npm run test:integration` - run integration tests.

## Structure

- `config/` - scripts for generating the build config.
- `public/` - statically served files.
- `scripts/` - scripts for building and developing the app.
- `src/Api/` - backend API wrappers and their tests.
- `src/Components/` - UI components and matching SCSS files.
- `src/Hooks/` - reusable React hooks.
- `src/Models/` - TypeScript models and data-channel message types.
- `src/Lib/` - small parsing and reviver helpers.
- `src/Routes/App.tsx` - app-wide context and the ACS call-client providers.
- `src/index.tsx` - the React root and router.
- `tests/integration/` - integration tests.
- `types/` - module and namespace declarations.
