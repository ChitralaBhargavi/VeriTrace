import { ErrorRequestHandler } from 'express';
import multer from 'multer';

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof multer.MulterError) {
    const statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    response.status(statusCode).json({
      error: {
        code: error.code,
        message:
          error.code === 'LIMIT_FILE_SIZE'
            ? 'The uploaded file exceeds the 5 MB limit.'
            : 'The upload request is invalid.',
      },
    });
    return;
  }

  if (typeof error === 'object' && error !== null && 'statusCode' in error && 'message' in error) {
    const apiError = error as { statusCode: number; code?: string; message: string };
    if (apiError.statusCode >= 400 && apiError.statusCode < 500) {
      response.status(apiError.statusCode).json({
        error: { code: apiError.code ?? 'REQUEST_ERROR', message: apiError.message },
      });
      return;
    }
  }

  console.error('Unhandled API error:', error);
  response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
  });
};
