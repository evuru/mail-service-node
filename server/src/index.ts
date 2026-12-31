import dotenv from 'dotenv';
dotenv.config(); // fallback for plain `npm start` with a .env file; no-op when dotenv-cli pre-loaded a named env file

import { connectDB } from './config/db';
import { createApp } from './app';

const PORT = Number(process.env.PORT) || 4001;

if (!process.env.JWT_SECRET) {
  console.error('[Server] FATAL: JWT_SECRET env var is not set. Refusing to start.');
  process.exit(1);
}

const app = createApp();

const start = async () => {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`[[Server] http://localhost:${PORT} | MONGODB_ENV=${process.env.MONGODB_ENV} | NODE_ENV=${process.env.NODE_ENV}`);
  });
};

start().catch(console.error);
