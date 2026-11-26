import { Router } from 'express';
import {
  addClaim,
  createProduct,
  dashboard,
  deleteProduct,
  documents,
  downloadDocument,
  editClaim,
  getProfile,
  productDetails,
  products,
  putProfile,
  removeClaim,
  removeDocument,
  submit,
  updateProduct,
  uploadDocument,
} from '../controllers/supplier.controller';
import { requireAuthentication, requireRoles } from '../middleware/auth.middleware';
import { uploadSingleDocument } from '../middleware/upload.middleware';
import { asyncHandler } from '../utils/async-handler';
import { analytics } from '../controllers/analytics.controller';
import { saveSupplierAssessment, supplierAssessment } from '../controllers/carbon.controller';
import {
  submitProductVerification,
  supplierResubmitVerificationClaim,
  supplierVerificationClaims,
} from '../controllers/verification-claim.controller';

export const supplierRouter = Router();

supplierRouter.use(requireAuthentication, requireRoles('SUPPLIER'));
supplierRouter.get('/dashboard', asyncHandler(dashboard));
supplierRouter.get('/verification-claims', asyncHandler(supplierVerificationClaims));
supplierRouter.post('/verification-claims/:claimId/resubmit', asyncHandler(supplierResubmitVerificationClaim));
supplierRouter.get('/analytics', asyncHandler(analytics));
supplierRouter.get('/profile', asyncHandler(getProfile));
supplierRouter.put('/profile', asyncHandler(putProfile));
supplierRouter.get('/products', asyncHandler(products));
supplierRouter.post('/products', asyncHandler(createProduct));
supplierRouter.get('/products/:productId', asyncHandler(productDetails));
supplierRouter.get('/products/:productId/carbon', asyncHandler(supplierAssessment));
supplierRouter.put('/products/:productId/carbon', asyncHandler(saveSupplierAssessment));
supplierRouter.put('/products/:productId', asyncHandler(updateProduct));
supplierRouter.delete('/products/:productId', asyncHandler(deleteProduct));
supplierRouter.post('/products/:productId/submit', asyncHandler(submit));
supplierRouter.post('/products/:productId/verification-claims', asyncHandler(submitProductVerification));
supplierRouter.post('/products/:productId/claims', asyncHandler(addClaim));
supplierRouter.put('/products/:productId/claims/:claimId', asyncHandler(editClaim));
supplierRouter.delete('/products/:productId/claims/:claimId', asyncHandler(removeClaim));
supplierRouter.post(
  '/products/:productId/documents',
  uploadSingleDocument.single('file'),
  asyncHandler(uploadDocument),
);
supplierRouter.get('/products/:productId/documents', asyncHandler(documents));
supplierRouter.delete(
  '/products/:productId/documents/:documentId',
  asyncHandler(removeDocument),
);
supplierRouter.get('/documents/:documentId', asyncHandler(downloadDocument));
