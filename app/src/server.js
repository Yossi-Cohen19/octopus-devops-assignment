'use strict';

const { loadConfig } = require('./config');
const { createDatabase } = require('./database');
const { createApp } = require('./app');

const CONNECTION_TIMEOUT_MS = 7000;
const SHUTDOWN_TIMEOUT_MS = 10000;

async function start() {
  const config = loadConfig();

  const database = createDatabase(config);

  try {
    // Establish MongoDB connection
    await database.connect();

    // Initialize Express application
    const app = createApp({
      database,
      config
    });

    // Start HTTP server
    const server = app.listen(
      config.port,
      config.host,
      () => {
        console.log(
          `Application listening on port ${config.port}`
        );

        console.log(
          `Environment: ${config.environment}`
        );

        console.log(
          `Version: ${config.version}`
        );
      }
    );

    let shuttingDown = false;

    // Handle graceful application shutdown
    function shutdown(signal) {
      if (shuttingDown) {
        return;
      }

      shuttingDown = true;

      const startedAt = Date.now();

      console.log(`[SHUTDOWN] Received ${signal}`);

      // Log the number of open HTTP connections
      server.getConnections((error, count) => {
        if (!error) {
          console.log(
            `[SHUTDOWN] Open HTTP connections: ${count}`
          );
        }
      });

      // Enforce a maximum duration for the entire shutdown process
      const shutdownTimeout = setTimeout(() => {
        console.error(
          '[SHUTDOWN] Shutdown timeout exceeded'
        );

        process.exit(1);
      }, SHUTDOWN_TIMEOUT_MS);

      shutdownTimeout.unref();

      console.log('[SHUTDOWN] Closing HTTP server');

      // Stop accepting new connections and drain existing requests
      server.close(async (error) => {
        clearTimeout(connectionTimeout);

        try {
          if (error) {
            throw error;
          }

          console.log('[SHUTDOWN] HTTP server closed');

          console.log(
            '[SHUTDOWN] Closing MongoDB connection pool'
          );

          await database.close();

          console.log(
            '[SHUTDOWN] MongoDB connection pool closed'
          );

          const duration = Date.now() - startedAt;

          console.log(
            `[SHUTDOWN] Completed in ${duration}ms`
          );

          process.exitCode = 0;

        } catch (error) {
          console.error(
            '[SHUTDOWN] Failed:',
            error.name
          );

          process.exitCode = 1;

        } finally {
          clearTimeout(shutdownTimeout);
        }
      });

      // Force remaining HTTP connections closed after the grace period
      const connectionTimeout = setTimeout(() => {
        console.warn(
          '[SHUTDOWN] Closing remaining HTTP connections'
        );

        server.closeAllConnections();
      }, CONNECTION_TIMEOUT_MS);

      connectionTimeout.unref();
    }

    // Handle termination signals
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // Handle HTTP server errors
    server.on('error', async (error) => {
      console.error('HTTP server error:', error.code);

      try {
        await database.close();
      } finally {
        process.exit(1);
      }
    });

  } catch (error) {
    // Clean up database resources on startup failure
    await database.close().catch(() => {});

    throw error;
  }
}

// Start application
start().catch((error) => {
  console.error(
    'Application startup failed:',
    error.name
  );

  process.exit(1);
});