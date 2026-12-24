// Shared constants for tests that talk to the local Supabase demo stack.
// All literals are the Supabase CLI published defaults for local dev — not secrets.
// Do NOT use in prod.
import jwt from 'jsonwebtoken'
import { getLocalJwtSecret } from './db-skip'

// Padrão do `supabase start` (e da CI); outra pilha na máquina entra pelas variáveis.
export const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321'
export const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
export const SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
export const PG_URL = process.env.SUPABASE_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

export type AdminJwtRole = 'super_admin' | 'admin' | 'editor' | 'author'

// Accept stock roles with completion, plus any string for less-common roles
// (e.g. 'user') without forcing test authors to cast.
export function adminJwt(opts?: { sub?: string; role?: AdminJwtRole | (string & {}) }): string {
  const sub = opts?.sub ?? '00000000-0000-0000-0000-000000000001'
  const role: string = opts?.role ?? 'super_admin'
  return jwt.sign(
    {
      role: 'authenticated',
      sub,
      app_metadata: { role },
    },
    getLocalJwtSecret(),
    { expiresIn: '1h' }
  )
}
