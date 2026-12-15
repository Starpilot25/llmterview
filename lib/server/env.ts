import "server-only";

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See SETUP.md.`);
  return v;
}

export function appUrl() {
  return env("APP_URL").replace(/\/+$/, "");
}
