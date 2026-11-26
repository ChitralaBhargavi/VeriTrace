export interface Notification {
  id: string;
  recipientUserId: string;
  type: 'registration' | 'product' | 'verification' | 'system';
  title: string;
  message: string;
  readAt?: string;
  createdAt: string;
}
