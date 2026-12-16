import assert from 'node:assert/strict';
import {runNoveltyCheckpoints, auditReport} from './novelty-checkpoints.mjs';
const parts = [{id: 'task', requirement: 'test X', proposalQuote: 'test X'},
  {id: 'mechanism', requirement: 'use Y', proposalQuote: 'use Y'}];
const source = {id: 'P1', text: 'test X; use Y', url: 'https://example.org/source'};
async function run(relations, {quote = 'test X', initial = 'covered_in_packet', final, sources = [source],
  v5Check = packet => packet.sources.map(s=>({id:s.id,prior:s.prior,decision:s.prior,requiresReview:false,
    parts:packet.parts.map(requirement=>({requirement,quote:'',status:'uncertain',tests:[]}))})),
  qualifierCheck = packet => packet.sources.map(s=>({id:s.id,decision:s.covered}))} = {}) {
  let coverageCall = 0;
  const call = async ({input}) => {
    let value;
    if (input.auditRequirements) value = {adequate: true, reason: 'captures mechanism'};
    else if (input.proposal && input.sources) value = {status: initial, rationale: 'initial'};
    else if (input.proposal && !input.source) value = {parts};
    else if (input.source) {
      const rel = relations[coverageCall++] ?? relations[0];
      value = {checks: parts.map((p, i) => ({partId: p.id, relation: rel[i],
        quote: rel[i] === 'established' ? (i ? 'use Y' : quote) : '', rationale: 'check'}))};
    } else value = {status: final ?? input.packetStatus, rationale: 'checked'};
    return {value, raw: {mock: true}};
  };
  return runNoveltyCheckpoints({proposal: 'We test X and use Y.', sources, model: 'mock', call,qualifierCheck,v5Check});
}
const complete = await run([['established', 'established']]);
assert.equal(complete.packetStatus, 'covered_in_packet');
assert.equal(complete.worldNovelty, 'unknown');
const partial = await run([['established', 'not_established']]);
assert.equal(partial.packetStatus, 'not_established_in_packet');
assert.equal(partial.judgmentChanged, true);
const fabricated = await run([['established', 'established']], {quote: 'fabricated quotation'});
assert.equal(fabricated.packetStatus, 'unknown');
assert.equal(fabricated.requiresReview, true);
assert.equal(fabricated.coverage[0].checks[0].quote,'');
assert.equal(fabricated.coverage[0].checks[1].relation,'established');
assert(!JSON.stringify(fabricated.calls.find(c=>c.stage==='checked_judgment').input).includes('fabricated quotation'));
const joint = await run([['established', 'not_established'], ['not_established', 'established']],
  {sources: [source, {...source, id: 'P2'}]});
assert.equal(joint.packetStatus, 'not_established_in_packet');
const empty = await run([], {sources: []});
assert.equal(empty.packetStatus, 'unknown');
const contradictory = await run([['established', 'not_established']], {final: 'covered_in_packet'});
assert.equal(contradictory.requiresReview, true);
const audit = await auditReport({review: {closestComparison: 'Already solved'}, checkpoints: partial,
  model: 'mock', call: async () => ({value: {issues: [{field: 'closestComparison', quote: 'Already solved',
    kind: 'overstates_prior_work', reason: 'missing mechanism'}]}, raw: {mock: true}})});
assert.equal(audit.status, 'requires_review');
const brokenAudit = await auditReport({review: {closestComparison: 'text'}, checkpoints: partial,
  model: 'mock', call: async () => ({value: {issues: [{field: 'closestComparison', quote: 'not in draft'}]}, raw: {mock: true}})});
assert.equal(brokenAudit.valid, false);
let failureRecord;
await assert.rejects(runNoveltyCheckpoints({proposal: 'test X', sources: [], model: 'mock',
  call: async () => { const error = new Error('truncated'); error.raw = {message: {content: '{'}}; throw error; },
  save: state => { failureRecord = structuredClone(state); }}), /truncated/);
assert.equal(failureRecord.calls[0].raw.message.content, '{');
await assert.rejects(runNoveltyCheckpoints({proposal: 'test X', sources: [], model: 'mock',
  call: async ({input}) => ({value: input.sources ? {status: 'unknown', rationale: 'unknown'} :
    {parts: [{id: 'X', requirement: 'invented', proposalQuote: 'not in proposal'}]}, raw: {mock: true}})}),
  /untraceable/);
await assert.rejects(runNoveltyCheckpoints({proposal: 'We test X and use Y.', sources: [], model: 'mock',
  call: async ({input}) => ({value: input.auditRequirements ? {adequate: false, reason: 'example instead of contribution'} :
    input.sources ? {status: 'unknown', rationale: 'unknown'} : {parts}, raw: {mock: true}})}),
  /Contribution extraction requires revision/);
assert.equal(complete.crossReview.status, 'agreement');
assert.equal(partial.crossReview.status, 'missing_or_mismatched_context');
assert.equal(partial.requiresReview,true);
const full = [{...source,text:'test X',fullContext:'test X; use Y'}];
const recovered = await run([['established','not_established'],['established','established']],{sources:full});
assert.equal(recovered.localStatus,'not_established_in_packet');
assert.equal(recovered.packetStatus,'covered_in_packet');
assert.equal(recovered.requiresReview,false);
assert.equal(recovered.calls.find(c=>c.stage==='cross_review:P1').input.source.text,full[0].fullContext);
assert.equal(recovered.calls[0].input.sources[0].fullContext,undefined);
const overturned = await run([['established','established'],['established','not_established']],
  {sources:[{...source,textKind:'full_abstract'}],initial:'not_established_in_packet'});
assert.equal(overturned.packetStatus,'not_established_in_packet');
assert.equal(overturned.originalCoverage[0].checks[1].relation,'established');
const mismatch = await run([['established','not_established']],{sources:[{...source,fullContext:'unrelated'}]});
assert.equal(mismatch.requiresReview,true);
assert.equal(mismatch.calls.some(c=>c.stage.startsWith('cross_review:')),false);
assert.equal(complete.qualifierReview.requiresReview,true);
assert.equal(recovered.qualifierReview,undefined);
const contextSources=[{...source,textKind:'full_abstract'}];
const consistent=await run([['established','established']],{sources:contextSources});
assert.equal(consistent.requiresReview,false);
const disputed=await run([['established','established']],{sources:contextSources,
  qualifierCheck:()=>[{id:'P1',decision:true,route:'verify_disagreement'}]});
assert.equal(disputed.requiresReview,true);
assert.equal(disputed.packetStatus,'covered_in_packet');
for (const covered of [true,false]) {
  const challenged=await run([['established',covered?'established':'not_established']],{
    initial:covered?'covered_in_packet':'not_established_in_packet',sources:contextSources,
    qualifierCheck:()=>[{id:'P1',decision:!covered}]});
  assert.equal(challenged.requiresReview,true);
  assert.equal(challenged.qualifierReview.results[0].decision,!covered);
}
const unavailable=await run([['established','established']],{sources:contextSources,
  qualifierCheck:()=>{throw new Error('verifier unavailable')}});
assert.equal(unavailable.requiresReview,true);
assert.equal(recovered.v5.results[0].prior,true);
assert.equal(mismatch.v5.requiresReview,true);
for(const variant of ['disagree','invented','bad','unknown']){
  const result=await run([['established','established']],{sources:contextSources,
    v5Check:packet=>{
      if(variant==='bad')throw Error('offline');
      return [{id:'P1',prior:true,decision:variant==='disagree'?false:variant==='unknown'?null:true,
        requiresReview:false,parts:packet.parts.map(requirement=>({
          requirement,status:'supported',quote:variant==='invented'?'not present':requirement,tests:[]}))}];
    }});
  assert(result.requiresReview && result.v5.requiresReview);
  assert.equal(result.packetStatus,'covered_in_packet');
  assert.equal(result.final.status,'covered_in_packet');
  if(variant==='invented'||variant==='bad')assert(result.v5.error);
}
console.log('Checkpoint, cross-review, V4 and V5 controls passed (simulated).');
