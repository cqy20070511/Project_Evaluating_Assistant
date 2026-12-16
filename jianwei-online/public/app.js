const $ = (s) => document.querySelector(s),
  page = $('#page'),
  dialog = $('#dialog')
const icons = {
  plus: 'M12 5v14M5 12h14',
  edit: 'M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M17 3l4 4-11 11-5 1 1-5z',
  history: 'M3 12a9 9 0 1 0 2-6L3 9M3 4v5h5M12 7v5l4 2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  upload: 'M4 15v5h16v-5M12 16V3m-5 5 5-5 5 5',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  file: 'M5 3h10l4 4v14H5zM9 10h6m-6 4h6m-6 4h4',
  search: 'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  check: 'M5 12l4 4L19 6',
  close: 'M6 6l12 12M6 18 18 6',
  download: 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  compare: 'M3 4h7v16H3zM14 4h7v16h-7z',
}
const icon = (k) =>
  '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="' + icons[k] + '"/></svg>'
const e = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const axes = [
  ['A', '增量贡献', '与已有研究相比，新增了什么？'],
  ['B', '验证可行性', '现有资源能否完成最小实验？', 'feasibility'],
  ['C', '机制辨识', '对照能否排除其他解释？', 'mechanism'],
  ['D', '结果信息量', '不同结果会改变哪些判断？', 'update'],
  ['E', '条件价值', '成功后能影响谁的决策？', 'value'],
]
const stat = {
  queued: '排队中',
  running: '评测中',
  done: '已完成',
  failed: '失败',
  cancelled: '已取消',
  covered_in_packet: '可能完整覆盖',
  not_established_in_packet: '未证实完整覆盖',
  unknown: '证据不足',
  gap: '有缺口',
  supported: '有支持',
  blocked: '存在阻断',
  established: '有支持',
  not_established: '未证实',
  pending: '待补证',
  revise: '修订后再评',
  proceed: '进入验证',
  stop: '暂缓',
}
const pill = (x) =>
  '<span class="pill ' +
  (['blocked', 'gap', 'failed', 'unknown', 'covered_in_packet'].includes(x) ? 'warn' : '') +
  '">' +
  e(stat[x] || x) +
  '</span>'
const stamp = (t) => new Date(t).toLocaleString('zh-CN', { hour12: false })
const empty = () => ({ title: '', body: '', query: '', resources: '', papers: [] })
let jobs = [],
  draft = empty(),
  current,
  found = [],
  health = {},
  timer,
  epoch = 0,
  route = ''

let account = ''
async function api(path, data) {
  const headers = { 'content-type': 'application/json' }
  if (account) headers['x-jw-account'] = account
  const r = await fetch(path, {
    method: data ? 'POST' : 'GET',
    headers,
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  })
  const v = await r.json()
  if (!r.ok) {
    if ([401, 403].includes(r.status) && account) {
      account = ''
      location.reload()
    }
    throw Error(v.error)
  }
  return v
}

function toast(s) {
  clearTimeout(timer)
  $('#toast').textContent = s
  timer = setTimeout(() => ($('#toast').textContent = ''), 4200)
}
function persist() {
  sessionStorage.setItem('draft:' + account, JSON.stringify(draft))
}
const button = (act, title, ic = '', cl = '') =>
  '<button type="button" class="' +
  cl +
  '" data-act="' +
  act +
  '">' +
  (ic ? icon(ic) : '') +
  title +
  '</button>'
const heading = (n, s) => '<h2><span class="num">' + n + '</span>' + s + '</h2>'
function landscape() {
  let paths = ''
  for (let i = 0; i < 21; i++) {
    const y = 106 + i * 3
    paths +=
      '<path d="M-10 ' +
      (y + 30) +
      ' Q75 ' +
      (y - 42) +
      ' 156 ' +
      (y - 16) +
      ' T300 ' +
      (y - 22 - i * 1.4) +
      ' T525 ' +
      (y - 60 + i * 1.2) +
      '" stroke="#6f9f88" opacity=".46"/>'
    paths +=
      '<path d="M40 ' +
      (y + 65) +
      ' C130 ' +
      (y - 16) +
      ' 180 ' +
      (y + 45) +
      ' 285 ' +
      (y - 9) +
      ' S400 ' +
      (y - 97 + i * 2) +
      ' 510 ' +
      (y - 35) +
      '" stroke="#247664" opacity=".69"/>'
  }
  return (
    '<svg aria-hidden="true" viewBox="0 0 490 150" preserveAspectRatio="none" fill="none"><circle cx="336" cy="57" r="33" fill="#efbe70"/>' +
    paths +
    '<path stroke="#497668" stroke-dasharray="3 4" d="M173 150V89L280 52 397 30V150M280 52V150"/>' +
    [
      [173, 89],
      [280, 52],
      [397, 30],
    ]
      .map(
        ([x, y]) =>
          '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#155648" stroke="white" stroke-width="2"/>',
      )
      .join('') +
    '</svg>'
  )
}
function paper(p, action = '') {
  return (
    '<div class="paper"><div class="row"><b>' +
    e(p.title) +
    '</b>' +
    action +
    '</div><small>' +
    e([p.origin, p.date || '日期未核实'].join(' · ')) +
    '</small> ' +
    (/^https?:\/\//i.test(p.url)
      ? '<a href="' + e(p.url) + '" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>'
      : '') +
    '<details><summary>完整摘要</summary><p>' +
    e(p.text) +
    '</p></details></div>'
  )
}
function editor() {
  page.innerHTML = `<div class="hero"><div class="eyebrow">PROPOSAL REVIEW</div><h1>新建提案评测</h1><p>从论文证据到最小实验，找出下一步最值得验证的问题。</p>${landscape()}</div>
 <div class="grid"><div><section class="card"><div class="row">${heading('01', '研究提案')}<div class="actions">${button('sample', '载入示例', 'file', 'plain')}${button('upload', '导入文本', 'upload')}</div></div>
 <input type="file" accept=".txt,.md" id="file"><label>提案标题<input id="title" maxlength="160" placeholder="用一句话概括核心研究问题"></label>
 <label>提案正文<textarea id="body" maxlength="6500" placeholder="描述研究问题、拟议方法和预期贡献。&#10;&#10;建议说明你将如何设置对照实验，以及成功和失败各意味着什么。"></textarea></label>
 <div class="hint"><span>支持中英文 · 至少 30 字符</span><span id="counter"></span></div>
 <label>资源与依赖 <small>选填</small><input id="resources" maxlength="600" placeholder="可用数据、算力、时间、权限等"></label>
 <div class="row" style="margin-top:13px"><small id="saved"></small><div class="actions">${button('library', '示例提案库', 'book', 'plain')}${button('reset', '清空草稿', '', 'plain')}</div></div></section>
 <section class="card" id="papers"><div class="row">${heading('02', '对照论文')}<span id="pc" class="pill"></span></div><p class="muted" style="margin-top:12px">精读最多 3 篇完整摘要。不选论文时仅诊断实验设计与价值。</p>
 <div class="search"><input aria-label="论文关键词" id="query" maxlength="180" placeholder="输入方法或问题关键词，推荐英文">${button('search', '库内检索', 'search')}</div>
 <div class="row">${button('manual', '手动添加摘要', 'plus', 'plain')}${button('arxiv', '检索 arXiv', '', 'plain')}${button('online', 'OpenAlex', '', 'plain')}</div>
 <div id="selected"></div><div id="results"></div></section></div>
 <div class="sticky"><section class="card"><h2>评测维度</h2>${axes.map((a) => '<div class="axis"><strong>' + a[0] + '</strong><div><b>' + a[1] + '</b><small>' + a[2] + '</small></div></div>').join('')}
 <div class="rule"></div><div class="row"><small>云端模型</small><b>${e(health.model)}</b></div>
 ${button('run', '开始评测　→', '', 'primary full')}<div class="muted center" id="mode"></div></section>
 <div class="muted center">提交后由 DeepSeek 处理 · 云端私有记录</div></div></div>`
  for (const k of ['title', 'body', 'resources', 'query']) {
    const el = $('#' + k)
    el.value = draft[k]
    el.oninput = () => {
      draft[k] = el.value
      persist()
      counts()
    }
  }
  $('#query').onkeydown = (ev) => {
    if (ev.key === 'Enter') $('[data-act=search]').click()
  }
  $('#file').onchange = async (ev) => {
    const f = ev.target.files[0]
    if (!f) return
    if (f.size > 30000) return toast('请导入不超过 6500 字符的 TXT 或 Markdown 文本')
    const s = await f.text()
    if (s.length > 6500) return toast('正文超过 6500 字符，请先提炼核心提案')
    if (draft.body && !confirm('覆盖当前正文？')) return
    draft.body = s
    if (!draft.title) draft.title = f.name.replace(/\.[^.]+$/, '').slice(0, 160)
    persist()
    editor()
  }
  counts()
  listPapers()
}
function counts() {
  $('#counter').textContent = draft.body.length + ' / 6500'
  $('#saved').textContent = draft.title || draft.body ? '✓ 草稿已自动保存' : '草稿自动保存'
  $('#pc').textContent = '已选 ' + draft.papers.length + ' / 3'
  $('#mode').textContent = draft.papers.length
    ? '精读 ' + draft.papers.length + ' 篇 · 预计数分钟'
    : '未选论文 · 仅评实验设计'
}
function listPapers() {
  $('#selected').innerHTML = draft.papers
    .map((p, i) => paper(p, button('remove:' + i, '移除', '', 'plain danger')))
    .join('')
  $('#results').innerHTML = found.length
    ? '<div class="rule"></div><div class="row"><h3>候选论文 · ' +
      found.length +
      '</h3>' +
      button('hide', '收起', '', 'plain') +
      '</div>' +
      found
        .map((p, i) =>
          paper(
            p,
            draft.papers.some((q) => q.text === p.text) ? pill('已选') : button('add:' + i, '选用', 'plus'),
          ),
        )
        .join('')
    : ''
  counts()
}
function manual() {
  dialog.innerHTML = `<form id="manualForm"><div class="row"><h2>手动添加对照论文</h2>${button('close', '关闭', 'close', 'plain')}</div><label>论文标题<input required maxlength="300" name="title"></label><label>原文链接<input name="url" type="url" maxlength="600" placeholder="https://…"></label><label>发表日期<input type="date" name="date"></label><label>完整摘要<textarea required name="text" minlength="30" maxlength="3200" rows="7" placeholder="请保留原文，30–3200 字符。英文摘要支持独立限定核验。"></textarea></label><br><button class="primary">加入评测</button></form>`
  dialog.showModal()
  $('#manualForm').onsubmit = (ev) => {
    ev.preventDefault()
    let p = Object.fromEntries(new FormData(ev.target))
    p.text = p.text.trim()
    if (!p.title.trim() || p.text.length < 30 || (p.url && !/^https?:\/\//i.test(p.url)))
      return alert('请检查标题、摘要和链接')
    if (draft.papers.some((a) => a.text === p.text)) return alert('摘要已添加')
    draft.papers.push({ ...p, origin: '手动提供' })
    persist()
    dialog.close()
    listPapers()
  }
}
const branches = {
  rival: '竞争解释',
  experiment: '最小区分实验',
  qualityControl: '实验质控',
  positive: '阳性结果',
  negative: '阴性结果',
  invalid: '实验无效',
}
function axesHTML(j) {
  const { cp, verdict: v } = j.result
  return axes
    .map(([a, name, desc, k]) => {
      const x = v[k]
      return (
        '<div class="axis"><strong>' +
        a +
        '</strong><div style="flex:1"><div class="row"><b>' +
        name +
        '</b>' +
        pill(x ? x.level : cp?.packetStatus || 'unknown') +
        '</div>' +
        (x
          ? '<p style="margin-top:7px">' +
            e(x.reason) +
            (x.score != null ? ' · 分支量表 ' + e(x.score) + ' / 4' : '') +
            '</p>' +
            (x.quote ? '<blockquote>提案原文　' + e(x.quote) + '</blockquote>' : '') +
            '<div class="muted">修改建议　' +
            e(x.action) +
            '</div>'
          : '<p>' +
            (cp ? e(coverageSummary(cp)) : '尚无可用的文献核验结论。') +
            '</p><small>判断仅涉及所选论文，未覆盖不代表首创。</small>') +
        '</div></div>'
      )
    })
    .join('')
}
// Only show quotations that can be located in this paper. A weaker claim is a probe, never evidence for the original.
const v5Label = (s) => (s === 'supported' ? '有依据' : s === 'missing' ? '未找到依据' : '待核实')
const v5Decision = (value) =>
  value === true ? '可能完整覆盖' : value === false ? '未证实完整覆盖' : '待核实'
function coverageSummary(cp) {
  if (cp.packetStatus !== cp.final.status)
    return '复核矩阵与模型终判不一致。请先核对证据，再判断论文是否完整覆盖提案。'
  return cp.final.rationale
}
const v5Intro = (v5) => {
  if (v5.error || !v5.results?.length) return 'V5 限定核验未完成，请核对摘要。'
  const conflicts = v5.results
    .filter((r) => typeof r.prior === 'boolean' && typeof r.decision === 'boolean' && r.prior !== r.decision)
    .map((r) => r.id)
  return (
    'V5 逐项举证 · 保留原判' +
    (v5.requiresReview ? '，需人工复核' : '') +
    (conflicts.length ? '。请优先核对结论有分歧的论文 ' + conflicts.join('、') : '') +
    '。删去限定后有依据，不能证明原条件成立。未找到依据也不代表论文否定了该条件。'
  )
}
function v5Source(v5, sourceId) {
  if (!v5 || v5.error) return ''
  const row = v5.results?.find((r) => r.id === sourceId)
  if (!row) return sourceId + ' · V5 缺少该篇结果，需人工复核。'
  return (
    sourceId +
    ' · 原判　' +
    v5Decision(row.prior) +
    '　 /　V5 实验建议　' +
    v5Decision(row.decision) +
    (row.requiresReview ? '　·　需人工复核' : '')
  )
}
function v5Part(cp, paper, part) {
  const v5 = cp.v5
  if (!v5 || v5.error) return
  const row = v5.results?.find((r) => r.id === paper.id)
  if (!row) return
  const byIndex = row.parts?.[cp.parts.indexOf(part)]
  const item =
    byIndex?.requirement === part.requirement
      ? byIndex
      : row.parts?.find((a) => a.requirement === part.requirement)
  if (!item) return { status: 'uncertain', reason: '未收到此项核验结果。', tests: [] }

  const norm = (s) =>
    String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
  const original = paper.fullContext || paper.text
  function verify(entry) {
    const quote = norm(entry.quote)
    const match = quote && norm(original).includes(quote)
    const invalid = !match && (quote || entry.status === 'supported')
    const offset = original.indexOf(entry.quote)
    const where = offset >= 0 ? '（摘要第 ' + (offset + 1) + ' 字符起）' : ''
    return {
      status: invalid ? 'uncertain' : entry.status,
      reason: invalid ? '缺少可定位的引文，请核对摘要。' : entry.reason,
      quote: match
        ? (entry.status === 'supported' ? '支持原句' : '关联原句') + where + '　' + entry.quote
        : '',
    }
  }
  const whole = verify(item)
  const full = item.fullStatus
    ? verify({ status: item.fullStatus, quote: item.fullQuote, reason: item.fullReason })
    : whole
  const tests = (item.tests ?? []).map((test) => {
    const scores = Number.isFinite(test.before) && Number.isFinite(test.after)
    const delta = Number.isFinite(test.gain) ? test.gain : scores ? test.after - test.before : null
    const control =
      'relaxedQuote' in test
        ? verify({ status: test.relaxedStatus, quote: test.relaxedQuote, reason: test.relaxedReason })
        : { status: test.relaxedStatus, reason: test.relaxedReason }
    const comparison = v5Label(full.status) + ' → ' + v5Label(control.status)
    const metric = scores ? '支持分　' + test.before.toFixed(3) + ' → ' + test.after.toFixed(3) : ''
    const change = delta == null ? '' : '变化 ' + (delta > 0 ? '+' : '') + delta.toFixed(3)
    return {
      ...verify(test),
      term: test.term,
      relaxed: test.relaxed,
      comparison,
      control,
      scores: [metric, change].filter(Boolean).join('　'),
    }
  })
  return {
    ...whole,
    tests,
    original: full.status !== whole.status || full.quote !== whole.quote ? full : null,
    score: Number.isFinite(item.score) ? '支持分 ' + item.score.toFixed(3) : '',
  }
}
function v5Card(part) {
  if (!part) return ''
  const badge = (s) =>
    '<span class="pill ' + (s === 'supported' ? '' : 'warn') + '">' + v5Label(s) + '</span>'
  const evidence = (x) =>
    (x.reason ? '<p>' + e(x.reason) + '</p>' : '') +
    (x.quote ? '<blockquote>' + e(x.quote) + '</blockquote>' : '')
  const tests = part.tests
    .map(
      (t) =>
        '<li><div class="row"><strong>限定　' +
        e(t.term) +
        '</strong>' +
        badge(t.status) +
        '</div>' +
        evidence({ ...t, quote: t.quote && part.quote === t.quote ? '引文同上方原条件。' : t.quote }) +
        '<div class="v5-relaxed"><small>删除该限定后</small><p>' +
        e(t.relaxed) +
        '</p><b>整项判断　' +
        e(t.comparison) +
        '</b>' +
        evidence(t.control) +
        (t.scores ? '<small>' + e(t.scores) + '　·　仅供排查</small>' : '') +
        '</div></li>',
    )
    .join('')
  return (
    '<div class="v5-card"><div class="row"><b>V5 · 条件核验</b>' +
    badge(part.status) +
    '</div>' +
    (part.score && !tests ? '<small>' + e(part.score) + '　·　仅供排查</small>' : '') +
    evidence(part) +
    (part.original
      ? '<div class="row"><b>逐项检查前的整句判断</b>' +
        badge(part.original.status) +
        '</div>' +
        evidence(part.original)
      : '') +
    (tests ? '<ol>' + tests + '</ol>' : '<small>本项没有可展示的删词对照。</small>') +
    '</div>'
  )
}
function v5Lines(part) {
  if (!part) return []
  const out = ['V5 条件核验　' + v5Label(part.status), part.score, part.reason, part.quote]
  if (part.original)
    out.push(
      '逐项检查前的整句判断　' + v5Label(part.original.status),
      part.original.reason,
      part.original.quote,
    )
  for (const test of part.tests) {
    out.push(
      '限定　' + test.term + '　' + v5Label(test.status),
      test.reason,
      test.quote,
      '删除该限定后　' + test.relaxed,
      '整项判断　' + test.comparison,
      test.control.reason,
      test.control.quote,
      test.scores,
    )
  }
  return out.filter(Boolean)
}

function evidence(j) {
  const { cp, drift } = j.result
  if (!cp)
    return (
      '<p>未完成文献核验，无法判断贡献差异。可编辑重评并补充先例。</p>' +
      j.input.papers.map((p) => paper(p)).join('')
    )
  const qr = cp.qualifierReview
  return (
    '<div class="steps">' +
    [
      ['整体初判', cp.initial.status],
      ['局部汇总', cp.localStatus],
      ['复核矩阵', cp.packetStatus],
      ['模型终判', cp.final.status],
    ]
      .map(([k, v]) => '<div class="step"><small>' + k + '</small><br><b>' + e(stat[v]) + '</b></div>')
      .join('') +
    '</div>' +
    '<p>初判依据　' +
    e(cp.initial.rationale) +
    (cp.packetStatus !== cp.final.status
      ? '</p><p class="notice">模型终判与矩阵不一致，以下理由仅供核对。' + e(cp.final.rationale)
      : '') +
    '</p><p>交叉复核　' +
    (cp.crossReview.conflict
      ? cp.crossReview.status === 'rechecked'
        ? '存在冲突，已结合完整摘要重读'
        : '冲突未消解'
      : '整体与局部一致') +
    (cp.v5 ? '　·　V4 独立核验　' : '　·　限定核验　') +
    (!qr ? '未触发' : qr.error ? '未完成' : qr.requiresReview ? '需复查' : '未提示分歧') +
    '</p>' +
    (cp.v5
      ? '<p class="' +
        (cp.v5.error || cp.v5.requiresReview ? 'notice' : 'muted') +
        '">' +
        e(v5Intro(cp.v5)) +
        '</p>'
      : '') +
    cp.coverage
      .map((row) => {
        const p = cp.sources.find((p) => p.id === row.sourceId),
          z = qr?.results?.find((a) => a.id === p.id)
        const sourceReview = v5Source(cp.v5, p.id)
        return (
          paper({ ...p, title: p.id + ' · ' + p.title }) +
          (sourceReview ? '<p class="v5-source">' + e(sourceReview) + '</p>' : '') +
          row.checks
            .map((c) => {
              const part = cp.parts.find((t) => t.id === c.partId),
                audit = z?.audit?.find((a) => a.requirement === part.requirement)
              return (
                '<div class="sub"><div class="row"><b>' +
                e(part.proposalQuote) +
                '</b>' +
                pill(c.relation) +
                '</div><small>' +
                e(part.requirement) +
                '</small><p>' +
                e(c.rationale) +
                '</p>' +
                (c.quote && c.traceability === 'passed'
                  ? '<blockquote>摘要第 ' +
                    (p.text.indexOf(c.quote) + 1) +
                    ' 字符起　' +
                    e(c.quote) +
                    '</blockquote>'
                  : c.traceability === 'failed'
                    ? '<p>引文未匹配，不能据此判为覆盖。</p>'
                    : '') +
                v5Card(v5Part(cp, p, part)) +
                (audit
                  ? '<details><summary>' +
                    (cp.v5 ? 'V4 · ' : '') +
                    '独立核验 · 查看候选原句与限定词</summary><blockquote>' +
                    e(audit.quote) +
                    '</blockquote><p>独立判断　' +
                    e(audit.supported ? '有依据' : '未证实') +
                    ' · ' +
                    e(audit.reason) +
                    '</p>' +
                    '</details>'
                  : '') +
                '</div>'
              )
            })
            .join('')
        )
      })
      .join('') +
    '<h3>偏移审计</h3><p>' +
    (drift?.status === 'no_drift_detected'
      ? '已审计的文献判断未检出偏移，仍需人工判断。'
      : !drift
        ? '未完成'
        : drift.valid
          ? '发现待复核项'
          : '审计引文未通过校验，需人工判断') +
    '</p>' +
    (drift?.issues || [])
      .map((t) => '<blockquote>' + e(t.quote) + '<br>' + e(t.reason) + '</blockquote>')
      .join('')
  )
}
function showJob(j) {
  current = j
  const top =
    '<div class="row"><h1>' +
    e(j.input.title) +
    '</h1>' +
    pill(j.status) +
    '</div><p class="muted">' +
    stamp(j.created) +
    ' · ' +
    j.input.papers.length +
    ' 篇对照论文' +
    (j.finished ? ' · 含排队耗时 ' + Math.round((j.finished - j.created) / 1000) + ' 秒' : '') +
    '</p>'
  const original =
    '<details class="card"><summary>查看提案原文与资源</summary><p class="pre">' +
    e(j.input.body) +
    '\n' +
    e(j.input.resources) +
    '</p></details>'
  const edit = button('edit', '编辑重评', 'edit')
  if (!j.result) {
    const busy = ['running', 'queued'].includes(j.status)
    page.innerHTML =
      top +
      '<div class="card"><h2>' +
      e(j.stage || stat[j.status]) +
      ' ' +
      e(j.detail) +
      '</h2>' +
      (busy
        ? '<p>可离开页面，任务会继续运行。返回评测记录即可查看进度。</p><div class="steps">' +
          ['整体判断', '拆解贡献', '核对提案', '逐篇比对', '交叉复核', '限定核验', '实验诊断', '偏移审计']
            .map(
              (s, i) =>
                '<div class="step ' +
                (j.step === i ? 'current' : j.step > i ? 'done' : '') +
                '">' +
                (j.step === i ? '<i></i>' : '') +
                s +
                '</div>',
            )
            .join('') +
          '</div><small>按证据和判断分歧选择步骤，未触发的检查会跳过。</small><div class="rule"></div>' +
          button('cancel', '取消任务')
        : '<p>' +
          e(j.error || '任务已取消') +
          '</p>' +
          edit +
          ' ' +
          button('retry', '重新提交') +
          ' ' +
          button('delete', '删除', '', 'danger')) +
      '</div>' +
      original
    return
  }
  const { verdict: v, flags, cp } = j.result
  const recommendation =
    cp?.packetStatus === 'covered_in_packet'
      ? '核对先例，重新界定贡献'
      : v.feasibility.level === 'blocked'
        ? '先解决资源阻断'
        : v.mechanism.level !== 'supported'
          ? '优先修订实验对照'
          : flags.length
            ? '补证后再决策'
            : '准备最小验证'
  page.innerHTML =
    top +
    `<div class="actions">${edit}${button('print', '打印 / PDF', 'file')}${button('text', '文本报告', 'download')}${button('json', '完整 JSON', 'download')}${button('compare', '版本对比', 'compare')}${button('delete', '删除', '', 'plain danger')}</div>
 <div class="tabs">${[
   ['diagnosis', '五项诊断'],
   ['test', '实验建议'],
   ['ledger', '证据核验'],
   ['human', '人工复核'],
 ]
   .map(([id, n]) => button('jump:' + id, n))
   .join('')}</div>
 <section class="card"><div class="eyebrow">MODEL REVIEW · 模型评审草案</div><h2>${recommendation}</h2><p>${e(v.priority)}</p>${flags.length ? '<div class="notice"><b>待复核 · ' + flags.length + ' 项</b>' + flags.map((f) => '<p>• ' + e(f) + '</p>').join('') + '</div>' : ''}<small>${e(j.result.model)} · 全球新颖性未知 · 诊断与建议需领域人员确认</small></section>
 ${original}
 <section class="card" id="diagnosis">${heading('01', '五项诊断')}${axesHTML(j)}</section>
 <section class="card" id="test">${heading('02', '实验建议')}<p class="muted">以下为待检验的假设和拟议实验。阳性、阴性和失效的解释遵循统一规则，具体阈值需提前约定。</p>${Object.entries(
   branches,
 )
   .filter(([k]) => v[k])
   .map(([k, s]) => '<div class="sub"><h3>' + s + '</h3>' + e(v[k]) + '</div>')
   .join('')}</section>
 <section class="card" id="ledger">${heading('03', '证据核验')}${evidence(j)}</section>
 <section class="card" id="human">${heading('04', '人工复核')}<p class="pre">${j.note ? e(stat[j.note.decision]) + ' · ' + stamp(j.note.time) + '\n' + e(j.note.text) : '尚未记录人工意见。'}</p>
 ${findingForm(j)}<form id="noteForm"><label>研究决策<select id="decision">${['pending', 'revise', 'proceed', 'stop'].map((d) => '<option value="' + d + '" ' + (j.note?.decision === d ? 'selected' : '') + '>' + stat[d] + '</option>').join('')}</select></label><label>复核记录<textarea id="note" required maxlength="3000" placeholder="记录核对过的限定条件、证据位置及下一步行动">${e(j.note?.text)}</textarea></label><br><button class="primary">保存复核意见</button></form></section>`
  $('#noteForm').onsubmit = async (ev) => {
    ev.preventDefault()
    try {
      await api('/api/note', {
        id: j.id,
        decision: $('#decision').value,
        text: $('#note').value,
        findings: readFindings(j),
      })
      showJob(await api('/api/jobs/' + j.id))
      $('#human').scrollIntoView()
      toast('复核意见已保存')
    } catch (err) {
      toast(err.message)
    }
  }
}
function historyView() {
  page.innerHTML =
    '<div class="row"><h1>评测记录</h1><a class="btn primary" href="#new">新建评测</a></div><div class="card"><input id="filter" placeholder="搜索提案标题" aria-label="搜索提案标题"><br><div id="rows"></div></div>'
  $('#filter').oninput = rows
  rows()
}
function rows() {
  $('#rows').innerHTML =
    jobs
      .filter((j) => j.title.toLowerCase().includes($('#filter').value.toLowerCase()))
      .map(
        (j) =>
          '<div class="entry"><a href="#job/' +
          j.id +
          '">' +
          e(j.title) +
          '<small>' +
          stamp(j.created) +
          ' · ' +
          j.count +
          ' 篇论文</small></a>' +
          pill(j.status) +
          '<small>' +
          e(j.status === 'running' ? j.stage : j.flags ? j.flags + ' 项待核对' : '') +
          '</small><a href="#job/' +
          j.id +
          '">查看 →</a></div>',
      )
      .join('') ||
    '<div class="empty">' + icon('history') + '<p>暂无匹配记录</p><a href="#new">去评测提案 →</a></div>'
}
function guide() {
  page.innerHTML =
    '<h1>评测方法</h1><section class="card"><h2>从提案到证据</h2><p>先写清问题、方法、资源与验证方案，再通过英文关键词检索内置 InnoEval 论文，或导入完整摘要。示例会自动选取一篇库内论文。联网按钮只将检索词发送到所选的 arXiv 或 OpenAlex。需自行检查日期、论文相关性和来源。</p><p>每次评测聚焦一项主要贡献，按所选摘要判断覆盖。条件须由同一篇论文共同支持。整体与局部有分歧时重读完整摘要，判断一致且明确时通过单独的 API 调用逐项核对限定词和原句。独立核验不接收初判结果，不自动改写结论。</p><p>V5 单独检查每个限定条件，再移除该限定，比较前后证据。例如，论文提到“映射”，但未说明“可逆”，就需要核对这项限定的依据。未找到依据表示当前材料没有证实该条件。待核实表示信息不足或相互冲突。两者都不能直接推断该条件不成立。</p><p>检索可能遗漏先例。未找到证据不等于全球首创。系统不会将多篇论文拼成单个完整先例。</p></section><section class="card"><h2>评测量表</h2>' +
    axes
      .map(
        ([k, n, d]) =>
          '<div class="axis"><strong>' + k + '</strong><div><b>' + n + '</b><p>' + d + '</p></div></div>',
      )
      .join('') +
    '<p>结果信息量沿用项目 0–4 级量表。0 无分支，1 仅成功，2 双向但混淆未排除，3 能区分解释，4 还包含边界、决策与失效条件。各项独立判断，已知阻断不由其他维度抵消。</p><p>模型草案需人工核对。保存复核意见不会改写原始判断。可用编辑重评保留两个版本，再对比诊断。</p></section><section class="card"><h2>数据与运行</h2><p>评测按账号隔离。草稿只在当前标签页保存，退出时清除。提案和评审存入 Supabase，模型评测调用 DeepSeek。管理员和服务商可能处理这些数据，请仅上传允许外发的内容。</p></section>'
}
async function refresh() {
  jobs = await api('/api/jobs')
  $('#recent').innerHTML =
    '<small>最近评测</small>' +
    jobs
      .slice(0, 5)
      .map((j) => '<a href="#job/' + j.id + '" title="' + e(j.title) + '">' + e(j.title) + '</a>')
      .join('')
  if ($('#rows')) rows()
}

async function status() {
  try {
    health = await api('/api/health')
    if (!account) {
      account = health.id
      try {
        draft = JSON.parse(sessionStorage.getItem('draft:' + account)) || empty()
      } catch {}
      document.body.classList.remove('locked')
      $('#identity').textContent = health.email
      $('#health').innerHTML = '<i class="on"></i>在线评测 · 每日 ' + health.limit + ' 次'
      await render()
    }
  } catch (err) {
    $('#authMessage').textContent = err.message === '请登录' ? '请使用受邀邮箱登录。' : err.message
  }
}

async function render() {
  const n = ++epoch
  route = location.hash.slice(1) || 'new'
  const [view, id] = route.split('/')
  dialog.close()
  window.scrollTo(0, 0)
  const menu = [
    ['new', '新建评测', 'edit'],
    ['history', '评测记录', 'history'],
    ['guide', '评测方法', 'book'],
  ]
  $('nav').innerHTML = menu
    .map(
      ([k, t, i]) =>
        '<a href="#' +
        k +
        '" class="' +
        (k === view || (k === 'history' && view === 'job') ? 'active' : '') +
        '">' +
        icon(i) +
        t +
        '</a>',
    )
    .join('')
  $('#crumb').textContent = '科研提案评测　/　' + (menu.find((a) => a[0] === view)?.[1] || '评测详情')
  if (view === 'job') {
    page.innerHTML = '<div class="card">加载评测记录…</div>'
    try {
      const j = await api('/api/jobs/' + encodeURIComponent(id))
      if (n === epoch) showJob(j)
    } catch (err) {
      if (n === epoch)
        page.innerHTML = '<div class="card">' + e(err.message) + '　<a href="#history">返回记录</a></div>'
    }
  } else if (view === 'history') historyView()
  else if (view === 'guide') guide()
  else editor()
  refresh().catch((err) => toast(err.message))
}
async function submit(x) {
  if (
    !confirm(
      '提案和所选摘要将存入 Supabase，并发送给 DeepSeek 评测。提交消耗一次额度，取消不退回。确认有权上传这些材料并开始评测？',
    )
  )
    return
  const j = await api('/api/jobs', x)
  await refresh()
  location.hash = 'job/' + j.id
}
async function compare() {
  const other = jobs.filter((j) => j.status === 'done' && j.id !== current.id)
  if (!other.length) return toast('完成另一次评测后即可对比')
  dialog.innerHTML =
    '<div class="row"><h2>版本对比</h2>' +
    button('close', '关闭', 'close', 'plain') +
    '</div><label>选择对照记录<select id="other">' +
    other
      .map((j) => '<option value="' + j.id + '">' + e(j.title) + ' · ' + stamp(j.created) + '</option>')
      .join('') +
    '</select></label><br><div id="pair" class="cols"></div>'
  dialog.showModal()
  async function update() {
    const j = await api('/api/jobs/' + $('#other').value)
    $('#pair').innerHTML = [current, j]
      .map(
        (q, i) =>
          '<div><small>' +
          (i ? '对照' : '当前') +
          ' · ' +
          stamp(q.created) +
          '</small><h3>' +
          e(q.input.title) +
          '</h3><p>' +
          e(q.result.verdict.priority) +
          '</p>' +
          axesHTML(q) +
          '</div>',
      )
      .join('')
  }
  $('#other').onchange = () => update().catch((err) => toast(err.message))
  await update()
}
async function act(s) {
  const [a, index] = s.split(':')
  if (a === 'close') return dialog.close()
  if (a === 'jump') return $('#' + index).scrollIntoView({ behavior: 'smooth' })
  if (a === 'upload') return $('#file').click()
  if (a === 'library') {
    const examples = await api('/api/examples')
    dialog.innerHTML =
      '<div class="row"><h2>示例提案库</h2>' +
      button('close', '关闭', 'close', 'plain') +
      '</div><p>内置 ' +
      examples.length +
      ' 份公开演示提案。长提案按章节摘录，已标出精简处。载入将替换当前草稿和所选论文。</p><input id="pick" placeholder="搜索题目或编号" aria-label="筛选提案"><div id="examples"></div>'
    dialog.showModal()
    function filter() {
      const q = $('#pick').value.toLowerCase()
      $('#examples').innerHTML =
        examples
          .map((x, i) =>
            (x.title + ' ' + x.id).toLowerCase().includes(q)
              ? '<div class="paper"><div class="row"><b>' +
                e(x.title) +
                '</b><button data-index="' +
                i +
                '">载入</button></div><small>' +
                e(x.id) +
                ' · ' +
                (x.shortened ? '章节摘录' : '完整正文') +
                '</small><details><summary>预览</summary><p>' +
                e(x.body) +
                '</p></details></div>'
              : '',
          )
          .join('') || '<p>没有匹配的提案</p>'
    }
    $('#pick').oninput = filter
    filter()
    $('#examples').onclick = (ev) => {
      const i = ev.target.dataset.index
      if (i === undefined) return
      const x = examples[i]
      draft = { ...empty(), title: x.title, body: x.body }
      found = []
      persist()
      dialog.close()
      editor()
      window.scrollTo(0, 0)
    }
    return
  }
  if (a === 'edit' || a === 'sample' || a === 'reset') {
    if (
      (draft.title || draft.body || draft.papers.length) &&
      !(a === 'edit' && JSON.stringify(current.input) === JSON.stringify(draft)) &&
      !confirm('将替换当前草稿，已提交的记录不受影响。继续？')
    )
      return
    draft =
      a === 'edit' ? structuredClone(current.input) : a === 'sample' ? await api('/sample.json') : empty()
    found = []
    if (a === 'sample') draft.papers = (await api('/api/search', { query: draft.query })).slice(0, 1)
    persist()
    if (route === 'new') editor()
    else location.hash = 'new'
    return
  }
  if (a === 'search' || a === 'online' || a === 'arxiv') {
    if (draft.query.trim().length < 2) {
      $('#query').focus()
      return toast('请输入至少两个字符的检索词')
    }
    if (
      a !== 'search' &&
      !confirm(
        '仅将下列关键词发送到 ' +
          (a === 'arxiv' ? 'arXiv' : 'OpenAlex') +
          ' 检索，是否继续？\n' +
          draft.query,
      )
    )
      return
    const n = epoch
    $('#results').textContent = '正在检索…'
    try {
      const results = await api('/api/search', {
        query: draft.query,
        online: a === 'arxiv' ? 'arXiv' : a === 'online',
      })
      if (n !== epoch) return
      found = results
      listPapers()
      if (!found.length) $('#results').textContent = '没有匹配的摘要，请换用英文关键词或手动添加。'
    } catch (err) {
      if (n === epoch)
        $('#results').textContent = '检索失败 · ' + err.message + '。可改用库内检索或手动添加。'
    }
    return
  }
  if (['manual', 'add'].includes(a) && draft.papers.length >= 3) return toast('已达三篇，请先移除一篇')
  if (a === 'manual') return manual()
  if (['hide', 'remove', 'add'].includes(a)) {
    if (a === 'hide') found = []
    if (a === 'remove') draft.papers.splice(+index, 1)
    if (a === 'add') draft.papers.push(found[+index])
    persist()
    listPapers()
    return
  }
  if (a === 'run') {
    if (draft.title.trim().length < 2) {
      $('#title').focus()
      return toast('请填写至少两个字符的标题')
    }
    if (draft.body.trim().length < 30) {
      $('#body').focus()
      return toast('请填写至少 30 个字符的正文')
    }
    return submit(draft)
  }
  const id = current.id
  if (a === 'retry') return submit(current.input)
  if (a === 'cancel' && confirm('取消这次评测？')) {
    await api('/api/cancel', { id })
    return render()
  }
  if (a === 'delete' && confirm('永久删除这次评测、证据和复核意见？')) {
    await api('/api/delete', { id })
    location.hash = 'history'
    return
  }
  if (a === 'compare') return compare()
  if (a === 'print') {
    const closed = [...document.querySelectorAll('details:not([open])')]
    closed.forEach((d) => (d.open = true))
    window.print()
    closed.forEach((d) => (d.open = false))
  }
  if (a === 'text' || a === 'json') {
    const link = document.createElement('a')
    link.download = '见微-' + id + (a === 'text' ? '.txt' : '.json')
    link.href = URL.createObjectURL(
      new Blob([a === 'text' ? '\ufeff' + textReport(current) : JSON.stringify(current, null, 2)], {
        type: a === 'text' ? 'text/plain' : 'application/json',
      }),
    )
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
}
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-act]')
  if (!b) return
  b.disabled = true
  try {
    await act(b.dataset.act)
  } catch (err) {
    toast(err.message)
  } finally {
    b.disabled = false
  }
})
let polling = false
setInterval(async () => {
  if (polling || !account || document.hidden) return
  polling = true
  try {
    const n = epoch,
      j = current
    if (j && route === 'job/' + j.id && ['running', 'queued'].includes(j.status)) {
      const d = await api('/api/jobs/' + j.id)
      if (epoch === n && JSON.stringify(j) !== JSON.stringify(d)) showJob(d)
    }
    if (route === 'history' || jobs.some((a) => ['running', 'queued'].includes(a.status))) await refresh()
  } catch {
    status()
  } finally {
    polling = false
  }
}, 7000)

window.onhashchange = () => {
  if (account) render()
}
$('#login').onsubmit = async (ev) => {
  ev.preventDefault()
  const b = $('#login button')
  b.disabled = true
  try {
    await api('/api/login', { email: $('#email').value.trim(), password: $('#password').value })
    $('#password').value = ''
    await status()
  } catch (err) {
    $('#authMessage').textContent = err.message
  } finally {
    b.disabled = false
  }
}
$('#logout').onclick = async () => {
  try {
    await api('/api/logout', {})
    sessionStorage.removeItem('draft:' + account)
    location.replace('/')
  } catch {
    toast('退出未完成，请检查网络后重试。')
  }
}
status()
setInterval(() => {
  if (account && !document.hidden) status()
}, 120000)

function findings(j) {
  const cp = j.result.cp
  if (!cp) return []
  return cp.coverage.flatMap((r) =>
    r.checks.map((c) => {
      const p = cp.parts.find((p) => p.id === c.partId),
        s = cp.sources.find((s) => s.id === r.sourceId)
      const saved = j.note?.findings?.find((f) => f.id === s.id && f.partId === p.id)
      return { s, p, c, saved }
    }),
  )
}
function findingForm(j) {
  const fs = findings(j)
  if (!fs.length) return ''
  return (
    fs
      .map(({ p, s, saved }) =>
        saved
          ? '<div class="sub">' +
            e(s.id) +
            ' · ' +
            e(p.proposalQuote) +
            '　' +
            pill(saved.relation) +
            (saved.quote ? '<blockquote>' + e(saved.quote) + '</blockquote>' : '') +
            '</div>'
          : '',
      )
      .join('') +
    '<details class="manual-check"><summary>逐项修订覆盖判断 · ' +
    fs.length +
    ' 项</summary><p>只填写要核对的项，选择“有支持”时须粘贴原句。点击下方保存复核意见后生效，模型原判会保留。</p>' +
    fs
      .map(
        ({ s, p, c, saved }, i) =>
          '<div class="sub"><b>' +
          e(s.id) +
          ' · ' +
          e(p.proposalQuote) +
          '</b><p>模型判断　' +
          e(stat[c.relation]) +
          '</p><details><summary>展开论文摘要</summary><p>' +
          e(s.text) +
          '</p></details><label>人工判断<select id="rel' +
          i +
          '"><option value="">不作判定</option>' +
          ['established', 'not_established', 'unknown']
            .map(
              (k) =>
                '<option value="' +
                k +
                '" ' +
                (saved?.relation === k ? 'selected' : '') +
                '>' +
                stat[k] +
                '</option>',
            )
            .join('') +
          '</select></label><label>原句<textarea maxlength="3200" id="src' +
          i +
          '">' +
          e(saved?.quote || '') +
          '</textarea></label></div>',
      )
      .join('') +
    '</details>'
  )
}
function readFindings(j) {
  return findings(j)
    .map(({ p, s }, i) => ({
      id: s.id,
      partId: p.id,
      relation: $('#rel' + i).value,
      quote: $('#src' + i).value.trim(),
    }))
    .filter((f) => f.relation)
}
function textReport(j) {
  const { verdict: v, flags, cp, drift } = j.result
  const lines = [
    '见微  /  科研提案评测 · 模型草案',
    j.input.title,
    stamp(j.created) + ' · ' + j.result.model,
    j.result.scope,
    '',
    '提案原文',
    j.input.body,
    j.input.resources,
    '',
    '优先改进',
    v.priority,
    ...flags.map((f) => '待复核 · ' + f),
    '',
    '五项诊断',
  ]
  for (const [a, n, , k] of axes) {
    const r = v[k]
    lines.push(
      a +
        '  ' +
        n +
        '　' +
        stat[r ? r.level : cp?.packetStatus || 'unknown'] +
        (r?.score != null ? '　' + r.score + '/4' : ''),
      r ? r.reason : cp ? coverageSummary(cp) : '没有可用的文献结论。',
    )
    if (r?.quote) lines.push('提案原句　' + r.quote)
    if (r) lines.push('改进　' + r.action)
  }
  lines.push('', '实验建议 · 分支为通用判据')
  for (const [k, n] of Object.entries(branches)) if (v[k]) lines.push(n + '　' + v[k])
  lines.push('', '证据与判断')
  for (const [i, p] of j.input.papers.entries())
    lines.push(
      'P' + (i + 1) + '  ' + p.title,
      [p.origin, p.date || '日期未核实', p.url].join('　'),
      p.text,
      '',
    )
  if (cp)
    lines.push(
      '初判 → 局部 → 复核矩阵 → 终判',
      [cp.initial.status, cp.localStatus, cp.packetStatus, cp.final.status].map((k) => stat[k]).join(' → '),
      cp.initial.rationale,
      cp.final.rationale,
    )
  if (cp?.v5) lines.push('', v5Intro(cp.v5))
  const reported = new Set()
  for (const { s, p, c, saved } of findings(j)) {
    const sourceReview = v5Source(cp.v5, s.id)
    if (sourceReview && !reported.has(s.id)) {
      lines.push('', sourceReview)
      reported.add(s.id)
    }
    lines.push('', s.id + ' · ' + p.proposalQuote + '　' + stat[c.relation], c.rationale)
    if (c.quote && c.traceability === 'passed') lines.push('论文原句　' + c.quote)
    lines.push(...v5Lines(v5Part(cp, s, p)))
    if (saved) lines.push('人工判定　' + stat[saved.relation] + '　' + saved.quote)
  }
  lines.push(
    '',
    '文献偏移审计　' +
      (drift?.status === 'no_drift_detected' ? '未检出偏移' : drift ? '需要复核' : '未完成'),
  )
  for (const t of drift?.issues || []) lines.push(t.quote + '　' + t.reason)
  lines.push(
    '',
    '人工意见',
    j.note ? stat[j.note.decision] + '　' + stamp(j.note.time) + '\n' + j.note.text : '未填写',
  )
  return lines.join('\r\n')
}
