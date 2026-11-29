import mongoose from 'mongoose';
import { config } from '../config/env.js';
import { logger } from './logger.js';

export async function connectMongoDB(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 5_000
  });
  logger.info('MongoDB connection established');
}

export async function disconnectMongoDB(): Promise<void> {
  await mongoose.disconnect();
}

export function getMongoDBState(): string {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}
