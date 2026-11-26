import { Router } from 'express';
import { notifications, readNotification } from '../controllers/verification-claim.controller';
import { requireAuthentication } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/async-handler';

export const notificationRouter = Router();

notificationRouter.use(requireAuthentication);
notificationRouter.get('/', asyncHandler(notifications));
notificationRouter.patch('/:notificationId/read', asyncHandler(readNotification));
