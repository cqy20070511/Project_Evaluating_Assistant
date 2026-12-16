import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
for (const path of process.argv.slice(2)) {
 const job = JSON.parse(readFileSync(path,'utf8'))
 assert.equal(job.status,'done')
 const {input,result:r}=job
 const proposal=[input.title,input.body,input.resources].filter(Boolean).join('\n')
 for(const k of ['feasibility','mechanism','update','value']){
  const v=r.verdict[k]
  assert(v.action&&v.reason)
  if(v.level==='supported'||v.level==='blocked')assert(v.quote)
  if(v.quote)assert(proposal.includes(v.quote))
 }
 assert(r.verdict.rival&&r.verdict.experiment&&r.verdict.invalid&&r.verdict.negative&&r.verdict.positive)
 if(!input.papers.length){
  assert(!r.cp&&r.flags.some(t=>t.includes('未知')))
 } else {
  assert(r.cp&&r.cp.worldNovelty==='unknown')
  assert.equal(r.cp.coverage.length,input.papers.length)
  for(const [i,row] of r.cp.coverage.entries()){
   assert.equal(row.checks.length,r.cp.parts.length)
   for(const check of row.checks)if(check.relation==='established')assert(check.quote&&input.papers[i].text.includes(check.quote))
  }
  for(const part of r.cp.parts)assert(proposal.includes(part.proposalQuote))
  if(!r.cp.crossReview.conflict&&r.cp.packetStatus!=='unknown'){
   assert.equal(r.cp.qualifierReview.results.length,input.papers.length)
   for(const [i,s] of r.cp.qualifierReview.results.entries())for(const item of s.audit){
    assert.equal(input.papers[i].text.replace(/\s+/g,' ').trim().slice(item.start,item.end),item.quote)
   }
  }
  assert(r.drift?.valid)
 }
 console.log(job.id, r.version, r.verdict.update.score, r.cp?.packetStatus, r.drift?.status, r.flags)
}