# Build and test

Use Node 24.15 or later within the 24.x series, npm and the root lockfile. Run from the repository root.

```sh
npm ci
npx playwright install --with-deps chromium
npm run check
```

Use npm run dev for the web preview on port 3000. Keep the preview private in Codespaces. The page has no live accounts. Its app name, origin and appearance settings stay in the browser.

The test runner starts and stops its own production build server on loopback port 3210. The protocol fixture uses 127.0.0.1:4310, 127.0.0.2:4311 and 127.0.0.3:4312. Keep these ports free. Do not forward them publicly. No real accounts or API credentials are needed.

Run npm test -- web or npm test -- identity after building to select a suite. An in-memory provider warning is expected in the identity fixture. State lasts only for that run. Run npm run format:check for source formatting.
