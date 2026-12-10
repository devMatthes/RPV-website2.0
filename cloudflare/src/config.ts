import { HttpError } from './http.ts';
// Secrets supplement Wrangler-generated resource types; none live in config or Git.
export type WorkerEnv = Env & { APP_SECRET?: string; GOOGLE_PLACES_API_KEY?: string; ADMIN_EMAIL?: string; TURNSTILE_SECRET?: string; GITHUB_DISPATCH_TOKEN?: string; RECOVERY_MODE?: string; RESEND_API_KEY?: string; ALERT_EMAIL_TO?: string; ALERT_EMAIL_FROM?: string };
export function secret(env: WorkerEnv): string {
  if (!env.APP_SECRET || env.APP_SECRET.length < 32) throw new HttpError(503, 'Usługa nie jest jeszcze uruchomiona.');
  return env.APP_SECRET;
}
export function allowedOrigins(env: WorkerEnv): Set<string> {
  return new Set(env.PUBLIC_ORIGINS.split(',').filter(Boolean));
}
export function enabled(env: WorkerEnv): boolean { return env.SUBMISSIONS_ENABLED === 'true' && !!env.APP_SECRET && env.APP_SECRET.length >= 32 && (env.ENVIRONMENT === 'local' || !!env.TURNSTILE_SECRET); }
