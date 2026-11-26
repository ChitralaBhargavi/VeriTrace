import { Router } from 'express';
import { productQr, productQrImage } from '../controllers/qr.controller';
import { requireAuthentication } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/async-handler';

export const qrRouter = Router();

qrRouter.use(requireAuthentication);
qrRouter.get('/products/:productId', asyncHandler(productQr));
qrRouter.get('/products/:productId/image', asyncHandler(productQrImage));
