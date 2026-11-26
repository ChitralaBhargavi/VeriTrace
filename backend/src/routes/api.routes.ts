import { Router } from 'express';
import { healthRouter } from './health.routes';
import { authRouter } from './auth.routes';
import { adminRouter } from './admin.routes';
import { supplierRouter } from './supplier.routes';
import { verifierRouter } from './verifier.routes';
import { managerRouter } from './manager.routes';
import { qrRouter } from './qr.routes';
import { publicRouter } from './public.routes';
import { notificationRouter } from './notification.routes';

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/supplier', supplierRouter);
apiRouter.use('/verifier', verifierRouter);
apiRouter.use('/manager', managerRouter);
apiRouter.use('/qr', qrRouter);
apiRouter.use('/public', publicRouter);
