'use strict';

const {
  MONGODB_DATABASE: name,
  MONGODB_APP_USERNAME: user,
  MONGODB_APP_PASSWORD: pwd
} = process.env;

if (!name || !user || !pwd) throw new Error('Missing MongoDB settings');

const database = db.getSiblingDB(name);
const fruits = [
  { _id: 1, name: 'apples', qty: 5, rating: 3 },
  { _id: 2, name: 'bananas', qty: 7, rating: 1, microsieverts: 0.1 },
  { _id: 3, name: 'oranges', qty: 6, rating: 2 },
  { _id: 4, name: 'avocados', qty: 3, rating: 5 }
];

// Re-running the seed must preserve any inventory changes.
for (const fruit of fruits) {
  database.fruits.updateOne(
    { _id: fruit._id }, { $setOnInsert: fruit }, { upsert: true }
  );
}

database.fruits.createIndex({ name: 1 }, { unique: true });
if (!database.getUser(user)) {
  database.createUser({ user, pwd, roles: [{ role: 'read', db: name }] });
}
print('MongoDB initialization completed successfully');