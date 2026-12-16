import http from 'node:http'
import { present } from './report.mjs'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { compactProposal } from '../../weight-calibration/compact-proposal.mjs'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const port = 18746,
  host = '127.0.0.1:' + port
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const library = fs
  .readFileSync('../../external-data/innoeval/conference_points.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((l) => {
    const p = JSON.parse(l)
    return {
      title: p.title,
      text: p.abstract,
      url: 'https://openreview.net/forum?id=' + encodeURIComponent(p.paper_id),
      origin: 'InnoEval',
      date: '',
    }
  })
const dir = 'records/'
fs.mkdirSync(dir, { recursive: true })
const jobs = new Map(),
  pending = []
let active = null
function save(j) {
  const path = dir + j.id + '.json'
  fs.writeFileSync(path + '.tmp', JSON.stringify(j, null, 2))
  fs.renameSync(path + '.tmp', path)
  jobs.set(j.id, j)
}
function restore() {
  for (const f of fs.readdirSync(dir).filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))) {
    try {
      const j = read(dir + f)
      if (f !== j.id + '.json') continue
      if (['running', 'queued'].includes(j.status))
        save({ ...j, status: 'failed', error: '上次评测中断，可重新提交。' })
      else jobs.set(j.id, present(j))
    } catch {
      console.warn('无法加载', f)
    }
  }
}
const summary = ({ id, input, status, stage, step, detail, created, finished, result, error }) => ({
  id,
  title: input.title,
  status,
  stage,
  step,
  detail,
  created,
  finished,
  flags: result?.flags.length,
  count: input.papers.length,
  error,
})
function next() {
  if (active) return
  const j = pending.shift()
  if (!j) return
  if (j.status !== 'queued') return next()
  j.status = 'running'
  save(j)
  const w = new Worker(new URL('./evaluate.mjs', import.meta.url), { workerData: j.input })
  active = { w, j }
  const finish = (data) => {
    if (j.status !== 'running') return
    Object.assign(j, data, { status: data.result ? 'done' : 'failed', finished: Date.now() })
    if (j.result) j.result = present(j).result
    save(j)
  }
  w.on('message', (m) => {
    if (j.status !== 'running') return
    if (m.result || m.error) finish(m)
    else Object.assign(j, m)
  })
  w.on('error', (e) => finish({ error: e.message }))
  w.on('exit', () => {
    finish({ error: '评测进程意外退出' })
    active = null
    next()
  })
}
function check(x, message = '请求数据无效') {
  if (!x) throw Error(message)
}
function field(x, n, min = 0) {
  check(typeof x === 'string' && x.trim().length >= min && x.length <= n, '请检查字段长度和格式')
  return x.trim()
}
function input(x) {
  const title = field(x.title, 160, 2),
    body = field(x.body, 6500, 30),
    resources = field(x.resources || '', 600)
  check(Array.isArray(x.papers) && x.papers.length <= 3, '每次最多精读三篇')
  const papers = x.papers.map((p) => {
    const url = field(p.url || '', 600)
    check(!url || /^https?:\/\//i.test(url), '链接必须为 HTTP 或 HTTPS')
    const known = library.find((l) => l.url === url && l.text === p.text && l.title === p.title)
    const date = field(p.date || '', 10)
    check(!date || /^\d{4}-\d\d-\d\d$/.test(date))
    return {
      title: field(p.title, 300, 1),
      text: field(p.text, 3200, 30),
      url,
      date,
      origin: known
        ? 'InnoEval'
        : ['OpenAlex', 'arXiv'].includes(p.origin?.split(' · ')[0])
          ? p.origin.split(' · ')[0] + ' · 用户选取'
          : '手动提供',
    }
  })
  check(new Set(papers.map((p) => p.text)).size === papers.length, '请移除重复摘要')
  check(
    body.length + resources.length + papers.reduce((a, p) => a + p.text.length, 0) <= 11200,
    '提案和证据合计请控制在 11200 字符以内',
  )
  return { title, body, resources, papers, query: field(x.query || '', 180) }
}
async function search({ query, online }) {
  const q = field(query, 180, 2)
  if (online === 'arXiv') {
    const terms = q.match(/[\p{L}\p{N}-]+/gu)?.slice(0, 9)
    check(terms?.length, '请填写英文检索词')
    const params = new URLSearchParams({
      search_query: terms.map((t) => 'all:' + t).join(' AND '),
      max_results: 10,
    })
    const res = await fetch('https://export.arxiv.org/api/query?' + params, {
      signal: AbortSignal.timeout(22000),
    })
    check(res.ok, 'arXiv 返回 ' + res.status)
    const xml = await res.text()
    check(xml.includes('<feed') && !xml.includes('<title>Error</title>'), 'arXiv 暂不可用')
    return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
      .map(([, entry]) => {
        const tag = (k) =>
          (entry.split('<' + k + '>')[1]?.split('</' + k + '>')[0] || '')
            .replace(/\s+/g, ' ')
            .trim()
            .replaceAll('&lt;', '<')
            .replaceAll('&gt;', '>')
            .replaceAll('&quot;', '"')
            .replaceAll('&apos;', "'")
            .replaceAll('&amp;', '&')
        return {
          origin: 'arXiv',
          title: tag('title'),
          text: tag('summary'),
          date: tag('published').slice(0, 10),
          url: tag('id').replace('http:', 'https:'),
        }
      })
      .filter(
        (p) =>
          p.url.startsWith('https://arxiv.org/abs/') &&
          p.text.length >= 30 &&
          p.text.length <= 3200 &&
          p.title.length <= 300,
      )
  }
  if (online) {
    const params = new URLSearchParams({
      search: q,
      'per-page': 15,
      select: 'id,doi,display_name,publication_date,abstract_inverted_index',
    })
    if (process.env.OPENALEX_API_KEY) params.set('api_key', process.env.OPENALEX_API_KEY)
    const res = await fetch('https://api.openalex.org/works?' + params, {
      signal: AbortSignal.timeout(18000),
    })
    check(res.ok, 'OpenAlex 返回 ' + res.status + '，请改用本地检索或手动添加')
    return (await res.json()).results
      .map((p) => {
        let words = []
        for (const [s, positions] of Object.entries(p.abstract_inverted_index || {}))
          for (const i of positions) words[i] = s
        return {
          origin: 'OpenAlex',
          title: p.display_name,
          url: p.doi || p.id,
          text: words.join(' '),
          date: p.publication_date,
        }
      })
      .filter((p) => p.text.length >= 30 && p.text.length <= 3200 && p.title?.length <= 300)
  }
  const terms = [...new Set(q.toLowerCase().match(/[a-z0-9]{2,}/g) || [])]
  const boost = {
    检索: 'retrieval',
    校准: 'calibration',
    推理: 'reasoning',
    图像: 'image',
    扩散: 'diffusion',
    幻觉: 'hallucination',
    语言模型: 'language',
    视频: 'video',
    学习: 'learning',
    模型: 'model',
    生成: 'generation',
    注意力: 'attention',
    视觉: 'vision',
    优化: 'optimization',
    数据: 'data',
    训练: 'training',
    强化: 'reinforcement',
    因果: 'causal',
    检测: 'detection',
  }
  for (const [a, b] of Object.entries(boost)) if (q.includes(a)) terms.push(b)
  const score = (p) =>
    terms.reduce(
      (s, t) =>
        s +
        (p.title.toLowerCase().includes(t) ? 5 : 0) +
        (new RegExp('\\b' + t + 's?\\b', 'i').test(p.text) ? 1 : 0),
      0,
    )
  return library
    .map((p) => [score(p), p])
    .filter(([s, p]) => s && p.text.length <= 3200)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 10)
    .map((x) => x[1])
}
async function ready() {
  try {
    return (
      await (await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(2500) })).json()
    ).models.some((m) => m.name === 'qwen3:4b-instruct-2507-q4_K_M')
  } catch {
    return false
  }
}
http
  .createServer(async (req, res) => {
    function send(value, status = 200, type = 'application/json') {
      res.writeHead(status, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      })
      res.end(typeof value === 'string' ? value : JSON.stringify(value))
    }
    try {
      check(
        req.headers.host === host && (!req.headers.origin || req.headers.origin === 'http://' + host),
        '仅限本地访问',
      )
      const path = req.url
      if (req.method === 'GET') {
        const mime = new Map([
          ['/', 'text/html'],
          ['/style.css', 'text/css'],
          ['/app.js', 'text/javascript'],
          ['/sample.json', 'application/json'],
        ])
        if (mime.has(path))
          return send(
            fs.readFileSync(path === '/' ? 'index.html' : path.slice(1), 'utf8'),
            200,
            mime.get(path),
          )
        if (path === '/api/health')
          return send({ ready: await ready(), count: library.length, app: 'proposal-studio' })
        if (path === '/api/examples') {
          // The project archive is optional and stays on the owner's computer.
          const archive = '../../weight-calibration/matched-ai.json'
          if (!fs.existsSync(archive)) return send(read('examples.json'))
          const examples = read(archive).map((x) => {
            const [title, ...lines] = x.text.trim().split(/\r?\n/)
            const body = lines.join('\n').trim()
            const shortened = body.length > 6500
            return {
              id: x.id,
              title: title.replace(/^Title:\s*/i, '').slice(0, 160),
              body: shortened ? compactProposal(body) : body,
              shortened,
            }
          })
          return send(examples)
        }
        if (path === '/api/jobs')
          return send([...jobs.values()].sort((a, b) => b.created - a.created).map(summary))
        if (path.startsWith('/api/jobs/') && jobs.has(path.slice(10))) return send(jobs.get(path.slice(10)))
        return send({ error: '找不到记录' }, 404)
      }
      check(req.method === 'POST' && req.headers['content-type'] === 'application/json')
      let chunks = [],
        size = 0
      for await (const c of req) {
        size += c.length
        check(size < 120000)
        chunks.push(c)
      }
      const x = JSON.parse(Buffer.concat(chunks))
      if (path === '/api/search') return send(await search(x))
      if (path === '/api/jobs') {
        const data = input(x)
        check(await ready(), '请启动 Ollama 并检查本地 Qwen3 4B 模型')
        check(pending.length < 8, '队列已满，请稍后再试')
        const j = { input: data, id: randomUUID(), created: Date.now(), status: 'queued' }
        save(j)
        pending.push(j)
        next()
        return send(summary(j))
      }
      const j = jobs.get(x.id)
      check(j, '记录不存在')
      if (path === '/api/cancel') {
        check(['running', 'queued'].includes(j.status), '任务已结束')
        j.status = 'cancelled'
        j.finished = Date.now()
        save(j)
        if (active?.j === j) active.w.terminate()
        else if (pending.includes(j)) pending.splice(pending.indexOf(j), 1)
      } else if (path === '/api/note') {
        check(j.status === 'done')
        check(['pending', 'revise', 'proceed', 'stop'].includes(x.decision))
        const findings = (x.findings || []).map((f) => {
          const c = j.result.cp
          const source = c?.sources.find((s) => s.id === f.id)
          check(source && c.parts.some((p) => p.id === f.partId), '证据编号无效')
          check(['established', 'not_established', 'unknown'].includes(f.relation))
          const quote = field(f.quote, 3200)
          check(
            (quote || f.relation !== 'established') && source.text.includes(quote),
            '判定有支持时须粘贴摘要中的原句，请核对引文',
          )
          return { id: f.id, partId: f.partId, relation: f.relation, quote }
        })
        check(new Set(findings.map((f) => JSON.stringify([f.id, f.partId]))).size === findings.length)
        j.note = { decision: x.decision, text: field(x.text, 3000, 1), findings, time: Date.now() }
        save(j)
      } else if (path === '/api/delete') {
        check(!['running', 'queued'].includes(j.status))
        fs.unlinkSync(dir + j.id + '.json')
        jobs.delete(j.id)
      } else throw Error('操作不存在')
      send({ ok: true })
    } catch (e) {
      send({ error: e.message }, 400)
    }
  })
  .listen(port, '127.0.0.1', () => {
    restore()
    console.log('http://' + host)
  })
