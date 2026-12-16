from fit import *
meta=json.loads(Path('fit.json').read_text())
for p,h in meta['sha256'].items(): assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h
rows,x=dataset('test')
tag=''
if 'stress' in sys.argv:
    tag='stress-'
    vectors=[]
    lines=Path('stress.txt').read_text().splitlines()
    assert len(rows)==len(lines)
    for r,line in zip(rows,lines):
        r['covered'],r['missing']=line.split('|')
        f=np.load(Path('features')/(tag+r['group']+'.npz'))
        assert json.loads(str(f['data']))==r
        vectors.append(f['h'])
    x=np.stack(vectors).astype(float)
assert not set(meta['groups'])&{r['group'] for r in rows}
train,_=dataset('train')
assert not {r['source'] for r in rows}&{r['source'] for r in train}
truth=np.tile([True,False],(len(rows),1))
details=[dict(**r,decisions={}) for r in rows]
summary={}
base=None
for name,file,check in [('direct','head',False),('check','head',True),('tuned','tuned',False),('both','tuned',True)]:
    m=margins(x,np.load(file+'.npy').astype(float))
    p=predict(m,check)
    if base is None: base=p
    for d,a,b in zip(details,p,m):
        d['decisions'][name]=dict(predicted=a.tolist(),margins=b.tolist())
    errors=(p!=truth)
    diff=errors.astype(int)-(base!=truth).astype(int)
    draws=np.random.default_rng(43).integers(len(rows),size=(20000,len(rows)))
    ci=np.quantile(diff[draws].mean(axis=1),[.025,.975],axis=0).T.tolist()
    summary[name]=dict(n=len(rows)*2,FP=int(errors[:,1].sum()),FN=int(errors[:,0].sum()),
        TP=int(p[:,0].sum()),TN=int((~p[:,1]).sum()),abstain=0,
        corrected=int((diff<0).sum()),harmed=int((diff>0).sum()),FPR_change_CI=ci[1],FNR_change_CI=ci[0])
for f,v in [('summary',summary),('predictions',details)]: Path(tag+f+'.json').write_text(json.dumps(v,ensure_ascii=False,indent=2),encoding='utf8')
print(summary)

