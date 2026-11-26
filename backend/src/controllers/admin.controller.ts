import { Request, Response } from 'express';
import path from 'node:path';
import { Types } from 'mongoose';
import { privateUploadDirectory } from '../config/uploads';
import { AccountStatus, ProductStatus, UserRole } from '../models';
import { RegistrationDocumentModel } from '../models/registration.model';
import {
  getDashboardSummary,
  getRegistrationDetails,
  listActivity,
  listProducts,
  listRegistrations,
  listUsers,
} from '../services/admin.service';
import {
  createManagedUser,
  reviewRegistrationApplication,
  updateManagedAccountStatus,
} from '../services/auth.service';

const roles: UserRole[] = [
  'ORGANIZATION_ADMIN',
  'SUPPLIER',
  'THIRD_PARTY_VERIFIER',
  'SUSTAINABILITY_MANAGER',
];
const statuses: AccountStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'DISABLED'];
const productStatuses: ProductStatus[] = [
  'DRAFT',
  'PENDING',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'REVISION_REQUIRED',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validationError(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function getUserId(request: Request, response: Response): string | null {
  const param = request.params['userId'];
  const userId = typeof param === 'string' ? param : '';
  if (!Types.ObjectId.isValid(userId)) {
    validationError(response, 'A valid user ID is required.');
    return null;
  }
  return userId;
}

export async function dashboard(_request: Request, response: Response): Promise<void> {
  response.status(200).json(await getDashboardSummary());
}

export async function users(request: Request, response: Response): Promise<void> {
  const { search, role, accountStatus } = request.query;
  if (role !== undefined && (typeof role !== 'string' || !roles.includes(role as UserRole))) {
    validationError(response, 'Select a valid user role.');
    return;
  }
  if (
    accountStatus !== undefined &&
    (typeof accountStatus !== 'string' || !statuses.includes(accountStatus as AccountStatus))
  ) {
    validationError(response, 'Select a valid account status.');
    return;
  }
  if (search !== undefined && typeof search !== 'string') {
    validationError(response, 'Search must be a string.');
    return;
  }

  response.status(200).json(
    await listUsers({
      ...(typeof search === 'string' && search.trim() ? { search: search.trim().slice(0, 100) } : {}),
      ...(typeof role === 'string' ? { role: role as UserRole } : {}),
      ...(typeof accountStatus === 'string' ? { accountStatus: accountStatus as AccountStatus } : {}),
    }),
  );
}

export async function registrations(request: Request, response: Response): Promise<void> {
  const { status, role, search } = request.query;
  if (status !== undefined && !['PENDING', 'APPROVED', 'REJECTED'].includes(String(status))) {
    validationError(response, 'Select a valid application status.');
    return;
  }
  if (role !== undefined && role !== 'SUPPLIER' && role !== 'THIRD_PARTY_VERIFIER') {
    validationError(response, 'Select Supplier or Third-Party Verifier applications.');
    return;
  }
  if (search !== undefined && typeof search !== 'string') {
    validationError(response, 'Search must be a string.');
    return;
  }
  response.status(200).json(await listRegistrations({
    ...(typeof status === 'string' ? { status: status as 'PENDING' | 'APPROVED' | 'REJECTED' } : {}),
    ...(typeof role === 'string' ? { role } : {}),
    ...(typeof search === 'string' && search.trim() ? { search: search.trim().slice(0, 100) } : {}),
  }));
}

export async function registrationDetails(request: Request, response: Response): Promise<void> {
  const userId = getUserId(request, response);
  if (!userId) return;
  const details = await getRegistrationDetails(userId);
  if (!details) {
    response.status(404).json({ error: { code: 'REGISTRATION_NOT_FOUND', message: 'Registration application not found.' } });
    return;
  }
  response.status(200).json(details);
}

export async function registrationDocument(request: Request, response: Response): Promise<void> {
  const userId = getUserId(request, response);
  if (!userId) return;
  const documentParam = request.params['documentId'];
  const documentId = typeof documentParam === 'string' ? documentParam : '';
  if (!Types.ObjectId.isValid(documentId)) {
    validationError(response, 'A valid registration document ID is required.');
    return;
  }
  const document = await RegistrationDocumentModel.findOne({
    _id: documentId,
    applicantUserId: userId,
  }).select('fileName storageKey contentType');
  if (!document) {
    response.status(404).json({ error: { code: 'REGISTRATION_DOCUMENT_NOT_FOUND', message: 'Registration document not found.' } });
    return;
  }
  response.type(document.contentType);
  response.download(path.join(privateUploadDirectory, document.storageKey), document.fileName);
}

export async function approveRegistration(request: Request, response: Response): Promise<void> {
  const userId = getUserId(request, response);
  if (!userId) {
    return;
  }
  const result = await reviewRegistrationApplication({
    userId,
    status: 'APPROVED',
    actorUserId: request.auth?.userId ?? '',
    ...(isRecord(request.body) && isText(request.body['internalReviewNote'])
      ? { internalReviewNote: request.body['internalReviewNote'] }
      : {}),
  });
  if (!result?.user) {
    response.status(404).json({ error: { code: 'REGISTRATION_NOT_FOUND', message: 'Pending Supplier registration not found.' } });
    return;
  }
  response.status(200).json({
    message: result.emailStatus === 'SENT'
      ? 'Registration approved and notification email sent.'
      : result.emailStatus === 'FAILED'
        ? 'Registration approved, but the notification email could not be sent.'
        : 'Registration approved. Email delivery is not configured.',
    emailStatus: result.emailStatus,
    user: result.user,
  });
}

export async function rejectRegistration(request: Request, response: Response): Promise<void> {
  const userId = getUserId(request, response);
  if (!userId) {
    return;
  }
  const body: unknown = request.body;
  if (!isRecord(body) || !isText(body['rejectionReason'])) {
    validationError(response, 'A rejection reason is required.');
    return;
  }
  const result = await reviewRegistrationApplication({
    userId,
    status: 'REJECTED',
    actorUserId: request.auth?.userId ?? '',
    rejectionReason: body['rejectionReason'],
    ...(isText(body['internalReviewNote']) ? { internalReviewNote: body['internalReviewNote'] } : {}),
  });
  if (!result?.user) {
    response.status(404).json({ error: { code: 'REGISTRATION_NOT_FOUND', message: 'Pending Supplier registration not found.' } });
    return;
  }
  response.status(200).json({
    message: result.emailStatus === 'SENT'
      ? 'Registration rejected and notification email sent.'
      : result.emailStatus === 'FAILED'
        ? 'Registration rejected, but the notification email could not be sent.'
        : 'Registration rejected. Email delivery is not configured.',
    emailStatus: result.emailStatus,
    user: result.user,
  });
}

export async function createUser(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    !isText(body['fullName']) ||
    !isText(body['email']) ||
    !isText(body['password']) ||
    !isText(body['role'])
  ) {
    validationError(response, 'Full name, email, password and role are required.');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body['email'].trim())) {
    validationError(response, 'Enter a valid email address.');
    return;
  }
  if (body['password'].length < 8) {
    validationError(response, 'Initial password must be at least 8 characters long.');
    return;
  }
  if (body['role'] !== 'THIRD_PARTY_VERIFIER' && body['role'] !== 'SUSTAINABILITY_MANAGER') {
    validationError(response, 'Only Third-Party Verifier and Sustainability Manager accounts can be created.');
    return;
  }

  const user = await createManagedUser({
    fullName: body['fullName'],
    email: body['email'],
    password: body['password'],
    role: body['role'],
    actorUserId: request.auth?.userId ?? '',
  });
  response.status(201).json({ message: 'Account created successfully.', user });
}

export async function updateUserStatus(request: Request, response: Response): Promise<void> {
  const userId = getUserId(request, response);
  if (!userId) {
    return;
  }
  const body: unknown = request.body;
  if (!isRecord(body) || (body['accountStatus'] !== 'APPROVED' && body['accountStatus'] !== 'DISABLED')) {
    validationError(response, 'Account status must be APPROVED or DISABLED.');
    return;
  }
  const user = await updateManagedAccountStatus(
    userId,
    body['accountStatus'],
    request.auth?.userId ?? '',
  );
  if (!user) {
    response.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User account not found or is not eligible for activation changes.' } });
    return;
  }
  response.status(200).json({ message: 'User account status updated.', user });
}

export async function products(request: Request, response: Response): Promise<void> {
  const { search, status } = request.query;
  if (status !== undefined && (typeof status !== 'string' || !productStatuses.includes(status as ProductStatus))) {
    validationError(response, 'Select a valid product status.');
    return;
  }
  if (search !== undefined && typeof search !== 'string') {
    validationError(response, 'Search must be a string.');
    return;
  }
  response.status(200).json(
    await listProducts({
      ...(typeof search === 'string' && search.trim() ? { search: search.trim().slice(0, 100) } : {}),
      ...(typeof status === 'string' ? { status: status as ProductStatus } : {}),
    }),
  );
}

export async function activity(_request: Request, response: Response): Promise<void> {
  response.status(200).json(await listActivity());
}
