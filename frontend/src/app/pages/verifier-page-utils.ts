import { HttpErrorResponse } from '@angular/common/http';

export function verifierErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { error?: { message?: unknown } } | null;
    if (typeof body?.error?.message === 'string') return body.error.message;
    if (error.status === 0) return 'Cannot reach the VeriTrace API. Check that the backend is running.';
  }
  return fallback;
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
