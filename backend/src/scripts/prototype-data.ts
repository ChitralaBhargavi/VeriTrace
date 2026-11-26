import { randomBytes } from 'node:crypto';
import { access, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { privateUploadDirectory } from '../config/uploads';
import {
  ProductModel,
  ProductStatus,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
} from '../models';
import { decideClaim, decideProduct, startProductReview } from '../services/verifier.service';

const demonstrationOnly =
  'DEMO / PROTOTYPE DATA. This fictional demonstration record is not real-world evidence, certification, or an independent sustainability verification.';
const prototypeSuppliers = [
  {
    email: 'supplier@veritrace.demo',
    companyName: 'GreenLeaf Manufacturing Pvt. Ltd.',
    fullName: 'VeriTrace Demo Supplier',
    description: 'Fictional supplier profile used to demonstrate VeriTrace product and claim workflows.',
    category: 'Paper and packaging',
    address: 'Demo Industrial Estate, Hyderabad, Telangana, India',
    contactPerson: 'Demo Supplier Contact',
    phone: '+91 00000 00000',
  },
  {
    email: 'prototype-ecoharvest@example.invalid',
    companyName: 'EcoHarvest Industries (DEMO)',
    fullName: 'DEMO Supplier — EcoHarvest Industries',
    description: 'Fictional prototype supplier. No real company or products are represented.',
    category: 'Apparel and textiles',
    address: 'Prototype District, Coimbatore, India',
    contactPerson: 'Prototype Contact',
    phone: '+91 00000 00001',
  },
  {
    email: 'prototype-terracycle@example.invalid',
    companyName: 'TerraCycle Products (DEMO)',
    fullName: 'DEMO Supplier — TerraCycle Products',
    description: 'Fictional prototype supplier. No real company or products are represented.',
    category: 'Food-service packaging',
    address: 'Prototype District, Bengaluru, India',
    contactPerson: 'Prototype Contact',
    phone: '+91 00000 00002',
  },
  {
    email: 'prototype-pureearth@example.invalid',
    companyName: 'PureEarth Packaging (DEMO)',
    fullName: 'DEMO Supplier — PureEarth Packaging',
    description: 'Fictional prototype supplier. No real company or products are represented.',
    category: 'Recycled plastics',
    address: 'Prototype District, Ahmedabad, India',
    contactPerson: 'Prototype Contact',
    phone: '+91 00000 00003',
  },
  {
    email: 'prototype-greenfuture@example.invalid',
    companyName: 'GreenFuture Textiles (DEMO)',
    fullName: 'DEMO Supplier — GreenFuture Textiles',
    description: 'Fictional prototype supplier. No real company or products are represented.',
    category: 'Natural-fibre goods',
    address: 'Prototype District, Jaipur, India',
    contactPerson: 'Prototype Contact',
    phone: '+91 00000 00004',
  },
] as const;

const prototypeProducts: Array<{
  supplierEmail: (typeof prototypeSuppliers)[number]['email'];
  name: string;
  productCode?: string;
  description: string;
  category: string;
  materials: string[];
  manufacturingLocation: string;
  manufacturingProcess: string;
  productionDetails: string;
  status: ProductStatus;
  claims: Array<{ title: string; description: string; category: string; status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION' }>;
  submittedDaysAgo: number;
}> = [
  {
    supplierEmail: 'supplier@veritrace.demo',
    name: 'Recycled Paper Packaging',
    productCode: 'RPP-2026-001',
    description: `${demonstrationOnly} A sample protective carton concept with an illustrative recycled-fibre material profile.`,
    category: 'Packaging',
    materials: ['Recycled paper fibre (illustrative)', 'Water-based ink (illustrative)'],
    manufacturingLocation: 'Hyderabad, Telangana, India',
    manufacturingProcess: 'Pulping, cleaning, sheet formation, pressing, drying, cutting and packaging (synthetic demo process data).',
    productionDetails: 'Product code RPP-2026-001. Demonstration product details only.',
    status: 'ACCEPTED',
    claims: [
      { title: '[DEMO] Recycled-fibre material profile', description: 'Illustrative claim describing the sample carton material composition.', category: 'Materials', status: 'ACCEPTED' },
      { title: '[DEMO] Recyclable design concept', description: 'Illustrative claim describing a design intended for paper recycling streams.', category: 'End of life', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 48,
  },
  {
    supplierEmail: 'prototype-ecoharvest@example.invalid',
    name: '[DEMO] Organic Cotton T-Shirt',
    description: `${demonstrationOnly} An apparel product concept included to demonstrate a product under verifier review.`,
    category: 'Apparel',
    materials: ['Cotton yarn (illustrative)', 'Plant-based dye (illustrative)'],
    manufacturingLocation: 'Coimbatore, Tamil Nadu, India (prototype location)',
    manufacturingProcess: 'Illustrative yarn spinning, knitting, dyeing and garment assembly.',
    productionDetails: 'Prototype scenario only; fibre sourcing and process measurements are not evidenced.',
    status: 'UNDER_REVIEW',
    claims: [
      { title: '[DEMO] Plant-fibre material profile', description: 'Illustrative claim about the sample garment material.', category: 'Materials', status: 'ACCEPTED' },
      { title: '[DEMO] Reduced-water process concept', description: 'Illustrative claim for demonstration of a claim decision workflow.', category: 'Manufacturing', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 16,
  },
  {
    supplierEmail: 'prototype-terracycle@example.invalid',
    name: '[DEMO] Biodegradable Food Container',
    description: `${demonstrationOnly} A food-service container concept with a pending sample submission.`,
    category: 'Food-service packaging',
    materials: ['Moulded plant fibre (illustrative)'],
    manufacturingLocation: 'Bengaluru, Karnataka, India (prototype location)',
    manufacturingProcess: 'Illustrative fibre preparation and moulded-container forming.',
    productionDetails: 'Prototype scenario only; no biodegradation testing is represented.',
    status: 'PENDING',
    claims: [
      { title: '[DEMO] Plant-fibre composition concept', description: 'Illustrative claim awaiting a sample verifier decision.', category: 'Materials', status: 'ACCEPTED' },
      { title: '[DEMO] End-of-life concept', description: 'Illustrative claim awaiting a sample verifier decision.', category: 'End of life', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 4,
  },
  {
    supplierEmail: 'prototype-pureearth@example.invalid',
    name: '[DEMO] Recycled Plastic Bottle',
    description: `${demonstrationOnly} A bottle concept with a simulated rejected outcome for workflow demonstration.`,
    category: 'Reusable containers',
    materials: ['Recycled PET (illustrative)', 'Bottle cap resin (illustrative)'],
    manufacturingLocation: 'Ahmedabad, Gujarat, India (prototype location)',
    manufacturingProcess: 'Illustrative sorting, pelletising and bottle forming.',
    productionDetails: 'Prototype scenario only; material sourcing and recycled content are not evidenced.',
    status: 'REJECTED',
    claims: [
      { title: '[DEMO] Recycled-resin profile', description: 'Illustrative claim with a simulated sample decision.', category: 'Materials', status: 'REJECTED' },
      { title: '[DEMO] Reusable bottle concept', description: 'Illustrative claim with a simulated sample decision.', category: 'Product use', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 25,
  },
  {
    supplierEmail: 'prototype-greenfuture@example.invalid',
    name: '[DEMO] Sustainable Jute Bag',
    description: `${demonstrationOnly} A reusable bag concept with a simulated request for supplier revision.`,
    category: 'Accessories',
    materials: ['Jute fibre (illustrative)', 'Cotton thread (illustrative)'],
    manufacturingLocation: 'Jaipur, Rajasthan, India (prototype location)',
    manufacturingProcess: 'Illustrative fibre weaving and bag stitching.',
    productionDetails: 'Prototype scenario only; supplier information is incomplete by design.',
    status: 'REVISION_REQUIRED',
    claims: [
      { title: '[DEMO] Natural-fibre material profile', description: 'Illustrative claim with a simulated revision request.', category: 'Materials', status: 'NEEDS_REVISION' },
      { title: '[DEMO] Reuse-life information', description: 'Illustrative claim with a simulated revision request.', category: 'Product use', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 12,
  },
  {
    supplierEmail: 'supplier@veritrace.demo',
    name: '[DEMO] Solar-Powered Garden Light',
    description: `${demonstrationOnly} A small garden-light concept with an illustrative solar charging feature.`,
    category: 'Home and garden',
    materials: ['Aluminium housing (illustrative)', 'Solar panel (illustrative)', 'Rechargeable battery (illustrative)'],
    manufacturingLocation: 'Pune, Maharashtra, India (prototype location)',
    manufacturingProcess: 'Illustrative electronic assembly and enclosure finishing.',
    productionDetails: 'Prototype scenario only; energy performance and product-life data are unavailable.',
    status: 'ACCEPTED',
    claims: [
      { title: '[DEMO] Solar charging design', description: 'Illustrative product feature claim for the sample garden light.', category: 'Energy use', status: 'ACCEPTED' },
      { title: '[DEMO] Recyclable housing concept', description: 'Illustrative claim about the sample enclosure materials.', category: 'Materials', status: 'ACCEPTED' },
    ],
    submittedDaysAgo: 35,
  },
];

function prototypePdf(): Buffer {
  const lines = [
    'DEMO / PROTOTYPE DATA',
    'This file is a demonstration placeholder only.',
    'It is not supplier evidence, certification, or proof of a sustainability claim.',
    'All related product, claim and verification information is fictional.',
  ];
  const commands = [
    'BT',
    '/F1 14 Tf',
    '50 740 Td',
    ...lines.flatMap((line, index) => [
      `(${line.replace(/[()\\]/g, '\\$&')}) Tj`,
      ...(index < lines.length - 1 ? ['0 -24 Td'] : []),
    ]),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(commands, 'ascii')} >>\nstream\n${commands}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${offset.toString().padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

async function ensureSupplierAccount(supplier: (typeof prototypeSuppliers)[number]) {
  let user = await UserModel.findOne({ email: supplier.email });
  if (!user) {
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('base64url'), 12);
    user = await UserModel.create({
      fullName: supplier.fullName,
      email: supplier.email,
      passwordHash,
      role: 'SUPPLIER',
      accountStatus: supplier.email === 'supplier@veritrace.demo' ? 'APPROVED' : 'DISABLED',
      companyName: supplier.companyName,
    });
  } else if (user.role !== 'SUPPLIER') {
    throw new Error(`Prototype supplier email ${supplier.email} is already assigned to a different role.`);
  }

  const existingProfile = await SupplierCompanyProfileModel.findOne({ userId: user._id });
  if (!existingProfile) {
    await SupplierCompanyProfileModel.create({
      userId: user._id,
      companyName: supplier.companyName,
      description: supplier.description,
      businessCategory: supplier.category,
      address: supplier.address,
      contactPerson: supplier.contactPerson,
      contactEmail: supplier.email,
      contactPhone: supplier.phone,
    });
  } else if (
    supplier.email === 'supplier@veritrace.demo' &&
    ['VeriTrace Demo Supplier', 'GreenLeaf Manufacturing Pvt. Ltd. (DEMO)'].includes(existingProfile.companyName)
  ) {
    existingProfile.companyName = supplier.companyName;
    existingProfile.address = supplier.address;
    await existingProfile.save();
    await UserModel.updateOne({ _id: user._id }, { $set: { companyName: supplier.companyName } });
  }
  return user;
}

async function ensurePrototypeDocument(productId: string, supplierId: string, productName: string): Promise<string> {
  const fileName = 'DEMO-prototype-notice-not-evidence.pdf';
  const existing = await UploadedDocumentModel.findOne({ productId, fileName });
  if (existing) return existing._id.toString();

  const slug = productName
    .toLowerCase()
    .replace(/^\[demo\]\s*/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const storageKey = `prototype-${slug}.pdf`;
  const absolutePath = path.join(privateUploadDirectory, storageKey);
  await mkdir(privateUploadDirectory, { recursive: true });
  try {
    await access(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    await writeFile(absolutePath, prototypePdf(), { flag: 'wx' });
  }

  const document = await UploadedDocumentModel.create({
    supplierId,
    productId,
    fileName,
    contentType: 'application/pdf',
    storageKey,
    size: (await stat(absolutePath)).size,
    category: 'DEMO NOTICE — NOT EVIDENCE',
    kind: 'EVIDENCE',
  });
  return document._id.toString();
}

async function seedProduct(
  definition: (typeof prototypeProducts)[number],
  suppliers: Map<string, string>,
  verifierId: string,
): Promise<void> {
  const supplierId = suppliers.get(definition.supplierEmail);
  if (!supplierId) throw new Error(`Prototype supplier not found for ${definition.name}.`);

  let product = await ProductModel.findOne({
    supplierId,
    ...(definition.productCode
      ? { $or: [{ productCode: definition.productCode }, { name: '[DEMO] Recycled Paper Packaging' }, { name: definition.name }] }
      : { name: definition.name }),
  });
  if (!product) {
    product = await ProductModel.create({
      supplierId,
      name: definition.name,
      productCode: definition.productCode,
      demoData: true,
      description: definition.description,
      category: definition.category,
      brandName: definition.productCode ? 'GreenLeaf EcoPack' : 'VeriTrace Prototype Catalogue',
      specifications: 'Illustrative specification only; no performance value is represented.',
      manufacturingLocation: definition.manufacturingLocation,
      materials: definition.materials,
      manufacturingProcess: definition.manufacturingProcess,
      productionDetails: definition.productionDetails,
      claimIds: [],
      documentIds: [],
      status: 'PENDING',
      submittedAt: new Date(Date.now() - definition.submittedDaysAgo * 24 * 60 * 60 * 1000),
    });
  } else {
    product.name = definition.name;
    product.productCode = definition.productCode;
    product.demoData = true;
    product.description = definition.description;
    product.category = definition.category;
    product.brandName = definition.productCode ? 'GreenLeaf EcoPack' : 'VeriTrace Prototype Catalogue';
    product.manufacturingLocation = definition.manufacturingLocation;
    product.materials = definition.materials;
    product.manufacturingProcess = definition.manufacturingProcess;
    product.productionDetails = definition.productionDetails;
  }

  const claims = [];
  for (const [index, claimDefinition] of definition.claims.entries()) {
    let claim = await SustainabilityClaimModel.findOne({
      productId: product._id,
      supplierId,
      title: claimDefinition.title,
    });
    if (!claim) {
      claim = await SustainabilityClaimModel.create({
        supplierId,
        productId: product._id,
        title: claimDefinition.title,
        description: claimDefinition.description,
        category: claimDefinition.category,
        supportingExplanation: `${demonstrationOnly} No external supporting evidence has been submitted.`,
        requiresEvidence: false,
        evidenceDocumentIds: [],
        status: 'PENDING',
        decisionHistory: [],
      });
    }
    claims.push({ claim, target: claimDefinition.status, index });
  }

  const prototypeNotice = definition.productCode
    ? await UploadedDocumentModel.findOne({ productId: product._id, fileName: 'DEMO-prototype-notice-not-evidence.pdf' }).select('_id').lean()
    : null;
  const documentId = definition.productCode
    ? null
    : await ensurePrototypeDocument(product._id.toString(), supplierId, definition.name);
  product.claimIds = [...new Set([...product.claimIds.map(String), ...claims.map(({ claim }) => claim._id.toString())])]
    .map((id) => new Types.ObjectId(id));
  product.documentIds = [...new Set([
    ...product.documentIds.map(String).filter((id) => !prototypeNotice || id !== prototypeNotice._id.toString()),
    ...(documentId ? [documentId] : []),
  ])]
    .map((id) => new Types.ObjectId(id));
  await product.save();

  if (definition.status !== 'PENDING' && product.status === 'PENDING') {
    product = await startProductReview(product._id.toString());
  }
  if (
    definition.status !== 'PENDING' &&
    definition.status !== 'UNDER_REVIEW' &&
    product.status === 'UNDER_REVIEW'
  ) {
    for (const { claim, target, index } of claims) {
      if (claim.status !== 'PENDING') continue;
      await decideClaim(
        product._id.toString(),
        claim._id.toString(),
        verifierId,
        target,
        `[DEMO] Simulated prototype decision ${index + 1}; not a real-world verification.`,
      );
    }

    await decideProduct(
      product._id.toString(),
      verifierId,
      definition.status === 'ACCEPTED' || definition.status === 'REJECTED'
        ? definition.status
        : 'REVISION_REQUIRED',
      `[DEMO / PROTOTYPE ONLY] ${definition.status} is a simulated workflow outcome. No independent real-world sustainability verification or certification is represented.`,
    );
  }
}

export async function seedPrototypeData(): Promise<void> {
  const suppliers = new Map<string, string>();
  for (const supplier of prototypeSuppliers) {
    const user = await ensureSupplierAccount(supplier);
    suppliers.set(supplier.email, user._id.toString());
  }

  const verifier = await UserModel.findOne({
    email: 'verifier@veritrace.demo',
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'APPROVED',
  });
  if (!verifier) throw new Error('Run the demo account seed before creating prototype product data.');

  for (const product of prototypeProducts) {
    await seedProduct(product, suppliers, verifier._id.toString());
  }
  console.info(`Prototype data is ready: ${prototypeProducts.length} clearly labelled demo products.`);
}
