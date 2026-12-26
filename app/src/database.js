'use strict';

const { MongoClient } = require('mongodb');

function createDatabase(config) {
  const client = new MongoClient(config.mongoUri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 10000
  });

  const db = client.db(config.databaseName);
  const fruits = db.collection(config.collectionName);
  const ping = () => db.command({ ping: 1 });

  return {
    async connect() {
      await client.connect();
      await ping();
      console.log('Successfully connected to MongoDB');
    },
    getApples() {
      const projection = { _id: 0, name: 1, qty: 1, rating: 1 };
      return fruits.findOne({ name: 'apples' }, { projection });
    },
    ping,
    close: () => client.close()
  };
}

module.exports = { createDatabase };