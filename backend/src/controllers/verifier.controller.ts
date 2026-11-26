import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  decideClaim,
  decideProduct,
  getVerificationHistory,
  getVerifierDashboard,
  getVerifierDocument,
  getVerifierProduct,
  isClaimDecision,
  isVerifierDecision,
  listVerificationHistory,
  listVerifierProducts,
  startProductReview,
} from '../services/verifier.service';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function currentVerifierId(request: Request, response: Response): string | null {
  if (!request.auth?.userId) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return null;
  }
  return request.auth.userId;
}

function routeId(request: Request, name: string, response: Response): string | null {
  const value = request.params[name];
  if (typeof value !== 'string' || !Types.ObjectId.isValid(value)) {
    invalid(response, `A valid ${name} is required.`);
    return null;
  }
  return value;
}

export async function dashboard(_request: Request, response: Response): Promise<void> {
  response.status(200).json(await getVerifierDashboard());
}

export async function products(request: Request, response: Response): Promise<void> {
  const rawStatus = request.query['status'];
  const status = typeof rawStatus === 'string' ? rawStatus : undefined;
  if (
    status !== undefined &&
    !['PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED', 'REVIEW_QUEUE'].includes(status)
  ) {
    invalid(response, 'Filter status must be a submitted product status.');
    return;
  }
  response.status(200).json(await listVerifierProducts(status as Parameters<typeof listVerifierProducts>[0]));
}

export async function productDetails(request: Request, response: Response): Promise<void> {
  const productId = routeId(request, 'productId', response);
  if (!productId) return;
  response.status(200).json(await getVerifierProduct(productId));
}

export async function startReview(request: Request, response: Response): Promise<void> {
  const productId = routeId(request, 'productId', response);
  if (!productId) return;
  const product = await startProductReview(productId);
  response.status(200).json({
    message: product.status === 'UNDER_REVIEW' ? 'Product is in the review queue.' : 'Product review started.',
    product: { id: product._id.toString(), status: product.status },
  });
}

export async function claimDecision(request: Request, response: Response): Promise<void> {
  const verifierId = currentVerifierId(request, response);
  const productId = routeId(request, 'productId', response);
  const claimId = routeId(request, 'claimId', response);
  if (!verifierId || !productId || !claimId) return;
  const body: unknown = request.body;
  if (!isRecord(body) || typeof body['decision'] !== 'string' || !isClaimDecision(body['decision'])) {
    invalid(response, 'Decision must be ACCEPTED, REJECTED or NEEDS_REVISION.');
    return;
  }
  if (body['remarks'] !== undefined && typeof body['remarks'] !== 'string') {
    invalid(response, 'Remarks must be text.');
    return;
  }
  const remarks =
    typeof body['remarks'] === 'string' ? body['remarks'].trim() : undefined;
  if (remarks && remarks.length > 2000) {
    invalid(response, 'Claim remarks must not exceed 2,000 characters.');
    return;
  }
  if (['REJECTED', 'NEEDS_REVISION'].includes(body['decision']) && !remarks) {
    invalid(response, 'Provide a reason when rejecting a claim or requesting revisions.');
    return;
  }
  const result = await decideClaim(
    productId,
    claimId,
    verifierId,
    body['decision'],
    remarks,
  );
  response.status(200).json({ message: 'Claim decision recorded.', claim: result });
}

export async function productDecision(request: Request, response: Response): Promise<void> {
  const verifierId = currentVerifierId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!verifierId || !productId) return;
  const body: unknown = request.body;
  if (!isRecord(body) || typeof body['decision'] !== 'string' || !isVerifierDecision(body['decision'])) {
    invalid(response, 'Decision must be ACCEPTED, REJECTED or REVISION_REQUIRED.');
    return;
  }
  if (body['remarks'] !== undefined && typeof body['remarks'] !== 'string') {
    invalid(response, 'Remarks must be text.');
    return;
  }
  const remarks = typeof body['remarks'] === 'string' ? body['remarks'].trim() : undefined;
  if (remarks && remarks.length > 4000) {
    invalid(response, 'Product decision remarks must not exceed 4,000 characters.');
    return;
  }
  if (body['decision'] !== 'ACCEPTED' && !remarks) {
    invalid(response, 'A reason is required when rejecting a product or requesting revisions.');
    return;
  }
  const result = await decideProduct(productId, verifierId, body['decision'], remarks);
  response.status(200).json({
    message: `Product decision recorded: ${result.product.status}.`,
    ...result,
  });
}

export async function history(request: Request, response: Response): Promise<void> {
  const verifierId = currentVerifierId(request, response);
  if (!verifierId) return;
  response.status(200).json(await listVerificationHistory(verifierId));
}

export async function historyDetails(request: Request, response: Response): Promise<void> {
  const verifierId = currentVerifierId(request, response);
  const recordId = routeId(request, 'recordId', response);
  if (!verifierId || !recordId) return;
  response.status(200).json(await getVerificationHistory(verifierId, recordId));
}

export async function downloadDocument(request: Request, response: Response): Promise<void> {
  const documentId = routeId(request, 'documentId', response);
  if (!documentId) return;
  const file = await getVerifierDocument(documentId);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', file.contentType);
  response.download(file.absolutePath, file.fileName, (error) => {
    if (error && !response.headersSent) {
      response.status(404).json({ error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document file is unavailable.' } });
    }
  });
}
