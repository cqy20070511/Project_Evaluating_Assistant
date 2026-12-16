import { randomUUID } from 'node:crypto'
import { config as settings, cloud, sign, uuid, Problem } from '../../lib/cloud.mjs'
import { count, input, note, search, InputError } from '../../lib/input.mjs'
import examples from '../../data/examples.json' with { type: 'json' }
export const config = { path: '/api/*' }
const send = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  })
const cookie = (token, life) =>
  '__Host-jw=' + token + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + life
export async function handle(req, cfg, db, request = fetch) {
  try {
    cfg ??= settings()
    db ??= cloud(cfg)
    const path = new URL(req.url).pathname.slice(5),
      post = req.method === 'POST'
    const token = req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-jw=([^;]+)/)?.[1]
    if (
      post &&
      (req.headers.get('origin') !== cfg.origin || req.headers.get('content-type') !== 'application/json')
    )
      throw new Problem(403, '请求来源无效，请使用正式站点地址。')
    if (!post && req.method !== 'GET') throw new Problem(405, '请求方法不支持')
    let data
    if (post) {
      const raw = await req.text()
      if (raw.length > 80000) throw new Problem(413, '请求过长')
      try {
        data = JSON.parse(raw)
      } catch {
        throw new Problem(400, '无效的请求')
      }
      if (!data || typeof data !== 'object') throw new Problem(400, '无效的请求')
      if (path === 'login') {
        const auth = await db.login(data.email, data.password)
        return send({ ok: true }, 200, cookie(auth.access_token, Math.min(3600, auth.expires_in || 3600)))
      }
      if (path === 'logout') {
        if (token) await db.logout(token).catch(() => {})
        return send({ ok: true }, 200, cookie('', 0))
      }
    }
    const user = await db.user(token),
      owner = user.id
    if (req.headers.has('x-jw-account') && req.headers.get('x-jw-account') !== owner)
      throw new Problem(401, '当前账号已切换，请重新加载。')
    if (!post) {
      if (path === 'health')
        return send({
          ready: true,
          app: 'jianwei',
          count,
          model: cfg.model,
          verifier: cfg.verifier,
          limit: cfg.limit,
          email: user.email,
          id: owner,
        })
      if (path === 'examples') return send(examples)
      if (path === 'jobs') return send(await db.list(owner))
      if (path.startsWith('jobs/') && uuid(path.slice(5))) return send(await db.get(owner, path.slice(5)))
    } else {
      if (path === 'search') return send(await search(data))
      if (path === 'jobs') {
        const id = randomUUID()
        await db.create(owner, id, input(data))
        const body = JSON.stringify({ id, owner, time: Date.now() })
        try {
          const r = await request(cfg.origin + '/.netlify/functions/review-background', {
            method: 'POST',
            redirect: 'error',
            headers: { 'content-type': 'application/json', 'x-jw-signature': sign(cfg, body) },
            body,
            signal: AbortSignal.timeout(8500),
          })
          if (r.status !== 202) throw Error()
        } catch {
          try {
            await db.change(owner, id, 'queued', {
              status: 'failed',
              finished: Date.now(),
              error: '未能启动后台任务，请检查站点地址与函数部署。',
            })
          } catch (e) {
            if (e.status !== 409) throw e
          }
        }
        return send({ id }, 202)
      }
      const id = data.id
      if (!uuid(id)) throw new Problem(400, '记录编号无效')
      if (path === 'cancel')
        await db.change(owner, id, 'running,queued', { status: 'cancelled', finished: Date.now() })
      else if (path === 'delete') await db.change(owner, id, 'failed,done,cancelled')
      else if (path === 'note') {
        const j = await db.get(owner, id)
        if (!j.result || !Array.isArray(data.findings ?? [])) throw new Problem(400, '记录尚未完成')
        await db.change(owner, id, 'done', { note: note(j, data) })
      } else throw new Problem(404, '接口不存在')
      return send({ ok: true })
    }
    throw new Problem(404, '接口不存在')
  } catch (e) {
    if (e instanceof Problem || e instanceof InputError) return send({ error: e.message }, e.status || 400)
    return send({ error: '服务暂不可用，请稍后重试。' }, 503)
  }
}
export default (request) => handle(request)
