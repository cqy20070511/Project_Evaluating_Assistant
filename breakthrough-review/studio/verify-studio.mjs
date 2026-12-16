import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditSchemaFor, explicitSuccess } from './evaluate.mjs'
import { auditReport } from '../novelty-checkpoints.mjs'
const sample = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url)))
const lines = sample.body.split(/(?<=。)/)
assert.equal(explicitSuccess(lines),4)
assert.equal(explicitSuccess(['若指标未达到要求，将终止实验。']),0)
assert.equal(explicitSuccess(['若没有改善，则放弃当前假设。']),0)
assert.equal(explicitSuccess(['If accuracy improves, we will deploy the system.']),1)
assert.equal(explicitSuccess(['数据集与模型均相同。']),0)
const draft = {coverageJudgment:'摘要已经明确报告了五篇文档。'}
async function check(quote){
 const result = await auditReport({review:draft,checkpoints:{sources:[],parts:[],coverage:[],final:{}},call:async request=>{
 const original = request.schema.properties.issues.items.properties
 const schema = auditSchemaFor(request.schema, draft)
 const fields = schema.properties.issues.items.properties
 assert.deepEqual(fields.field.enum,['coverageJudgment'])
 assert(!fields.quote.enum && !fields.reason.enum && !original.field.enum)
 return {value:{issues:[{field:'coverageJudgment',quote,reason:'没有报告文档数量。',kind:'overstates_prior_work'}]}}
 }})
 assert.equal(result.status,'requires_review')
 return result.valid
}
assert.equal(await check('coverageJudgment'),false)
assert.equal(await check('五篇文档'),true)
console.log('Branch evidence, isolated audit fields and exact quotations passed.')
