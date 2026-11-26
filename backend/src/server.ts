import { app } from './app';
import { config } from './config/env';
import { connectToDatabase } from './database/connect';

async function startServer(): Promise<void> {
  try {
    await connectToDatabase();
  } catch (error) {
    console.error('VeriTrace API was not started because its database is unavailable.', error);
    process.exitCode = 1;
    return;
  }

  const server = app.listen(config.port, () => {
    console.info(`VeriTrace API listening on http://localhost:${config.port}`);
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error('Unable to start VeriTrace API:', error.message);
    process.exitCode = 1;
  });
}

void startServer();
