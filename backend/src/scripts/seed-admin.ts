import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from '../config/env';
import { connectToDatabase } from '../database/connect';
import { UserModel } from '../models';

async function seedAdmin(): Promise<void> {
  const fullName = process.env['ADMIN_FULL_NAME']?.trim();
  const email = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
  const password = process.env['ADMIN_PASSWORD'];

  if (!fullName || !email || !password || password.length < 12) {
    throw new Error(
      'Set ADMIN_FULL_NAME, ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in backend/.env.',
    );
  }

  await connectToDatabase();
  const existingUser = await UserModel.findOne({ email });
  if (existingUser) {
    if (existingUser.role !== 'ORGANIZATION_ADMIN') {
      throw new Error('ADMIN_EMAIL already belongs to a non-admin account.');
    }
    console.info('Organization Admin already exists; no changes were made.');
    return;
  }

  const existingAdmin = await UserModel.exists({ role: 'ORGANIZATION_ADMIN' });
  if (existingAdmin) {
    throw new Error('An Organization Admin is already initialized. No additional admin was created.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await UserModel.create({
    fullName,
    email,
    passwordHash,
    role: 'ORGANIZATION_ADMIN',
    accountStatus: 'APPROVED',
  });
  console.info('Initial Organization Admin account created.');
}

seedAdmin()
  .catch((error: unknown) => {
    console.error('Unable to initialize the Organization Admin account:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
