import multer from 'multer';
import path from 'node:path';
import { allowedUploadTypes, maxUploadBytes } from '../config/uploads';

export const uploadSingleDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1 },
  fileFilter: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const expectedExtensions = allowedUploadTypes.get(file.mimetype);
    if (!expectedExtensions || !expectedExtensions.includes(extension)) {
      callback(Object.assign(new Error('Upload a PDF, JPG, JPEG or PNG file with a matching file type.'), {
        statusCode: 400,
        code: 'UNSUPPORTED_FILE_TYPE',
      }));
      return;
    }
    callback(null, true);
  },
});

export const uploadRegistrationDocuments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 12 },
  fileFilter: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const expectedExtensions = allowedUploadTypes.get(file.mimetype);
    if (!expectedExtensions || !expectedExtensions.includes(extension)) {
      callback(Object.assign(new Error('Upload a PDF, JPG, JPEG or PNG file with a matching file type.'), {
        statusCode: 400,
        code: 'UNSUPPORTED_FILE_TYPE',
      }));
      return;
    }
    callback(null, true);
  },
});
