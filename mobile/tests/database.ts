// The real migrations on a real Postgres, prepared the way Supabase prepares it.
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);

export async function openDatabase() {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir(MIGRATIONS)).sort()) await db.exec(await readFile(new URL(file, MIGRATIONS), 'utf8'));

  /** Runs one query the way the API runs it for this person; null is someone who has not signed in. */
  async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [user ? JSON.stringify({ sub: user }) : '']);
      await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  async function call<T = unknown>(user: string | null, name: string, ...args: unknown[]) {
    const marks = args.map((_, index) => `$${index + 1}`).join(', ');
    const [row] = await as<{ result: T }>(user, `select public.${name}(${marks}) as result`,
      args.map((arg) => (typeof arg === 'object' ? JSON.stringify(arg) : arg)));
    return row!.result;
  }

  async function person() {
    const id = crypto.randomUUID();
    await db.query('insert into auth.users values ($1)', [id]);
    return id;
  }

  return { db, as, call, person };
}
