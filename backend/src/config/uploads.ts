import path from 'node:path';

export const privateUploadDirectory = path.resolve(__dirname, '../../private-uploads');
export const maxUploadBytes = 5 * 1024 * 1024;
export const allowedUploadTypes = new Map([
  ['application/pdf', ['.pdf']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/png', ['.png']],
]);
