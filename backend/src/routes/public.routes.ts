import { Router } from 'express';
import { publicProduct, publicProductImage } from '../controllers/qr.controller';
import { asyncHandler } from '../utils/async-handler';

export const publicRouter = Router();

publicRouter.get('/products/:publicId', asyncHandler(publicProduct));
publicRouter.get('/products/:publicId/image', asyncHandler(publicProductImage));
