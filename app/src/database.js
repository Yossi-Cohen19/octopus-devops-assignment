'use strict';

const { MongoClient } = require('mongodb');

function createDatabase(config) {
  const client = new MongoClient(config.mongoUri, {
    maxPoolSize: 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 10000
  });

  const database = client.db(config.databaseName);

  const collection = database.collection(
    config.collectionName
  );

  async function connect() {
    await client.connect();

    await database.command({ ping: 1 });

    console.log('Successfully connected to MongoDB');
  }

  async function getApples() {
    return collection.findOne(
      { name: 'apples' },
      {
        projection: {
          _id: 0,
          name: 1,
          qty: 1,
          rating: 1
        }
      }
    );
  }

  async function ping() {
    await database.command({ ping: 1 });
  }

  async function close() {
    await client.close();

    console.log('MongoDB connection closed');
  }

  return {
    connect,
    getApples,
    ping,
    close
  };
}

module.exports = { createDatabase };