'use strict';

const express = require('express');
const helmet = require('helmet');
const path = require('node:path');
const os = require('node:os');

function createApp({ database, config }) {
  const app = express();

  const instance = os.hostname();

  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': null
      }
    },
    strictTransportSecurity: false
  }));

  app.set('view engine', 'ejs');

  app.set(
    'views',
    path.join(__dirname, '../views')
  );

  app.use(
    express.static(path.join(__dirname, '../public'))
  );

  app.use((req, res, next) => {
    res.setHeader('X-Served-By', instance);
    res.setHeader('Cache-Control', 'no-store');

    next();
  });

  // Application liveness
  app.get('/health', (req, res) => {
    res.status(200).json({
      status: 'healthy',
      instance
    });
  });

  // Application readiness
  app.get('/ready', async (req, res) => {
    try {
      await database.ping();

      res.status(200).json({
        status: 'ready',
        database: 'connected',
        instance
      });
    } catch {
      res.status(503).json({
        status: 'not ready',
        database: 'unavailable',
        instance
      });
    }
  });

  // Application version
  app.get('/version', (req, res) => {
    res.status(200).json({
      version: config.version,
      instance
    });
  });

  // Apple inventory API
  app.get('/api/apples', async (req, res) => {
    try {
      const apples = await database.getApples();

      if (!apples) {
        return res.status(404).json({
          error: 'Apples not found'
        });
      }

      res.status(200).json(apples);
    } catch {
      console.error('Failed to retrieve apple inventory');

      res.status(503).json({
        error: 'Database temporarily unavailable'
      });
    }
  });

  // Main HTML page
  app.get('/', async (req, res) => {
    let apples;

    try {
      apples = await database.getApples();
    } catch {
      console.error('Failed to retrieve apple inventory');

      return res.status(503).send(
        'Service temporarily unavailable'
      );
    }

    if (!apples) {
      return res.status(404).send('Apples not found');
    }

    res.status(200).render('index', {
      apples,
      instance,
      version: config.version
    });
  });

  // Unknown routes
  app.use((req, res) => {
    res.status(404).json({
      error: 'Route not found'
    });
  });

  // Unexpected errors
  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }

    console.error('Unexpected application error');

    res.status(500).json({
      error: 'Internal server error'
    });
  });

  return app;
}

module.exports = { createApp };