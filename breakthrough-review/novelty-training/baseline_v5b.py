"""Reproduce the two frozen baselines together on new papers. Does not import V5."""
from audit_v4 import *
from baseline_v5 import dataset5 as first_batch
v5=Path("v5b")
def dataset5():
    docs=[json.loads(l) for l in Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()]
    prior=json.loads(Path('v2/freeze.json').read_text())
    used=set(prior['training_groups']+prior['test_groups']+[r['group'] for r in rows()+newrows()+first_batch()])
    def norm(s):return ' '.join(s.split())
    seen={norm(d['abstract']) for d in docs if d['paper_id'] in used}
    result=[]
    for line in Path('holdout-v5b.txt').read_text(encoding='utf-8-sig').splitlines():
        ix,a,b,c=line.split('|')
        i,j=map(int,ix.split())
        d=docs[i]
        source=norm(' '.join(sentences(i)[j:j+2]))
        full=norm(d['abstract'])
        assert source and source in full and source!=full and d['paper_id'] not in used and b!=c and full not in seen
        used.add(d['paper_id'])
        seen.add(full)
        result.append(dict(group=d['paper_id'],source=source,full=full,title=d['title'],shared=a,covered=b,missing=c))
    assert len(result)==16
    return result

def lock(path,obj):
    if path.exists():
        if json.loads(path.read_text(encoding='utf8'))!=obj:raise RuntimeError(str(path)+' has changed')
    else:write(path,obj)

def write(path,obj):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf8')
    tmp.replace(path)

def freeze(data):
    files=json.loads(Path('v4/protocol.json').read_text())['files']
    assert all(sha(p)==v for p,v in files.items())
    for p in ['baseline_v5b.py','baseline_v5.py','holdout-v5.txt','v5/protocol.json','holdout-v5b.txt','holdout-v3.txt','v2/freeze.json']:
        files[p]=sha(p)
    lock(v5/'baselines.json',dict(files=files,groups=[r['group'] for r in data],v4rule=rule))

if __name__=='__main__':
    data=dataset5()
    (v5/'runs').mkdir(exist_ok=True,parents=True)
    freeze(data)
    w=weights()
    m=load()
    lc.llama_set_embeddings(m._ctx.ctx,True)
    verifier=Verifier()
    for n,r in enumerate(data,1):
        path=v5/'runs'/(r['group']+'.json')
        if path.exists():
            assert json.loads(path.read_text(encoding='utf8'))['input']==r
            continue
        v=margins(encode(m,r).astype(float),w)
        assert np.isfinite(v).all()
        out=dict(input=r,margins=v.tolist(),cases=[])
        for i,key in enumerate(['covered','missing']):
            parts=[r['shared'],r[key]]
            vals=v[[i,2,i+3]]
            full=cross(m,w,parts,vals,r['full'])
            challenge=verify_agreement(full,r['full'],parts,verifier,lambda ctx,req,focus:confirm_with(m,w,ctx,req,focus))
            out['cases'].append(dict(truth=i==0,direct=bool(vals[0]>0),local=bool(min(vals[1:])>0),full=full,v4=challenge))
        write(path,out)
        print(n,'of',len(data),flush=True)