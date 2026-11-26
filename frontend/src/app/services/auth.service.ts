import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AccountStatus, ApiUserRole, AuthUser, LoginResponse, RegistrationResponse } from '../models/auth.model';
import { environment } from '../../environments/environment';

const apiBaseUrl = environment.apiBaseUrl;
const tokenStorageKey = 'veritrace.accessToken';
const userStorageKey = 'veritrace.user';
const validRoles: ApiUserRole[] = [
  'ORGANIZATION_ADMIN',
  'SUPPLIER',
  'THIRD_PARTY_VERIFIER',
  'SUSTAINABILITY_MANAGER',
];
const validStatuses: AccountStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'DISABLED'];

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['id'] === 'string' &&
    typeof candidate['fullName'] === 'string' &&
    typeof candidate['email'] === 'string' &&
    typeof candidate['createdAt'] === 'string' &&
    validRoles.includes(candidate['role'] as ApiUserRole) &&
    validStatuses.includes(candidate['accountStatus'] as AccountStatus)
  );
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUserState = signal<AuthUser | null>(this.readStoredUser());

  readonly currentUser = this.currentUserState.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUserState() !== null && this.getToken() !== null);

  register(input: FormData): Observable<RegistrationResponse> {
    return this.http.post<RegistrationResponse>(`${apiBaseUrl}/auth/register`, input);
  }

  getDemoAccounts(): Observable<Record<ApiUserRole, { email: string; password: string }>> {
    return this.http.get<Record<ApiUserRole, { email: string; password: string }>>(
      `${apiBaseUrl}/auth/demo-credentials`,
    );
  }

  login(input: {
    email: string;
    password: string;
    role?: AuthUser['role'];
  }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${apiBaseUrl}/auth/login`, input).pipe(
      tap((result) => {
        localStorage.setItem(tokenStorageKey, result.token);
        localStorage.setItem(userStorageKey, JSON.stringify(result.user));
        this.currentUserState.set(result.user);
      }),
    );
  }

  getToken(): string | null {
    return localStorage.getItem(tokenStorageKey);
  }

  logout(): void {
    localStorage.removeItem(tokenStorageKey);
    localStorage.removeItem(userStorageKey);
    this.currentUserState.set(null);
  }

  private readStoredUser(): AuthUser | null {
    const storedUser = localStorage.getItem(userStorageKey);
    const storedToken = localStorage.getItem(tokenStorageKey);
    if (!storedUser || !storedToken) {
      localStorage.removeItem(tokenStorageKey);
      localStorage.removeItem(userStorageKey);
      return null;
    }

    try {
      const parsedUser: unknown = JSON.parse(storedUser);
      if (isAuthUser(parsedUser)) {
        return parsedUser;
      }
    } catch {
      console.warn('Discarding malformed saved VeriTrace session data.');
    }

    console.warn('Discarding invalid saved VeriTrace session data.');
    localStorage.removeItem(tokenStorageKey);
    localStorage.removeItem(userStorageKey);
    return null;
  }
}
