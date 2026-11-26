import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { UserModel, UserRole } from '../models';

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

const userRoles: UserRole[] = [
  'ORGANIZATION_ADMIN',
  'SUPPLIER',
  'THIRD_PARTY_VERIFIER',
  'SUSTAINABILITY_MANAGER',
];

export async function requireAuthentication(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const authorization = request.header('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;

  if (!token) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return;
  }

  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    response.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'The access token is invalid or expired.' } });
    return;
  }

  if (
    typeof payload === 'string' ||
    typeof payload.sub !== 'string' ||
    !userRoles.includes(payload.role as UserRole)
  ) {
    response.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'The access token is invalid.' } });
    return;
  }

  try {
    const user = await UserModel.findById(payload.sub).select('role accountStatus').lean();
    if (!user || user.accountStatus !== 'APPROVED' || user.role !== payload.role) {
      response.status(401).json({ error: { code: 'ACCOUNT_NOT_ACTIVE', message: 'This account is not active.' } });
      return;
    }

    request.auth = { userId: payload.sub, role: user.role };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!request.auth) {
      response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
      return;
    }

    if (!roles.includes(request.auth.role)) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this resource.' } });
      return;
    }

    next();
  };
}
