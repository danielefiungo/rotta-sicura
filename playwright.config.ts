import { defineConfig } from '@playwright/test';

/** Con PORTA diverse più gruppi di prove possono girare insieme. */
const porta = Number(process.env.PORTA ?? 4179);

/** Le prove usano la build di produzione, servita sotto un percorso di progetto come su GitHub Pages. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: `test-results/${porta}`,
  fullyParallel: true,
  workers: Number(process.env.OPERAI ?? 6),
  timeout: 45_000,
  expect: { timeout: 6_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${porta}/prova/rotta-sicura/`,
    channel: 'chrome',
    locale: 'it-IT',
    actionTimeout: 6_000,
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=user-gesture-required'] },
  },
  webServer: {
    command: `node strumenti/anteprima.ts /prova/rotta-sicura/ ${porta}`,
    url: `http://127.0.0.1:${porta}/prova/rotta-sicura/`,
    reuseExistingServer: false,
  },
});
