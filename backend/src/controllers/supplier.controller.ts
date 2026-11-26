import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  createClaim,
  createSupplierProduct,
  deleteClaim,
  deleteSupplierProduct,
  getCompanyProfile,
  getSupplierDashboard,
  getSupplierDocument,
  getSupplierProduct,
  listProductDocuments,
  listSupplierProducts,
  removeProductDocument,
  saveCompanyProfile,
  saveProductDocument,
  submitProduct,
  updateClaim,
  updateSupplierProduct,
} from '../services/supplier.service';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function invalid(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function supplierId(request: Request, response: Response): string | null {
  if (!request.auth?.userId) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return null;
  }
  return request.auth.userId;
}

function routeId(request: Request, key: string, response: Response): string | null {
  const rawId = request.params[key];
  if (typeof rawId !== 'string' || !Types.ObjectId.isValid(rawId)) {
    invalid(response, `A valid ${key} is required.`);
    return null;
  }
  return rawId;
}

interface ProductInput {
  name?: string;
  description?: string;
  category?: string;
  productCode?: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials?: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
}

function productInput(body: unknown, response: Response, partial = false) {
  if (!isRecord(body)) {
    invalid(response, 'Product data must be an object.');
    return null;
  }

  const result: ProductInput = {};
  const textFields = [
    'name',
    'description',
    'category',
    'productCode',
    'brandName',
    'specifications',
    'manufacturingLocation',
    'manufacturingProcess',
    'productionDetails',
  ] as const;
  for (const field of textFields) {
    const value = body[field];
    if (value !== undefined) {
      const maximumLengths: Record<(typeof textFields)[number], number> = {
        name: 160,
        description: 3000,
        category: 100,
        productCode: 80,
        brandName: 120,
        specifications: 3000,
        manufacturingLocation: 200,
        manufacturingProcess: 3000,
        productionDetails: 3000,
      };
      if (
        typeof value !== 'string' ||
        (['name', 'description', 'category'].includes(field) && !value.trim()) ||
        value.length > maximumLengths[field]
      ) {
        invalid(response, `${field} must be valid text up to ${maximumLengths[field]} characters.`);
        return null;
      }
      result[field] = value.trim();
    }
  }

  if (body['materials'] !== undefined) {
    if (
      !Array.isArray(body['materials']) ||
      !body['materials'].every((item) => typeof item === 'string' && item.trim())
    ) {
      invalid(response, 'Materials must be a list of non-empty strings.');
      return null;
    }
    result.materials = body['materials'].map((material: string) => material.trim());
    if (result.materials.some((material) => material.length > 200)) {
      invalid(response, 'Each material must be 200 characters or fewer.');
      return null;
    }
  }

  if (!partial && (!result.name || !result.description || !result.category)) {
    invalid(response, 'Product name, description and category are required.');
    return null;
  }
  if (partial && Object.keys(result).length === 0) {
    invalid(response, 'Provide at least one product field to update.');
    return null;
  }
  return result;
}

export async function dashboard(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  if (!userId) return;
  response.status(200).json(await getSupplierDashboard(userId));
}

export async function getProfile(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  if (!userId) return;
  response.status(200).json({ profile: await getCompanyProfile(userId) });
}

export async function putProfile(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  if (!userId) return;
  const body: unknown = request.body;
  const fields = [
    'companyName',
    'description',
    'businessCategory',
    'address',
    'contactPerson',
    'contactEmail',
    'contactPhone',
  ] as const;
  const maximumLengths: Record<(typeof fields)[number], number> = {
    companyName: 160,
    description: 3000,
    businessCategory: 100,
    address: 500,
    contactPerson: 120,
    contactEmail: 254,
    contactPhone: 50,
  };
  if (
    !isRecord(body) ||
    fields.some((field) => !isText(body[field]) || (body[field] as string).length > maximumLengths[field])
  ) {
    invalid(response, 'Company name, description, business category, address, contact person, contact email and contact phone are required.');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((body['contactEmail'] as string).trim())) {
    invalid(response, 'Enter a valid contact email address.');
    return;
  }
  if (
    (body['website'] !== undefined && typeof body['website'] !== 'string') ||
    (body['registrationNumber'] !== undefined && typeof body['registrationNumber'] !== 'string') ||
    (typeof body['website'] === 'string' && body['website'].length > 300) ||
    (typeof body['registrationNumber'] === 'string' && body['registrationNumber'].length > 100)
  ) {
    invalid(response, 'Website and registration number must be text.');
    return;
  }
  if (
    typeof body['website'] === 'string' &&
    body['website'].trim() &&
    !/^https?:\/\/\S+$/i.test(body['website'].trim())
  ) {
    invalid(response, 'Website must be a valid http or https URL.');
    return;
  }

  const profile = await saveCompanyProfile(userId, {
    companyName: (body['companyName'] as string).trim(),
    description: (body['description'] as string).trim(),
    businessCategory: (body['businessCategory'] as string).trim(),
    address: (body['address'] as string).trim(),
    contactPerson: (body['contactPerson'] as string).trim(),
    contactEmail: (body['contactEmail'] as string).trim(),
    contactPhone: (body['contactPhone'] as string).trim(),
    ...(typeof body['website'] === 'string' && body['website'].trim()
      ? { website: body['website'].trim() }
      : {}),
    ...(typeof body['registrationNumber'] === 'string' && body['registrationNumber'].trim()
      ? { registrationNumber: body['registrationNumber'].trim() }
      : {}),
  });
  response.status(200).json({ message: 'Company profile saved.', profile });
}

export async function products(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  if (!userId) return;
  response.status(200).json(await listSupplierProducts(userId));
}

export async function createProduct(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  if (!userId) return;
  const input = productInput(request.body, response);
  if (!input) return;
  response.status(201).json(
    await createSupplierProduct(userId, input as ProductInput & {
      name: string;
      description: string;
      category: string;
    }),
  );
}

export async function productDetails(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  response.status(200).json(await getSupplierProduct(userId, productId));
}

export async function updateProduct(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  const input = productInput(request.body, response, true);
  if (!input) return;
  response.status(200).json(await updateSupplierProduct(userId, productId, input));
}

export async function deleteProduct(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  await deleteSupplierProduct(userId, productId);
  response.status(204).end();
}

export async function submit(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  const product = await submitProduct(userId, productId);
  response.status(200).json({
    message: 'Product submitted for independent verification.',
    product: { id: product.id, status: product.status, submittedAt: product.submittedAt },
    carbonAssessment: {
      id: product.carbonAssessment._id.toString(),
      productId: product.carbonAssessment.productId.toString(),
      review: product.carbonAssessment.review,
    },
  });
}

export async function addClaim(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  const body: unknown = request.body;
  if (!userId || !productId) return;
  if (
    !isRecord(body) ||
    !isText(body['title']) ||
    !isText(body['description']) ||
    !isText(body['category']) ||
    !isText(body['supportingExplanation']) ||
    (body['requiresEvidence'] !== undefined && typeof body['requiresEvidence'] !== 'boolean')
  ) {
    invalid(response, 'Claim title, description, category and supporting explanation are required.');
    return;
  }
  if (
    body['title'].length > 160 ||
    body['description'].length > 2000 ||
    body['category'].length > 100 ||
    body['supportingExplanation'].length > 2000
  ) {
    invalid(response, 'Claim fields exceed their maximum allowed lengths.');
    return;
  }
  const claim = await createClaim(userId, productId, {
    title: body['title'].trim(),
    description: body['description'].trim(),
    category: body['category'].trim(),
    supportingExplanation: body['supportingExplanation'].trim(),
    requiresEvidence: body['requiresEvidence'] !== false,
  });
  response.status(201).json({
    claim: {
      id: claim.id,
      title: claim.title,
      description: claim.description,
      category: claim.category,
      supportingExplanation: claim.supportingExplanation,
      requiresEvidence: claim.requiresEvidence,
      status: claim.status,
    },
  });
}

export async function editClaim(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  const claimId = routeId(request, 'claimId', response);
  const body: unknown = request.body;
  if (!userId || !productId || !claimId) return;
  if (!isRecord(body)) {
    invalid(response, 'Claim data must be an object.');
    return;
  }
  const input: {
    title?: string;
    description?: string;
    category?: string;
    supportingExplanation?: string;
    requiresEvidence?: boolean;
  } = {};
  for (const field of ['title', 'description', 'category', 'supportingExplanation'] as const) {
    if (body[field] !== undefined) {
      const maximumLengths = {
        title: 160,
        description: 2000,
        category: 100,
        supportingExplanation: 2000,
      };
      if (!isText(body[field]) || body[field].length > maximumLengths[field]) {
        invalid(response, `${field} must be non-empty text of no more than ${maximumLengths[field]} characters.`);
        return;
      }
      input[field] = body[field].trim();
    }
  }
  if (body['requiresEvidence'] !== undefined) {
    if (typeof body['requiresEvidence'] !== 'boolean') {
      invalid(response, 'requiresEvidence must be a boolean.');
      return;
    }
    input.requiresEvidence = body['requiresEvidence'];
  }
  if (Object.keys(input).length === 0) {
    invalid(response, 'Provide at least one claim field to update.');
    return;
  }
  const claim = await updateClaim(userId, productId, claimId, input);
  response.status(200).json({ claim: { id: claim.id, title: claim.title, description: claim.description, category: claim.category, supportingExplanation: claim.supportingExplanation, requiresEvidence: claim.requiresEvidence, status: claim.status } });
}

export async function removeClaim(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  const claimId = routeId(request, 'claimId', response);
  if (!userId || !productId || !claimId) return;
  await deleteClaim(userId, productId, claimId);
  response.status(204).end();
}

export async function uploadDocument(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  const file = request.file;
  if (!file) {
    invalid(response, 'Select one document to upload.');
    return;
  }
  const category = request.body['category'];
  const kind = request.body['kind'] ?? 'EVIDENCE';
  const claimId = request.body['claimId'];
  const carbonAssessmentId = request.body['carbonAssessmentId'];
  const activitySection = request.body['activitySection'];
  const activityKey = request.body['activityKey'];
  const activityIndex = request.body['activityIndex'];
  if (!isText(category) || category.length > 80) {
    invalid(response, 'Choose a document category of 1–80 characters.');
    return;
  }
  if (kind !== 'EVIDENCE' && kind !== 'PRODUCT_IMAGE') {
    invalid(response, 'Document kind must be EVIDENCE or PRODUCT_IMAGE.');
    return;
  }
  if (claimId !== undefined && (typeof claimId !== 'string' || !Types.ObjectId.isValid(claimId))) {
    invalid(response, 'Claim ID must be valid.');
    return;
  }
  if (carbonAssessmentId !== undefined &&
      (typeof carbonAssessmentId !== 'string' || !Types.ObjectId.isValid(carbonAssessmentId))) {
    invalid(response, 'Carbon assessment ID must be valid.');
    return;
  }
  if (activitySection !== undefined &&
      (typeof activitySection !== 'string' || !['electricity', 'fuel', 'material', 'transportation', 'waste', 'water'].includes(activitySection))) {
    invalid(response, 'Evidence activity section is invalid.');
    return;
  }
  if (activityKey !== undefined && (typeof activityKey !== 'string' || activityKey.length > 120)) {
    invalid(response, 'Evidence activity key must be at most 120 characters.');
    return;
  }
  const parsedActivityIndex = activityIndex === undefined ? undefined : Number(activityIndex);
  if (parsedActivityIndex !== undefined &&
      (!Number.isInteger(parsedActivityIndex) || parsedActivityIndex < 0 || parsedActivityIndex > 100)) {
    invalid(response, 'Evidence activity index must be an integer from 0 to 100.');
    return;
  }
  const document = await saveProductDocument(userId, productId, file, {
    category: category.trim(),
    kind,
    ...(typeof claimId === 'string' ? { claimId } : {}),
    ...(typeof carbonAssessmentId === 'string' ? { carbonAssessmentId } : {}),
    ...(typeof activitySection === 'string' ? { activitySection } : {}),
    ...(typeof activityKey === 'string' ? { activityKey } : {}),
    ...(parsedActivityIndex !== undefined ? { activityIndex: parsedActivityIndex } : {}),
  });
  response.status(201).json({ document });
}

export async function documents(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!userId || !productId) return;
  response.status(200).json(await listProductDocuments(userId, productId));
}

export async function downloadDocument(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const documentId = routeId(request, 'documentId', response);
  if (!userId || !documentId) return;
  const document = await getSupplierDocument(userId, documentId);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', document.contentType);
  response.download(document.absolutePath, document.fileName, (error) => {
    if (error && !response.headersSent) {
      response.status(404).json({ error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document file is unavailable.' } });
    }
  });
}

export async function removeDocument(request: Request, response: Response): Promise<void> {
  const userId = supplierId(request, response);
  const productId = routeId(request, 'productId', response);
  const documentId = routeId(request, 'documentId', response);
  if (!userId || !productId || !documentId) return;
  await removeProductDocument(userId, productId, documentId);
  response.status(204).end();
}
