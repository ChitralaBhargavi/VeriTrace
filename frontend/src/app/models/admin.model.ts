import { AccountStatus, ApiUserRole, AuthUser } from './auth.model';

export interface AdminUser extends AuthUser {
  companyName?: string;
  requestedRole?: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
  applicationStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  organizationName?: string;
  submittedAt?: string;
  documentCount?: number;
}

export interface AdminRegistration extends AdminUser {
  requestedRole: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
  applicationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  organizationName: string;
  submittedAt: string;
  documentCount: number;
  reviewedAt?: string;
}

export interface RegistrationDetails {
  user: AdminUser;
  application: {
    requestedRole: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
    organizationName: string;
    profile: Record<string, unknown>;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    submittedAt: string;
    reviewedBy?: { id?: string; fullName: string; email: string };
    reviewedAt?: string;
    rejectionReason?: string;
    internalReviewNote?: string;
    emailStatus?: 'NOT_CONFIGURED' | 'SENT' | 'FAILED';
    emailError?: string;
  };
  documents: Array<{
    id: string;
    fileName: string;
    contentType: string;
    size: number;
    category: string;
    uploadedAt: string;
  }>;
}

export interface DashboardCounts {
  totalUsers: number;
  pendingRegistrations: number;
  approvedUsers: number;
  rejectedUsers: number;
  totalSuppliers: number;
  totalProducts: number;
  productsPendingVerification: number;
}

export interface AdminDashboard {
  counts: DashboardCounts;
  recentlyRegisteredUsers: AdminUser[];
}

export type AdminActivityType =
  | 'SUPPLIER_REGISTERED'
  | 'ACCOUNT_APPROVED'
  | 'ACCOUNT_REJECTED'
  | 'VERIFIER_CREATED'
  | 'MANAGER_CREATED'
  | 'ACCOUNT_ACTIVATED'
  | 'ACCOUNT_DEACTIVATED';

export interface AdminActivity {
  id: string;
  type: AdminActivityType;
  targetName: string;
  targetEmail: string;
  details: string;
  createdAt: string;
}

export interface AdminProduct {
  id: string;
  name: string;
  supplier: string;
  submittedAt: string | null;
  status: string;
  verificationStatus: 'ACCEPTED' | 'REJECTED' | 'PENDING' | 'REVISION_REQUIRED' | 'NOT_SUBMITTED';
  qrActive: boolean;
}

export interface AdminUserFilters {
  search?: string;
  role?: ApiUserRole;
  accountStatus?: AccountStatus;
}
