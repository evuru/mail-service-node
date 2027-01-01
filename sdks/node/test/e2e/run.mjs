// Runs the e2e suite with the server repo's vitest, so this package needs no test dependencies.
// Needs: the repo's server folder with npm install done (or KOR_SEND_SERVER_DIR) and a MongoDB it may wipe (MONGO_URL).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Default: the server folder of this repo (sdks/node/test/e2e -> server).
const server = process.env.KOR_SEND_SERVER_DIR || path.resolve(here, '../../../../server');
process.env.KOR_SEND_SERVER_DIR = server;
const config = path.join(here, 'vitest.config.mjs');
const r = spawnSync(path.join(server, 'node_modules/.bin/vitest'), ['run', '--config', config], { stdio: 'inherit', cwd: server, env: process.env });
process.exit(r.status ?? 1);
