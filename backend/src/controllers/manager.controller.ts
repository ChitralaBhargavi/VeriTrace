import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  getManagerDashboard,
  getManagerDocument,
  getManagerProduct,
  isManagerProductStatus,
  listManagerProducts,
} from '../services/manager.service';

function invalid(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function routeId(request: Request, response: Response): string | null {
  const productId = request.params['productId'];
  if (typeof productId !== 'string' || !Types.ObjectId.isValid(productId)) {
    invalid(response, 'A valid productId is required.');
    return null;
  }
  return productId;
}

export async function dashboard(_request: Request, response: Response): Promise<void> {
  response.status(200).json(await getManagerDashboard());
}

export async function products(request: Request, response: Response): Promise<void> {
  const rawStatus = request.query['status'];
  const status = typeof rawStatus === 'string' ? rawStatus : undefined;
  if (status !== undefined && !isManagerProductStatus(status)) {
    invalid(response, 'Filter status must be a published product status.');
    return;
  }
  response.status(200).json(await listManagerProducts(status));
}

export async function productDetails(request: Request, response: Response): Promise<void> {
  const productId = routeId(request, response);
  if (!productId) return;
  response.status(200).json(await getManagerProduct(productId));
}

export async function downloadDocument(request: Request, response: Response): Promise<void> {
  const documentId = request.params['documentId'];
  if (typeof documentId !== 'string' || !Types.ObjectId.isValid(documentId)) {
    invalid(response, 'A valid documentId is required.');
    return;
  }
  const file = await getManagerDocument(documentId);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', file.contentType);
  response.download(file.absolutePath, file.fileName, (error) => {
    if (error && !response.headersSent) {
      response.status(404).json({
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document file is unavailable.' },
      });
    }
  });
}
