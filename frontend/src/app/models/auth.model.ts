export type ApiUserRole =
  | 'ORGANIZATION_ADMIN'
  | 'SUPPLIER'
  | 'THIRD_PARTY_VERIFIER'
  | 'SUSTAINABILITY_MANAGER';
export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISABLED';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  companyName?: string;
  role: ApiUserRole;
  accountStatus: AccountStatus;
  createdAt: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface RegistrationResponse {
  message: string;
  user: AuthUser;
}
