import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { connectToDatabase } from '../database/connect';
import { CarbonAssessment, CarbonAssessmentModel, Product, ProductModel, UserModel } from '../models';

type JsonRecord = Record<string, unknown>;

async function getJson(url: string, token: string): Promise<JsonRecord> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200, `GET ${new URL(url).pathname} should succeed`);
  return await response.json() as JsonRecord;
}

function assertProductMapping(response: JsonRecord, source: Pick<
  Product,
  'name' | 'description' | 'category' | 'productCode' | 'brandName' | 'specifications' |
  'manufacturingLocation' | 'materials' | 'manufacturingProcess' | 'productionDetails'
>): void {
  const fields = [
    'name', 'description', 'category', 'productCode', 'brandName', 'specifications',
    'manufacturingLocation', 'materials', 'manufacturingProcess', 'productionDetails',
  ] as const;
  for (const field of fields) {
    assert.deepEqual(response[field] ?? null, source[field] ?? null, `Product field ${field} should map from MongoDB`);
  }
}

function assertAssessmentMapping(response: JsonRecord, source: CarbonAssessment): void {
  const fields = [
    'productionBatchId', 'productionQuantity', 'productionUnit', 'batchSize',
    'manufacturingLocation', 'electricity', 'fuels', 'materials', 'transportation', 'waste', 'water',
  ] as const;
  for (const field of fields) {
    assert.deepEqual(
      JSON.parse(JSON.stringify(response[field] ?? null)),
      JSON.parse(JSON.stringify(source[field] ?? null)),
      `Assessment field ${field} should map from MongoDB`,
    );
  }
  assert.equal(new Date(String(response['reportingPeriodStart'])).getTime(),
    new Date(String(source['reportingPeriodStart'])).getTime());
  assert.equal(new Date(String(response['reportingPeriodEnd'])).getTime(),
    new Date(String(source['reportingPeriodEnd'])).getTime());
  for (const field of [
    'review',
  ] as const) {
    assert.deepEqual(
      JSON.parse(JSON.stringify(response[field] ?? null)),
      JSON.parse(JSON.stringify(source[field] ?? null)),
      `Assessment field ${field} should map from MongoDB`,
    );
  }
}

async function run(): Promise<void> {
  await connectToDatabase();
  const products = await ProductModel.find({ status: { $in: ['DRAFT', 'REVISION_REQUIRED'] } })
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();
  const groups = new Map<string, typeof products>();
  for (const product of products) {
    const supplierId = product.supplierId.toString();
    groups.set(supplierId, [...(groups.get(supplierId) ?? []), product]);
  }

  let selected: typeof products = [];
  let supplierId = '';
  for (const [candidateSupplierId, candidateProducts] of groups) {
    if (candidateProducts.length < 2) continue;
    const supplier = await UserModel.findOne({
      _id: candidateSupplierId,
      role: 'SUPPLIER',
      accountStatus: 'APPROVED',
    }).select('_id').lean();
    if (supplier) {
      selected = candidateProducts.slice(0, 2);
      supplierId = supplier._id.toString();
      break;
    }
  }

  assert.equal(selected.length, 2,
    'At least two existing draft/revision products for one approved supplier are required.');

  const token = jwt.sign({ role: 'SUPPLIER' }, config.jwtSecret, {
    subject: supplierId,
    expiresIn: '10m',
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const api = `http://127.0.0.1:${address.port}/api`;
    let assessmentsFound = 0;
    let selectedAssessmentsFound = 0;
    const checkedAssessmentIds = new Set<string>();

    for (const sourceProduct of selected) {
      const [productResult, assessmentResult, sourceAssessment] = await Promise.all([
        getJson(`${api}/supplier/products/${sourceProduct._id}`, token),
        getJson(`${api}/supplier/products/${sourceProduct._id}/carbon`, token),
        CarbonAssessmentModel.findOne({ productId: sourceProduct._id, supplierId }).lean(),
      ]);
      assertProductMapping(productResult, sourceProduct);
      const assessment = assessmentResult['assessment'];
      if (!sourceAssessment) {
        assert.equal(assessment, null, 'Products without assessments should not receive another product’s data.');
        continue;
      }
      assert.ok(assessment && typeof assessment === 'object' && !Array.isArray(assessment));
      const assessmentRecord = assessment as JsonRecord;
      assert.equal(assessmentRecord['id'], sourceAssessment._id.toString());
      assert.equal(assessmentRecord['productId'], sourceProduct._id.toString());
      assertAssessmentMapping(assessmentRecord, sourceAssessment);
      assessmentsFound++;
      selectedAssessmentsFound++;
      checkedAssessmentIds.add(sourceAssessment._id.toString());
    }

    const recentAssessments = await CarbonAssessmentModel.find()
      .sort({ updatedAt: -1 })
      .limit(2)
      .lean();
    for (const sourceAssessment of recentAssessments) {
      if (checkedAssessmentIds.has(sourceAssessment._id.toString())) continue;
      const [supplier, product] = await Promise.all([
        UserModel.findOne({
          _id: sourceAssessment.supplierId,
          role: 'SUPPLIER',
          accountStatus: 'APPROVED',
        }).select('_id').lean(),
        ProductModel.findOne({
          _id: sourceAssessment.productId,
          supplierId: sourceAssessment.supplierId,
        }).select('_id').lean(),
      ]);
      if (!supplier || !product) continue;
      const assessmentToken = jwt.sign({ role: 'SUPPLIER' }, config.jwtSecret, {
        subject: supplier._id.toString(),
        expiresIn: '10m',
      });
      const result = await getJson(
        `${api}/supplier/products/${sourceAssessment.productId}/carbon`,
        assessmentToken,
      );
      const assessment = result['assessment'];
      assert.ok(assessment && typeof assessment === 'object' && !Array.isArray(assessment));
      const assessmentRecord = assessment as JsonRecord;
      assert.equal(assessmentRecord['id'], sourceAssessment._id.toString());
      assertAssessmentMapping(assessmentRecord, sourceAssessment);
      assessmentsFound++;
    }

    console.info(`PASS MongoDB-to-API autofill mapping for ${selected.length} products belonging to one supplier.`);
    console.info(`PASS Carbon information, evidence, and review mapped for ${assessmentsFound} saved assessment records.`);
    const optionalProductFields = [
      ['SKU', (product: typeof selected[number]) => product.productCode],
      ['brand', (product: typeof selected[number]) => product.brandName],
      ['manufacturing location', (product: typeof selected[number]) => product.manufacturingLocation],
      ['product material names', (product: typeof selected[number]) => product.materials.length],
      ['manufacturing process', (product: typeof selected[number]) => product.manufacturingProcess],
      ['production details', (product: typeof selected[number]) => product.productionDetails],
      ['specifications', (product: typeof selected[number]) => product.specifications],
    ] as const;
    const unavailable = optionalProductFields
      .filter(([, value]) => selected.every((product) => !value(product)))
      .map(([field]) => field);
    console.info(unavailable.length
      ? `Unavailable in both selected product records: ${unavailable.join(', ')}.`
      : 'At least one selected product contains each optional product field.');
    if (selectedAssessmentsFound === 0) {
      console.info('Activity measurements, batch/reporting values, and assessment evidence are unavailable for both selected products because neither has a saved carbon assessment.');
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

void run()
  .catch((error: unknown) => {
    console.error('Carbon autofill integration test failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
