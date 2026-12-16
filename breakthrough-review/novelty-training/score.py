"""Score structured contributions or a completed v0.9 checkpoint without modifying the report."""
from fit import *
from cross_v3 import cross
packet=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
if 'requirementsAudit' in packet and packet['requirementsAudit'].get('adequate') is not True:
    raise ValueError('Unverified extraction')
parts=[p['requirement'] for p in packet['parts']]
assert 2<=len(parts)<=6 and all(isinstance(p,str) and p.strip() for p in parts)
metadata=json.loads(Path('fit.json').read_text())
for name in ('head.npy','tuned.npy'):
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==metadata['sha256'][name]
heads={'head':'head.npy','tuned':'tuned.npy'}
if '--v5' in sys.argv:
    from packet_ledger import inspect
if '--v4' in sys.argv or '--v5' in sys.argv:
    from audit_v4 import Verifier,verify_agreement,confirm_with
    verifier=Verifier()
if any(flag in sys.argv for flag in ['--v2','--v3','--v4','--v5']):
    path='v2/hard_balanced.npy'
    freeze=json.loads(Path('v2/freeze.json').read_text())
    if freeze['base']!=digest or freeze['sha256'][path]!=hashlib.sha256(Path(path).read_bytes()).hexdigest():
        raise ValueError('Wrong model or v2 weights')
    heads['hard_balanced']=path
m=load()
lc.llama_set_embeddings(m._ctx.ctx,True)
results=[]
for source in packet['sources']:
    passage=source['text']
    assert passage.strip()
    prefix='<|im_start|>user\nDoes this paper report ALL parts of the proposed contribution? Only use the passage. Answer Y for full coverage or N for missing evidence. Similar topics are insufficient.\nPaper: '+passage+'\nContribution: '
    tok=lambda s:m.tokenize(s.encode(),special=True,add_bos=False)
    p=tok(prefix)
    queries=[tok(q+'<|im_end|>\n<|im_start|>assistant\n') for q in [' AND '.join(parts)]+parts]
    if len(p)>500 or max(map(len,queries))>500:
        results.append(dict(id=source['id'],status='unknown_input_too_long'))
        continue
    m.reset()
    m.eval(p)
    h=[]
    for q in queries:
        m.n_tokens=len(p)
        m.eval(q)
        h.append(np.ctypeslib.as_array(lc.llama_get_embeddings_ith(m._ctx.ctx,-1),(2560,)).copy())
    result=dict(id=source['id'])
    for k,path in heads.items():
        vals=margins(np.stack(h).astype(float),np.load(path).astype(float))
        result[k]=dict(direct=bool(vals[0]>0),checked=bool((vals[1:]>0).all()),margins=vals.tolist())
        if k=='hard_balanced' and any(f in sys.argv for f in ('--v3','--v4','--v5')):
            context=source.get('fullContext') or source.get('fullAbstract')
            if not context and source.get('textKind') in ('full_text','full_abstract'):
                context=passage
            if context and ' '.join(passage.split()) not in ' '.join(context.split()):
                raise ValueError('Excerpt is not in supplied context')
            result[k]['crossReview']=cross(m,np.load(path).astype(float),parts,vals,context)
            if '--v4' in sys.argv or '--v5' in sys.argv:
                result[k]['qualifierReview']=verify_agreement(result[k]['crossReview'],context,parts,verifier,
                    lambda ctx,req,focus:confirm_with(m,np.load(path).astype(float),ctx,req,focus))
            if '--v5' in sys.argv:
                result[k]['v5']=inspect(verifier,parts,dict(id=source['id'],context=context or '',
                    prior=result[k]['crossReview']['decision']))
    results.append(result)
print(json.dumps(dict(scope='experimental_passage_only',worldNovelty='unknown',parts=parts,sources=results),indent=2))

