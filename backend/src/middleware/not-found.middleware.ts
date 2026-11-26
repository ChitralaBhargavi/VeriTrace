import { Request, Response } from 'express';

export function notFound(_request: Request, response: Response): void {
  response.status(404).json({
    status: 'error',
    message: 'Route not found',
  });
}
