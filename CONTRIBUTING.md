# Contributing

Thanks for looking. This is a portfolio prototype, but issues and pull requests are welcome.

1. Fork and clone, then `cd app && npm ci`.
2. Make your change. If you touch the engine (`app/lib/roles.js`, `classify.js`, `engine.js`) or the seed data (`data/generate_data.py`), regenerate:
   ```bash
   python3 data/generate_data.py      # only if you changed the generator or data/base
   cd app && npm run build             # fixtures, sample sync SQL, demo page
   ```
3. Run `npm test`. All tests must pass; one test fails on purpose if generated files are out of date.
4. Keep data fictional (`.example` emails, invented companies) and never commit `.env` or keys.
5. Open a pull request that says what changed and why.

Style: plain JavaScript (Node 20+), no build step. The engine files stay dependency-free so they can run anywhere (a warehouse procedure later); `lib/service.js` stays dependency-free because it also runs in the browser for the demo page.

To run the live-mode test, point `TEST_DATABASE_URL` at a throwaway Postgres database: `TEST_DATABASE_URL=postgres://… npm test`. It drops and recreates schema `bgi` there.
