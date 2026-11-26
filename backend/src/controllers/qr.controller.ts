import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  getAuthorizedProductQr,
  getProductQrPng,
  getPublicProduct,
  getPublicProductImage,
} from '../services/qr.service';

function routeParam(request: Request, key: string, response: Response): string | null {
  const value = request.params[key];
  if (typeof value !== 'string' || (key !== 'publicId' && !Types.ObjectId.isValid(value))) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: `A valid ${key} is required.` } });
    return null;
  }
  return value;
}

export async function productQr(request: Request, response: Response): Promise<void> {
  const productId = routeParam(request, 'productId', response);
  if (!productId || !request.auth) return;
  response.status(200).json(await getAuthorizedProductQr(productId, request.auth.userId, request.auth.role));
}

export async function productQrImage(request: Request, response: Response): Promise<void> {
  const productId = routeParam(request, 'productId', response);
  if (!productId || !request.auth) return;
  const file = await getProductQrPng(productId, request.auth.userId, request.auth.role);
  response.setHeader('Content-Type', 'image/png');
  response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.status(200).send(file.image);
}

export async function publicProduct(request: Request, response: Response): Promise<void> {
  const publicId = routeParam(request, 'publicId', response);
  if (!publicId) return;
  response.setHeader('Cache-Control', 'no-store');
  response.status(200).json(await getPublicProduct(publicId));
}

export async function publicProductImage(request: Request, response: Response): Promise<void> {
  const publicId = routeParam(request, 'publicId', response);
  if (!publicId) return;
  const file = await getPublicProductImage(publicId);
  response.setHeader('Content-Type', file.contentType);
  response.setHeader('Content-Disposition', `inline; filename="${file.fileName.replace(/["\\]/g, '_')}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.sendFile(file.absolutePath);
}
