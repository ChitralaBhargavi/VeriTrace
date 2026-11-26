import { Request, Response } from 'express';
import { getRoleAnalytics } from '../services/analytics.service';

export async function analytics(request: Request, response: Response): Promise<void> {
  const auth = request.auth;
  if (!auth) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return;
  }
  response.status(200).json(await getRoleAnalytics(auth.role, auth.userId));
}
