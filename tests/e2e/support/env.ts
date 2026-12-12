/**
 * Where the suite points, and who it logs in as.
 *
 * scripts/e2e.sh sets the URLs. The owner is created by the backend's
 * `php artisan e2e:reset-tenant` (ResetE2eTenantCommand): keep the two in
 * step.
 */
export const TENANT = process.env.E2E_TENANT ?? 'e2e';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8006/api/admin';

/** The customer platform (root docs/29) and the Mailpit it sends through; used by portal.spec.ts only. */
export const PLATFORM_URL = process.env.E2E_PLATFORM_URL ?? 'http://localhost:8010';
export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

export const OWNER = { email: 'owner@e2e.test', password: 'password123' };

/** The panel resolves the tenant from ?tenant= on plain localhost. */
export const withTenant = (path: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}tenant=${encodeURIComponent(TENANT)}`;

/** A suffix that keeps names unique within one run, for readable failures. */
export const unique = (): string => Date.now().toString(36);
