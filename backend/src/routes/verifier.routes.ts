import { Router } from 'express';
import {
  claimDecision,
  dashboard,
  downloadDocument,
  history,
  historyDetails,
  productDecision,
  productDetails,
  products,
  startReview,
} from '../controllers/verifier.controller';
import { requireAuthentication, requireRoles } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/async-handler';
import { analytics } from '../controllers/analytics.controller';
import { reviewAssessment, verifierAssessment } from '../controllers/carbon.controller';
import {
  decideVerificationClaim,
  verifierAssignedClaims,
  verifierClaimDetails,
  verifierClaimDocument,
  startClaimReview,
} from '../controllers/verification-claim.controller';

export const verifierRouter = Router();

verifierRouter.use(requireAuthentication, requireRoles('THIRD_PARTY_VERIFIER'));
verifierRouter.get('/dashboard', asyncHandler(dashboard));
verifierRouter.get('/claims', asyncHandler(verifierAssignedClaims));
verifierRouter.get('/claims/:claimId', asyncHandler(verifierClaimDetails));
verifierRouter.post('/claims/:claimId/start', asyncHandler(startClaimReview));
verifierRouter.post('/claims/:claimId/decision', asyncHandler(decideVerificationClaim));
verifierRouter.get('/claims/:claimId/documents/:documentId', asyncHandler(verifierClaimDocument));
verifierRouter.get('/analytics', asyncHandler(analytics));
verifierRouter.get('/products', asyncHandler(products));
verifierRouter.get('/products/:productId', asyncHandler(productDetails));
verifierRouter.get('/products/:productId/carbon', asyncHandler(verifierAssessment));
verifierRouter.post('/products/:productId/carbon/decision', asyncHandler(reviewAssessment));
verifierRouter.post('/products/:productId/start-review', asyncHandler(startReview));
verifierRouter.patch('/products/:productId/claims/:claimId/decision', asyncHandler(claimDecision));
verifierRouter.post('/products/:productId/decision', asyncHandler(productDecision));
verifierRouter.get('/history', asyncHandler(history));
verifierRouter.get('/history/:recordId', asyncHandler(historyDetails));
verifierRouter.get('/documents/:documentId', asyncHandler(downloadDocument));
