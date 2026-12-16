// Preserve the raw trace. Remove dangling text only at the generation schema's character limit.
export function present(job) {
  if (!job.result) return job
  const copy = structuredClone(job)
  const { verdict, flags } = copy.result
  function complete(value) {
    if (typeof value !== 'string' || Array.from(value).length !== 180 || /[。！？.!?]$/.test(value))
      return value
    const end = Math.max(...['。', '！', '？', '. ', '; ', '；'].map((mark) => value.lastIndexOf(mark)))
    const warning = '有建议达到字数上限，已省去可能截断的末句。请核对 JSON 中的原始输出并补充判据。'
    if (!flags.includes(warning)) flags.push(warning)
    return end > 0 ? value.slice(0, end + 1) : '建议可能被截断，需人工补充。'
  }
  for (const [key, value] of Object.entries(verdict)) {
    if (typeof value === 'string') verdict[key] = complete(value)
    else for (const field of ['reason', 'action']) value[field] = complete(value[field])
  }
  return copy
}
