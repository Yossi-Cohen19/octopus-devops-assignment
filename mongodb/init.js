'use strict';

const databaseName = process.env.MONGODB_DATABASE;
const appUsername = process.env.MONGODB_APP_USERNAME;
const appPassword = process.env.MONGODB_APP_PASSWORD;

if (!databaseName || !appUsername || !appPassword) {
  throw new Error(
    'Missing required MongoDB initialization variables'
  );
}

const database = db.getSiblingDB(databaseName);

print(`Initializing database: ${databaseName}`);

const fruits = [
  {
    _id: 1,
    name: 'apples',
    qty: 5,
    rating: 3
  },
  {
    _id: 2,
    name: 'bananas',
    qty: 7,
    rating: 1,
    microsieverts: 0.1
  },
  {
    _id: 3,
    name: 'oranges',
    qty: 6,
    rating: 2
  },
  {
    _id: 4,
    name: 'avocados',
    qty: 3,
    rating: 5
  }
];

for (const fruit of fruits) {
  database.fruits.updateOne(
    { _id: fruit._id },
    { $setOnInsert: fruit },
    { upsert: true }
  );
}

print('Fruit inventory initialized');

database.fruits.createIndex(
  { name: 1 },
  { unique: true }
);

print('Unique index created on fruit names');

if (!database.getUser(appUsername)) {
  database.createUser({
    user: appUsername,
    pwd: appPassword,
    roles: [
      {
        role: 'read',
        db: databaseName
      }
    ]
  });

  print('Read-only application user created');
}

print('MongoDB initialization completed successfully');