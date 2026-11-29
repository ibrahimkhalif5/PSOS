import { connectMongoDB, disconnectMongoDB, getMongoDBState } from '../src/lib/mongodb.js';

try {
  await connectMongoDB();
  console.log(`MongoDB status: ${getMongoDBState()}`);
} finally {
  await disconnectMongoDB();
}
