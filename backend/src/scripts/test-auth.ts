import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { privateUploadDirectory } from '../config/uploads';
import { config } from '../config/env';
import { connectToDatabase } from '../database/connect';
import { RegistrationApplicationModel, RegistrationDocumentModel, UserModel } from '../models';

const apiUrl = process.env['API_URL'] ?? `http://localhost:${config.port}/api`;
const adminEmail = process.env['ADMIN_EMAIL'];
const adminPassword = process.env['ADMIN_PASSWORD'];
const testPassword = `Vt-${randomUUID()}-Pass`;
const testEmail = `phase2-${randomUUID()}@example.test`;
let testUserId: string | undefined;
const managedUserIds: string[] = [];
const rejectedSupplierIds: string[] = [];
let passed = 0;

async function request(
  path: string,
  options: { method?: string; body?: unknown; formData?: FormData; token?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${apiUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.formData ? { body: options.formData } : {}),
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

function registrationForm(input: {
  email: string;
  role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
  fullName: string;
}): FormData {
  const supplier = input.role === 'SUPPLIER';
  const profile = supplier
    ? {
        companyName: 'VeriTrace Test Supplier',
        registrationNumber: 'AUTH-SUP-01',
        companyType: 'Manufacturer',
        businessAddress: '1 Test Street',
        country: 'New Zealand',
        state: 'Wellington',
        city: 'Wellington',
        phone: '+64 4 555 0100',
        businessDescription: 'Test supplier application.',
        manufacturingDetails: 'Manufactures reusable household packaging.',
      }
    : {
        organizationName: 'VeriTrace Test Verifier',
        organizationType: 'Independent auditor',
        registrationNumber: 'AUTH-VER-01',
        businessAddress: '2 Test Street',
        country: 'New Zealand',
        state: 'Wellington',
        city: 'Wellington',
        phone: '+64 4 555 0200',
        organizationDescription: 'Test verifier application.',
        servicesOffered: 'Sustainability verification',
        areasOfExpertise: 'Environmental claims',
        qualifications: 'Certified auditor',
        yearsExperience: 4,
      };
  const categories = [supplier ? 'Company registration certificate' : 'Professional qualification'];
  const form = new FormData();
  form.append('fullName', input.fullName);
  form.append('email', input.email);
  form.append('password', testPassword);
  form.append('role', input.role);
  form.append('profile', JSON.stringify(profile));
  form.append('documentCategories', JSON.stringify(categories));
  categories.forEach((category, index) => {
    form.append('documents', new Blob(['test document'], { type: 'application/pdf' }), `auth-${index}.pdf`);
  });
  return form;
}

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passed += 1;
  console.info(`PASS ${name}`);
}

async function run(): Promise<void> {
  if (!adminEmail || !adminPassword) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD to the seeded Organization Admin credentials.');
  }

  await connectToDatabase();
  const registered = await request('/auth/register', {
    method: 'POST',
    formData: registrationForm({
      fullName: 'VeriTrace Auth Test',
      email: testEmail,
      role: 'SUPPLIER',
    }),
  });
  const registeredUser = registered.body['user'] as { id: string; accountStatus: string };
  testUserId = registeredUser.id;
  check('Supplier registration creates a PENDING account', registered.status === 201 && registeredUser.accountStatus === 'PENDING');

  const duplicate = await request('/auth/register', {
    method: 'POST',
    formData: registrationForm({
      fullName: 'Duplicate User',
      email: testEmail,
      role: 'SUPPLIER',
    }),
  });
  check('Duplicate email registration is rejected', duplicate.status === 409);

  const publicAdmin = await request('/auth/register', {
    method: 'POST',
    body: { fullName: 'Public Admin', email: `admin-${randomUUID()}@example.test`, password: testPassword, role: 'ORGANIZATION_ADMIN', companyName: 'Example' },
  });
  check('Public Organization Admin registration is blocked', publicAdmin.status === 400);

  const publicVerifier = await request('/auth/register', {
    method: 'POST',
    formData: registrationForm({
      fullName: 'Public Verifier',
      email: `verifier-${randomUUID()}@example.test`,
      role: 'THIRD_PARTY_VERIFIER',
    }),
  });
  const pendingVerifierEmail = (publicVerifier.body['user'] as { email?: string } | undefined)?.email ?? '';
  const pendingVerifierId = (publicVerifier.body['user'] as { id?: string } | undefined)?.id;
  if (pendingVerifierId) rejectedSupplierIds.push(pendingVerifierId);
  check('Public Third-Party Verifier registration creates a pending application', publicVerifier.status === 201 && (publicVerifier.body['user'] as { accountStatus?: string })?.accountStatus === 'PENDING');
  const pendingVerifierLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: pendingVerifierEmail, password: testPassword, role: 'THIRD_PARTY_VERIFIER' },
  });
  check('Pending Third-Party Verifier cannot log in', pendingVerifierLogin.status === 403);

  const managerEmailPublic = `manager-${randomUUID()}@example.test`;
  const publicManager = await request('/auth/register', {
    method: 'POST',
    body: { email: managerEmailPublic, password: testPassword, role: 'SUSTAINABILITY_MANAGER' },
  });
  const publicManagerLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: managerEmailPublic, password: testPassword, role: 'SUSTAINABILITY_MANAGER' },
  });
  const publicManagerId = (publicManager.body['user'] as { id?: string } | undefined)?.id;
  if (publicManagerId) managedUserIds.push(publicManagerId);
  check('Public Sustainability Manager registers and can immediately log in', publicManager.status === 201 && publicManagerLogin.status === 200);

  const pendingLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: testEmail, password: testPassword, role: 'SUPPLIER' },
  });
  check('Pending supplier cannot log in', pendingLogin.status === 403);

  const badPassword = await request('/auth/login', {
    method: 'POST',
    body: { email: testEmail, password: `${testPassword}-incorrect`, role: 'SUPPLIER' },
  });
  check('Invalid password is rejected', badPassword.status === 401);

  const missingToken = await request('/auth/protected');
  check('JWT-protected API rejects requests without a valid token', missingToken.status === 401);
  const invalidToken = await request('/auth/protected', { token: 'not-a-valid-jwt' });
  check('JWT-protected API rejects malformed tokens', invalidToken.status === 401);

  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: adminEmail, password: adminPassword, role: 'ORGANIZATION_ADMIN' },
  });
  check('Organization Admin can log in', adminLogin.status === 200 && typeof adminLogin.body['token'] === 'string');
  const adminToken = adminLogin.body['token'] as string;
  const adminUser = adminLogin.body['user'] as { id: string; passwordHash?: string };
  check('Login response does not expose a password hash', !('passwordHash' in adminUser));
  const unauthenticatedAdminDashboard = await request('/admin/dashboard');
  check('Admin dashboard rejects unauthenticated requests', unauthenticatedAdminDashboard.status === 401);

  const pendingRegistrations = await request('/admin/registrations', { token: adminToken });
  const pendingRegistrationRows = pendingRegistrations.body as unknown as Array<{ id: string; email: string }>;
  check(
    'Pending supplier appears in Admin registrations',
    pendingRegistrations.status === 200 && pendingRegistrationRows.some((user) => user.id === testUserId),
  );
  const dashboardBeforeReview = await request('/admin/dashboard', { token: adminToken });
  const dashboardCounts = (dashboardBeforeReview.body['counts'] ?? {}) as { pendingRegistrations?: number };
  check(
    'Admin dashboard reports pending registrations',
    dashboardBeforeReview.status === 200 && (dashboardCounts.pendingRegistrations ?? 0) >= 1,
  );
  const allUsers = await request('/admin/users?role=SUPPLIER&accountStatus=PENDING', { token: adminToken });
  const filteredUsers = allUsers.body as unknown as Array<{ id: string }>;
  check(
    'Admin user directory filters by role and account status',
    allUsers.status === 200 && filteredUsers.some((user) => user.id === testUserId),
  );

  const rejectedEmail = `rejected-${randomUUID()}@example.test`;
  const rejectedRegistration = await request('/auth/register', {
    method: 'POST',
    formData: registrationForm({
      fullName: 'VeriTrace Rejected Supplier',
      email: rejectedEmail,
      role: 'SUPPLIER',
    }),
  });
  const rejectedUser = rejectedRegistration.body['user'] as { id: string };
  if (rejectedUser?.id) {
    rejectedSupplierIds.push(rejectedUser.id);
  }
  const reject = await request(`/admin/users/${rejectedUser.id}/reject`, {
    method: 'PATCH',
    token: adminToken,
    body: { rejectionReason: 'Test rejection reason.' },
  });
  const rejectedLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: rejectedEmail, password: testPassword, role: 'SUPPLIER' },
  });
  check('Admin can reject supplier registration', reject.status === 200);
  check('Rejected supplier cannot log in', rejectedLogin.status === 403);

  const managerEmail = `manager-${randomUUID()}@example.test`;
  const managerAccount = await request('/auth/admin/users', {
    method: 'POST',
    token: adminToken,
    body: {
      fullName: 'VeriTrace Managed Manager',
      email: managerEmail,
      password: testPassword,
      role: 'SUSTAINABILITY_MANAGER',
    },
  });
  const managerUser = managerAccount.body['user'] as { id: string; accountStatus: string };
  if (managerUser?.id) {
    managedUserIds.push(managerUser.id);
  }
  check(
    'Organization Admin can create an approved Sustainability Manager account',
    managerAccount.status === 201 && managerUser?.accountStatus === 'APPROVED',
  );
  const managerLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: managerEmail, password: testPassword, role: 'SUSTAINABILITY_MANAGER' },
  });
  check('Admin-provisioned Sustainability Manager can log in', managerLogin.status === 200);

  const verifierEmail = `managed-verifier-${randomUUID()}@example.test`;
  const verifierAccount = await request('/auth/admin/users', {
    method: 'POST',
    token: adminToken,
    body: {
      fullName: 'VeriTrace Managed Verifier',
      email: verifierEmail,
      password: testPassword,
      role: 'THIRD_PARTY_VERIFIER',
    },
  });
  const verifierUser = verifierAccount.body['user'] as { id: string; accountStatus: string };
  if (verifierUser?.id) {
    managedUserIds.push(verifierUser.id);
  }
  check(
    'Organization Admin can create an approved Third-Party Verifier account',
    verifierAccount.status === 201 && verifierUser?.accountStatus === 'APPROVED',
  );
  const duplicateManagedUser = await request('/admin/users', {
    method: 'POST',
    token: adminToken,
    body: {
      fullName: 'Duplicate Verifier',
      email: verifierEmail,
      password: testPassword,
      role: 'THIRD_PARTY_VERIFIER',
    },
  });
  check('Duplicate email account creation is rejected', duplicateManagedUser.status === 409);

  const rejectedAdminCreation = await request('/admin/users', {
    method: 'POST',
    token: adminToken,
    body: {
      fullName: 'Escalated Admin',
      email: `escalated-${randomUUID()}@example.test`,
      password: testPassword,
      role: 'ORGANIZATION_ADMIN',
    },
  });
  check('Admin API cannot create another Organization Admin', rejectedAdminCreation.status === 400);

  const approve = await request(`/admin/users/${testUserId}/approve`, {
    method: 'PATCH',
    token: adminToken,
    body: {},
  });
  check('Organization Admin can approve a pending supplier', approve.status === 200);

  const supplierLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: testEmail, password: testPassword, role: 'SUPPLIER' },
  });
  check('Approved user can log in', supplierLogin.status === 200 && typeof supplierLogin.body['token'] === 'string');
  const supplierToken = supplierLogin.body['token'] as string;

  const supplierProtected = await request('/auth/protected', { token: supplierToken });
  check('Valid JWT returns authenticated user identity', supplierProtected.status === 200);

  const supplierCannotProvision = await request('/auth/admin/users', {
    method: 'POST',
    token: supplierToken,
    body: {
      fullName: 'Unauthorized Manager',
      email: `unauthorized-${randomUUID()}@example.test`,
      password: testPassword,
      role: 'SUSTAINABILITY_MANAGER',
    },
  });
  check('Supplier cannot provision managed accounts', supplierCannotProvision.status === 403);
  const supplierCannotReadAdminUsers = await request('/admin/users', { token: supplierToken });
  check('Non-admin cannot access Admin user APIs', supplierCannotReadAdminUsers.status === 403);

  const wrongRole = await request('/auth/verifier/protected', { token: supplierToken });
  check('Role-protected API rejects users with the wrong role', wrongRole.status === 403);

  const approvedAdminOnly = await request('/auth/admin/protected', { token: supplierToken });
  check('Supplier cannot access Organization Admin endpoints', approvedAdminOnly.status === 403);

  const adminVerifier = await request('/auth/verifier/protected', { token: adminToken });
  check('Organization Admin cannot access Third-Party Verifier endpoints', adminVerifier.status === 403);
  const adminProducts = await request('/admin/products', { token: adminToken });
  check('Admin product monitoring endpoint is read-only', adminProducts.status === 200);
  const adminProductDecision = await request(`/admin/products/${testUserId}/verify`, {
    method: 'PATCH',
    token: adminToken,
    body: { decision: 'accepted' },
  });
  check('Admin has no product verification decision endpoint', adminProductDecision.status === 404);
  const activity = await request('/admin/activity', { token: adminToken });
  const activityRows = activity.body as unknown as Array<{ type: string; targetEmail: string }>;
  check(
    'Registration and account actions are recorded as platform activity',
    activity.status === 200 &&
      activityRows.some((event) => event.type === 'SUPPLIER_REGISTERED' && event.targetEmail === testEmail) &&
      activityRows.some((event) => event.type === 'ACCOUNT_REJECTED' && event.targetEmail === rejectedEmail) &&
      activityRows.some((event) => event.type === 'VERIFIER_CREATED' && event.targetEmail === verifierEmail),
  );

  const disable = await request(`/admin/users/${testUserId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { accountStatus: 'DISABLED' },
  });
  const disabledLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: testEmail, password: testPassword, role: 'SUPPLIER' },
  });
  check('Disabled accounts cannot log in', disable.status === 200 && disabledLogin.status === 403);
  const revokedToken = await request('/auth/protected', { token: supplierToken });
  check('Previously issued token stops working when an account is disabled', revokedToken.status === 401);
  const selfDisable = await request(`/admin/users/${adminUser.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { accountStatus: 'DISABLED' },
  });
  check('Admin cannot disable their own account', selfDisable.status === 403);

  console.info(`Authentication and Admin integration checks passed: ${passed}.`);
}

run()
  .catch((error: unknown) => {
    console.error('Authentication integration checks failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const applicantIds = [testUserId, ...rejectedSupplierIds].filter((id): id is string => Boolean(id));
    if (applicantIds.length && mongoose.connection.readyState === 1) {
      const documents = await RegistrationDocumentModel.find({ applicantUserId: { $in: applicantIds } })
        .select('storageKey')
        .lean();
      for (const document of documents) {
        await unlink(path.join(privateUploadDirectory, document.storageKey)).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
      await RegistrationDocumentModel.deleteMany({ applicantUserId: { $in: applicantIds } });
      await RegistrationApplicationModel.deleteMany({ applicantUserId: { $in: applicantIds } });
    }
    if (testUserId) {
      await UserModel.deleteOne({ _id: testUserId });
    }
    if (managedUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: managedUserIds } });
    }
    if (rejectedSupplierIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: rejectedSupplierIds } });
    }
    if (process.env['TEST_DROP_DATABASE'] === 'true' && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });
