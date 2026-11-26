import { UserRole } from './role.model';

export type RegistrationStatus = 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  organizationId?: string;
  registrationStatus: RegistrationStatus;
  createdAt: string;
  updatedAt: string;
}
