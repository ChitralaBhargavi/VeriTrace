import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { Types } from 'mongoose';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import {
  AccountStatus,
  AdminActivityModel,
  RegistrationApplicationModel,
  RegistrationDocumentModel,
  SupplierCompanyProfileModel,
  UserModel,
  UserRole,
} from '../models';
import { RegistrationRole } from '../models/registration.model';
import { sendRegistrationDecisionEmail } from './registration-email.service';

const passwordRounds = 12;

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  companyName?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: Date;
}

export interface AuthenticationResult {
  token: string;
  user: PublicUser;
}

export interface RegistrationUpload {
  fileName: string;
  contentType: string;
  size: number;
  category: string;
  buffer: Buffer;
}

export async function registerPublicAccount(input: {
  fullName?: string;
  email: string;
  password: string;
  role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'SUSTAINABILITY_MANAGER';
  profile?: Record<string, unknown>;
  documents?: RegistrationUpload[];
}): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const existingUser = await UserModel.findOne({ email }).select('_id').lean();
  if (existingUser) {
    throw Object.assign(new Error('An account with this email already exists.'), {
      statusCode: 409,
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }

  const pending = input.role !== 'SUSTAINABILITY_MANAGER';
  const user = await UserModel.create({
    fullName: input.fullName?.trim() || email.split('@')[0] || 'Sustainable Manager',
    email,
    passwordHash: await bcrypt.hash(input.password, passwordRounds),
    ...(input.role === 'SUPPLIER' && typeof input.profile?.['companyName'] === 'string'
      ? { companyName: input.profile['companyName'].trim() }
      : input.role === 'THIRD_PARTY_VERIFIER' && typeof input.profile?.['organizationName'] === 'string'
        ? { companyName: input.profile['organizationName'].trim() }
        : {}),
    role: input.role,
    accountStatus: pending ? 'PENDING' : 'APPROVED',
  }).catch((error: unknown) => {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw Object.assign(new Error('An account with this email already exists.'), {
        statusCode: 409,
        code: 'EMAIL_ALREADY_REGISTERED',
      });
    }
    throw error;
  });

  if (input.role === 'SUSTAINABILITY_MANAGER') {
    await AdminActivityModel.create({
      type: 'MANAGER_CREATED',
      targetUserId: user._id,
      targetName: user.fullName,
      targetEmail: user.email,
      details: 'Sustainability Manager registered directly and is active.',
    });
    return toPublicUser(user);
  }

  const role: RegistrationRole = input.role;
  const organizationName = String(
    input.profile?.[role === 'SUPPLIER' ? 'companyName' : 'organizationName'] ?? '',
  ).trim();
  const writtenKeys: string[] = [];
  try {
    await mkdir(privateUploadDirectory, { recursive: true });
    const docs = [];
    for (const document of input.documents ?? []) {
      const storageKey = `${randomUUID()}${path.extname(document.fileName).toLowerCase()}`;
      await writeFile(path.join(privateUploadDirectory, storageKey), document.buffer, { flag: 'wx' });
      writtenKeys.push(storageKey);
      docs.push({
        applicantUserId: user._id,
        fileName: path.basename(document.fileName).slice(0, 255),
        storageKey,
        contentType: document.contentType,
        size: document.size,
        category: document.category,
        uploadedAt: new Date(),
      });
    }

    await RegistrationApplicationModel.create({
      applicantUserId: user._id,
      requestedRole: role,
      organizationName,
      profile: input.profile ?? {},
      status: 'PENDING',
      submittedAt: new Date(),
    });
    if (docs.length) await RegistrationDocumentModel.insertMany(docs);
    await AdminActivityModel.create({
      type: 'SUPPLIER_REGISTERED',
      targetUserId: user._id,
      targetName: user.fullName,
      targetEmail: user.email,
      details: `${role === 'SUPPLIER' ? 'Supplier' : 'Third-Party Verifier'} application registered and is awaiting approval.`,
    });
    return toPublicUser(user);
  } catch (error) {
    await Promise.all(writtenKeys.map((key) => unlink(path.join(privateUploadDirectory, key)).catch((cleanupError: NodeJS.ErrnoException) => {
      if (cleanupError.code !== 'ENOENT') throw cleanupError;
    })));
    await RegistrationDocumentModel.deleteMany({ applicantUserId: user._id });
    await RegistrationApplicationModel.deleteOne({ applicantUserId: user._id });
    await UserModel.deleteOne({ _id: user._id, accountStatus: 'PENDING' });
    throw error;
  }
}

function toPublicUser(user: {
  id?: string;
  fullName: string;
  email: string;
  companyName?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt?: Date;
  _id: Types.ObjectId;
}): PublicUser {
  const id = user.id ?? user._id.toString();
  if (!user.createdAt) {
    throw new Error(`Persisted user ${id} is missing its created timestamp.`);
  }

  return {
    id,
    fullName: user.fullName,
    email: user.email,
    ...(user.companyName ? { companyName: user.companyName } : {}),
    role: user.role,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
  };
}

export async function registerSupplier(input: {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  companyName: string;
}): Promise<PublicUser> {
  if (input.role !== 'SUPPLIER') {
    throw Object.assign(new Error('Public registration is available for Supplier accounts only.'), {
      statusCode: 403,
      code: 'ROLE_REGISTRATION_NOT_ALLOWED',
    });
  }

  const email = input.email.trim().toLowerCase();
  const existingUser = await UserModel.findOne({ email }).select('_id').lean();
  if (existingUser) {
    throw Object.assign(new Error('An account with this email already exists.'), {
      statusCode: 409,
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }

  const passwordHash = await bcrypt.hash(input.password, passwordRounds);

  try {
    const user = await UserModel.create({
      fullName: input.fullName.trim(),
      email,
      passwordHash,
      companyName: input.companyName.trim(),
      role: 'SUPPLIER',
      accountStatus: 'PENDING',
    });
    await AdminActivityModel.create({
      type: 'SUPPLIER_REGISTERED',
      targetUserId: user._id,
      targetName: user.fullName,
      targetEmail: user.email,
      details: 'Supplier account registered and is awaiting approval.',
    });
    return toPublicUser(user);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw Object.assign(new Error('An account with this email already exists.'), {
        statusCode: 409,
        code: 'EMAIL_ALREADY_REGISTERED',
      });
    }
    throw error;
  }
}

export async function createManagedUser(input: {
  fullName: string;
  email: string;
  password: string;
  role: 'THIRD_PARTY_VERIFIER' | 'SUSTAINABILITY_MANAGER';
  companyName?: string;
  actorUserId: string;
}): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const existingUser = await UserModel.findOne({ email }).select('_id').lean();
  if (existingUser) {
    throw Object.assign(new Error('An account with this email already exists.'), {
      statusCode: 409,
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }

  const passwordHash = await bcrypt.hash(input.password, passwordRounds);
  try {
    const user = await UserModel.create({
      fullName: input.fullName.trim(),
      email,
      passwordHash,
      ...(input.companyName?.trim() ? { companyName: input.companyName.trim() } : {}),
      createdByAdminId: new Types.ObjectId(input.actorUserId),
      role: input.role,
      accountStatus: 'APPROVED',
    });
    await AdminActivityModel.create({
      type: input.role === 'THIRD_PARTY_VERIFIER' ? 'VERIFIER_CREATED' : 'MANAGER_CREATED',
      actorUserId: input.actorUserId,
      targetUserId: user._id,
      targetName: user.fullName,
      targetEmail: user.email,
      details: `${input.role === 'THIRD_PARTY_VERIFIER' ? 'Third-Party Verifier' : 'Sustainability Manager'} account created.`,
    });
    return toPublicUser(user);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw Object.assign(new Error('An account with this email already exists.'), {
        statusCode: 409,
        code: 'EMAIL_ALREADY_REGISTERED',
      });
    }
    throw error;
  }
}

export async function login(input: {
  email: string;
  password: string;
  expectedRole?: UserRole;
}): Promise<AuthenticationResult> {
  const user = await UserModel.findOne({ email: input.email.trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw Object.assign(new Error('Email or password is incorrect.'), {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }

  if (input.expectedRole && input.expectedRole !== user.role) {
    throw Object.assign(new Error('This account does not belong to the selected workspace.'), {
      statusCode: 403,
      code: 'ROLE_MISMATCH',
    });
  }

  if (user.accountStatus !== 'APPROVED') {
    const statusMessages: Record<AccountStatus, string> = {
      PENDING: 'Your account is pending Organization Admin approval.',
      APPROVED: '',
      REJECTED: 'Your account registration was rejected. Contact your Organization Admin.',
      DISABLED: 'Your account is disabled. Contact your Organization Admin.',
    };
    const statusCodes: Record<AccountStatus, string> = {
      PENDING: 'ACCOUNT_PENDING',
      APPROVED: '',
      REJECTED: 'ACCOUNT_REJECTED',
      DISABLED: 'ACCOUNT_DISABLED',
    };
    throw Object.assign(new Error(statusMessages[user.accountStatus]), {
      statusCode: 403,
      code: statusCodes[user.accountStatus],
    });
  }

  const token = jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: user.id,
    expiresIn: '8h',
  });

  return { token, user: toPublicUser(user) };
}

export async function updateSupplierStatus(
  userId: string,
  accountStatus: Exclude<AccountStatus, 'PENDING'>,
  actorUserId?: string,
): Promise<PublicUser | null> {
  const user = await UserModel.findOne({ _id: userId, role: 'SUPPLIER' });
  if (!user) {
    return null;
  }
  if (user.accountStatus !== 'PENDING') {
    throw Object.assign(new Error('Only pending Supplier registrations can be approved or rejected.'), {
      statusCode: 409,
      code: 'ACCOUNT_NOT_PENDING',
    });
  }
  user.accountStatus = accountStatus;
  await user.save();
  await AdminActivityModel.create({
    type: accountStatus === 'APPROVED' ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
    ...(actorUserId ? { actorUserId } : {}),
    targetUserId: user._id,
    targetName: user.fullName,
    targetEmail: user.email,
    details: `Supplier registration ${accountStatus.toLowerCase()}.`,
  });
  return toPublicUser(user);
}

export async function reviewRegistrationApplication(input: {
  userId: string;
  status: 'APPROVED' | 'REJECTED';
  actorUserId: string;
  rejectionReason?: string;
  internalReviewNote?: string;
}) {
  const application = await RegistrationApplicationModel.findOne({
    applicantUserId: input.userId,
    status: 'PENDING',
  }).lean();
  const user = await UserModel.findOne({ _id: input.userId, accountStatus: 'PENDING' });
  if (!user) return null;

  if (!application) {
    if (user.role !== 'SUPPLIER') {
      throw Object.assign(new Error('A pending registration application was not found.'), {
        statusCode: 404,
        code: 'REGISTRATION_NOT_FOUND',
      });
    }
    return {
      user: await updateSupplierStatus(input.userId, input.status, input.actorUserId),
      emailStatus: 'NOT_CONFIGURED' as const,
    };
  }
  if (user.role !== application.requestedRole) {
    throw Object.assign(new Error('The application role does not match the account role.'), {
      statusCode: 409,
      code: 'REGISTRATION_ROLE_MISMATCH',
    });
  }

  if (input.status === 'APPROVED' && application.requestedRole === 'SUPPLIER') {
    const profile = application.profile;
    await SupplierCompanyProfileModel.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: {
          userId: user._id,
          companyName: String(profile['companyName']),
          registrationNumber: String(profile['registrationNumber']),
          description: String(profile['businessDescription']),
          businessCategory: String(profile['companyType']),
          address: [profile['businessAddress'], profile['city'], profile['state'], profile['country']]
            .filter((part) => typeof part === 'string' && part.trim())
            .join(', '),
          contactPerson: user.fullName,
          contactEmail: user.email,
          contactPhone: String(profile['phone']),
          ...(typeof profile['website'] === 'string' && profile['website'].trim()
            ? { website: profile['website'].trim() }
            : {}),
        },
      },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
  }

  const changedUser = await UserModel.updateOne(
    { _id: user._id, role: application.requestedRole, accountStatus: 'PENDING' },
    { $set: { accountStatus: input.status } },
  );
  if (changedUser.modifiedCount !== 1) {
    throw Object.assign(new Error('This application has already been reviewed.'), {
      statusCode: 409,
      code: 'REGISTRATION_ALREADY_REVIEWED',
    });
  }

  let updatedApplication;
  try {
    updatedApplication = await RegistrationApplicationModel.findOneAndUpdate(
      { _id: application._id, status: 'PENDING' },
      {
        $set: {
          status: input.status,
          reviewedBy: new Types.ObjectId(input.actorUserId),
          reviewedAt: new Date(),
          ...(input.rejectionReason ? { rejectionReason: input.rejectionReason.trim() } : {}),
          ...(input.internalReviewNote ? { internalReviewNote: input.internalReviewNote.trim() } : {}),
        },
      },
      { new: true, runValidators: true },
    );
    if (!updatedApplication) {
      throw Object.assign(new Error('This application has already been reviewed.'), {
        statusCode: 409,
        code: 'REGISTRATION_ALREADY_REVIEWED',
      });
    }
  } catch (error) {
    const rollback = await UserModel.updateOne(
      { _id: user._id, accountStatus: input.status },
      { $set: { accountStatus: 'PENDING' } },
    );
    if (rollback.modifiedCount !== 1) {
      throw Object.assign(new Error('Review update failed and account status rollback was incomplete. Contact support.'), {
        statusCode: 500,
        code: 'REGISTRATION_ROLLBACK_FAILED',
        cause: error,
      });
    }
    throw error;
  }

  const delivery = await sendRegistrationDecisionEmail({
    email: user.email,
    fullName: user.fullName,
    organizationName: application.organizationName,
    role: application.requestedRole,
    approved: input.status === 'APPROVED',
    ...(input.rejectionReason ? { rejectionReason: input.rejectionReason } : {}),
  });
  updatedApplication.emailStatus = delivery.status;
  if (delivery.status === 'FAILED') updatedApplication.emailError = delivery.error;
  await updatedApplication.save();
  await AdminActivityModel.create({
    type: input.status === 'APPROVED' ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
    actorUserId: new Types.ObjectId(input.actorUserId),
    targetUserId: user._id,
    targetName: user.fullName,
    targetEmail: user.email,
    details: `${application.requestedRole === 'SUPPLIER' ? 'Supplier' : 'Third-Party Verifier'} application ${input.status.toLowerCase()}.`,
  });
  user.accountStatus = input.status;
  return {
    user: toPublicUser(user),
    application: updatedApplication.toObject(),
    emailStatus: delivery.status,
  };
}

export async function updateManagedAccountStatus(
  userId: string,
  accountStatus: 'APPROVED' | 'DISABLED',
  actorUserId: string,
): Promise<PublicUser | null> {
  if (userId === actorUserId) {
    throw Object.assign(new Error('You cannot change your own account status.'), {
      statusCode: 403,
      code: 'SELF_STATUS_CHANGE_FORBIDDEN',
    });
  }

  const user = await UserModel.findOne({
    _id: userId,
    role: { $in: ['SUPPLIER', 'THIRD_PARTY_VERIFIER', 'SUSTAINABILITY_MANAGER'] },
    accountStatus: { $in: ['APPROVED', 'DISABLED'] },
  });
  if (!user) {
    return null;
  }

  if (user.accountStatus === accountStatus) {
    return toPublicUser(user);
  }

  user.accountStatus = accountStatus;
  await user.save();
  await AdminActivityModel.create({
    type: accountStatus === 'APPROVED' ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
    actorUserId,
    targetUserId: user._id,
    targetName: user.fullName,
    targetEmail: user.email,
    details: `Account ${accountStatus === 'APPROVED' ? 'activated' : 'deactivated'}.`,
  });
  return toPublicUser(user);
}
