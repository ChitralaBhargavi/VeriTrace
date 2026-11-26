import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import { connectToDatabase } from '../database/connect';
import {
  AdminActivityModel,
  NotificationModel,
  ProductModel,
  QRScanEventModel,
  RegistrationApplicationModel,
  RegistrationDocumentModel,
  SupplierCompanyProfileModel,
  UploadedDocumentModel,
  UserModel,
  VerificationClaimModel,
  VerificationRecordModel,
} from '../models';

const unique = randomUUID();
const password = 'VeriTraceEndToEnd!123';
const testProductIds: string[] = [];
let server: ReturnType<typeof app.listen> | undefined;
let passed = 0;

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passed++;
  console.info(`PASS ${name}`);
}

async function startServer(): Promise<string> {
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine API test port.');
  return `http://127.0.0.1:${address.port}/api`;
}

async function stopServer(): Promise<void> {
  if (!server) return;
  const currentServer = server;
  server = undefined;
  await new Promise<void>((resolve, reject) => {
    currentServer.close((error) => error ? reject(error) : resolve());
  });
}

async function request(
  api: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown; formData?: FormData } = {},
): Promise<{ status: number; body: Record<string, unknown> | Array<Record<string, unknown>> | null; text?: string; bytes?: Uint8Array }> {
  const response = await fetch(`${api}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.formData ? { body: options.formData } : {}),
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (response.status === 204) return { status: 204, body: null };
  if (response.headers.get('content-type')?.startsWith('image/')) {
    return { status: response.status, body: null, bytes: new Uint8Array(await response.arrayBuffer()) };
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown> | Array<Record<string, unknown>>,
    };
  }
  return { status: response.status, body: null, text: await response.text() };
}

function tokenFrom(result: { body: Record<string, unknown> | Array<Record<string, unknown>> | null }): string {
  const value = !Array.isArray(result.body) ? result.body?.['token'] : undefined;
  if (typeof value !== 'string') throw new Error('Expected the login endpoint to return a JWT.');
  return value;
}

async function login(api: string, email: string, role: string): Promise<string> {
  const result = await request(api, '/auth/login', {
    method: 'POST',
    body: { email, password, role },
  });
  if (result.status !== 200) throw new Error(`Expected ${role} login, received HTTP ${result.status}.`);
  return tokenFrom(result);
}

function registrationFormData(input: {
  role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
  fullName: string;
  email: string;
  profile: Record<string, unknown>;
  documents: Array<{ category: string; fileName: string }>;
}): FormData {
  const form = new FormData();
  form.append('fullName', input.fullName);
  form.append('email', input.email);
  form.append('password', password);
  form.append('role', input.role);
  form.append('profile', JSON.stringify(input.profile));
  form.append('documentCategories', JSON.stringify(input.documents.map((document) => document.category)));
  for (const document of input.documents) {
    form.append('documents', new Blob(['test registration evidence'], { type: 'application/pdf' }), document.fileName);
  }
  return form;
}

async function run(): Promise<void> {
  const databaseName = new URL(config.mongodbUri).pathname.replace(/^\//, '');
  if (!databaseName.includes('phase8-test')) {
    throw new Error('Use an isolated MONGODB_URI whose database name contains "phase8-test".');
  }
  await connectToDatabase();
  const adminEmail = `admin-${unique}@example.test`;
  const verifierEmail = `verifier-${unique}@example.test`;
  const managerEmail = `manager-${unique}@example.test`;
  const passwordHash = await bcrypt.hash(password, 4);
  await Promise.all([
    UserModel.create({ fullName: 'Phase 8 Admin', email: adminEmail, passwordHash, role: 'ORGANIZATION_ADMIN', accountStatus: 'APPROVED' }),
    UserModel.create({ fullName: 'Phase 8 Verifier', email: verifierEmail, passwordHash, role: 'THIRD_PARTY_VERIFIER', accountStatus: 'APPROVED' }),
    UserModel.create({ fullName: 'Phase 8 Manager', email: managerEmail, passwordHash, role: 'SUSTAINABILITY_MANAGER', accountStatus: 'APPROVED' }),
  ]);
  let api = await startServer();

  const noToken = await request(api, '/admin/dashboard');
  check('Protected admin routes reject unauthenticated requests', noToken.status === 401);
  const adminToken = await login(api, adminEmail, 'ORGANIZATION_ADMIN');
  const verifierToken = await login(api, verifierEmail, 'THIRD_PARTY_VERIFIER');
  const managerToken = await login(api, managerEmail, 'SUSTAINABILITY_MANAGER');
  const roleGuard = await request(api, '/admin/dashboard', { token: managerToken });
  check('Role guard prevents cross-workspace access', roleGuard.status === 403);

  const supplierEmail = `supplier-${unique}@example.test`;
  const registered = await request(api, '/auth/register', {
    method: 'POST',
    formData: registrationFormData({
      role: 'SUPPLIER',
      fullName: 'Phase 8 Supplier',
      email: supplierEmail,
      profile: {
        companyName: 'Phase 8 Sustainable Goods',
        registrationNumber: 'SUP-2026-001',
        companyType: 'Manufacturer',
        businessAddress: '9 Demonstration Way',
        country: 'New Zealand',
        state: 'Wellington',
        city: 'Wellington',
        phone: '+64 4 555 0100',
        businessDescription: 'Sustainable household goods manufacturer.',
        manufacturingDetails: 'Manufactures reusable household packaging.',
      },
      documents: [
        { category: 'Company registration certificate', fileName: 'company-registration.pdf' },
        { category: 'Business licence', fileName: 'business-licence.pdf' },
      ],
    }),
  });
  const pendingUser = (!Array.isArray(registered.body) ? registered.body?.['user'] : undefined) as
    | { id?: string; accountStatus?: string }
    | undefined;
  check('Supplier registration creates a pending account', registered.status === 201 && pendingUser?.accountStatus === 'PENDING');
  check(
    'Supplier application stores company profile and private supporting documents',
    Boolean(await RegistrationApplicationModel.findOne({ applicantUserId: pendingUser?.id, requestedRole: 'SUPPLIER' })) &&
      await RegistrationDocumentModel.countDocuments({ applicantUserId: pendingUser?.id }) === 2,
  );
  const pendingLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: supplierEmail, password, role: 'SUPPLIER' },
  });
  const pendingSupplierToken = jwt.sign({ role: 'SUPPLIER' }, config.jwtSecret, {
    subject: pendingUser?.id,
    expiresIn: '8h',
  });
  const pendingSupplierApi = await request(api, '/supplier/dashboard', { token: pendingSupplierToken });
  check(
    'Pending supplier is denied login and cannot bypass approval through a protected API',
    pendingLogin.status === 403 && pendingSupplierApi.status === 401,
  );
  const pendingRows = await request(api, '/admin/registrations', { token: adminToken });
  const registrations = pendingRows.body as Array<Record<string, unknown>>;
  check(
    'Admin sees the actual pending supplier registration and document count',
    pendingRows.status === 200 && registrations.some((row) => row['id'] === pendingUser?.id && row['documentCount'] === 2),
  );
  const registrationDetails = await request(api, `/admin/registrations/${pendingUser?.id}`, { token: adminToken });
  const registrationDocument = await request(
    api,
    `/admin/registrations/${pendingUser?.id}/documents/${((registrationDetails.body as Record<string, unknown>)['documents'] as Array<Record<string, unknown>>)?.[0]?.['id']}`,
    { token: adminToken },
  );
  check(
    'Admin can retrieve application details and securely download supporting files',
    registrationDetails.status === 200 && registrationDocument.status === 200 &&
      registrationDetails.body !== null &&
      (registrationDetails.body as Record<string, unknown>)['application'] !== undefined,
  );
  const supplierDetailsForbidden = await request(api, `/admin/registrations/${pendingUser?.id}`, { token: verifierToken });
  check('Non-admin roles cannot view application details', supplierDetailsForbidden.status === 403);

  const approved = await request(api, `/admin/users/${pendingUser?.id}/approve`, {
    method: 'PATCH',
    token: adminToken,
    body: { internalReviewNote: 'Documents checked in test workflow.' },
  });
  check(
    'Admin approval activates supplier and reports absent SMTP configuration honestly',
    approved.status === 200 &&
      (approved.body as Record<string, unknown>)['emailStatus'] === 'NOT_CONFIGURED' &&
      (await UserModel.findById(pendingUser?.id))?.accountStatus === 'APPROVED' &&
      (await RegistrationApplicationModel.findOne({ applicantUserId: pendingUser?.id }))?.status === 'APPROVED' &&
      (await SupplierCompanyProfileModel.findOne({ userId: pendingUser?.id }))?.businessCategory === 'Manufacturer',
  );
  const supplierLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: supplierEmail, password },
  });
  const rejectedWrongWorkspaceLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: supplierEmail, password, role: 'THIRD_PARTY_VERIFIER' },
  });
  const supplierLoginBody = supplierLogin.body as {
    token?: string;
    user?: { id?: string; role?: string; accountStatus?: string };
  } | null;
  const supplierToken = tokenFrom(supplierLogin);
  const supplierDashboard = await request(api, '/supplier/dashboard', { token: supplierToken });
  check(
    'Approved supplier signs in with original credentials and opens the saved-role workspace',
    supplierLogin.status === 200 &&
      supplierLoginBody?.user?.role === 'SUPPLIER' &&
      supplierLoginBody.user.accountStatus === 'APPROVED' &&
      supplierDashboard.status === 200 &&
      rejectedWrongWorkspaceLogin.status === 403,
  );
  const supplierCannotOpenVerifierWorkspace = await request(api, '/verifier/products', { token: supplierToken });
  check('Supplier role cannot access verifier workspace APIs', supplierCannotOpenVerifierWorkspace.status === 403);
  const profile = await request(api, '/supplier/profile', {
    method: 'PUT',
    token: supplierToken,
    body: {
      companyName: 'Phase 8 Sustainable Goods',
      description: 'Supplier created for end-to-end workflow validation.',
      businessCategory: 'Reusable products',
      address: '9 Demonstration Way',
      contactPerson: 'Phase 8 Supplier',
      contactEmail: supplierEmail,
      contactPhone: '+1 555 0142',
    },
  });
  check('Approved supplier can sign in and save company profile', profile.status === 200);

  const created = await request(api, '/supplier/products', {
    method: 'POST',
    token: supplierToken,
    body: {
      name: 'Circular Glass Bottle',
      description: 'Reusable bottle made from recycled glass.',
      category: 'Reusable packaging',
      materials: ['recycled glass'],
      manufacturingLocation: 'Pune, India',
      manufacturingProcess: 'Low-energy molding',
      productionDetails: 'Small-batch production',
    },
  });
  const product = created.body as Record<string, unknown> | null;
  const productId = String(product?.['id'] ?? '');
  if (productId) testProductIds.push(productId);
  check('Supplier creates an owned draft product', created.status === 201 && product?.['status'] === 'DRAFT' && Boolean(productId));
  const claimResponse = await request(api, `/supplier/products/${productId}/claims`, {
    method: 'POST',
    token: supplierToken,
    body: {
      title: 'Recycled glass content',
      description: 'The bottle is made from verified recycled glass.',
      category: 'Materials',
      supportingExplanation: 'Supplier material declaration attached.',
      requiresEvidence: true,
    },
  });
  const claim = (!Array.isArray(claimResponse.body) ? claimResponse.body?.['claim'] : undefined) as
    | { id?: string; status?: string }
    | undefined;
  check('Supplier adds a pending sustainability claim', claimResponse.status === 201 && claim?.status === 'PENDING');

  const storageKey = `phase8-${unique}.pdf`;
  const formData = new FormData();
  formData.append('category', 'Recycled glass certificate');
  formData.append('claimId', claim?.id ?? '');
  formData.append('file', new Blob(['%PDF-1.4\nPhase 8 workflow evidence\n%%EOF'], { type: 'application/pdf' }), storageKey);
  const uploaded = await request(api, `/supplier/products/${productId}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData,
  });
  const doc = (!Array.isArray(uploaded.body) ? uploaded.body?.['document'] : undefined) as
    | { id?: string; storageKey?: string }
    | undefined;
  check('Supplier uploads private claim evidence without exposing storage paths', uploaded.status === 201 && Boolean(doc?.id) && !doc?.storageKey);
  const carbonInput = {
    productionBatchId: `batch-${unique}`,
    reportingPeriodStart: '2025-01-01',
    reportingPeriodEnd: '2025-12-31',
    productionQuantity: 100,
    productionUnit: 'bottle',
    batchSize: 100,
    manufacturingLocation: 'Pune, India',
    electricity: {
      quantityKwh: 100,
      source: 'GRID',
      renewablePercentage: 0,
      evidenceDocumentIds: [doc?.id],
    },
    fuels: [
      { key: 'Natural gas', quantity: 12, unit: 'm3', evidenceDocumentIds: [doc?.id] },
      { key: 'Diesel', quantity: 4, unit: 'L', evidenceDocumentIds: [doc?.id] },
    ],
    materials: [
      { key: 'Recycled glass', category: 'Packaging', quantity: 20, unit: 'kg', recycledPercentage: 80, supplier: 'Glass Supplier A', evidenceDocumentIds: [doc?.id] },
      { key: 'Cardboard', category: 'Packaging', quantity: 5, unit: 'kg', recycledPercentage: 30, supplier: 'Paper Supplier B', evidenceDocumentIds: [doc?.id] },
    ],
    transportation: [
      { mode: 'ROAD', origin: 'Pune', destination: 'Mumbai', distanceKm: 150, cargoTonnes: 2, trips: 1, evidenceDocumentIds: [doc?.id] },
      { mode: 'SEA', origin: 'Mumbai', destination: 'Auckland', distanceKm: 12000, cargoTonnes: 2, trips: 1, evidenceDocumentIds: [doc?.id] },
    ],
    waste: {
      generatedQuantity: 0,
      unit: 'kg',
      recycledQuantity: 0,
      landfilledQuantity: 0,
      incineratedQuantity: 0,
      otherDisposalQuantity: 0,
      evidenceDocumentIds: [],
    },
    water: { quantity: 0, unit: 'm3', evidenceDocumentIds: [] },
  };
  const incompleteDraft = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      saveMode: 'DRAFT',
      productionBatchId: '',
      reportingPeriodStart: '',
      reportingPeriodEnd: '',
      productionQuantity: 0,
      productionUnit: '',
      manufacturingLocation: '',
      electricity: { quantityKwh: 0, source: 'GRID', renewablePercentage: 0, evidenceDocumentIds: [] },
      fuels: [{ key: '', quantity: 0, unit: '', evidenceDocumentIds: [] }],
      materials: [],
      transportation: [{ mode: 'ROAD', origin: '', destination: '', distanceKm: 0, cargoTonnes: 0, trips: 1, evidenceDocumentIds: [] }],
      waste: { generatedQuantity: 0, unit: 'kg', recycledQuantity: 0, landfilledQuantity: 0, incineratedQuantity: 0, otherDisposalQuantity: 0, otherDisposalMethod: '', evidenceDocumentIds: [] },
      water: { quantity: 0, unit: 'L', source: '', wastewaterTreatment: '', evidenceDocumentIds: [] },
    },
  });
  const loadedDraft = await request(api, `/supplier/products/${productId}/carbon`, { token: supplierToken });
  check(
    'Save Draft persists incomplete information and omits blank dynamic rows',
    incompleteDraft.status === 200 &&
      loadedDraft.status === 200 &&
      (loadedDraft.body as Record<string, unknown>)['draft'] !== null &&
      ((loadedDraft.body as Record<string, unknown>)['assessment'] === null) &&
      (((loadedDraft.body as { draft?: { fuels?: unknown[]; transportation?: unknown[] } })['draft']?.fuels?.length ?? -1) === 0) &&
      (((loadedDraft.body as { draft?: { transportation?: unknown[] } })['draft']?.transportation?.length ?? -1) === 0),
  );
  const invalidReportingPeriod = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: { ...carbonInput, reportingPeriodStart: '2025-12-31', reportingPeriodEnd: '2025-01-01' },
  });
  const negativeElectricity = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: { ...carbonInput, electricity: { ...carbonInput.electricity, quantityKwh: -1 } },
  });
  const invalidWaste = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: { ...carbonInput, waste: { ...carbonInput.waste, generatedQuantity: 10, recycledQuantity: 8, landfilledQuantity: 5 } },
  });
  check(
    'Carbon validation rejects reversed dates, negative electricity and waste allocation above total',
    invalidReportingPeriod.status === 400 && negativeElectricity.status === 400 && invalidWaste.status === 400,
  );
  const emptyCarbon = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      ...carbonInput,
      electricity: { ...carbonInput.electricity, quantityKwh: 0, evidenceDocumentIds: [] },
    },
  });
  check(
    'An assessment with zero activity remains valid information and contains no calculated emissions',
    emptyCarbon.status === 200 &&
      Boolean((emptyCarbon.body as { assessment?: { id?: string } } | null)?.assessment?.id) &&
      !('calculation' in (((emptyCarbon.body as { assessment?: Record<string, unknown> } | null)?.assessment) ?? {})),
  );
  const incompleteCarbon = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: carbonInput,
  });
  check(
    'Multiple fuel, material and transportation rows save without emissions calculations',
    incompleteCarbon.status === 200 &&
      Boolean((incompleteCarbon.body as { assessment?: { id?: string } } | null)?.assessment?.id) &&
      ((incompleteCarbon.body as { assessment?: { fuels?: unknown[]; materials?: unknown[]; transportation?: unknown[] } } | null)?.assessment?.fuels?.length === 2) &&
      ((incompleteCarbon.body as { assessment?: { materials?: unknown[] } } | null)?.assessment?.materials?.length === 2) &&
      ((incompleteCarbon.body as { assessment?: { transportation?: unknown[] } } | null)?.assessment?.transportation?.length === 2) &&
      !('calculation' in (((incompleteCarbon.body as { assessment?: Record<string, unknown> } | null)?.assessment) ?? {})),
  );
  const supplierCarbonDecision = await request(api, `/verifier/products/${productId}/carbon/decision`, {
    method: 'POST',
    token: supplierToken,
    body: { status: 'ACCEPTED', remarks: '' },
  });
  check('Supplier cannot make carbon verification decisions', supplierCarbonDecision.status === 403);
  const submitted = await request(api, `/supplier/products/${productId}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  check(
    'Supplier submits a complete product for verification',
    submitted.status === 200 &&
      ((submitted.body as { product?: { status?: string }; carbonAssessment?: { productId?: string; id?: string } } | null)?.product?.status === 'PENDING') &&
      ((submitted.body as { carbonAssessment?: { productId?: string; id?: string } } | null)?.carbonAssessment?.productId === productId) &&
      Boolean((submitted.body as { carbonAssessment?: { id?: string } } | null)?.carbonAssessment?.id),
  );

  const queue = await request(api, '/verifier/products?status=PENDING', { token: verifierToken });
  check('Verifier sees the supplier submission in the pending queue', queue.status === 200 && (queue.body as Array<Record<string, unknown>>).some((row) => row['id'] === productId));
  const startedReview = await request(api, `/verifier/products/${productId}/start-review`, {
    method: 'POST',
    token: verifierToken,
    body: {},
  });
  check('Verifier starts the product review', startedReview.status === 200 && (startedReview.body as { product: { status: string } }).product.status === 'UNDER_REVIEW');
  const review = await request(api, `/verifier/products/${productId}`, { token: verifierToken });
  const reviewBody = review.body as Record<string, unknown> | null;
  const claims = reviewBody?.['claims'] as Array<Record<string, unknown>> | undefined;
  const evidenceDocuments = reviewBody?.['documents'] as Array<Record<string, unknown>> | undefined;
  check(
    'Verifier opens review and inspects claim and uploaded evidence metadata',
    review.status === 200 &&
      reviewBody?.['status'] === 'UNDER_REVIEW' &&
      claims?.length === 1 &&
      Boolean(evidenceDocuments?.some((item) => item['id'] === doc?.id)),
  );
  const verifierCarbon = await request(api, `/verifier/products/${productId}/carbon`, { token: verifierToken });
  const verifierCarbonRecord = (verifierCarbon.body as { assessment?: { id?: string; productId?: string } } | null)?.assessment;
  const carbonDecision = await request(api, `/verifier/products/${productId}/carbon/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { status: 'ACCEPTED', remarks: '' },
  });
  check(
    'Verifier can inspect and manually accept saved supplier-entered assessment details',
    verifierCarbon.status === 200 &&
      verifierCarbonRecord?.productId === productId &&
      Boolean(verifierCarbonRecord?.id) &&
      carbonDecision.status === 200,
  );
  const protectedDownload = await request(api, `/verifier/documents/${doc?.id}`, { token: verifierToken });
  check('Verifier can download the actual protected evidence', protectedDownload.status === 200 && protectedDownload.text?.includes('Phase 8 workflow evidence') === true);
  const initialQr = await request(api, `/qr/products/${productId}`, { token: supplierToken });
  check('Submitted product has no QR before acceptance', initialQr.status === 404);
  const deniedAdminDecision = await request(api, `/admin/products/${productId}/verify`, {
    method: 'PATCH',
    token: adminToken,
    body: { decision: 'ACCEPTED' },
  });
  check('Admin cannot access product verification decisions', deniedAdminDecision.status === 404);

  const claimId = claim?.id ?? '';
  const requestClaimRevision = await request(api, `/verifier/products/${productId}/claims/${claimId}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'NEEDS_REVISION', remarks: 'Clarify the recycled-content percentage in the supplier explanation.' },
  });
  const requestProductRevision = await request(api, `/verifier/products/${productId}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'REVISION_REQUIRED', remarks: 'Update the claim details and resubmit for review.' },
  });
  check('Verifier requests claim and product revisions with remarks', requestClaimRevision.status === 200 && requestProductRevision.status === 200);
  const supplierRevision = await request(api, `/supplier/products/${productId}`, { token: supplierToken });
  const revisionBody = supplierRevision.body as Record<string, unknown> | null;
  const revisionHistory = revisionBody?.['claims'] as Array<Record<string, unknown>> | undefined;
  check('Supplier receives revision status and remarks', supplierRevision.status === 200 && revisionBody?.['status'] === 'REVISION_REQUIRED' && revisionBody?.['verifierRemarks'] === 'Update the claim details and resubmit for review.');
  const editRevision = await request(api, `/supplier/products/${productId}`, {
    method: 'PUT',
    token: supplierToken,
    body: { productionDetails: 'Supplier clarified recycled-content processing.' },
  });
  const editClaimRevision = await request(api, `/supplier/products/${productId}/claims/${claimId}`, {
    method: 'PUT',
    token: supplierToken,
    body: { supportingExplanation: 'Supplier verified 85% post-consumer recycled glass by weight.' },
  });
  const revisedCarbon = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: carbonInput,
  });
  const revisedCarbonAssessment = (revisedCarbon.body as { assessment?: { id?: string } } | null)?.assessment;
  check(
    'Supplier can update a revision-required assessment without emission calculations',
    revisedCarbon.status === 200 &&
      Boolean(revisedCarbonAssessment?.id) &&
      !('calculation' in (((revisedCarbon.body as { assessment?: Record<string, unknown> } | null)?.assessment) ?? {})),
  );
  check('Supplier can update revision-required product and claim', editRevision.status === 200 && editClaimRevision.status === 200 && revisionHistory?.[0]?.['status'] === 'NEEDS_REVISION');
  const resubmitted = await request(api, `/supplier/products/${productId}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  check('Supplier can resubmit revised product to pending review', resubmitted.status === 200 && ((resubmitted.body as { product: { status: string } }).product.status === 'PENDING'));
  const restartedReview = await request(api, `/verifier/products/${productId}`, { token: verifierToken });
  const restartedBody = restartedReview.body as Record<string, unknown> | null;
  const restartedClaims = restartedBody?.['claims'] as Array<Record<string, unknown>> | undefined;
  check('Verifier starts the resubmitted review with claim status reset', restartedReview.status === 200 && restartedBody?.['status'] === 'UNDER_REVIEW' && restartedClaims?.[0]?.['status'] === 'PENDING');
  const carbonAccepted = await request(api, `/verifier/products/${productId}/carbon/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { status: 'ACCEPTED', remarks: '' },
  });
  check(
    'Verifier can accept a complete assessment only after its linked evidence is available',
    carbonAccepted.status === 200 &&
      ((carbonAccepted.body as { assessment?: { review?: { status?: string } } } | null)?.assessment?.review?.status === 'ACCEPTED'),
  );
  const acceptedClaim = await request(api, `/verifier/products/${productId}/claims/${claimId}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Updated supplier declaration and certificate reviewed.' },
  });
  const acceptedProduct = await request(api, `/verifier/products/${productId}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'The revised product and claim satisfy the review requirements.' },
  });
  check('Verifier accepts revised claim and overall product', acceptedClaim.status === 200 && acceptedProduct.status === 200 && ((acceptedProduct.body as { product: { status: string } }).product.status === 'ACCEPTED'));
  const storedAccepted = await ProductModel.findById(productId).select('+qrPublicId qrGeneratedAt').lean();
  check('Acceptance generates one persistent public QR identifier', Boolean(storedAccepted?.qrPublicId && storedAccepted.qrGeneratedAt));
  const historyRecords = await VerificationRecordModel.find({ productId }).sort({ decidedAt: 1 }).lean();
  check('Revision and acceptance decisions both remain in verification history', historyRecords.length === 2 && historyRecords[0]?.decision === 'REVISION_REQUIRED' && historyRecords[1]?.decision === 'ACCEPTED');

  const qrMetadata = await request(api, `/qr/products/${productId}`, { token: supplierToken });
  const qr = qrMetadata.body as Record<string, unknown> | null;
  const publicId = String(qr?.['publicId'] ?? '');
  check('Supplier can retrieve QR only after verification acceptance', qrMetadata.status === 200 && qr?.['status'] === 'ACTIVE' && Boolean(publicId));
  const verifierQr = await request(api, `/qr/products/${productId}`, { token: verifierToken });
  const managerProduct = await request(api, `/manager/products/${productId}`, { token: managerToken });
  const managerQr = (managerProduct.body as Record<string, unknown> | null)?.['qr'] as Record<string, unknown> | undefined;
  check('Verifier and manager can retrieve accepted-product QR metadata', verifierQr.status === 200 && managerProduct.status === 200 && managerQr?.['publicId'] === publicId);
  const publicProduct = await request(api, `/public/products/${publicId}`);
  const publicRecord = publicProduct.body as Record<string, unknown> | null;
  check('Public visitor can verify accepted product without authentication', publicProduct.status === 200 && publicRecord?.['status'] === 'ACCEPTED');
  const publicClaims = publicRecord?.['claims'] as Array<Record<string, unknown>> | undefined;
  check('Public verification shows accepted claim but not private supplier evidence or IDs', publicClaims?.[0]?.['status'] === 'ACCEPTED' && !('id' in (publicRecord ?? {})) && !('documents' in (publicRecord ?? {})) && !('remarks' in (publicRecord ?? {})));
  const managerCarbon = (managerProduct.body as Record<string, unknown> | null)?.['carbonFootprint'] as Record<string, unknown> | null;
  check(
    'Public and Manager product records do not expose calculation-derived carbon disclosures',
    !('carbonFootprint' in (publicRecord ?? {})) && !managerCarbon,
  );
  const managerDocument = await request(api, `/manager/documents/${doc?.id}`, { token: managerToken });
  check('Manager can access allowed evidence through protected download API', managerDocument.status === 200 && managerDocument.text?.includes('Phase 8 workflow evidence') === true);
  check('Public lookup creates a durable scan event', await QRScanEventModel.countDocuments({ productId, publicId }) === 1);
  const supplierDecision = await request(api, `/verifier/products/${productId}/decision`, {
    method: 'POST',
    token: supplierToken,
    body: { decision: 'REJECTED', remarks: 'Not permitted.' },
  });
  const managerUpdate = await request(api, `/supplier/products/${productId}`, {
    method: 'PUT',
    token: managerToken,
    body: { name: 'Unauthorized manager edit' },
  });
  const verifierAdminAccess = await request(api, '/admin/users', { token: verifierToken });
  check('Supplier decisions, manager writes and verifier user management are forbidden', supplierDecision.status === 403 && managerUpdate.status === 403 && verifierAdminAccess.status === 403);

  await stopServer();
  api = await startServer();
  const afterRestart = await request(api, `/public/products/${publicId}`);
  check('Accepted product and QR remain available after API restart', afterRestart.status === 200 && (afterRestart.body as Record<string, unknown> | null)?.['name'] === 'Circular Glass Bottle');
  check('Public scan history persists across API restart', await QRScanEventModel.countDocuments({ productId, publicId }) === 2);

  const approvedVerifierEmail = `approved-verifier-${unique}@example.test`;
  const verifierRegistration = await request(api, '/auth/register', {
    method: 'POST',
    formData: registrationFormData({
      role: 'THIRD_PARTY_VERIFIER',
      fullName: 'Approved Phase 8 Verifier',
      email: approvedVerifierEmail,
      profile: {
        organizationName: 'Phase 8 Assurance Group',
        organizationType: 'Independent auditor',
        registrationNumber: 'VER-2026-002',
        businessAddress: '5 Review Street',
        country: 'New Zealand',
        state: 'Wellington',
        city: 'Wellington',
        phone: '+64 4 555 0201',
        organizationDescription: 'Independent assurance organization.',
        servicesOffered: 'Product sustainability verification',
        areasOfExpertise: 'Supply chain and environmental claims',
        qualifications: 'Certified auditor',
        yearsExperience: 5,
      },
      documents: [
        { category: 'Professional qualification', fileName: 'single-qualification.pdf' },
      ],
    }),
  });
  const newVerifier = (verifierRegistration.body as Record<string, unknown>)['user'] as
    | { id?: string; role?: string; accountStatus?: string }
    | undefined;
  const newVerifierDocs = await RegistrationDocumentModel.countDocuments({ applicantUserId: newVerifier?.id });
  const pendingVerifierLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: approvedVerifierEmail, password, role: 'THIRD_PARTY_VERIFIER' },
  });
  check(
    'New verifier registration accepts exactly one eligibility document and remains pending',
    verifierRegistration.status === 201 &&
      newVerifier?.role === 'THIRD_PARTY_VERIFIER' &&
      newVerifier.accountStatus === 'PENDING' &&
      newVerifierDocs === 1 &&
      pendingVerifierLogin.status === 403,
  );
  const approvedVerifier = await request(api, `/admin/users/${newVerifier?.id}/approve`, {
    method: 'PATCH',
    token: adminToken,
    body: { internalReviewNote: 'Single qualification document reviewed.' },
  });
  const verifierLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: approvedVerifierEmail, password },
  });
  const verifierLoginBody = verifierLogin.body as {
    token?: string;
    user?: { id?: string; role?: string; accountStatus?: string };
  } | null;
  const verifierDashboard = await request(api, '/verifier/products', {
    token: verifierLoginBody?.token,
  });
  const verifierCannotOpenSupplierWorkspace = await request(api, '/supplier/dashboard', {
    token: verifierLoginBody?.token,
  });
  check(
    'Approved verifier keeps the original role, receives the same-credential login and opens the verifier API workspace',
    approvedVerifier.status === 200 &&
      (approvedVerifier.body as Record<string, unknown>)['emailStatus'] === 'NOT_CONFIGURED' &&
      (await UserModel.findById(newVerifier?.id))?.accountStatus === 'APPROVED' &&
      (await UserModel.findById(newVerifier?.id))?.role === 'THIRD_PARTY_VERIFIER' &&
      (await RegistrationApplicationModel.findOne({ applicantUserId: newVerifier?.id }))?.status === 'APPROVED' &&
      verifierLogin.status === 200 &&
      verifierLoginBody?.user?.role === 'THIRD_PARTY_VERIFIER' &&
      verifierLoginBody.user.accountStatus === 'APPROVED' &&
      Boolean(verifierLoginBody.token) &&
      verifierDashboard.status === 200 &&
      verifierCannotOpenSupplierWorkspace.status === 403,
  );

  const claimProductResponse = await request(api, '/supplier/products', {
    method: 'POST',
    token: supplierToken,
    body: {
      name: 'Assigned Review Reusable Jar',
      description: 'Reusable jar submitted through the direct verifier review workflow.',
      category: 'Reusable packaging',
      materials: ['recycled glass'],
      manufacturingLocation: 'Wellington, New Zealand',
      manufacturingProcess: 'Low-energy molding',
      productionDetails: 'Small batch with supplier evidence.',
    },
  });
  const claimProduct = claimProductResponse.body as { id?: string } | null;
  const claimProductId = claimProduct?.id ?? '';
  if (claimProductId) testProductIds.push(claimProductId);
  const claimProductClaim = await request(api, `/supplier/products/${claimProductId}/claims`, {
    method: 'POST',
    token: supplierToken,
    body: {
      title: 'Recycled glass declaration',
      description: 'The jar uses recycled glass.',
      category: 'Materials',
      supportingExplanation: 'The attached certificate identifies recycled-content sourcing.',
      requiresEvidence: true,
    },
  });
  const assignmentClaimInput = (!Array.isArray(claimProductClaim.body) ? claimProductClaim.body?.['claim'] : undefined) as
    | { id?: string }
    | undefined;
  const assignmentEvidenceName = `phase8-assigned-${unique}.pdf`;
  const assignmentEvidenceForm = new FormData();
  assignmentEvidenceForm.append('category', 'Recycled-content certificate');
  assignmentEvidenceForm.append('claimId', assignmentClaimInput?.id ?? '');
  assignmentEvidenceForm.append(
    'file',
    new Blob(['%PDF-1.4\nAssigned verification claim evidence\n%%EOF'], { type: 'application/pdf' }),
    assignmentEvidenceName,
  );
  const assignmentEvidenceResponse = await request(api, `/supplier/products/${claimProductId}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData: assignmentEvidenceForm,
  });
  const assignmentEvidence = (!Array.isArray(assignmentEvidenceResponse.body)
    ? assignmentEvidenceResponse.body?.['document']
    : undefined) as { id?: string } | undefined;
  const assignmentCarbonInput = {
    ...carbonInput,
    productionBatchId: `assigned-batch-${unique}`,
    electricity: { ...carbonInput.electricity, evidenceDocumentIds: [assignmentEvidence?.id] },
    fuels: carbonInput.fuels.map((fuel) => ({ ...fuel, evidenceDocumentIds: [assignmentEvidence?.id] })),
    materials: carbonInput.materials.map((material) => ({ ...material, evidenceDocumentIds: [assignmentEvidence?.id] })),
    transportation: carbonInput.transportation.map((transport) => ({ ...transport, evidenceDocumentIds: [assignmentEvidence?.id] })),
  };
  const assignmentCarbon = await request(api, `/supplier/products/${claimProductId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: assignmentCarbonInput,
  });
  const claimSubmissionRequests = await Promise.all([
    request(api, `/supplier/products/${claimProductId}/verification-claims`, {
      method: 'POST',
      token: supplierToken,
      body: {},
    }),
    request(api, `/supplier/products/${claimProductId}/verification-claims`, {
      method: 'POST',
      token: supplierToken,
      body: {},
    }),
  ]);
  const submittedClaim = claimSubmissionRequests.find((result) => result.status === 201) ?? claimSubmissionRequests[0];
  const duplicateClaimSubmission = claimSubmissionRequests.find((result) => result.status === 409);
  const submittedClaimBody = (!Array.isArray(submittedClaim.body) ? submittedClaim.body?.['claim'] : undefined) as
    | { id?: string; status?: string; productId?: string }
    | undefined;
  const verificationClaimId = submittedClaimBody?.id ?? '';
  const savedClaim = verificationClaimId ? await VerificationClaimModel.findById(verificationClaimId).lean() : null;
  const linkedProduct = claimProductId ? await ProductModel.findById(claimProductId).lean() : null;
  const legacySupplierSubmit = await request(api, `/supplier/products/${claimProductId}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  check(
    'Supplier submission persists claim, assessment evidence, and exact product reference',
    claimProductResponse.status === 201 &&
      claimProductClaim.status === 201 &&
      assignmentEvidenceResponse.status === 201 &&
      assignmentCarbon.status === 200 &&
      submittedClaim.status === 201 &&
      submittedClaimBody?.status === 'PENDING_ASSIGNMENT' &&
      savedClaim?.productId.toString() === claimProductId &&
      savedClaim?.supplierId.toString() === pendingUser?.id &&
      linkedProduct?.verificationClaimId?.toString() === verificationClaimId &&
      linkedProduct?.status === 'PENDING' &&
      legacySupplierSubmit.status === 409,
  );
  check(
    'Concurrent active submissions create one claim and reject the competing request',
    duplicateClaimSubmission?.status === 409 &&
      claimSubmissionRequests.filter((result) => result.status === 201).length === 1 &&
      await VerificationClaimModel.countDocuments({ productId: claimProductId, supplierId: pendingUser?.id }) === 1,
  );
  const legacyQueue = await request(api, '/verifier/products?status=PENDING', { token: verifierLoginBody?.token });
  const legacyProductDetails = await request(api, `/verifier/products/${claimProductId}`, { token: verifierLoginBody?.token });
  const legacyCarbonDetails = await request(api, `/verifier/products/${claimProductId}/carbon`, { token: verifierLoginBody?.token });
  check(
    'Claim-linked products are hidden from legacy verifier queues and direct product/carbon review APIs',
    legacyQueue.status === 200 &&
      !(legacyQueue.body as Array<Record<string, unknown>>).some((row) => row['id'] === claimProductId) &&
      legacyProductDetails.status === 404 &&
      legacyCarbonDetails.status === 404,
  );
  const removedAdminAssignment = await request(api, `/admin/verification-claims/${verificationClaimId}/assignment`, {
    method: 'PATCH',
    token: adminToken,
    body: { verifierId: newVerifier?.id },
  });
  const supplierCannotAssign = await request(api, `/admin/verification-claims/${verificationClaimId}/assignment`, {
    method: 'PATCH',
    token: supplierToken,
    body: { verifierId: newVerifier?.id },
  });
  const newVerifierClaim = await request(api, `/verifier/claims/${verificationClaimId}`, { token: verifierLoginBody?.token });
  const pendingQueue = await request(api, '/verifier/claims?status=PENDING_ASSIGNMENT', { token: verifierLoginBody?.token });
  const pendingQueueRows = pendingQueue.body as Array<Record<string, unknown>>;
  check(
    'Submission notifies approved verifiers and enters their shared pending queue without Admin assignment',
    removedAdminAssignment.status === 404 &&
      supplierCannotAssign.status === 403 &&
      newVerifierClaim.status === 200 &&
      pendingQueue.status === 200 &&
      pendingQueueRows.some((row) => row['id'] === verificationClaimId),
  );
  const pendingDetailsBody = newVerifierClaim.body as { product?: { id?: string }; evidence?: Array<{ id: string }> } | null;
  check(
    'Eligible verifier sees product, submitted assessment, and evidence metadata',
    pendingDetailsBody?.product?.id === claimProductId &&
      Boolean((pendingDetailsBody?.evidence ?? []).some((file) => file.id === assignmentEvidence?.id)),
  );
  const legacyEvidenceDownload = await request(api, `/verifier/documents/${assignmentEvidence?.id}`, { token: verifierLoginBody?.token });
  const assignedEvidenceDownload = await request(api, `/verifier/claims/${verificationClaimId}/documents/${assignmentEvidence?.id}`, { token: verifierLoginBody?.token });
  check(
    'Claim evidence is downloadable only through the authorized claim endpoint',
    legacyEvidenceDownload.status === 404 &&
      assignedEvidenceDownload.status === 200 &&
      assignedEvidenceDownload.text?.includes('Assigned verification claim evidence') === true,
  );
  const startedAssignedClaim = await request(api, `/verifier/claims/${verificationClaimId}/start`, {
    method: 'POST',
    token: verifierLoginBody?.token,
    body: {},
  });
  const missingRejectionReason = await request(api, `/verifier/claims/${verificationClaimId}/decision`, {
    method: 'POST',
    token: verifierLoginBody?.token,
    body: { decision: 'REJECTED', comments: 'A required traceability detail needs clarification.' },
  });
  const rejectedAssignedClaim = await request(api, `/verifier/claims/${verificationClaimId}/decision`, {
    method: 'POST',
    token: verifierLoginBody?.token,
    body: {
      decision: 'REJECTED',
      comments: 'A required traceability detail needs clarification.',
      rejectionReason: 'The supplier declaration does not identify the material source.',
    },
  });
  const rejectedClaimProduct = await ProductModel.findById(claimProductId).lean();
  const competingVerifierClaim = await request(api, `/verifier/claims/${verificationClaimId}`, { token: verifierToken });
  check(
    'First verifier to start review owns it; rejection requires a reason and persists its status',
    startedAssignedClaim.status === 200 &&
      competingVerifierClaim.status === 404 &&
      missingRejectionReason.status === 400 &&
      rejectedAssignedClaim.status === 200 &&
      ((rejectedAssignedClaim.body as { claim?: { status?: string; review?: { rejectionReason?: string } } } | null)?.claim?.status === 'REJECTED') &&
      ((rejectedAssignedClaim.body as { claim?: { review?: { rejectionReason?: string } } } | null)?.claim?.review?.rejectionReason === 'The supplier declaration does not identify the material source.') &&
      rejectedClaimProduct?.status === 'REJECTED',
  );
  const resubmittedClaim = await request(api, `/supplier/verification-claims/${verificationClaimId}/resubmit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  const resubmittedClaimRecord = await VerificationClaimModel.findById(verificationClaimId).lean();
  const resubmittedClaimProduct = await ProductModel.findById(claimProductId).lean();
  check(
    'Supplier resubmits the rejected claim into a new verifier-review cycle',
    resubmittedClaim.status === 200 &&
      ((resubmittedClaim.body as { claim?: { status?: string; cycle?: number; assignedVerifier?: unknown } } | null)?.claim?.status === 'PENDING_ASSIGNMENT') &&
      ((resubmittedClaim.body as { claim?: { cycle?: number } } | null)?.claim?.cycle === 2) &&
      resubmittedClaimRecord?.cycle === 2 &&
      resubmittedClaimRecord.status === 'PENDING_ASSIGNMENT' &&
      resubmittedClaimRecord.assignedVerifierId === undefined &&
      resubmittedClaimProduct?.status === 'PENDING' &&
      resubmittedClaimProduct.verificationClaimId?.toString() === verificationClaimId,
  );
  const restartedAssignedReview = await request(api, `/verifier/claims/${verificationClaimId}/start`, {
    method: 'POST',
    token: verifierLoginBody?.token,
    body: {},
  });
  const decidedAssignedClaim = await request(api, `/verifier/claims/${verificationClaimId}/decision`, {
    method: 'POST',
    token: verifierLoginBody?.token,
    body: { decision: 'VERIFIED', comments: 'The updated supplier details and evidence were reviewed.' },
  });
  const finishedClaim = await VerificationClaimModel.findById(verificationClaimId).lean();
  const finishedProduct = await ProductModel.findById(claimProductId).lean();
  const supplierNotifications = await NotificationModel.countDocuments({
    recipientUserId: pendingUser?.id,
    verificationClaimId,
  });
  const verifierNotifications = await NotificationModel.countDocuments({
    recipientUserId: newVerifier?.id,
    verificationClaimId,
  });
  check(
    'Verifier records verification, updates product, and creates persistent notifications',
    restartedAssignedReview.status === 200 &&
      decidedAssignedClaim.status === 200 &&
      finishedClaim?.status === 'VERIFIED' &&
      finishedProduct?.status === 'ACCEPTED' &&
      finishedProduct.verificationClaimId?.toString() === verificationClaimId &&
      supplierNotifications >= 4 &&
      verifierNotifications >= 2,
  );
  const supplierNotificationList = await request(api, '/notifications', { token: supplierToken });
  const verifierNotificationList = await request(api, '/notifications', { token: verifierLoginBody?.token });
  const supplierNotificationBody = supplierNotificationList.body as {
    unreadCount?: number;
    notifications?: Array<{ id: string; verificationClaimId?: string }>;
  } | null;
  const verifierNotificationBody = verifierNotificationList.body as {
    unreadCount?: number;
    notifications?: Array<{ id: string; verificationClaimId?: string }>;
  } | null;
  const supplierClaimNotice = supplierNotificationBody?.notifications?.find((item) => item.verificationClaimId === verificationClaimId);
  const crossRecipientRead = await request(api, `/notifications/${supplierClaimNotice?.id}/read`, {
    method: 'PATCH',
    token: verifierLoginBody?.token,
    body: {},
  });
  const supplierReadNotice = await request(api, `/notifications/${supplierClaimNotice?.id}/read`, {
    method: 'PATCH',
    token: supplierToken,
    body: {},
  });
  check(
    'Notifications persist by recipient, expose unread counts, and cannot be read across accounts',
    supplierNotificationList.status === 200 &&
      verifierNotificationList.status === 200 &&
      (supplierNotificationBody?.unreadCount ?? 0) > 0 &&
      verifierNotificationBody?.notifications?.some((item) => item.verificationClaimId === verificationClaimId) === true &&
      crossRecipientRead.status === 404 &&
      supplierReadNotice.status === 200,
  );

  const rejectedEmail = `rejected-${unique}@example.test`;
  const rejectRegistration = await request(api, '/auth/register', {
    method: 'POST',
    formData: registrationFormData({
      role: 'THIRD_PARTY_VERIFIER',
      fullName: 'Rejected Verifier',
      email: rejectedEmail,
      profile: {
        organizationName: 'Rejected Assurance Group',
        organizationType: 'Independent auditor',
        registrationNumber: 'VER-2026-001',
        businessAddress: '4 Review Street',
        country: 'New Zealand',
        state: 'Wellington',
        city: 'Wellington',
        phone: '+64 4 555 0200',
        organizationDescription: 'Independent assurance organization.',
        servicesOffered: 'Product sustainability verification',
        areasOfExpertise: 'Supply chain and environmental claims',
        qualifications: 'Certified auditor',
        yearsExperience: 5,
      },
      documents: [
        { category: 'Organization registration certificate', fileName: 'verifier-registration.pdf' },
        { category: 'Professional qualification', fileName: 'qualification.pdf' },
      ],
    }),
  });
  const rejectedAccount = (!Array.isArray(rejectRegistration.body) ? rejectRegistration.body?.['user'] : undefined) as { id?: string } | undefined;
  const rejectMissingReason = await request(api, `/admin/users/${rejectedAccount?.id}/reject`, {
    method: 'PATCH',
    token: adminToken,
    body: {},
  });
  const reject = await request(api, `/admin/users/${rejectedAccount?.id}/reject`, {
    method: 'PATCH',
    token: adminToken,
    body: { rejectionReason: 'Accreditation evidence could not be validated.' },
  });
  const rejectedLogin = await request(api, '/auth/login', { method: 'POST', body: { email: rejectedEmail, password, role: 'THIRD_PARTY_VERIFIER' } });
  const rejectedVerifierToken = jwt.sign({ role: 'THIRD_PARTY_VERIFIER' }, config.jwtSecret, {
    subject: rejectedAccount?.id,
    expiresIn: '8h',
  });
  const rejectedVerifierApi = await request(api, '/verifier/products', { token: rejectedVerifierToken });
  check(
    'Rejection requires a reason and rejected verifier cannot log in or bypass approval through a protected API',
    rejectMissingReason.status === 400 && reject.status === 200 &&
      rejectedLogin.status === 403 && rejectedVerifierApi.status === 401,
  );
  check(
    'Verifier application rejection reason and reviewer timestamp are retained',
    (await RegistrationApplicationModel.findOne({ applicantUserId: rejectedAccount?.id }))?.rejectionReason === 'Accreditation evidence could not be validated.' &&
      Boolean((await RegistrationApplicationModel.findOne({ applicantUserId: rejectedAccount?.id }))?.reviewedAt),
  );
  const managerSelfRegistration = await request(api, '/auth/register', {
    method: 'POST',
    body: { email: `self-manager-${unique}@example.test`, password, role: 'SUSTAINABILITY_MANAGER' },
  });
  const managerSelfUser = (managerSelfRegistration.body as Record<string, unknown>)['user'] as { accountStatus?: string };
  const selfManagerLogin = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: `self-manager-${unique}@example.test`, password },
  });
  const managerLoginBody = selfManagerLogin.body as {
    token?: string;
    user?: { role?: string; accountStatus?: string };
  } | null;
  const managerDashboard = await request(api, '/manager/dashboard', {
    token: tokenFrom(selfManagerLogin),
  });
  const managerCannotOpenSupplierWorkspace = await request(api, '/supplier/dashboard', {
    token: tokenFrom(selfManagerLogin),
  });
  check(
    'Sustainable Manager can self-register, log in immediately and open the manager workspace',
    managerSelfRegistration.status === 201 &&
      managerSelfUser?.accountStatus === 'APPROVED' &&
      selfManagerLogin.status === 200 &&
      managerLoginBody?.user?.role === 'SUSTAINABILITY_MANAGER' &&
      managerLoginBody.user.accountStatus === 'APPROVED' &&
      managerDashboard.status === 200 &&
      managerCannotOpenSupplierWorkspace.status === 403,
  );
  check('Admin activity records supplier registration and revision workflow remains stored', await AdminActivityModel.exists({ targetEmail: supplierEmail, type: 'SUPPLIER_REGISTERED' }) !== null && historyRecords.length === 2);

  const carbonRevision = await request(api, `/verifier/products/${productId}/carbon/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { status: 'REVISION_REQUIRED', remarks: 'Update the supplier activity evidence for the carbon assessment.' },
  });
  const carbonRevisionProduct = await request(api, `/supplier/products/${productId}`, { token: supplierToken });
  check(
    'Verifier can request a separate carbon revision while the product remains accepted',
    carbonRevision.status === 200 &&
      ((carbonRevision.body as { assessment?: { review?: { status?: string } } } | null)?.assessment?.review?.status === 'REVISION_REQUIRED') &&
      ((carbonRevisionProduct.body as Record<string, unknown> | null)?.['status'] === 'ACCEPTED'),
  );
  const carbonResubmission = await request(api, `/supplier/products/${productId}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: carbonInput,
  });
  check(
    'Supplier can revise and resubmit carbon information after a carbon-only revision request',
    carbonResubmission.status === 200 &&
      ((carbonResubmission.body as { assessment?: { review?: { status?: string }; id?: string } } | null)?.assessment?.review?.status === 'PENDING_REVIEW') &&
      ((carbonResubmission.body as { assessment?: { id?: string } } | null)?.assessment?.id === revisedCarbonAssessment?.id),
  );

  console.info(`End-to-end integration checks passed: ${passed}.`);
}

async function cleanup(): Promise<void> {
  await stopServer();
  if (mongoose.connection.readyState === 1) {
    const documents = await UploadedDocumentModel.find({ productId: { $in: testProductIds } })
      .select('storageKey')
      .lean();
    for (const document of documents) {
      await unlink(path.join(privateUploadDirectory, document.storageKey)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    const registrationDocuments = await RegistrationDocumentModel.find()
      .select('storageKey')
      .lean();
    for (const document of registrationDocuments) {
      await unlink(path.join(privateUploadDirectory, document.storageKey)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}

void run()
  .catch((error: unknown) => {
    console.error('End-to-end integration tests failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
