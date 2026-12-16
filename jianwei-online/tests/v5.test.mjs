import test from 'node:test'
import assert from 'node:assert/strict'
import { runNoveltyCheckpoints } from '../lib/checkpoints.mjs'
import { removeTerm, inspectConditions } from '../lib/v5.mjs'

const requirement = 'learn an invertible mapping'
const part = { id: 'A', requirement, qualifiers: ['invertible'], proposalQuote: 'invertible mapping' }
const source = {
  id: 'P1',
  text: 'We learn a mapping.',
  fullContext: 'We learn a mapping. No reverse transformation is reported.',
}
const affirmative = { status: 'supported', quote: source.text, reason: '摘要只提及映射。' }
const absent = { status: 'missing', quote: '', reason: '无对应限定。' }
const getState = () => ({
  sources: [source],
  coverage: [{ sourceId: source.id, checks: [{ partId: 'A', relation: 'established' }] }],
})
const model = 'test-verifier'
const simulate =
  (fn) =>
  async ({ input }) => ({ value: { evidence: input.claims.map((c) => ({ ...fn(c), index: c.index })) } })

test('only exact, unique terms at valid boundaries may be removed', () => {
  assert.equal(removeTerm('learn invertible mappings', 'invertible'), 'learn mappings')
  assert.equal(
    removeTerm('retrieve documents under a fixed budget', 'under a fixed budget'),
    'retrieve documents',
  )
  assert.equal(removeTerm('reach 5.7% improvement', '5.7%'), 'reach improvement')
  for (const pair of [
    ['use binary codes', 'binar'],
    ['learn mappings', 'invertible'],
    ['use binary codes', 'Binary'],
    ['reach 5.7% improvement', '5'],
    ['reach 5.7% improvement', '7%'],
    ['use real-time analysis', 'time'],
    ['use fixed input and fixed output', 'fixed'],
    ['without labels', 'without'],
    ['one action', 'one action'],
  ])
    assert.equal(removeTerm(...pair), null, pair.join(' / '))
})

test('full-context recheck keeps V4 results, records V5 uncertainty and cannot promote a paper', async () => {
  const prompts = []
  const result = await runNoveltyCheckpoints({
    proposal: 'We learn an invertible mapping.',
    sources: [source],
    model,
    call: async ({ input }) => {
      const key = input.auditRequirements
        ? 'audit'
        : input.source
          ? 'checks'
          : input.sources
            ? 'judgment'
            : 'parts'
      const values = {
        parts: { parts: [part] },
        audit: { adequate: true, reason: 'OK' },
        checks: {
          checks: [{ partId: 'A', relation: 'established', quote: source.text, rationale: '相似' }],
        },
        judgment: {
          status: input.packetStatus ? 'covered_in_packet' : 'not_established_in_packet',
          rationale: '判断',
        },
      }
      return { value: values[key] }
    },
    qualifierCheck: () => {
      assert.fail('V4 skips conflicts')
    },
    counterfactualCheck: (state, parts) =>
      inspectConditions(state, parts, model, async (req) => {
        prompts.push(req.input)
        return simulate((c) => (c.term ? absent : affirmative))(req)
      }),
  })
  assert.equal(result.crossReview.status, 'rechecked')
  assert.equal(result.coverage[0].checks[0].relation, 'established')
  assert.equal(result.final.status, 'covered_in_packet')
  assert.equal(result.packetStatus, 'covered_in_packet')
  assert.equal(result.requiresReview, true)
  assert.equal(result.v5.requiresReview, true)
  const ledger = result.v5.results[0].parts[0]
  assert.equal(ledger.fullStatus, 'supported')
  assert.equal(ledger.status, 'uncertain')
  assert.equal(ledger.tests[0].status, 'missing')
  assert.equal(ledger.tests[0].relaxedStatus, 'supported')
  assert.equal(ledger.tests[0].relaxedQuote, source.text)
  assert.equal(prompts[0].abstract, source.fullContext)
  assert.equal(prompts.length, 1)
  assert.deepEqual(Object.keys(prompts[0]).sort(), ['abstract', 'claims'])
})

test('unknown, fabricated, blank, and duplicate evidence cannot validate coverage', async () => {
  for (const generate of [
    simulate(() => ({ ...affirmative, quote: 'fabricated' })),
    simulate(() => ({ ...affirmative, quote: ' ' })),
    simulate(() => ({ ...affirmative, quote: '' })),
    simulate(() => ({ ...affirmative, status: 'uncertain' })),
    async () => ({
      value: {
        evidence: [
          { index: 0, ...affirmative },
          { index: 0, ...affirmative },
        ],
      },
    }),
    async () => {
      throw Error('offline')
    },
  ]) {
    const check = await inspectConditions(getState(), [part], model, generate)
    assert(check.requiresReview)
    assert.equal(check.results[0].decision, null)
  }
})

test('bad modifier and missing full abstract stay unknown; unresolved cases never become automatic negatives', async () => {
  for (const p of [
    { ...part, qualifiers: [] },
    { ...part, qualifiers: ['mappingx'] },
    { ...part, qualifiers: ['vert'] },
  ]) {
    const r = await inspectConditions(
      getState(),
      [p],
      model,
      simulate(() => affirmative),
    )
    assert(r.requiresReview)
    assert.equal(r.results[0].decision, null)
    assert.equal(r.results[0].parts[0].tests.length, 0)
  }
  const state = getState()
  state.sources = [{ ...source, fullContext: 'other abstract' }]
  const r = await inspectConditions(state, [part], model, () => assert.fail())
  assert(r.requiresReview)
  assert.equal(r.results[0].decision, null)
})

test('source-level negative retained while disagreement on a single condition remains visible', async () => {
  const state = getState()
  state.coverage[0].checks.push({ partId: 'B', relation: 'not_established' })
  state.qualifierReview = {
    results: [{ id: source.id, audit: [{ ...affirmative, requirement, supported: true }] }],
  }
  const second = { id: 'B', requirement: 'test on unseen inputs', qualifiers: [] }
  let n = 0
  const r = await inspectConditions(state, [part, second], model, async (req) => {
    n++
    assert(!req.input.claims.some((c) => !c.term && c.requirement === requirement))
    return simulate((c) => (c.term || c.requirement === second.requirement ? absent : affirmative))(req)
  })
  assert.equal(n, 1)
  assert.equal(r.results[0].prior, false)
  assert.equal(r.results[0].decision, false)
  assert(r.requiresReview)
})

test('cancellation terminates verifier requests', async () => {
  await assert.rejects(
    inspectConditions(getState(), [part], model, async () => {
      throw Object.assign(Error('cancelled'), { status: 409, fatal: true })
    }),
    /cancelled/,
  )
})
