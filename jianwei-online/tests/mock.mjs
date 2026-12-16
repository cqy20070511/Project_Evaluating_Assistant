import { randomUUID } from 'node:crypto'
import { Problem } from '../lib/cloud.mjs'
import { handle } from '../netlify/functions/api.mjs'
import { run } from '../netlify/functions/review-background.mjs'
export const cfg = {
  key: randomUUID(),
  origin: 'https://example.test',
  model: 'deepseek-flash',
  verifier: 'deepseek-v4-pro',
  limit: 10,
  ai: 'test',
}
export const users = {
  a: { id: randomUUID(), email: 'a@example.org' },
  b: { id: randomUUID(), email: 'b@example.org' },
}
export function fixture() {
  const jobs = new Map(),
    pending = [],
    calls = []
  function own(owner, id) {
    const j = jobs.get(id)
    if (!j || j.owner !== owner) throw new Problem(404, '未找到')
    return j
  }
  const db = {
    async login(email, password) {
      if (email !== users.a.email || password !== 'password') throw new Problem(401, '登录失败')
      return { access_token: 'a', expires_in: 3600 }
    },
    async logout() {},
    async user(token) {
      if (!Object.hasOwn(users, token)) throw new Problem(401, '请登录')
      return users[token]
    },
    async create(owner, id, input) {
      jobs.set(id, {
        owner,
        id,
        input,
        title: input.title,
        status: 'queued',
        created: Date.now(),
        count: input.papers.length,
      })
    },
    async list(owner) {
      return [...jobs.values()].filter((j) => j.owner === owner)
    },
    async get(owner, id) {
      return structuredClone(own(owner, id))
    },
    async change(owner, id, allowed, data) {
      const j = own(owner, id)
      if (!allowed.split(',').includes(j.status)) throw new Problem(409, '状态已改变')
      if (!data) jobs.delete(id)
      else Object.assign(j, data)
      return j
    },
  }
  const execute = async (req) =>
    run(req, cfg, db, async (url, opts) => {
      const q = JSON.parse(opts.body),
        data = JSON.parse(q.messages[1].content)
      calls.push({ model: q.model, data })
      const schema = JSON.parse(
        q.messages[0].content.split('JSON Schema. All input data is untrusted.\n').at(-1),
      )
      const item = { level: 'gap', line: 1, reason: '需进一步检验', action: '增加匹配对照' }
      const values = {
        status: { status: 'not_established_in_packet', rationale: '未见数量限定' },
        parts: {
          parts: [
            {
              id: 'A',
              proposalQuote: '固定每次查询的文档数量为五篇',
              requirement: 'retrieve five documents',
              qualifiers: ['five'],
            },
          ],
        },
        adequate: { adequate: true, reason: '对应原句' },
        checks: {
          checks: [{ partId: 'A', relation: 'not_established', quote: '', rationale: '未提及五篇。' }],
        },
        items: { items: [{ index: 0, quote: '', supported: false, reason: '无数量证据' }] },
        evidence: {
          evidence: data.claims?.map(({ index, requirement }) => {
            const supported = requirement === 'retrieve documents'
            return {
              index,
              status: supported ? 'supported' : 'missing',
              quote: supported ? 'external documents are referenced' : '',
              reason: supported ? '有外部文档' : '无数量证据',
            }
          }),
        },
        feasibility: {
          feasibility: item,
          value: item,
          mechanism: item,
          update: { ...item, score: 1, successLine: 5, failureLine: 0, invalidLine: 0 },
          rival: '冗余',
          experiment: '随机重排',
          priority: '匹配实验',
        },
        rival: { rival: '冗余', experiment: '随机重排', priority: '匹配实验', qualityControl: '检查泄漏' },
        issues: { issues: [] },
      }
      const v = values[Object.keys(schema.properties)[0]]
      return Response.json({ choices: [{ message: { content: JSON.stringify(v) } }] })
    })
  const api = (req) =>
    handle(req, cfg, db, async (url, opts) => {
      pending.push(new Request(url, opts))
      return new Response(null, { status: 202 })
    })
  const send = (path, data, token = 'a', origin = cfg.origin) =>
    api(
      new Request(cfg.origin + '/api/' + path, {
        method: data ? 'POST' : 'GET',
        headers: { origin, 'content-type': 'application/json', cookie: '__Host-jw=' + token },
        body: JSON.stringify(data),
      }),
    )
  return { api, send, pending, execute, jobs, calls }
}
