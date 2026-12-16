import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
test('schema, roles, active job lock, cancellation and persistent quota', async () => {
  const db = new PGlite()
  try {
    const user = randomUUID(),
      id = randomUUID()
    await db.exec(
      "create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls; insert into auth.users values('" +
        user +
        "');",
    )
    const migration = fs.readFileSync('setup.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    await db.exec('set role service_role')
    const create = (job) =>
      db.query('select public.jw_create($1,$2,$3,2)', [
        job,
        user,
        JSON.stringify({ title: '示例', papers: [] }),
      ])
    await create(id)
    await assert.rejects(create(randomUUID()), (e) => e.code === '23505')
    await db.exec("update public.jw_jobs set status='cancelled';")
    await create(randomUUID())
    await db.exec('delete from public.jw_jobs;')
    await assert.rejects(create(randomUUID()), /quota/)
    for (const role of ['anon', 'authenticated']) {
      await db.exec('reset role;set role ' + role)
      await assert.rejects(db.query('select * from public.jw_jobs'), /permission denied/)
      await assert.rejects(create(randomUUID()), /permission denied/)
    }
  } finally {
    await db.close()
  }
})
