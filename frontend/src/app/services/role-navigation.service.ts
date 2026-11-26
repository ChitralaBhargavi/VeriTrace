import { Injectable } from '@angular/core';
import { RoleDefinition, UserRole } from '../models/role.model';

const roleDefinitions: Record<UserRole, RoleDefinition> = {
  admin: {
    key: 'admin',
    apiRole: 'ORGANIZATION_ADMIN',
    title: 'Organization Admin',
    shortTitle: 'Admin',
    description: 'Manage platform access and oversee activity.',
    dashboardTitle: 'Platform overview',
    dashboardDescription:
      'A central workspace for registrations, organizations and platform activity.',
    organization: 'VeriTrace platform',
    navigation: [
      { label: 'Overview', path: '/admin' },
      { label: 'User Registrations', path: '/admin/registrations' },
      { label: 'Suppliers', path: '/admin/suppliers' },
      { label: 'Third-Party Verifiers', path: '/admin/verifiers' },
      { label: 'Sustainability Managers', path: '/admin/managers' },
      { label: 'All Products', path: '/admin/products' },
      { label: 'Verification Requests', path: '/admin/verification-requests' },
      { label: 'Platform Activity', path: '/admin/activity' },
      { label: 'Notifications', path: '/admin/notifications' },
    ],
  },
  supplier: {
    key: 'supplier',
    apiRole: 'SUPPLIER',
    title: 'Supplier',
    shortTitle: 'Supplier',
    description: 'Prepare product information for independent review.',
    dashboardTitle: 'Supplier workspace',
    dashboardDescription:
      'Create product records, organize supporting information and follow review progress.',
    organization: 'Supplier account',
    navigation: [
      { label: 'Overview', path: '/supplier' },
      { label: 'Company Profile', path: '/supplier/profile' },
      { label: 'My Products', path: '/supplier/products' },
      { label: 'Add New Product', path: '/supplier/products/new' },
      { label: 'Sustainability Claims', path: '/supplier/claims' },
      { label: 'Documents', path: '/supplier/documents' },
      { label: 'Submission Status', path: '/supplier/status' },
      { label: 'Verification Claims', path: '/supplier/verification-claims' },
      { label: 'Notifications', path: '/supplier/notifications' },
    ],
  },
  verifier: {
    key: 'verifier',
    apiRole: 'THIRD_PARTY_VERIFIER',
    title: 'Third-Party Verifier',
    shortTitle: 'Verifier',
    description: 'Review product evidence and record independent decisions.',
    dashboardTitle: 'Verification workspace',
    dashboardDescription:
      'Review submitted products, assess claim evidence and keep a clear decision history.',
    organization: 'Independent verification',
    navigation: [
      { label: 'Overview', path: '/verifier' },
      { label: 'Submitted Products', path: '/verifier/products' },
      { label: 'Pending Reviews', path: '/verifier/pending' },
      { label: 'Verification Claims', path: '/verifier/claims' },
      { label: 'Accepted Products', path: '/verifier/accepted' },
      { label: 'Rejected Products', path: '/verifier/rejected' },
      { label: 'Revision Requests', path: '/verifier/revisions' },
      { label: 'Verification History', path: '/verifier/history' },
      { label: 'Notifications', path: '/verifier/notifications' },
    ],
  },
  manager: {
    key: 'manager',
    apiRole: 'SUSTAINABILITY_MANAGER',
    title: 'Sustainability Manager',
    shortTitle: 'Manager',
    description: 'Explore product sustainability information and outcomes.',
    dashboardTitle: 'Product intelligence',
    dashboardDescription:
      'Browse product information and verification outcomes in a read-only workspace.',
    organization: 'Sustainability team',
    navigation: [
      { label: 'Overview', path: '/manager' },
      { label: 'Product Catalogue', path: '/manager/catalogue' },
      { label: 'Accepted Products', path: '/manager/accepted' },
      { label: 'Rejected Products', path: '/manager/rejected' },
      { label: 'Pending Products', path: '/manager/pending' },
      { label: 'Product Details', path: '/manager/products' },
      { label: 'QR Scanner', path: '/manager/qr-scanner' },
      { label: 'Notifications', path: '/manager/notifications' },
    ],
  },
};

@Injectable({ providedIn: 'root' })
export class RoleNavigationService {
  getRole(role: UserRole): RoleDefinition {
    return roleDefinitions[role];
  }

  getRoleFromRoute(value: unknown): RoleDefinition {
    if (
      typeof value === 'string' &&
      Object.prototype.hasOwnProperty.call(roleDefinitions, value)
    ) {
      return roleDefinitions[value as UserRole];
    }

    if (typeof value === 'string') {
      const role = Object.values(roleDefinitions).find((definition) => definition.apiRole === value);
      if (role) {
        return role;
      }
    }

    throw new Error(`Unknown VeriTrace role in route configuration: ${String(value)}`);
  }
}
