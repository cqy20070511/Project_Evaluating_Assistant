from cross_v3 import *
v4=Path('v4')
def newrows():
    docs=[json.loads(l) for l in Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()]
    prior=json.loads(Path('v2/freeze.json').read_text())
    used=set(prior['training_groups']+prior['test_groups']+[r['group'] for r in rows()])
    result=[]
    for l in Path('holdout-v4.txt').read_text(encoding='utf8').splitlines():
        ix,a,b,c=l.split('|')
        i,j=map(int,ix.split())
        d=docs[i]
        source=' '.join(' '.join(sentences(i)[j:j+2]).split())
        full=' '.join(d['abstract'].split())
        assert source in full and source!=full and d['paper_id'] not in used and b!=c
        used.add(d['paper_id'])
        result.append(dict(group=d['paper_id'],source=source,full=full,title=d['title'],shared=a,covered=b,missing=c))
    assert len(result)==len({x['full'] for x in result})==32
    return result
if __name__=='__main__':
    data=newrows()
    (v4/'runs').mkdir(parents=True,exist_ok=True)
    manifest={p:sha(p) for p in ['holdout-v4.txt','baseline_v4.py','cross_v3.py','extract.py','engine.py','fit.py','sent.py','v2/hard_balanced.npy','../../external-data/innoeval/conference_points.jsonl']}
    lock=v4/'baseline-lock.json'
    if lock.exists():assert json.loads(lock.read_text())==manifest
    else:lock.write_text(json.dumps(manifest,indent=2))
    w=weights()
    m=load()
    lc.llama_set_embeddings(m._ctx.ctx,True)
    for r in data:
        path=v4/'runs'/(r['group']+'.json')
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
            out['cases'].append(dict(truth=i==0,direct=bool(vals[0]>0),local=bool(min(vals[1:])>0),full=full))
        path.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
        print(r['group'],flush=True)
