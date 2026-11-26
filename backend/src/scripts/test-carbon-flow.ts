import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import {
  CarbonAssessmentModel,
  ProductModel,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
} from '../models';

type JsonRecord = Record<string, unknown>;

const testKey = randomUUID();
const databaseUrl = new URL(config.mongodbUri);
databaseUrl.pathname = `/carbon-flow-test-${testKey}`;
const databaseName = databaseUrl.pathname.slice(1);
let server: ReturnType<typeof app.listen> | undefined;

async function request(
  api: string,
  route: string,
  token: string,
  options: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<{ status: number; body: JsonRecord | null }> {
  const response = await fetch(`${api}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.form ? { body: options.form } : {}),
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const body = response.headers.get('content-type')?.includes('application/json')
    ? await response.json() as JsonRecord
    : null;
  return { status: response.status, body };
}

async function uploadEvidence(api: string, token: string, productId: string, category: string, claimId?: string): Promise<string> {
  const form = new FormData();
  form.append('category', category);
  form.append('kind', 'EVIDENCE');
  if (claimId) form.append('claimId', claimId);
  form.append('file', new Blob(['%PDF-1.4\nCarbon data flow test\n%%EOF'], { type: 'application/pdf' }), `${category}.pdf`);
  const response = await request(api, `/supplier/products/${productId}/documents`, token, { method: 'POST', form });
  assert.equal(response.status, 201, `Upload ${category} evidence`);
  const document = response.body?.['document'];
  assert.ok(document && typeof document === 'object');
  return String((document as JsonRecord)['id']);
}

async function run(): Promise<void> {
  assert.ok(databaseName.startsWith('carbon-flow-test-'));
  await mongoose.connect(databaseUrl.toString(), { serverSelectionTimeoutMS: 5000 });
  const supplier = await UserModel.create({
    fullName: 'Carbon Flow Test Supplier',
    email: `carbon-flow-${testKey}@example.test`,
    passwordHash: 'test-only',
    role: 'SUPPLIER',
    accountStatus: 'APPROVED',
  });
  await SupplierCompanyProfileModel.create({
    userId: supplier._id,
    companyName: 'Carbon Flow Test Supplier',
    description: 'Isolated data-only carbon assessment test.',
    businessCategory: 'Test',
    address: 'Test address',
    contactPerson: 'Test supplier',
    contactEmail: supplier.email,
    contactPhone: '+10000000000',
  });
  const product = await ProductModel.create({
    supplierId: supplier._id,
    name: 'Carbon information test product',
    description: 'Product used only in the isolated integration test.',
    category: 'Test category',
    materials: ['recycled glass'],
    status: 'DRAFT',
    claimIds: [],
    documentIds: [],
  });
  const verifier = await UserModel.create({
    fullName: 'Carbon Flow Test Verifier',
    email: `carbon-verifier-${testKey}@example.test`,
    passwordHash: 'test-only',
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'APPROVED',
  });
  const supplierToken = jwt.sign({ role: 'SUPPLIER' }, config.jwtSecret, { subject: supplier._id.toString(), expiresIn: '10m' });
  const verifierToken = jwt.sign({ role: 'THIRD_PARTY_VERIFIER' }, config.jwtSecret, { subject: verifier._id.toString(), expiresIn: '10m' });

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const api = `http://127.0.0.1:${address.port}/api`;
  const productId = product._id.toString();

  try {
    const emptyProduct = await ProductModel.create({
      supplierId: supplier._id,
      name: 'Empty assessment attachment test product',
      description: 'No assessment business fields are required for attachment.',
      category: 'Test category',
      materials: [],
      status: 'DRAFT',
      claimIds: [],
      documentIds: [],
    });
    const emptyAttach = await request(api, `/supplier/products/${emptyProduct.id}/carbon`, supplierToken, {
      method: 'PUT',
      body: {},
    });
    const emptyDetails = await request(api, `/supplier/products/${emptyProduct.id}`, supplierToken);
    const emptyAssessment = emptyAttach.body?.['assessment'] as JsonRecord | undefined;
    const persistedEmptyAssessment = await CarbonAssessmentModel.findOne({
      productId: emptyProduct._id,
      supplierId: supplier._id,
    }).lean();
    assert.equal(emptyAttach.status, 200, JSON.stringify(emptyAttach.body));
    assert.ok(emptyAssessment?.['id']);
    assert.equal(emptyDetails.body?.['carbonAssessmentId'], emptyAssessment?.['id']);
    assert.equal(persistedEmptyAssessment?.productionBatchId, undefined);
    assert.equal(persistedEmptyAssessment?.reportingPeriodStart, undefined);
    console.info('PASS Empty supplier Carbon Assessment attaches, persists without invented measurements, and survives Product Details reload.');

    const productionOnlyProduct = await ProductModel.create({
      supplierId: supplier._id,
      name: 'Production-only attachment test product',
      description: 'Only production fields supplied.',
      category: 'Test category',
      materials: [],
      status: 'DRAFT',
      claimIds: [],
      documentIds: [],
    });
    const productionOnly = await request(api, `/supplier/products/${productionOnlyProduct.id}/carbon`, supplierToken, {
      method: 'PUT',
      body: {
        productionBatchId: `production-only-${testKey}`,
        manufacturingLocation: 'Wellington',
        productionQuantity: 12,
        productionUnit: 'unit',
      },
    });
    const productionOnlyAssessment = productionOnly.body?.['assessment'] as JsonRecord | undefined;
    const productionOnlyStored = await CarbonAssessmentModel.findOne({
      productId: productionOnlyProduct._id,
      supplierId: supplier._id,
    }).lean();
    assert.equal(productionOnly.status, 200, JSON.stringify(productionOnly.body));
    assert.equal(productionOnlyAssessment?.['productionBatchId'], `production-only-${testKey}`);
    assert.equal(productionOnlyStored?.electricity?.quantityKwh, undefined);
    assert.deepEqual(productionOnlyStored?.fuels, []);
    console.info('PASS Production-only details attach while omitted activity sections remain empty.');

    const partialProduct = await ProductModel.create({
      supplierId: supplier._id,
      name: 'Partial assessment attachment test product',
      description: 'Only selected activity fields supplied.',
      category: 'Test category',
      materials: [],
      status: 'DRAFT',
      claimIds: [],
      documentIds: [],
    });
    const partial = await request(api, `/supplier/products/${partialProduct.id}/carbon`, supplierToken, {
      method: 'PUT',
      body: {
        electricity: { quantityKwh: 14 },
        fuels: [{ key: 'Natural gas' }],
        materials: [{ key: 'Glass', recycledPercentage: 40 }],
        transportation: [{ origin: 'Wellington' }],
        waste: { recycledQuantity: 2 },
        water: { wastewaterQuantity: 3 },
      },
    });
    const partialAssessment = partial.body?.['assessment'] as JsonRecord | undefined;
    const partialStored = await CarbonAssessmentModel.findOne({
      productId: partialProduct._id,
      supplierId: supplier._id,
    }).lean();
    assert.equal(partial.status, 200, JSON.stringify(partial.body));
    assert.ok(partialAssessment?.['id']);
    assert.equal(partialStored?.electricity?.quantityKwh, 14);
    assert.equal(partialStored?.fuels[0]?.key, 'Natural gas');
    assert.equal(partialStored?.materials[0]?.recycledPercentage, 40);
    assert.equal(partialStored?.transportation[0]?.origin, 'Wellington');
    assert.equal(partialStored?.waste?.recycledQuantity, 2);
    assert.equal(partialStored?.water?.wastewaterQuantity, 3);
    console.info('PASS Partially completed sections attach without requiring related fields or evidence.');

    const claimResponse = await request(api, `/supplier/products/${productId}/claims`, supplierToken, {
      method: 'POST',
      body: {
        title: 'Test product claim',
        description: 'Test claim for submission workflow.',
        category: 'Materials',
        supportingExplanation: 'Isolated test data.',
        requiresEvidence: true,
      },
    });
    assert.equal(claimResponse.status, 201);
    const claim = claimResponse.body?.['claim'];
    assert.ok(claim && typeof claim === 'object');
    const claimId = String((claim as JsonRecord)['id']);
    const evidenceId = await uploadEvidence(api, supplierToken, productId, 'Carbon and claim evidence', claimId);

    const input = {
      productionBatchId: `batch-${testKey}`,
      reportingPeriodStart: '2025-01-01',
      reportingPeriodEnd: '2025-12-31',
      productionQuantity: 500,
      productionUnit: 'piece',
      batchSize: 250,
      manufacturingLocation: 'Pune, India',
      electricity: { quantityKwh: 1800, source: 'MIXED', renewablePercentage: 25, evidenceDocumentIds: [evidenceId] },
      fuels: [
        { key: 'LPG', quantity: 35, unit: 'kg', evidenceDocumentIds: [evidenceId] },
        { key: 'DIESEL', quantity: 12, unit: 'L', evidenceDocumentIds: [evidenceId] },
      ],
      materials: [
        { key: 'GLASS', category: 'Recycled glass', quantity: 100, unit: 'kg', recycledPercentage: 70, supplier: 'Glass supplier', evidenceDocumentIds: [evidenceId] },
        { key: 'STEEL', category: 'Steel', quantity: 20, unit: 'kg', recycledPercentage: 10, supplier: 'Steel supplier', evidenceDocumentIds: [evidenceId] },
      ],
      transportation: [
        { mode: 'ROAD', origin: 'Pune', destination: 'Mumbai', distanceKm: 150, cargoTonnes: 2, trips: 2, evidenceDocumentIds: [evidenceId] },
        { mode: 'SEA', origin: 'Mumbai', destination: 'Singapore', distanceKm: 3900, cargoTonnes: 1, trips: 1, evidenceDocumentIds: [evidenceId] },
      ],
      waste: {
        generatedQuantity: 15, unit: 'kg', recycledQuantity: 5, landfilledQuantity: 4,
        incineratedQuantity: 2, otherDisposalQuantity: 4, otherDisposalMethod: 'Composting',
        evidenceDocumentIds: [evidenceId],
      },
      water: {
        quantity: 1200, unit: 'L', source: 'Municipal', wastewaterTreatment: 'On-site treatment',
        wastewaterQuantity: 0.8, evidenceDocumentIds: [evidenceId],
      },
    };

    const save = await request(api, `/supplier/products/${productId}/carbon`, supplierToken, { method: 'PUT', body: input });
    assert.equal(save.status, 200);
    const savedAssessment = save.body?.['assessment'] as JsonRecord;
    const assessmentId = String(savedAssessment['id']);
    assert.ok(assessmentId);
    assert.equal('calculation' in savedAssessment, false);

    const [persistedAssessment, persistedProduct] = await Promise.all([
      CarbonAssessmentModel.findOne({ _id: assessmentId, productId, supplierId: supplier._id }).lean(),
      ProductModel.findOne({ _id: productId, supplierId: supplier._id }).lean(),
    ]);
    assert.ok(persistedAssessment);
    assert.equal(persistedProduct?.carbonAssessmentId?.toString(), assessmentId);
    assert.equal(persistedAssessment.fuels.length, 2);
    assert.equal(persistedAssessment.materials.length, 2);
    assert.equal(persistedAssessment.transportation.length, 2);
    assert.deepEqual(persistedAssessment.water.evidenceDocumentIds.map(String), [evidenceId]);
    const linkedEvidence = await UploadedDocumentModel.findById(evidenceId).select('carbonAssessmentId').lean();
    assert.equal(linkedEvidence?.carbonAssessmentId?.toString(), assessmentId);

    const update = await request(api, `/supplier/products/${productId}/carbon`, supplierToken, {
      method: 'PUT',
      body: { ...input, productionBatchId: `${input.productionBatchId}-updated` },
    });
    assert.equal(update.status, 200);
    assert.equal((update.body?.['assessment'] as JsonRecord)['id'], assessmentId, 'Saving again updates the same assessment.');
    assert.equal(await CarbonAssessmentModel.countDocuments({ productId, supplierId: supplier._id }), 1);

    const productDetails = await request(api, `/supplier/products/${productId}`, supplierToken);
    assert.equal(productDetails.status, 200);
    assert.equal(productDetails.body?.['carbonAssessmentId'], assessmentId);
    const reload = await request(api, `/supplier/products/${productId}/carbon`, supplierToken);
    assert.equal((reload.body?.['assessment'] as JsonRecord)['id'], assessmentId);

    const clearOptionalValues = await request(api, `/supplier/products/${productionOnlyProduct.id}/carbon`, supplierToken, {
      method: 'PUT',
      body: { manufacturingLocation: 'Updated location' },
    });
    const updatedProductionOnly = await CarbonAssessmentModel.findOne({
      productId: productionOnlyProduct._id,
      supplierId: supplier._id,
    }).lean();
    assert.equal(clearOptionalValues.status, 200, JSON.stringify(clearOptionalValues.body));
    assert.equal(
      (clearOptionalValues.body?.['assessment'] as JsonRecord)['id'],
      (productionOnly.body?.['assessment'] as JsonRecord)['id'],
      'Saving again updates the same assessment.',
    );
    assert.equal(updatedProductionOnly?.productionBatchId, undefined, 'Omitted fields are cleared rather than retained.');
    assert.equal(updatedProductionOnly?.manufacturingLocation, 'Updated location');

    const otherSupplier = await UserModel.create({
      fullName: 'Different Carbon Test Supplier',
      email: `carbon-other-${testKey}@example.test`,
      passwordHash: 'test-only',
      role: 'SUPPLIER',
      accountStatus: 'APPROVED',
    });
    const otherProduct = await ProductModel.create({
      supplierId: otherSupplier._id,
      name: 'Other supplier product',
      description: 'Used to validate assessment ownership.',
      category: 'Test category',
      materials: [],
      status: 'DRAFT',
      claimIds: [],
      documentIds: [],
    });
    const otherToken = jwt.sign(
      { role: 'SUPPLIER' },
      config.jwtSecret,
      { subject: otherSupplier._id.toString(), expiresIn: '10m' },
    );
    const otherAssessmentResponse = await request(api, `/supplier/products/${otherProduct.id}/carbon`, otherToken, {
      method: 'PUT',
      body: { productionBatchId: `private-${testKey}` },
    });
    const crossOwnerAttach = await request(api, `/supplier/products/${otherProduct.id}/carbon`, supplierToken, {
      method: 'PUT',
      body: otherAssessmentResponse.body?.['assessment'],
    });
    assert.equal(otherAssessmentResponse.status, 200, JSON.stringify(otherAssessmentResponse.body));
    assert.equal(crossOwnerAttach.status, 404, JSON.stringify(crossOwnerAttach.body));
    assert.equal(await CarbonAssessmentModel.countDocuments({ productId: otherProduct._id }), 1);
    await CarbonAssessmentModel.deleteMany({ productId: otherProduct._id });
    await ProductModel.deleteOne({ _id: otherProduct._id });
    await UserModel.deleteOne({ _id: otherSupplier._id });

    const submit = await request(api, `/supplier/products/${productId}/submit`, supplierToken, { method: 'POST' });
    assert.equal(submit.status, 200, JSON.stringify(submit.body));
    const verifierAssessment = await request(api, `/verifier/products/${productId}/carbon`, verifierToken);
    assert.equal(verifierAssessment.status, 200);
    assert.equal((verifierAssessment.body?.['assessment'] as JsonRecord)['id'], assessmentId);
    const verifierProduct = await request(api, `/verifier/products/${productId}`, verifierToken);
    assert.equal(verifierProduct.status, 200);
    assert.ok(JSON.stringify(verifierProduct.body).includes(evidenceId));
    const verifierEvidence = await fetch(`${api}/verifier/documents/${evidenceId}`, {
      headers: { Authorization: `Bearer ${verifierToken}` },
    });
    assert.equal(verifierEvidence.status, 200);
    assert.match(await verifierEvidence.text(), /Carbon data flow test/);
    const carbonDecision = await request(api, `/verifier/products/${productId}/carbon/decision`, verifierToken, {
      method: 'POST',
      body: { status: 'ACCEPTED', remarks: '' },
    });
    assert.equal(carbonDecision.status, 200);
    console.info('PASS Data-only assessment save, evidence links and download, exact MongoDB product reference, update-in-place, reload, submission and manual verifier review.');
    console.info('PASS Empty, production-only, partial, evidence-free, evidence-backed, update/clear and cross-supplier ownership cases.');
  } finally {
    await UploadedDocumentModel.deleteMany({ productId: product._id });
    await SustainabilityClaimModel.deleteMany({ productId: product._id });
    await CarbonAssessmentModel.deleteMany({ productId: product._id });
    await ProductModel.deleteMany({ _id: product._id });
    await SupplierCompanyProfileModel.deleteMany({ userId: supplier._id });
    await UserModel.deleteMany({ _id: { $in: [supplier._id, verifier._id] } });
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  }
}

run().catch(async (error: unknown) => {
  console.error(error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
