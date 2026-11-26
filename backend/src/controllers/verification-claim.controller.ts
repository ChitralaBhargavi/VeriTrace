import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  decideAssignedClaim,
  getAdminVerificationClaim,
  getAdminClaimDocument,
  getAssignedClaimDocument,
  getAssignedVerificationClaim,
  listAdminVerificationClaims,
  listAssignedVerificationClaims,
  listNotifications,
  listSupplierVerificationClaims,
  markNotificationRead,
  resubmitVerificationClaim,
  startAssignedClaimReview,
  submitVerificationClaim,
} from '../services/verification-claim.service';

type ClaimStatus =
  | 'PENDING_ASSIGNMENT'
  | 'ASSIGNED'
  | 'IN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMITTED';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function currentUserId(request: Request, response: Response): string | null {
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

export async function submitProductVerification(request: Request, response: Response): Promise<void> {
  const supplierId = currentUserId(request, response);
  const productId = routeId(request, 'productId', response);
  if (!supplierId || !productId) return;
  const claim = await submitVerificationClaim(supplierId, productId);
  response.status(201).json({ message: 'Product submitted to the Third-Party Verifier review queue.', claim });
}

export async function supplierVerificationClaims(request: Request, response: Response): Promise<void> {
  const supplierId = currentUserId(request, response);
  if (!supplierId) return;
  response.status(200).json(await listSupplierVerificationClaims(supplierId));
}

export async function supplierResubmitVerificationClaim(request: Request, response: Response): Promise<void> {
  const supplierId = currentUserId(request, response);
  const claimId = routeId(request, 'claimId', response);
  if (!supplierId || !claimId) return;
  const claim = await resubmitVerificationClaim(supplierId, claimId);
  response.status(200).json({ message: 'Verification claim resubmitted to the verifier review queue.', claim });
}

export async function adminVerificationClaims(request: Request, response: Response): Promise<void> {
  const rawStatus = request.query['status'];
  const statuses: ClaimStatus[] = ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMITTED'];
  if (rawStatus !== undefined && (typeof rawStatus !== 'string' || !statuses.includes(rawStatus as ClaimStatus))) {
    invalid(response, 'Select a valid verification claim status.');
    return;
  }
  response.status(200).json(await listAdminVerificationClaims(rawStatus as ClaimStatus | undefined));
}

export async function adminVerificationClaimDetails(request: Request, response: Response): Promise<void> {
  const claimId = routeId(request, 'claimId', response);
  if (!claimId) return;
  response.status(200).json(await getAdminVerificationClaim(claimId));
}

export async function adminClaimDocument(request: Request, response: Response): Promise<void> {
  const claimId = routeId(request, 'claimId', response);
  const documentId = routeId(request, 'documentId', response);
  if (!claimId || !documentId) return;
  const file = await getAdminClaimDocument(claimId, documentId);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', file.contentType);
  response.download(file.absolutePath, file.fileName, (error) => {
    if (error && !response.headersSent) {
      response.status(404).json({ error: { code: 'DOCUMENT_NOT_FOUND', message: 'Evidence file is unavailable.' } });
    }
  });
}

export async function verifierAssignedClaims(request: Request, response: Response): Promise<void> {
  const verifierId = currentUserId(request, response);
  const rawStatus = request.query['status'];
  const statuses: ClaimStatus[] = ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMITTED'];
  if (!verifierId) return;
  if (rawStatus !== undefined && (typeof rawStatus !== 'string' || !statuses.includes(rawStatus as ClaimStatus))) {
    invalid(response, 'Select a valid verification claim status.');
    return;
  }
  response.status(200).json(await listAssignedVerificationClaims(verifierId, rawStatus as ClaimStatus | undefined));
}

export async function verifierClaimDetails(request: Request, response: Response): Promise<void> {
  const verifierId = currentUserId(request, response);
  const claimId = routeId(request, 'claimId', response);
  if (!verifierId || !claimId) return;
  response.status(200).json(await getAssignedVerificationClaim(verifierId, claimId));
}

export async function startClaimReview(request: Request, response: Response): Promise<void> {
  const verifierId = currentUserId(request, response);
  const claimId = routeId(request, 'claimId', response);
  if (!verifierId || !claimId) return;
  response.status(200).json({ message: 'Claim review started.', claim: await startAssignedClaimReview(verifierId, claimId) });
}

export async function decideVerificationClaim(request: Request, response: Response): Promise<void> {
  const verifierId = currentUserId(request, response);
  const claimId = routeId(request, 'claimId', response);
  const body: unknown = request.body;
  if (!verifierId || !claimId) return;
  if (!isRecord(body) || (body['decision'] !== 'VERIFIED' && body['decision'] !== 'REJECTED')) {
    invalid(response, 'Decision must be VERIFIED or REJECTED.');
    return;
  }
  if (typeof body['comments'] !== 'string' || !body['comments'].trim() || body['comments'].trim().length > 4000) {
    invalid(response, 'Review comments are required and must not exceed 4,000 characters.');
    return;
  }
  if (body['decision'] === 'REJECTED' &&
    (typeof body['rejectionReason'] !== 'string' || !body['rejectionReason'].trim() || body['rejectionReason'].trim().length > 2000)) {
    invalid(response, 'A rejection reason is required and must not exceed 2,000 characters.');
    return;
  }
  const claim = await decideAssignedClaim({
    verifierId,
    claimId,
    decision: body['decision'],
    comments: body['comments'].trim(),
    ...(typeof body['rejectionReason'] === 'string' ? { rejectionReason: body['rejectionReason'].trim() } : {}),
  });
  response.status(200).json({ message: `Claim ${body['decision'] === 'VERIFIED' ? 'verified' : 'rejected'}.`, claim });
}

export async function verifierClaimDocument(request: Request, response: Response): Promise<void> {
  const verifierId = currentUserId(request, response);
  const claimId = routeId(request, 'claimId', response);
  const documentId = routeId(request, 'documentId', response);
  if (!verifierId || !claimId || !documentId) return;
  const file = await getAssignedClaimDocument(verifierId, claimId, documentId);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Type', file.contentType);
  response.download(file.absolutePath, file.fileName, (error) => {
    if (error && !response.headersSent) {
      response.status(404).json({ error: { code: 'DOCUMENT_NOT_FOUND', message: 'Evidence file is unavailable.' } });
    }
  });
}

export async function notifications(request: Request, response: Response): Promise<void> {
  const userId = currentUserId(request, response);
  if (!userId) return;
  response.status(200).json(await listNotifications(userId));
}

export async function readNotification(request: Request, response: Response): Promise<void> {
  const userId = currentUserId(request, response);
  const notificationId = routeId(request, 'notificationId', response);
  if (!userId || !notificationId) return;
  const notification = await markNotificationRead(userId, notificationId);
  response.status(200).json({ message: 'Notification marked as read.', notification });
}
