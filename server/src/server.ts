import http from 'http';
import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { initSocketServer } from './sockets/socket';

const server = http.createServer(app);
initSocketServer(server);

async function connectDatabaseWithRetry(maxRetries = 5, baseDelayMs = 2000): Promise<boolean> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      console.log('PostgreSQL database connected.');
      return true;
    } catch (err) {
      const delay = baseDelayMs * attempt;
      console.warn(
        `PostgreSQL connection attempt ${attempt}/${maxRetries} failed: ${(err as Error).message}`
      );
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  console.error(
    'Database unreachable after bounded retries. Server will still start and report 503 on /api/ready until PostgreSQL is available.'
  );
  return false;
}

async function start() {
  server.listen(env.PORT, '0.0.0.0', () => {
    console.log(`EcoTrace AI Server running on 0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  });
  await connectDatabaseWithRetry();
}

start();

async function shutdown(signal: string) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
