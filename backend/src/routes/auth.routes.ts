import { Router } from 'express';
import { asyncHandler } from '../utils/async-handler';
import {
  authenticate,
  changeSupplierStatus,
  createManagedAccount,
  demoCredentials,
  getAuthenticatedUser,
  register,
} from '../controllers/auth.controller';
import { requireAuthentication, requireRoles } from '../middleware/auth.middleware';
import { uploadRegistrationDocuments } from '../middleware/upload.middleware';

export const authRouter = Router();

authRouter.post('/register', uploadRegistrationDocuments.array('documents', 12), asyncHandler(register));
authRouter.post('/login', asyncHandler(authenticate));
authRouter.get('/demo-credentials', demoCredentials);
authRouter.get('/protected', requireAuthentication, getAuthenticatedUser);
authRouter.post(
  '/admin/users',
  requireAuthentication,
  requireRoles('ORGANIZATION_ADMIN'),
  asyncHandler(createManagedAccount),
);
authRouter.get(
  '/admin/protected',
  requireAuthentication,
  requireRoles('ORGANIZATION_ADMIN'),
  getAuthenticatedUser,
);
authRouter.get(
  '/verifier/protected',
  requireAuthentication,
  requireRoles('THIRD_PARTY_VERIFIER'),
  getAuthenticatedUser,
);
authRouter.patch(
  '/admin/suppliers/:userId/status',
  requireAuthentication,
  requireRoles('ORGANIZATION_ADMIN'),
  asyncHandler(changeSupplierStatus),
);
