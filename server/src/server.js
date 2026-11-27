import { env } from './config/env.js';
import { prisma } from './config/db.js';
import app from './app.js';

await prisma.$connect();
const server = app.listen(env.port, () => console.log(`Awenue HR OS API on :${env.port}`));

const shutdown = async () => { server.close(); await prisma.$disconnect(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
