'use strict';

const express = require('express');
const helmet = require('helmet');
const path = require('node:path');
const { hostname } = require('node:os');

function createApp({ database, config }) {
  const app = express();
  const instance = hostname();

  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': null } },
    strictTransportSecurity: false
  }));
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '../views'));
  app.use(express.static(path.join(__dirname, '../public')));
  app.use((req, res, next) => {
    res.set({ 'X-Served-By': instance, 'Cache-Control': 'no-store' });
    next();
  });

  app.get('/health', (req, res) => res.json({ status: 'healthy', instance }));
  app.get('/version', (req, res) => res.json({ version: config.version, instance }));

  app.get('/ready', async (req, res) => {
    try {
      await database.ping();
      res.json({ status: 'ready', database: 'connected', instance });
    } catch {
      res.status(503).json({ status: 'not ready', database: 'unavailable', instance });
    }
  });

  // Both routes read the current inventory on every request.
  async function loadApples(req, res, next) {
    const api = req.path === '/api/apples';
    try {
      res.locals.apples = await database.getApples();
    } catch {
      console.error('Failed to retrieve apple inventory');
      return res.status(503).send(api
        ? { error: 'Database temporarily unavailable' }
        : 'Service temporarily unavailable');
    }

    if (!res.locals.apples) {
      const error = 'Apples not found';
      return res.status(404).send(api ? { error } : error);
    }
    next();
  }

  app.get('/api/apples', loadApples, (req, res) => res.json(res.locals.apples));
  app.get('/', loadApples, (req, res) => {
    res.render('index', { instance, version: config.version });
  });

  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    console.error('Unexpected application error:', err.name);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}

module.exports = { createApp };