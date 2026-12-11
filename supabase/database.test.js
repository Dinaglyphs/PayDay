// Runs the real SQL files on a real Postgres (in memory), then has two people
// and a signed-out stranger try to reach each other's data.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b'
const sql = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const TABLES = ['preferences', 'template_bills', 'template_debts', 'cycles', 'cycle_bills', 'cycle_debt_payments', 'cycle_debt_snapshots', 'payslips']
let db
async function as(uid, query) {
  return db.transaction(async tx => {
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}; set local app.uid = '${uid || ''}'`)
    return (await tx.query(query)).rows
  })
}
const seed = (uid, k) => `
  insert into preferences (user_id, key, value) values ('${uid}', 'currency', '"GBP"');
  insert into template_bills (id, user_id, name, budgeted) values ('tb${k}', '${uid}', 'Rent', 820.55);
  insert into template_debts (id, user_id, name, starting_balance, original_balance) values ('td${k}', '${uid}', 'Card', 123456.78, 1234567);
  insert into cycles (id, user_id, date, paycheck) values ('c${k}', '${uid}', '2026-12-01', 2500.1);
  insert into cycle_bills (id, cycle_id, user_id, name) values ('cb${k}', 'c${k}', '${uid}', 'Rent');
  insert into cycle_debt_payments (id, cycle_id, user_id) values ('cp${k}', 'c${k}', '${uid}');
  insert into cycle_debt_snapshots (id, cycle_id, user_id) values ('cs${k}', 'c${k}', '${uid}');
  insert into payslips (id, user_id, month, year, filename, uploaded_at) values ('p${k}', '${uid}', 1, 2026, 'f.pdf', 'x');
  insert into storage.objects (bucket_id, name) values ('payslips', '${uid}/f.pdf');`

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    grant usage on schema public, auth, storage to anon, authenticated;
    grant all on storage.objects to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${A}'), ('${B}');`)
  await db.exec(sql('./schema.sql')); await db.exec(sql('./migration.sql'))
  await db.exec(seed(A, 'a')); await db.exec(seed(B, 'b'))
  await db.exec(sql('./public-ready.sql'))
  await db.exec(sql('./public-ready.sql'))   // running it twice must be harmless
}, 60000)

describe('who can see what', () => {
  it('each person sees only their own rows', async () => {
    for (const t of TABLES) {
      const rows = await as(A, `select user_id from ${t}`)
      expect(rows.length, t).toBe(1)
      expect(rows[0].user_id, t).toBe(A)
    }
    expect(await as(A, 'select name from storage.objects')).toEqual([{ name: `${A}/f.pdf` }])
  })
  it('a stranger sees nothing', async () => {
    expect(await as(null, 'select * from preferences')).toEqual([])
    for (const t of TABLES.slice(1)) await expect(as(null, `select * from ${t}`), t).rejects.toThrow(/permission denied/)
    expect(await as(null, 'select * from storage.objects')).toEqual([])
    await expect(as(null, 'select delete_account()')).rejects.toThrow(/permission denied/)
  })
  it("nobody can change, delete or plant another person's rows", async () => {
    for (const t of TABLES) {
      expect(await as(A, `update ${t} set user_id = '${A}' where user_id = '${B}' returning 1`), t).toEqual([])
      expect(await as(A, `delete from ${t} where user_id = '${B}' returning 1`), t).toEqual([])
      await expect(as(A, `update ${t} set user_id = '${B}'`), t).rejects.toThrow(/row-level security/)
    }
    await expect(as(A, `insert into template_bills (id, user_id, name) values ('x', '${B}', 'Fake')`)).rejects.toThrow(/row-level security/)
    await expect(as(A, `insert into cycle_bills (id, cycle_id, user_id) values ('x', 'cb', '${A}')`)).rejects.toThrow(/row-level security/)
    await expect(as(A, `insert into template_bills (id, user_id) values ('tbb', '${A}') on conflict (id) do update set name = 'Stolen'`)).rejects.toThrow(/row-level security/)
  })
  it('payslip files can no longer be uploaded', async () => {
    await expect(as(A, `insert into storage.objects (bucket_id, name) values ('payslips', '${A}/new.pdf')`)).rejects.toThrow(/row-level security/)
  })
})

describe('money', () => {
  it('existing amounts survive the change and new ones are exact', async () => {
    expect(await as(A, 'select starting_balance::text s, original_balance::text o from template_debts')).toEqual([{ s: '123456.78', o: '1234567.00' }])
    expect(await as(A, 'select budgeted::text v from template_bills')).toEqual([{ v: '820.55' }])
    expect(await as(A, "update cycles set paycheck = 98765432.19 returning paycheck::text v")).toEqual([{ v: '98765432.19' }])
  })
})

describe('deleting an account', () => {
  it('removes that person completely and nobody else', async () => {
    await as(A, 'select delete_account()')
    for (const t of TABLES) expect((await db.query(`select user_id from ${t}`)).rows, t).toEqual([{ user_id: B }])
    expect((await db.query('select id from auth.users')).rows).toEqual([{ id: B }])
  })
})
