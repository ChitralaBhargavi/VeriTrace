import mongoose from 'mongoose';
import { config } from '../config/env';

export async function connectToDatabase(): Promise<void> {
  try {
    await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.info('MongoDB connection established.');
  } catch (error) {
    console.error('Unable to connect to MongoDB:', error);
    throw new Error('Database connection failed. Check MONGODB_URI and MongoDB availability.', {
      cause: error,
    });
  }
}
