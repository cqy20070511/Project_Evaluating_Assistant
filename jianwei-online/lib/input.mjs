import library from '../data/library.json' with { type: 'json' }
export const count = library.length
export class InputError extends Error {}
function check(x, message = '请求数据无效') {
  if (!x) throw new InputError(message)
}
function field(x, n, min = 0) {
  check(typeof x === 'string' && x.trim().length >= min && x.length <= n, '请检查字段长度和格式')
  return x.trim()
}
export function input(x) {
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
export async function search({ query, online }) {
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

export function note(j, x) {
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
  return { decision: x.decision, text: field(x.text, 3000, 1), findings, time: Date.now() }
}
