import { Routes } from '@angular/router';
import { RoleLayoutComponent } from './layouts/role-layout.component';
import { LandingPageComponent } from './pages/landing-page.component';
import { LoginSelectionComponent } from './pages/login-selection.component';
import { RegistrationPageComponent } from './pages/registration-page.component';
import { RoleDashboardComponent } from './pages/role-dashboard.component';
import { RoleLoginComponent } from './pages/role-login.component';
import { WorkspacePlaceholderComponent } from './pages/workspace-placeholder.component';
import { authenticatedGuard } from './guards/authenticated.guard';
import { roleGuard } from './guards/role.guard';
import { AdminDashboardComponent } from './pages/admin-dashboard.component';
import { AdminUsersComponent } from './pages/admin-users.component';
import { AdminProductsComponent } from './pages/admin-products.component';
import { AdminActivityComponent } from './pages/admin-activity.component';
import { PublicProductComponent } from './pages/public-product.component';

const roleRoutes: Routes = [
  {
    path: 'admin',
    component: RoleLayoutComponent,
    canActivate: [authenticatedGuard, roleGuard],
    data: { role: 'ORGANIZATION_ADMIN' },
    children: [
      { path: '', component: AdminDashboardComponent },
      { path: 'registrations', component: AdminUsersComponent, data: { adminSection: 'registrations' } },
      { path: 'suppliers', component: AdminUsersComponent, data: { adminSection: 'suppliers' } },
      { path: 'verifiers', component: AdminUsersComponent, data: { adminSection: 'verifiers' } },
      { path: 'managers', component: AdminUsersComponent, data: { adminSection: 'managers' } },
      { path: 'products', component: AdminProductsComponent },
      { path: 'activity', component: AdminActivityComponent },
      {
        path: 'verification-requests',
        loadComponent: () =>
          import('./pages/admin-verification-requests.component').then((module) => module.AdminVerificationRequestsComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./pages/notifications.component').then((module) => module.NotificationsComponent),
      },
      { path: ':section', component: WorkspacePlaceholderComponent },
    ],
  },
  {
    path: 'supplier',
    component: RoleLayoutComponent,
    canActivate: [authenticatedGuard, roleGuard],
    data: { role: 'SUPPLIER' },
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/supplier-dashboard.component').then((module) => module.SupplierDashboardComponent),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./pages/supplier-profile.component').then((module) => module.SupplierProfileComponent),
      },
      {
        path: 'products/new',
        loadComponent: () =>
          import('./pages/supplier-product-form.component').then((module) => module.SupplierProductFormComponent),
      },
      {
        path: 'products',
        loadComponent: () =>
          import('./pages/supplier-products.component').then((module) => module.SupplierProductsComponent),
      },
      {
        path: 'products/:productId/edit',
        loadComponent: () =>
          import('./pages/supplier-product-form.component').then((module) => module.SupplierProductFormComponent),
      },
      {
        path: 'products/:productId/carbon',
        loadComponent: () =>
          import('./pages/supplier-carbon-assessment.component').then((module) => module.SupplierCarbonAssessmentComponent),
      },
      {
        path: 'products/:productId',
        loadComponent: () =>
          import('./pages/supplier-product-details.component').then((module) => module.SupplierProductDetailsComponent),
      },
      {
        path: 'claims',
        loadComponent: () =>
          import('./pages/supplier-claims.component').then((module) => module.SupplierClaimsComponent),
      },
      {
        path: 'verification-claims',
        loadComponent: () =>
          import('./pages/supplier-verification-claims.component').then((module) => module.SupplierVerificationClaimsComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./pages/notifications.component').then((module) => module.NotificationsComponent),
      },
      {
        path: 'documents',
        loadComponent: () =>
          import('./pages/supplier-documents.component').then((module) => module.SupplierDocumentsComponent),
      },
      {
        path: 'status',
        loadComponent: () =>
          import('./pages/supplier-products.component').then((module) => module.SupplierProductsComponent),
        data: { statusOnly: true },
      },
      { path: ':section', component: WorkspacePlaceholderComponent },
    ],
  },
  {
    path: 'verifier',
    component: RoleLayoutComponent,
    canActivate: [authenticatedGuard, roleGuard],
    data: { role: 'THIRD_PARTY_VERIFIER' },
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./pages/verifier-dashboard.component').then((module) => module.VerifierDashboardComponent),
      },
      {
        path: 'products',
        loadComponent: () =>
          import('./pages/verifier-products.component').then((module) => module.VerifierProductsComponent),
      },
      {
        path: 'claims',
        loadComponent: () =>
          import('./pages/verifier-verification-claims.component').then((module) => module.VerifierVerificationClaimsComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./pages/notifications.component').then((module) => module.NotificationsComponent),
      },
      {
        path: 'pending',
        loadComponent: () =>
          import('./pages/verifier-products.component').then((module) => module.VerifierProductsComponent),
        data: { status: 'REVIEW_QUEUE' },
      },
      {
        path: 'accepted',
        loadComponent: () =>
          import('./pages/verifier-products.component').then((module) => module.VerifierProductsComponent),
        data: { status: 'ACCEPTED' },
      },
      {
        path: 'rejected',
        loadComponent: () =>
          import('./pages/verifier-products.component').then((module) => module.VerifierProductsComponent),
        data: { status: 'REJECTED' },
      },
      {
        path: 'revisions',
        loadComponent: () =>
          import('./pages/verifier-products.component').then((module) => module.VerifierProductsComponent),
        data: { status: 'REVISION_REQUIRED' },
      },
      {
        path: 'products/:productId',
        loadComponent: () =>
          import('./pages/verifier-review.component').then((module) => module.VerifierReviewComponent),
      },
      {
        path: 'history',
        loadComponent: () =>
          import('./pages/verifier-history.component').then((module) => module.VerifierHistoryComponent),
      },
      {
        path: 'history/:recordId',
        loadComponent: () =>
          import('./pages/verifier-history-details.component').then((module) => module.VerifierHistoryDetailsComponent),
      },
      { path: ':section', component: WorkspacePlaceholderComponent },
    ],
  },
  {
    path: 'manager',
    component: RoleLayoutComponent,
    canActivate: [authenticatedGuard, roleGuard],
    data: { role: 'SUSTAINABILITY_MANAGER' },
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./pages/manager-dashboard.component').then((module) => module.ManagerDashboardComponent),
      },
      {
        path: 'catalogue',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
      },
      {
        path: 'products',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { title: 'Product details' },
      },
      {
        path: 'accepted',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { status: 'ACCEPTED' },
      },
      {
        path: 'rejected',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { status: 'REJECTED' },
      },
      {
        path: 'pending',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { status: 'PENDING' },
      },
      {
        path: 'under-review',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { status: 'UNDER_REVIEW' },
      },
      {
        path: 'revision-required',
        loadComponent: () =>
          import('./pages/manager-products.component').then((module) => module.ManagerProductsComponent),
        data: { status: 'REVISION_REQUIRED' },
      },
      {
        path: 'products/:productId',
        loadComponent: () =>
          import('./pages/manager-product-details.component').then((module) => module.ManagerProductDetailsComponent),
      },
      {
        path: 'qr-scanner',
        loadComponent: () =>
          import('./pages/manager-qr-scanner.component').then((module) => module.ManagerQrScannerComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./pages/notifications.component').then((module) => module.NotificationsComponent),
      },
      { path: ':section', component: WorkspacePlaceholderComponent },
    ],
  },
];

export const routes: Routes = [
  { path: '', component: LandingPageComponent, pathMatch: 'full' },
  { path: 'login', component: LoginSelectionComponent, pathMatch: 'full' },
  { path: 'login/admin', component: RoleLoginComponent, data: { role: 'admin' } },
  { path: 'login/supplier', component: RoleLoginComponent, data: { role: 'supplier' } },
  { path: 'login/verifier', component: RoleLoginComponent, data: { role: 'verifier' } },
  { path: 'login/manager', component: RoleLoginComponent, data: { role: 'manager' } },
  { path: 'register', component: RegistrationPageComponent },
  { path: 'verify/:publicId', component: PublicProductComponent },
  ...roleRoutes,
  { path: '**', redirectTo: '' },
];
