export type UserRole = 'admin' | 'supplier' | 'verifier' | 'manager';

export interface NavigationItem {
  label: string;
  path: string;
}

export interface RoleDefinition {
  key: UserRole;
  apiRole:
    | 'ORGANIZATION_ADMIN'
    | 'SUPPLIER'
    | 'THIRD_PARTY_VERIFIER'
    | 'SUSTAINABILITY_MANAGER';
  title: string;
  shortTitle: string;
  description: string;
  dashboardTitle: string;
  dashboardDescription: string;
  organization: string;
  navigation: NavigationItem[];
}
