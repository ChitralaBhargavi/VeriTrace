import { Router } from 'express';
import {
  activity,
  approveRegistration,
  createUser,
  dashboard,
  products,
  registrations,
  registrationDetails,
  registrationDocument,
  rejectRegistration,
  updateUserStatus,
  users,
} from '../controllers/admin.controller';
import {
  adminVerificationClaimDetails,
  adminVerificationClaims,
  adminClaimDocument,
} from '../controllers/verification-claim.controller';
import { requireAuthentication, requireRoles } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/async-handler';
import { analytics } from '../controllers/analytics.controller';

export const adminRouter = Router();

adminRouter.use(requireAuthentication, requireRoles('ORGANIZATION_ADMIN'));
adminRouter.get('/dashboard', asyncHandler(dashboard));
adminRouter.get('/analytics', asyncHandler(analytics));
adminRouter.get('/users', asyncHandler(users));
adminRouter.get('/registrations', asyncHandler(registrations));
adminRouter.get('/registrations/:userId', asyncHandler(registrationDetails));
adminRouter.get('/registrations/:userId/documents/:documentId', asyncHandler(registrationDocument));
adminRouter.patch('/users/:userId/approve', asyncHandler(approveRegistration));
adminRouter.patch('/users/:userId/reject', asyncHandler(rejectRegistration));
adminRouter.patch('/users/:userId/status', asyncHandler(updateUserStatus));
adminRouter.post('/users', asyncHandler(createUser));
adminRouter.get('/products', asyncHandler(products));
adminRouter.get('/activity', asyncHandler(activity));
adminRouter.get('/verification-claims', asyncHandler(adminVerificationClaims));
adminRouter.get('/verification-claims/:claimId/documents/:documentId', asyncHandler(adminClaimDocument));
adminRouter.get('/verification-claims/:claimId', asyncHandler(adminVerificationClaimDetails));
