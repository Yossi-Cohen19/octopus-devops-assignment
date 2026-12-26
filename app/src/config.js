'use strict';

function loadConfig(env = process.env) {
  const port = Number(env.PORT ?? 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required');
  }

  return Object.freeze({
    port,
    host: '0.0.0.0',
    mongoUri: env.MONGODB_URI,
    databaseName: env.MONGODB_DATABASE || 'fruitdb',
    collectionName: 'fruits',
    environment: env.NODE_ENV || 'development',
    version: env.APP_VERSION || 'local'
  });
}

module.exports = { loadConfig };