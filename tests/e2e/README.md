# End-to-end tests

Browser tests of the admin panel against the real backend: a real login, real
API calls, a real database. They catch what the backend's PHPUnit suite and
`nuxt build` cannot see:

- a screen that throws or renders nothing;
- a button offered for something the server refuses;
- a flow whose pieces are each tested but never together. A language added to
  a system e-mail was saved and never sent from 2026-08-25 to 2026-12-08.

## Running

The local stack must be up (`./start.sh` in the root folder): the API on
:8006 and the Nuxt dev server on :3000.

```bash
npm run test:e2e                   # the whole suite, about 4 minutes
npm run test:e2e -- roles          # files whose name matches "roles"
npm run test:e2e -- -g "super"     # tests whose title matches "super"
npx playwright show-report         # the HTML report of the last run
```

`scripts/e2e.sh` does two things:

1. It runs `php artisan e2e:reset-tenant` in the backend. The `e2e` tenant gets
   a fresh database each run, so the tests start from what a newly
   provisioned tenant has. No run touches another tenant's data. The command
   refuses to run outside the `local` and `testing` environments.
2. It runs Playwright in Docker (`tests/e2e/Dockerfile`), with socat mirroring
   :3000 and :8006 into the container. The page is then served from
   `localhost`, as in a real browser. The app calls the API at
   `localhost:8006`, and any other origin changes CORS. It also mirrors the
   customer platform (:8010) and its Mailpit (:8025), which `portal.spec.ts`
   reads from Node. When either is down, the two tests that need them are
   skipped and the reason is printed. The platform keeps its own database,
   so the `e2e` tenant's directory entry outlives the reset.

A failed test leaves a screenshot and a trace in `test-results/`. Open the
trace with `npx playwright show-trace <path>`.

## Writing a test

- Import `test` and `expect` from `./support/fixtures`, not from
  `@playwright/test`. That version fails any test whose page throws an
  uncaught error or gets a 5xx from the API, whatever the test is about.
- Tests start logged in as the tenant owner (`auth.setup.ts` saves the
  session). For someone else, use
  `test.use({ storageState: { cookies: [], origins: [] } })` and `logIn()`.
- Prepare data through `support/api.ts` and assert through the screen. Each
  form should be clicked through by one test, not by every test that needs a
  record.
- Name records with `unique()`. The database is fresh for each run but
  shared by every test in it, and the tests run one at a time, in file order.
- Prefer selectors that do not depend on the language: structure, icons,
  `href`s. Tests run with an `en-US` browser.
- Before trusting a new test, break what it protects and watch it fail.

`navigation.spec.ts` reads the sidebar's own menu, so a screen added there is
opened by the suite without any change here.

## Not in CI yet

The suite needs the backend running, with a database and Redis. The panel's
CI (`.github/workflows/build.yml`) only builds the app. Running these tests
there means starting the backend stack in the workflow, which needs the
backend repository checked out alongside.
