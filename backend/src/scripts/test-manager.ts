import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import { connectToDatabase } from '../database/connect';
import {
  ProductModel,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  VerificationRecordModel,
} from '../models';

const unique = randomUUID();
const password = 'ManagerTestPassword!123';
const storageKeys: string[] = [];
let server: ReturnType<typeof app.listen> | undefined;
let passed = 0;

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passed++;
  console.info(`PASS ${name}`);
}

async function request(
  apiUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> | Array<Record<string, unknown>> | null; text?: string }> {
  const response = await fetch(`${apiUrl}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (response.status === 204) return { status: 204, body: null };
  if (route.includes('/documents/') && response.ok) {
    return { status: response.status, body: null, text: await response.text() };
  }
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown> | Array<Record<string, unknown>>,
  };
}

function token(userId: string, role: string): string {
  return jwt.sign({ role }, config.jwtSecret, { subject: userId, expiresIn: '10m' });
}

async function makeUser(name: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'ORGANIZATION_ADMIN' | 'SUSTAINABILITY_MANAGER') {
  return UserModel.create({
    fullName: name,
    email: `${role.toLowerCase()}-${unique}-${name.toLowerCase().replaceAll(' ', '-')}@example.test`,
    passwordHash: await bcrypt.hash(password, 4),
    role,
    accountStatus: 'APPROVED',
    companyName: role === 'SUPPLIER' ? 'Manager Test Company' : undefined,
  });
}

async function makeProduct(
  supplierId: string,
  name: string,
  status: 'DRAFT' | 'PENDING' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED',
) {
  return ProductModel.create({
    supplierId,
    name,
    description: `${name} complete product description.`,
    category: 'Reusable materials',
    brandName: 'Trace Brand',
    specifications: 'Test specifications',
    manufacturingLocation: 'Wellington',
    materials: ['recycled glass'],
    manufacturingProcess: 'Low-energy molding',
    productionDetails: 'Small-batch production',
    claimIds: [],
    documentIds: [],
    status,
    submittedAt: status === 'DRAFT' ? undefined : new Date(),
  });
}

async function run(): Promise<void> {
  const databaseName = new URL(config.mongodbUri).pathname.replace(/^\//, '');
  if (!databaseName.includes('phase6-test')) {
    throw new Error('Use an isolated MONGODB_URI whose database name contains "phase6-test".');
  }

  await connectToDatabase();
  const supplier = await makeUser('Manager Supplier', 'SUPPLIER');
  const manager = await makeUser('Phase 6 Manager', 'SUSTAINABILITY_MANAGER');
  const verifier = await makeUser('Phase 6 Verifier', 'THIRD_PARTY_VERIFIER');
  const admin = await makeUser('Phase 6 Admin', 'ORGANIZATION_ADMIN');
  await SupplierCompanyProfileModel.create({
    userId: supplier._id,
    companyName: 'Manager Test Company',
    description: 'Supplier profile for manager workspace integration checks.',
    businessCategory: 'Materials',
    address: '7 Test Road',
    contactPerson: 'Manager Supplier',
    contactEmail: supplier.email,
    contactPhone: '555-0100',
  });
  const managerToken = token(manager.id, 'SUSTAINABILITY_MANAGER');
  const supplierToken = token(supplier.id, 'SUPPLIER');
  const verifierToken = token(verifier.id, 'THIRD_PARTY_VERIFIER');
  const adminToken = token(admin.id, 'ORGANIZATION_ADMIN');
  const productsByStatus = new Map<string, string>();
  for (const status of ['DRAFT', 'PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'] as const) {
    const product = await makeProduct(supplier.id, `Manager ${status} product`, status);
    productsByStatus.set(status, product.id);
  }

  const acceptedId = productsByStatus.get('ACCEPTED')!;
  const acceptedProduct = await ProductModel.findById(acceptedId);
  if (!acceptedProduct) throw new Error('Accepted product fixture was not saved.');
  const claim = await SustainabilityClaimModel.create({
    supplierId: supplier.id,
    productId: acceptedProduct._id,
    title: 'Recycled content verified',
    description: 'Contains recycled glass.',
    category: 'Materials',
    supportingExplanation: 'Supplier provided a material declaration.',
    requiresEvidence: true,
    evidenceDocumentIds: [],
    status: 'ACCEPTED',
    decisionHistory: [{ verifierId: verifier._id, decision: 'ACCEPTED', remarks: 'Evidence checked.', decidedAt: new Date() }],
  });
  acceptedProduct.claimIds = [claim._id];
  const documentStorageKey = `phase6-${unique}.pdf`;
  storageKeys.push(documentStorageKey);
  await mkdir(privateUploadDirectory, { recursive: true });
  await writeFile(path.join(privateUploadDirectory, documentStorageKey), '%PDF-1.4\nPhase 6 private evidence\n%%EOF', { flag: 'wx' });
  const evidence = await UploadedDocumentModel.create({
    supplierId: supplier._id,
    productId: acceptedProduct._id,
    claimId: claim._id,
    fileName: 'recycled-materials.pdf',
    contentType: 'application/pdf',
    storageKey: documentStorageKey,
    size: 39,
    category: 'Material certificate',
    kind: 'EVIDENCE',
  });
  acceptedProduct.documentIds = [evidence._id];
  await acceptedProduct.save();
  claim.evidenceDocumentIds = [evidence._id];
  await claim.save();
  const verification = await VerificationRecordModel.create({
    productId: acceptedProduct._id,
    productName: acceptedProduct.name,
    supplierId: supplier._id,
    supplierName: 'Manager Test Company',
    verifierId: verifier._id,
    decision: 'ACCEPTED',
    claimDecisions: [{
      claimId: claim._id,
      claimTitle: claim.title,
      decision: 'ACCEPTED',
      remarks: 'Evidence checked.',
      decidedAt: new Date(),
    }],
    remarks: 'Product accepted after independent review.',
    decidedAt: new Date(),
  });
  acceptedProduct.verificationHistory = [verification._id];
  await acceptedProduct.save();

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine API test port.');
  const api = `http://127.0.0.1:${address.port}/api`;

  const login = await request(api, '/auth/login', {
    method: 'POST',
    body: { email: manager.email, password, role: 'SUSTAINABILITY_MANAGER' },
  });
  const loginToken = login.body && !Array.isArray(login.body) ? login.body['token'] : undefined;
  check('Sustainability Manager can log in to the correct role', login.status === 200 && typeof loginToken === 'string');
  const activeToken = typeof loginToken === 'string' ? loginToken : managerToken;

  const anonymous = await request(api, '/manager/dashboard');
  check('Unauthenticated users cannot access manager endpoints', anonymous.status === 401);
  for (const roleToken of [supplierToken, verifierToken, adminToken]) {
    const denied = await request(api, '/manager/dashboard', { token: roleToken });
    check('Supplier, verifier and admin are denied manager-only endpoints', denied.status === 403);
  }

  const dashboard = await request(api, '/manager/dashboard', { token: activeToken });
  const dashboardBody = dashboard.body as Record<string, unknown> | null;
  const counts = dashboardBody?.['counts'] as Record<string, number> | undefined;
  check('Manager dashboard returns database-backed status counts', dashboard.status === 200 && counts?.['totalProducts'] === 5 && counts['accepted'] === 1 && counts['pending'] === 1);
  const recent = dashboardBody?.['recentlyUpdated'] as Array<Record<string, unknown>> | undefined;
  check('Manager dashboard excludes drafts from recent products', Boolean(recent && recent.every((product) => product['status'] !== 'DRAFT')));

  const catalogue = await request(api, '/manager/products', { token: activeToken });
  const productRows = catalogue.body as Array<Record<string, unknown>>;
  check('Manager catalogue loads published product records', catalogue.status === 200 && productRows.length === 5);
  for (const [status, productId] of productsByStatus) {
    if (status === 'DRAFT') continue;
    const filtered = await request(api, `/manager/products?status=${status}`, { token: activeToken });
    const rows = filtered.body as Array<Record<string, unknown>>;
    check(`Manager catalogue filters ${status} products`, filtered.status === 200 && rows.length === 1 && rows[0]?.['id'] === productId);
  }
  const invalidFilter = await request(api, '/manager/products?status=DRAFT', { token: activeToken });
  check('Manager cannot request draft products through status filters', invalidFilter.status === 400);

  const pendingId = productsByStatus.get('PENDING')!;
  const pendingDetails = await request(api, `/manager/products/${pendingId}`, { token: activeToken });
  check('Manager can view pending product details without starting verifier review', pendingDetails.status === 200 && (await ProductModel.findById(pendingId).select('status').lean())?.status === 'PENDING');
  const draftDetails = await request(api, `/manager/products/${productsByStatus.get('DRAFT')}`, { token: activeToken });
  check('Manager cannot view draft product details', draftDetails.status === 404);

  const details = await request(api, `/manager/products/${acceptedId}`, { token: activeToken });
  const detailsBody = details.body as Record<string, unknown> | null;
  const claimRows = detailsBody?.['claims'] as Array<Record<string, unknown>> | undefined;
  const history = detailsBody?.['verificationHistory'] as Array<Record<string, unknown>> | undefined;
  check('Manager product details include supplier, sustainability claims and verification history', details.status === 200 && Boolean(detailsBody?.['supplier']) && claimRows?.length === 1 && history?.length === 1);
  const latestRecord = history?.[0];
  check('Manager can see the overall verifier identity, remarks and decision timestamp', latestRecord?.['verifier'] === verifier.fullName && latestRecord['remarks'] === 'Product accepted after independent review.' && typeof latestRecord['decidedAt'] === 'string');
  const documentRows = detailsBody?.['documents'] as Array<Record<string, unknown>> | undefined;
  check('Manager document metadata does not expose private storage paths', documentRows?.[0]?.['id'] === evidence.id && !('storageKey' in (documentRows?.[0] ?? {})));
  const claimDecisionHistory = claimRows?.[0]?.['decisionHistory'] as Array<Record<string, unknown>> | undefined;
  check('Manager can see claim decision status, verifier identity and remarks', claimDecisionHistory?.[0]?.['verifier'] === verifier.fullName && claimDecisionHistory[0]?.['remarks'] === 'Evidence checked.');

  const docResponse = await request(api, `/manager/documents/${evidence.id}`, { token: activeToken });
  check('Manager can view evidence through the protected document endpoint', docResponse.status === 200 && docResponse.text?.includes('Phase 6 private evidence') === true);
  const deniedDoc = await request(api, `/manager/documents/${evidence.id}`, { token: supplierToken });
  check('Non-manager cannot access manager document endpoint', deniedDoc.status === 403);

  const managerCreate = await request(api, '/manager/products', { method: 'POST', token: activeToken, body: {} });
  const managerUpdate = await request(api, `/manager/products/${acceptedId}`, { method: 'PATCH', token: activeToken, body: { status: 'REJECTED' } });
  const managerDelete = await request(api, `/manager/products/${acceptedId}`, { method: 'DELETE', token: activeToken });
  check('Manager has no product create, update or delete API', managerCreate.status === 404 && managerUpdate.status === 404 && managerDelete.status === 404);
  const supplierWrite = await request(api, `/supplier/products/${pendingId}`, { method: 'PUT', token: activeToken, body: { name: 'Changed by manager' } });
  const verifierDecision = await request(api, `/verifier/products/${pendingId}/decision`, { method: 'POST', token: activeToken, body: { decision: 'REJECTED', remarks: 'Not allowed.' } });
  const adminWrite = await request(api, '/admin/users', { method: 'POST', token: activeToken, body: {} });
  check('Manager is denied supplier, verifier-decision and admin write APIs', supplierWrite.status === 403 && verifierDecision.status === 403 && adminWrite.status === 403);
  check('Read-only access does not mutate product status', (await ProductModel.findById(acceptedId).select('status').lean())?.status === 'ACCEPTED');

  console.info(`Manager integration checks passed: ${passed}.`);
}

async function cleanup(): Promise<void> {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => error ? reject(error) : resolve());
    });
  }
  if (mongoose.connection.readyState === 1) {
    for (const storageKey of storageKeys) {
      await unlink(path.join(privateUploadDirectory, storageKey)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}

void run()
  .catch((error: unknown) => {
    console.error('Manager integration tests failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
