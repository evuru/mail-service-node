// End-to-end tests: the SDK against the real Kor Send server (Express app, MongoDB,
// local SMTP sink), using the server repo's own test harness. Run with `npm run test:e2e`.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = process.env.KOR_SEND_SERVER_DIR;
if (!server) throw new Error('Set KOR_SEND_SERVER_DIR to the server folder of mail-service-node.');

export default {
  test: {
    root: here,
    include: ['*.e2e.test.ts'],
    globals: true,
    setupFiles: [path.join(server, 'test/helpers/env.ts')],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
};
