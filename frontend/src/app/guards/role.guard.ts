import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ApiUserRole } from '../models/auth.model';
import { AuthService } from '../services/auth.service';

export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const requiredRole = route.data['role'] as ApiUserRole | undefined;
  const user = auth.currentUser();

  if (user && requiredRole && user.role === requiredRole) {
    return true;
  }

  if (user) {
    const dashboardPaths: Record<ApiUserRole, string> = {
      ORGANIZATION_ADMIN: '/admin',
      SUPPLIER: '/supplier',
      THIRD_PARTY_VERIFIER: '/verifier',
      SUSTAINABILITY_MANAGER: '/manager',
    };
    return router.parseUrl(dashboardPaths[user.role]);
  }

  return router.parseUrl('/login');
};
