import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture, cfg, users } from './mock.mjs'
import { cloud } from '../lib/cloud.mjs'
import sample from '../public/sample.json' with { type: 'json' }
test('authentication, per-account isolation, signed worker, report and review', async () => {
  const { send, execute, pending, calls } = fixture()
  assert.equal((await send('jobs', undefined, '')).status, 401)
  assert.equal((await send('jobs', sample, 'a', 'https://other.test')).status, 403)
  const auth = await send('login', { email: users.a.email, password: 'password' })
  assert.match(auth.headers.get('set-cookie'), /Secure; HttpOnly; SameSite=Strict/)
  const papers = await (await send('search', { query: sample.query })).json()
  const data = { ...sample, papers: papers.slice(0, 1) }
  const { id } = await (await send('jobs', data)).json()
  assert.equal((await send('jobs/' + id, undefined, 'b')).status, 404)
  assert.equal((await send('cancel', { id }, 'b')).status, 404)
  assert.deepEqual(await (await send('jobs', undefined, 'b')).json(), [])
  const job = pending.pop()
  const invalid = job.clone()
  invalid.headers.delete('x-jw-signature')
  await execute(invalid)
  assert.equal(calls.length, 0)
  await Promise.all([execute(job.clone()), execute(job)])
  const r = await (await send('jobs/' + id)).json()
  assert.equal(r.status, 'done', r.error)
  assert.equal(r.result.cp.packetStatus, 'not_established_in_packet')
  assert.equal(r.result.drift.status, 'no_drift_detected')
  assert.equal(r.result.verdict.update.score, 1)
  assert.equal(calls.filter((c) => c.model === cfg.verifier).length, 2)
  assert.deepEqual(Object.keys(calls.find((c) => c.model === cfg.verifier).data).sort(), [
    'abstract',
    'parts',
  ])
  const ledger = r.result.cp.v5
  assert.equal(ledger.version, 5)
  assert.equal(ledger.requiresReview, false)
  assert.equal(ledger.results[0].decision, false)
  const probe = ledger.results[0].parts[0].tests[0]
  assert.equal(probe.term, 'five')
  assert.equal(probe.status, 'missing')
  assert.equal(probe.relaxed, 'retrieve documents')
  assert.equal(probe.relaxedStatus, 'supported')
  assert(data.papers[0].text.includes(probe.relaxedQuote))
  const auditInput = calls.find((c) => c.model === cfg.verifier && c.data.claims).data
  assert.deepEqual(Object.keys(auditInput).sort(), ['abstract', 'claims'])
  assert.deepEqual(auditInput.claims, [
    { index: 0, requirement: 'retrieve five documents' },
    { index: 1, requirement: 'retrieve five documents', term: 'five' },
    { index: 2, requirement: 'retrieve documents' },
  ])
  const n = {
    id,
    text: '人工复查',
    decision: 'revise',
    findings: [{ id: 'P1', partId: 'A', relation: 'established', quote: '虚构' }],
  }
  assert.equal((await send('note', n)).status, 400)
  n.findings[0].quote = data.papers[0].text.slice(0, 50)
  assert.equal((await send('note', n)).status, 200)
  assert.equal((await send('delete', { id }, 'b')).status, 404)
  assert.equal((await send('delete', { id })).status, 200)
  const second = await (await send('jobs', data)).json()
  await send('cancel', second)
  await execute(pending.pop())
  assert.equal((await (await send('jobs/' + second.id)).json()).status, 'cancelled')
})
test('Supabase requests are scoped to trusted user, login allowlist, quota mapping', async () => {
  const owner = users.a.id,
    urls = []
  const db = cloud({ ...cfg, url: 'https://db.test', allowed: [users.a.email] }, async (url, o) => {
    urls.push(url)
    if (url.includes('/rpc/')) return Response.json({ message: 'quota' }, { status: 400 })
    if (url.includes('/auth/')) return Response.json({ ...users.b, email_confirmed_at: 'now' })
    return Response.json([{ status: 'done' }])
  })
  await assert.rejects(db.user('b'), (e) => e.status === 403)
  await db.list(owner)
  await db.get(owner, users.b.id)
  await db.change(owner, users.b.id, 'done')
  for (const u of urls.slice(1)) assert(u.includes('owner_id=eq.' + owner))
  await assert.rejects(db.create(owner, users.b.id, sample), (e) => e.status === 429)
})
