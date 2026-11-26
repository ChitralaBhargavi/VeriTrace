import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { UserRole } from '../models';
import { config } from '../config/env';
import {
  createManagedUser,
  login,
  registerPublicAccount,
  RegistrationUpload,
  reviewRegistrationApplication,
} from '../services/auth.service';

const roles: UserRole[] = [
  'ORGANIZATION_ADMIN',
  'SUPPLIER',
  'THIRD_PARTY_VERIFIER',
  'SUSTAINABILITY_MANAGER',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function badRequest(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

export async function register(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (!isRecord(body) || !isText(body['email']) || !isText(body['password']) || !isText(body['role'])) {
    badRequest(response, 'Email, password and account role are required.');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body['email'].trim())) {
    badRequest(response, 'Enter a valid email address.');
    return;
  }
  if (body['password'].length < 8 || body['password'].length > 128) {
    badRequest(response, 'Password must be at least 8 characters long.');
    return;
  }
  if (!['SUPPLIER', 'THIRD_PARTY_VERIFIER', 'SUSTAINABILITY_MANAGER'].includes(body['role'])) {
    badRequest(response, 'Select Supplier, Third-Party Verifier or Sustainability Manager.');
    return;
  }

  const role = body['role'] as 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'SUSTAINABILITY_MANAGER';
  const files = Array.isArray(request.files) ? request.files as Express.Multer.File[] : [];
  let profile: Record<string, unknown> | undefined;
  let uploads: RegistrationUpload[] = [];

  if (role !== 'SUSTAINABILITY_MANAGER') {
    if (!isText(body['fullName']) || body['fullName'].trim().length > 160) {
      badRequest(response, 'Contact person full name is required and must be at most 160 characters.');
      return;
    }
    let rawProfile: unknown;
    let rawCategories: unknown;
    try {
      rawProfile = JSON.parse(String(body['profile'] ?? ''));
      rawCategories = JSON.parse(String(body['documentCategories'] ?? ''));
    } catch {
      badRequest(response, 'Registration details or document categories are invalid.');
      return;
    }
    if (!isRecord(rawProfile) || !Array.isArray(rawCategories) || rawCategories.length !== files.length ||
      rawCategories.some((category) => typeof category !== 'string')) {
      badRequest(response, 'Registration details and each uploaded document category are required.');
      return;
    }
    const supplierFields = [
      'companyName', 'registrationNumber', 'companyType', 'businessAddress',
      'country', 'state', 'city', 'phone', 'businessDescription', 'manufacturingDetails',
    ];
    const verifierFields = [
      'organizationName', 'organizationType', 'registrationNumber', 'businessAddress',
      'country', 'state', 'city', 'phone', 'organizationDescription',
      'servicesOffered', 'areasOfExpertise', 'qualifications', 'yearsExperience',
    ];
    const requiredFields = role === 'SUPPLIER' ? supplierFields : verifierFields;
    for (const field of requiredFields) {
      const value = rawProfile[field];
      if ((field === 'yearsExperience' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)) ||
        (field !== 'yearsExperience' && (!isText(value) || value.trim().length > 4000))) {
        badRequest(response, `${field.replaceAll(/([A-Z])/g, ' $1')} is required and must be valid.`);
        return;
      }
    }
    const allowedCategories = role === 'SUPPLIER'
      ? ['Company registration certificate', 'GST certificate', 'Business licence', 'Sustainability certificate']
      : ['Organization registration certificate', 'Accreditation certificate', 'Professional qualification', 'Experience or authorization'];
    const categories = rawCategories as string[];
    if (files.length === 0) {
      badRequest(response, role === 'SUPPLIER'
        ? 'Upload at least one valid company supporting document.'
        : 'Upload at least one valid verification eligibility document.');
      return;
    }
    if (categories.some((category) => !allowedCategories.includes(category))) {
      badRequest(response, 'Select a valid category for each uploaded supporting document.');
      return;
    }
    if (files.length > 12) {
      badRequest(response, 'Upload no more than 12 documents.');
      return;
    }

    profile = {};
    for (const [key, value] of Object.entries(rawProfile)) {
      if (typeof value === 'string') profile[key] = value.trim().slice(0, 4000);
      if (typeof value === 'number' && Number.isFinite(value)) profile[key] = value;
    }
    uploads = files.map((file, index) => ({
      fileName: file.originalname,
      contentType: file.mimetype,
      size: file.size,
      category: categories[index],
      buffer: file.buffer,
    }));
  }

  const user = await registerPublicAccount({
    ...(isText(body['fullName']) ? { fullName: body['fullName'] } : {}),
    email: body['email'],
    password: body['password'],
    role,
    ...(profile ? { profile } : {}),
    documents: uploads,
  });

  response.status(201).json({
    message: role === 'SUSTAINABILITY_MANAGER'
      ? 'Sustainability Manager account created. You can now sign in.'
      : `Application submitted. Your ${role === 'SUPPLIER' ? 'Supplier' : 'Third-Party Verifier'} account is pending Organization Admin approval.`,
    user,
  });
}

export async function authenticate(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (!isRecord(body) || !isText(body['email']) || !isText(body['password'])) {
    badRequest(response, 'Email and password are required.');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body['email'].trim())) {
    badRequest(response, 'Enter a valid email address.');
    return;
  }

  const expectedRole = body['role'];
  if (expectedRole !== undefined && (typeof expectedRole !== 'string' || !roles.includes(expectedRole as UserRole))) {
    badRequest(response, 'Select a valid account role.');
    return;
  }

  const result = await login({
    email: body['email'],
    password: body['password'],
    ...(expectedRole ? { expectedRole: expectedRole as UserRole } : {}),
  });
  response.status(200).json(result);
}

export function demoCredentials(_request: Request, response: Response): void {
  if (!config.demoLoginEnabled) {
    response.status(404).json({
      error: { code: 'DEMO_LOGIN_DISABLED', message: 'Demo login is unavailable.' },
    });
    return;
  }

  const credentials = {
    ORGANIZATION_ADMIN: {
      email: 'admin@veritrace.demo',
      password: process.env['DEMO_ADMIN_PASSWORD'],
    },
    SUPPLIER: {
      email: 'supplier@veritrace.demo',
      password: process.env['DEMO_SUPPLIER_PASSWORD'],
    },
    THIRD_PARTY_VERIFIER: {
      email: 'verifier@veritrace.demo',
      password: process.env['DEMO_VERIFIER_PASSWORD'],
    },
    SUSTAINABILITY_MANAGER: {
      email: 'manager@veritrace.demo',
      password: process.env['DEMO_MANAGER_PASSWORD'],
    },
  };

  if (Object.values(credentials).some(({ password }) => !password)) {
    response.status(503).json({
      error: { code: 'DEMO_LOGIN_NOT_CONFIGURED', message: 'Demo account passwords are not configured.' },
    });
    return;
  }

  response.status(200).json(credentials);
}

export async function createManagedAccount(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    !isText(body['fullName']) ||
    !isText(body['email']) ||
    !isText(body['password']) ||
    !isText(body['role'])
  ) {
    badRequest(response, 'Full name, email, password and role are required.');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body['email'].trim())) {
    badRequest(response, 'Enter a valid email address.');
    return;
  }
  if (body['password'].length < 8) {
    badRequest(response, 'Password must be at least 8 characters long.');
    return;
  }
  if (
    body['role'] !== 'THIRD_PARTY_VERIFIER' &&
    body['role'] !== 'SUSTAINABILITY_MANAGER'
  ) {
    badRequest(response, 'Only Third-Party Verifier and Sustainability Manager accounts can be created here.');
    return;
  }
  if (body['companyName'] !== undefined && !isText(body['companyName'])) {
    badRequest(response, 'Company name must be a non-empty string when provided.');
    return;
  }

  const user = await createManagedUser({
    fullName: body['fullName'],
    email: body['email'],
    password: body['password'],
    role: body['role'],
    actorUserId: request.auth?.userId ?? '',
    ...(typeof body['companyName'] === 'string' ? { companyName: body['companyName'] } : {}),
  });
  response.status(201).json({
    message: 'Account created by an Organization Admin.',
    user,
  });
}

export async function changeSupplierStatus(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (!isRecord(body) || (body['accountStatus'] !== 'APPROVED' && body['accountStatus'] !== 'REJECTED')) {
    badRequest(response, 'Choose APPROVED or REJECTED for a pending application.');
    return;
  }
  if (body['accountStatus'] === 'REJECTED' && !isText(body['rejectionReason'])) {
    badRequest(response, 'A rejection reason is required.');
    return;
  }

  const userParam = request.params['userId'];
  const userId = typeof userParam === 'string' ? userParam : '';
  if (!Types.ObjectId.isValid(userId)) {
    badRequest(response, 'A valid supplier account ID is required.');
    return;
  }

  const result = await reviewRegistrationApplication({
    userId,
    status: body['accountStatus'],
    actorUserId: request.auth?.userId ?? '',
    ...(isText(body['rejectionReason']) ? { rejectionReason: body['rejectionReason'] } : {}),
    ...(isText(body['internalReviewNote']) ? { internalReviewNote: body['internalReviewNote'] } : {}),
  });
  if (!result?.user) {
    response.status(404).json({ error: { code: 'SUPPLIER_NOT_FOUND', message: 'Supplier account not found.' } });
    return;
  }

  response.status(200).json({ message: 'Application reviewed.', user: result.user, emailStatus: result.emailStatus });
}

export function getAuthenticatedUser(request: Request, response: Response): void {
  response.status(200).json({ userId: request.auth?.userId, role: request.auth?.role });
}
