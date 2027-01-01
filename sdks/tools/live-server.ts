// Starts the real Kor Send server (test harness: fresh MongoDB database, local SMTP sink)
// on a port, for the cross-language live tests. Run with the server repo's ts-node:
//   cd server && MONGO_URL=mongodb://127.0.0.1/korsend_live node node_modules/.bin/ts-node --transpile-only ../sdks/tools/live-server.ts
/* eslint-disable @typescript-eslint/no-var-requires */
const path = require('path');
const server = process.env.KOR_SEND_SERVER_DIR || path.resolve(__dirname, '../../server');
require(path.join(server, 'test/helpers/env.ts'));
process.env.PUBLIC_API_URL = 'https://korsend.test';
const { startHarness } = require(path.join(server, 'test/helpers/harness.ts'));
const { drain } = require(path.join(server, 'test/helpers/v2.ts'));

(async () => {
  const h = await startHarness();
  const listener = h.app.listen(Number(process.env.PORT || 0), '127.0.0.1', () => {
    const port = listener.address().port;
    console.log(JSON.stringify({ base_url: `http://127.0.0.1:${port}`, key: h.key, email: 'owner@example.com', password: 'password123' }));
  });
  setInterval(() => { drain().catch(() => undefined); }, 300);
})();
