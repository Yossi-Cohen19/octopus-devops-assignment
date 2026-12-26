'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');

const config = {
  version: 'test-1.0.0',
  environment: 'test'
};

const defaultApples = {
  name: 'apples',
  qty: 5,
  rating: 3
};

function createMockDatabase({
  apples = defaultApples,
  available = true
} = {}) {
  return {
    async ping() {
      if (!available) {
        throw new Error('Database unavailable');
      }
    },

    async getApples() {
      if (!available) {
        throw new Error('Database unavailable');
      }

      return apples;
    }
  };
}

function createTestApp(options = {}) {
  return createApp({
    database: createMockDatabase(options),
    config
  });
}

test('GET /health returns a healthy status', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/health')
    .expect(200);

  assert.equal(response.body.status, 'healthy');
  assert.ok(response.body.instance);
});

test('GET /ready succeeds when MongoDB is available', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/ready')
    .expect(200);

  assert.equal(response.body.status, 'ready');
  assert.equal(response.body.database, 'connected');
});

test('GET /ready fails when MongoDB is unavailable', async () => {
  const app = createTestApp({
    available: false
  });

  const response = await request(app)
    .get('/ready')
    .expect(503);

  assert.equal(response.body.database, 'unavailable');
});

test('GET /api/apples returns apple inventory', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/api/apples')
    .expect(200);

  assert.deepEqual(response.body, defaultApples);
});

test('GET / renders the apple quantity from the database', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/')
    .expect('Content-Type', /html/)
    .expect(200);

  assert.match(response.text, /Hello, World!/);

  assert.match(
    response.text,
    /id="apple-quantity"\s*>5<\/span>/
  );
});

test('GET / renders a dynamically changed quantity', async () => {
  const app = createTestApp({
    apples: {
      name: 'apples',
      qty: 17,
      rating: 3
    }
  });

  const response = await request(app)
    .get('/')
    .expect(200);

  assert.match(
    response.text,
    /id="apple-quantity"\s*>17<\/span>/
  );
});

test('GET / handles zero inventory', async () => {
  const app = createTestApp({
    apples: {
      name: 'apples',
      qty: 0,
      rating: 3
    }
  });

  const response = await request(app)
    .get('/')
    .expect(200);

  assert.match(
    response.text,
    /id="apple-quantity"\s*>0<\/span>/
  );

  assert.match(response.text, /Out of stock/);
});

test('GET /api/apples returns 404 for missing apples', async () => {
  const app = createTestApp({
    apples: null
  });

  await request(app)
    .get('/api/apples')
    .expect(404);
});

test('GET / returns 404 for missing apples', async () => {
  const app = createTestApp({
    apples: null
  });

  await request(app)
    .get('/')
    .expect(404);
});

test('GET /api/apples handles database failures', async () => {
  const app = createTestApp({
    available: false
  });

  await request(app)
    .get('/api/apples')
    .expect(503);
});

test('GET / handles database failures', async () => {
  const app = createTestApp({
    available: false
  });

  await request(app)
    .get('/')
    .expect(503);
});

test('Unknown routes return 404', async () => {
  const app = createTestApp();

  await request(app)
    .get('/unknown-route')
    .expect(404);
});

test('GET /version returns the application version', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/version')
    .expect(200);

  assert.equal(response.body.version, config.version);
});

test('Responses identify the serving instance', async () => {
  const app = createTestApp();

  const response = await request(app)
    .get('/')
    .expect(200);

  assert.ok(response.headers['x-served-by']);
});

test('Configuration rejects a missing MongoDB URI', () => {
  assert.throws(
    () => loadConfig({}),
    /MONGODB_URI is required/
  );
});

test('Configuration rejects an invalid port', () => {
  assert.throws(
    () => loadConfig({
      PORT: '70000',
      MONGODB_URI: 'mongodb://localhost:27017'
    }),
    /PORT must be an integer/
  );
});

test('GET /style.css returns the stylesheet', async () => {
  const app = createTestApp();

  await request(app)
    .get('/style.css')
    .expect('Content-Type', /css/)
    .expect(200);
});