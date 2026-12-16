import { config, cloud, authentic, uuid, Problem } from '../../lib/cloud.mjs'
import { evaluate } from '../../lib/evaluate.mjs'
import { models } from '../../lib/model.mjs'
import { present } from '../../lib/report.mjs'
export async function run(req, cfg, db, request = fetch) {
  const text = await req.text()
  if (
    req.method !== 'POST' ||
    text.length > 500 ||
    !authentic(cfg, text, req.headers.get('x-jw-signature') || '')
  )
    return
  const { owner, id, time } = JSON.parse(text)
  if (!uuid(owner) || !uuid(id) || !Number.isFinite(time) || Math.abs(Date.now() - time) > 300000) return
  let j
  try {
    j = await db.change(owner, id, 'queued', { status: 'running' })
  } catch (e) {
    if (e.status === 409) return
    throw e
  }
  const update = (data) => db.change(owner, id, 'running', data)
  const deadline = Date.now() + 735000
  const check = async () => {
    if (Date.now() > deadline) throw new Problem(408, '任务超时，请减少对照论文后重试。')
    if ((await db.get(owner, id)).status !== 'running') throw new Problem(409, '评测已取消')
  }
  try {
    const result = await evaluate(j.input, models(cfg, update, check, request))
    const view = present({ result }).result
    await update({ result: view, status: 'done', flags: view.flags.length, finished: Date.now() })
  } catch (e) {
    if (e.status === 409) return
    try {
      await update({
        status: 'failed',
        finished: Date.now(),
        error: e instanceof Problem ? e.message : '模型返回格式或服务异常，请重试。',
      })
    } catch (err) {
      if (err.status !== 409) throw err
    }
  }
}
export default async (req) => {
  const cfg = config()
  await run(req, cfg, cloud(cfg))
}
