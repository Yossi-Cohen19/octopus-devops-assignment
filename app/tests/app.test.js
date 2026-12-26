'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');

const apples = { name: 'apples', qty: 5, rating: 3 };
const config = { version: 'test' };

function client({ fruit = apples, offline = false } = {}) {
  async function ping() {
    if (offline) throw new Error('Database offline');
  }
  const database = {
    ping,
    async getApples() {
      await ping();
      return fruit;
    }
  };
  return request(createApp({ database, config }));
}

test('Health reports a live instance', async () => {
  const { body } = await client().get('/health').expect(200);
  assert.equal(body.status, 'healthy');
  assert.ok(body.instance);
});

test('Readiness confirms connectivity', async () => {
  const { body } = await client().get('/ready').expect(200);
  assert.equal(body.status, 'ready');
  assert.equal(body.database, 'connected');
});

test('Readiness detects an outage', async () => {
  const { body } = await client({ offline: true }).get('/ready').expect(503);
  assert.equal(body.database, 'unavailable');
});

test('API returns the apple record', () => client().get('/api/apples').expect(200, apples));

for (const qty of [5, 17, 0]) {
  test(`HTML displays ${qty} apples`, async () => {
    const app = client({ fruit: { ...apples, qty } });
    const { text } = await app.get('/').expect(200).expect('Content-Type', /html/);
    assert.match(text, /Hello, World!/);
    assert.ok(text.includes(`id="apple-quantity">${qty}</span>`));
    if (qty === 0) assert.match(text, /Out of stock/);
  });
}

for (const path of ['/', '/api/apples']) {
  test(`${path} missing fruit`, () => client({ fruit: null }).get(path).expect(404));
  test(`${path} database outage`, () => client({ offline: true }).get(path).expect(503));
}

test('Unknown route', () => client().get('/unknown').expect(404));
test('Serving replica', () => client().get('/').expect(200).expect('X-Served-By', /.+/));
test('Stylesheet', () => client().get('/style.css').expect(200).expect('Content-Type', /css/));

test('Version', async () => {
  const { body } = await client().get('/version').expect(200);
  assert.equal(body.version, config.version);
});

test('Missing URI', () => assert.throws(() => loadConfig({}), /MONGODB_URI is required/));
test('Invalid port', () => {
  const env = { PORT: '70000', MONGODB_URI: 'mongodb://localhost' };
  assert.throws(() => loadConfig(env), /PORT must be an integer/);
});