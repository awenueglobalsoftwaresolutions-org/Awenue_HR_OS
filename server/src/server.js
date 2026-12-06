import { env } from './config/env.js';
import { prisma } from './config/db.js';
import app from './app.js';

async function connectWithRetry(attempts = 3) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await prisma.$connect();
      return;
    } catch (err) {
      if (i === attempts) throw err;
      const delayMs = i * 1500;
      console.warn(`Database connection attempt ${i}/${attempts} failed (${err.errorCode || err.message}). Retrying in ${delayMs}ms…`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

await connectWithRetry();
const server = app.listen(env.port, () => console.log(`Awenue HR OS API on :${env.port}`));

const shutdown = async () => { server.close(); await prisma.$disconnect(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
