import { defineConfig } from 'vitest/config'

/** Tests against the Firestore emulator (`npm run test:emulator`); it needs Java, so `npm test` leaves them out. */
export default defineConfig({
  test: { include: ['tests/emulator/*.spec-emulator.ts'], fileParallelism: false, testTimeout: 20_000 },
})
