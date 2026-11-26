import assert from 'node:assert/strict';
import { config } from '../config/env';

const apiUrl = process.env['API_URL'] ?? `http://localhost:${config.port}/api`;
const expectedAccounts = [
  { role: 'ORGANIZATION_ADMIN', path: '/admin/dashboard', analytics: '/admin/analytics' },
  { role: 'SUPPLIER', path: '/supplier/dashboard', analytics: '/supplier/analytics' },
  { role: 'THIRD_PARTY_VERIFIER', path: '/verifier/dashboard', analytics: '/verifier/analytics' },
  { role: 'SUSTAINABILITY_MANAGER', path: '/manager/dashboard', analytics: '/manager/analytics' },
] as const;
type DemoRole = (typeof expectedAccounts)[number]['role'];
type DemoCredentials = Record<DemoRole, { email: string; password: string }>;
let passedChecks = 0;

async function request(
  path: string,
  token?: string,
): Promise<{ status: number; body: Record<string, unknown> | DemoCredentials }> {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown> | DemoCredentials,
  };
}

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passedChecks += 1;
  console.info(`PASS ${name}`);
}

async function run(): Promise<void> {
  if (!config.demoLoginEnabled) {
    throw new Error('Enable DEMO_LOGIN_ENABLED=true in the non-production backend environment.');
  }
  const credentialsResponse = await request('/auth/demo-credentials');
  check('Development demo credentials endpoint returns configured role accounts', credentialsResponse.status === 200);
  const credentials = credentialsResponse.body as DemoCredentials;
  const tokens = new Map<DemoRole, string>();
  for (const account of expectedAccounts) {
    const unauthenticated = await request(account.analytics);
    check(`Unauthenticated requests cannot access ${account.role} analytics`, unauthenticated.status === 401);
  }

  for (const account of expectedAccounts) {
    const login = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials[account.role], role: account.role }),
    });
    const result = await login.json() as {
      token?: string;
      user?: { email: string; role: DemoRole; accountStatus: string };
    };
    check(
      `${account.role} demo account signs in and receives an approved session`,
      login.status === 200 &&
        typeof result.token === 'string' &&
        result.user?.email === credentials[account.role].email &&
        result.user.role === account.role &&
        result.user.accountStatus === 'APPROVED',
    );
    if (!result.token) throw new Error(`The ${account.role} login response did not contain a JWT.`);
    tokens.set(account.role, result.token);

    const identity = await request('/auth/protected', result.token);
    check(
      `${account.role} JWT resolves its authenticated role`,
      identity.status === 200 &&
        (identity.body as Record<string, unknown>)['role'] === account.role,
    );
    const dashboard = await request(account.path, result.token);
    check(`${account.role} JWT can access its own dashboard API`, dashboard.status === 200);
    const analytics = await request(account.analytics, result.token);
    const analyticsData = analytics.body as Record<string, unknown>;
    const products = analyticsData['products'] as Array<Record<string, unknown>> | undefined;
    check(
      `${account.role} can access role-scoped dashboard analytics`,
      analytics.status === 200 &&
        analyticsData['role'] === account.role &&
        Array.isArray(products) &&
        !('documents' in analyticsData) &&
        !('storageKey' in analyticsData),
    );
    if (account.role === 'SUPPLIER') {
      check(
        'Supplier analytics are restricted to its own GreenLeaf products',
        (products ?? []).every((product) => product['supplier'] === 'GreenLeaf Manufacturing Pvt. Ltd.'),
      );
      const supplierProducts = await request('/supplier/products', result.token);
      const greenLeaf = Array.isArray(supplierProducts.body)
        ? supplierProducts.body.find((product) => product['name'] === 'Recycled Paper Packaging')
        : undefined;
      check('Supplier can see the seeded GreenLeaf demonstration product', Boolean(greenLeaf));
    }
  }

  const verifierToken = tokens.get('THIRD_PARTY_VERIFIER');
  const managerToken = tokens.get('SUSTAINABILITY_MANAGER');
  const adminToken = tokens.get('ORGANIZATION_ADMIN');
  if (!verifierToken || !managerToken || !adminToken) throw new Error('A demo role session is unavailable.');

  const roleDashboards = expectedAccounts.map((account) => ({
    role: account.role,
    path: account.path,
    analytics: account.analytics,
  }));
  for (const account of expectedAccounts) {
    for (const dashboard of roleDashboards) {
      if (account.role === dashboard.role) continue;
      const forbidden = await request(dashboard.path, tokens.get(account.role));
      check(`${account.role} cannot access ${dashboard.role} dashboard APIs`, forbidden.status === 403);
      const analyticsForbidden = await request(dashboard.analytics, tokens.get(account.role));
      check(`${account.role} cannot access ${dashboard.role} analytics APIs`, analyticsForbidden.status === 403);
    }
  }
  console.info(`Demo login and analytics integration checks completed: ${passedChecks} passed, 0 failed.`);
}

void run().catch((error: unknown) => {
  console.error('Demo login integration checks failed:', error);
  process.exitCode = 1;
});
