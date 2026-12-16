import { createHmac, timingSafeEqual } from 'node:crypto'
export class Problem extends Error {
  constructor(status, msg) {
    super(msg)
    this.status = status
    this.fatal = true
  }
}
export const uuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s)
export function config(env = process.env) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, DEEPSEEK_API_KEY: ai, ALLOWED_EMAILS: emails } = env
  const model = env.REVIEW_MODEL || 'deepseek-flash',
    verifier = env.VERIFY_MODEL || 'deepseek-v4-pro'
  const origin = (env.SITE_ORIGIN || env.URL || '').replace(/\/$/, '')
  const limit = Number(env.DAILY_LIMIT || 10)
  if (
    !url?.startsWith('https://') ||
    !key ||
    !ai ||
    !emails?.trim() ||
    !/^https:\/\/[\w.-]+$/.test(origin) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 1000
  )
    throw new Problem(503, '站点尚未配置完成，请联系管理员。')
  return {
    url: url.replace(/\/$/, ''),
    key,
    ai,
    origin,
    model,
    verifier,
    limit,
    allowed: emails
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  }
}
export function sign(cfg, text) {
  return createHmac('sha256', cfg.key)
    .update('jianwei-worker-v1:' + text)
    .digest('hex')
}
export function authentic(cfg, text, sig) {
  return /^[a-f0-9]{64}$/.test(sig) && timingSafeEqual(Buffer.from(sign(cfg, text)), Buffer.from(sig))
}
export function cloud(cfg, request = fetch) {
  async function call(path, method = 'GET', body, token) {
    const headers = { 'content-type': 'application/json', apikey: cfg.key }
    if (token) headers.authorization = 'Bearer ' + token
    else if (cfg.key.startsWith('eyJ')) headers.authorization = 'Bearer ' + cfg.key
    if (method === 'PATCH' || method === 'DELETE') headers.prefer = 'return=representation'
    const r = await request(cfg.url + path, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9500),
      redirect: 'error',
    })
    if (!r.ok) {
      if (path.startsWith('/auth/'))
        throw new Problem(
          r.status === 429 ? 429 : 401,
          r.status === 429 ? '登录太频繁，稍后再试' : '账号未获授权、密码错误或会话已过期',
        )
      if (r.status === 409) throw new Problem(409, '已有任务运行中，请稍后再试。')
      if (path.includes('/rpc/') && (await r.text()).includes('quota'))
        throw new Problem(429, '今日评测次数已用完（UTC）。')
      throw new Problem(503, '数据库暂不可用，请检查 Supabase 配置和建表脚本。')
    }
    const raw = await r.text()
    return raw ? JSON.parse(raw) : null
  }
  function allow(user) {
    if (!uuid(user?.id) || !user.email_confirmed_at || !cfg.allowed.includes(user.email?.toLowerCase()))
      throw new Problem(403, '该邮箱未获授权。')
    return user
  }
  function rows(owner, id = '') {
    if (!uuid(owner) || (id && !uuid(id))) throw new Problem(400, '记录编号无效')
    return '/rest/v1/jw_jobs?owner_id=eq.' + owner + (id ? '&id=eq.' + id : '')
  }
  const expire = (owner) =>
    call(rows(owner) + '&status=in.(queued,running)&created=lt.' + (Date.now() - 960000), 'PATCH', {
      status: 'failed',
      finished: Date.now(),
      error: '后台任务超时，可重新评测。',
    })
  return {
    async login(email, password) {
      if (
        typeof email !== 'string' ||
        !cfg.allowed.includes(email.toLowerCase()) ||
        !password ||
        typeof password !== 'string'
      )
        throw new Problem(401, '账号未获授权、密码错误或会话已过期')
      const s = await call('/auth/v1/token?grant_type=password', 'POST', { email, password })
      allow(s.user)
      return s
    },
    async user(token) {
      if (!token) throw new Problem(401, '请登录')
      return allow(await call('/auth/v1/user', 'GET', undefined, token))
    },
    logout: (token) => call('/auth/v1/logout?scope=local', 'POST', undefined, token),
    async create(owner, id, data) {
      await expire(owner)
      await call('/rest/v1/rpc/jw_create', 'POST', {
        p_id: id,
        p_user: owner,
        p_data: data,
        p_limit: cfg.limit,
      })
    },
    async list(owner) {
      const a = await call(
        rows(owner) +
          '&select=id,title,status,stage,step,detail,created,finished,flags,count:paper_count,error&order=created.desc&limit=500',
      )
      if (a.some((j) => ['queued', 'running'].includes(j.status) && j.created < Date.now() - 960000)) {
        await expire(owner)
        return this.list(owner)
      }
      return a
    },
    async get(owner, id) {
      const [j] = await call(rows(owner, id))
      if (!j) throw new Problem(404, '找不到记录')
      if (['queued', 'running'].includes(j.status) && j.created < Date.now() - 960000) {
        await expire(owner)
        return this.get(owner, id)
      }
      delete j.owner_id
      return j
    },
    async change(owner, id, status, data) {
      const [j] = await call(
        rows(owner, id) + '&status=in.(' + status + ')',
        data ? 'PATCH' : 'DELETE',
        data,
      )
      if (!j) throw new Problem(409, '任务状态已改变或记录不存在。')
      return j
    },
  }
}
