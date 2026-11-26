import { Router } from 'express';
import {
  dashboard,
  downloadDocument,
  productDetails,
  products,
} from '../controllers/manager.controller';
import { requireAuthentication, requireRoles } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/async-handler';
import { analytics } from '../controllers/analytics.controller';

export const managerRouter = Router();

managerRouter.use(requireAuthentication, requireRoles('SUSTAINABILITY_MANAGER'));
managerRouter.get('/dashboard', asyncHandler(dashboard));
managerRouter.get('/analytics', asyncHandler(analytics));
managerRouter.get('/products', asyncHandler(products));
managerRouter.get('/products/:productId', asyncHandler(productDetails));
managerRouter.get('/documents/:documentId', asyncHandler(downloadDocument));
