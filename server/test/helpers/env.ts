// Runs before any test file imports app code, so modules that read env at
// import time (rate limiter, JWT, Mongo URI) see test values.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-not-for-production';
process.env.MONGODB_ENV = 'test';
process.env.MONGODB_URI_TEST =
  process.env.MONGO_URL || process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/korsend_v1_compat';
delete process.env.REDIS_URL; // in-memory rate limiting only
delete process.env.CLIENT_URL;
process.env.SERVER_URL = 'http://korsend.test';
process.env.KORSEND_ALLOW_PRIVATE_URLS = 'true'; // v2 webhooks call a local test server
