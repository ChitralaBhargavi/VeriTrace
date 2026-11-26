import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectToDatabase } from '../database/connect';
import { UserModel, UserRole } from '../models';
import { seedPrototypeData } from './prototype-data';

const demoAccounts: Array<{
  email: string;
  fullName: string;
  role: UserRole;
  passwordEnvironmentVariable: string;
  companyName?: string;
}> = [
  {
    email: 'admin@veritrace.demo',
    fullName: 'VeriTrace Demo Administrator',
    role: 'ORGANIZATION_ADMIN',
    passwordEnvironmentVariable: 'DEMO_ADMIN_PASSWORD',
  },
  {
    email: 'supplier@veritrace.demo',
    fullName: 'VeriTrace Demo Supplier',
    role: 'SUPPLIER',
    passwordEnvironmentVariable: 'DEMO_SUPPLIER_PASSWORD',
    companyName: 'GreenLeaf Manufacturing Pvt. Ltd.',
  },
  {
    email: 'verifier@veritrace.demo',
    fullName: 'VeriTrace Demo Verifier',
    role: 'THIRD_PARTY_VERIFIER',
    passwordEnvironmentVariable: 'DEMO_VERIFIER_PASSWORD',
  },
  {
    email: 'manager@veritrace.demo',
    fullName: 'VeriTrace Demo Sustainability Manager',
    role: 'SUSTAINABILITY_MANAGER',
    passwordEnvironmentVariable: 'DEMO_MANAGER_PASSWORD',
  },
];

async function seedDemoAccounts(): Promise<void> {
  const credentials = demoAccounts.map((account) => {
    const password = process.env[account.passwordEnvironmentVariable];
    if (!password || password.length < 12) {
      throw new Error(
        `${account.passwordEnvironmentVariable} must be configured with a password of at least 12 characters.`,
      );
    }
    return { account, password };
  });

  await connectToDatabase();
  for (const { account, password } of credentials) {
    const passwordHash = await bcrypt.hash(password, 12);
    await UserModel.findOneAndUpdate(
      { email: account.email },
      {
        $set: {
          fullName: account.fullName,
          passwordHash,
          role: account.role,
          accountStatus: 'APPROVED',
          ...(account.companyName ? { companyName: account.companyName } : {}),
        },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    console.info(`Demo account is ready: ${account.email} (${account.role}).`);
  }
  await seedPrototypeData();
}

void seedDemoAccounts()
  .catch((error: unknown) => {
    console.error('Unable to seed VeriTrace demo accounts:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
