'use strict';

const { once } = require('node:events');
const { loadConfig } = require('./config');
const { createDatabase } = require('./database');
const { createApp } = require('./app');

async function start() {
  const config = loadConfig();
  const database = createDatabase(config);
  let server;

  try {
    await database.connect();
    server = createApp({ database, config }).listen(config.port, config.host);
    await once(server, 'listening');
    console.log(`Listening on ${config.port} (${config.environment}, ${config.version})`);
  } catch (error) {
    await database.close().catch(() => {});
    throw error;
  }

  let stopping = false;
  function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    console.log(`Stopping after ${signal}`);

    // Drain HTTP for 7s, then leave 3s for database cleanup before the deadline.
    const deadline = setTimeout(() => {
      console.error('Shutdown timed out');
      process.exit(1);
    }, 10000);

    server.close(async (error) => {
      clearTimeout(drain);
      try {
        await database.close();
        if (error) throw error;
        console.log('Shutdown complete');
      } catch (err) {
        console.error('Shutdown failed:', err.name);
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    });

    const drain = setTimeout(() => server.closeAllConnections(), 7000);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.on('error', (error) => {
    console.error('HTTP error:', error.code);
    process.exitCode = 1;
    shutdown('HTTP error');
  });
}

start().catch((error) => {
  console.error('Startup failed:', error.code || error.name);
  process.exit(1);
});