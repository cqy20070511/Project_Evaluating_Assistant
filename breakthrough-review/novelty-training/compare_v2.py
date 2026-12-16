from train_v2 import *
freeze=json.loads((root/'freeze.json').read_text())
for p,h in freeze['sha256'].items(): assert sha(p)==h,p
rows=holdout()
assert freeze['test_groups']==[r['group'] for r in rows]
x=[]
for r in rows:
    f=np.load(root/'blind'/(r['group']+'.npz'))
    assert json.loads(str(f['data']))==r
    x.append(f['h'])
x=np.stack(x).astype(float)
assert x.shape==(32,5,2560) and np.isfinite(x).all()
details=[dict(**r,predictions={}) for r in rows]
summary={}
models={'head':'head.npy','tuned':'tuned.npy',**{n:'v2/'+n+'.npy' for n in freeze['arms']}}
errors={}
for n,p in models.items():
    m=margins(x,np.load(p).astype(float))
    for check in (False,True):
        name=n+('_checked' if check else '_direct')
        pred=predict(m,check)
        e=(pred!=[True,False]).astype(int)
        errors[name]=e
        summary[name]=dict(FP=int(sum(e[:,1])),FN=int(sum(e[:,0])),TP=int(sum(pred[:,0])),TN=int(sum(~pred[:,1])),accuracy=float(1-e.mean()),abstentions=0)
        for d,a,b in zip(details,pred,m):
            d['predictions'][name]=dict(positive=bool(a[0]),negative=bool(a[1]),margins=b.tolist())
rng=np.random.default_rng(73)
ix=rng.integers(32,size=(40000,32))
contrasts={}
for a,b in [('tuned','hard_balanced'),('head','hard_balanced'),('standard','hard'),('standard','balanced'),('hard','hard_balanced'),('balanced','hard_balanced')]:
    for mode in ['_checked','_direct']:
        delta=errors[b+mode]-errors[a+mode]
        ci=np.quantile(delta[ix].mean(axis=1),[.025,.975],axis=0)
        contrasts[b+' vs '+a+mode]={kind:dict(change=int(sum(delta[:,i])),corrected=int(sum(delta[:,i]<0)),harmed=int(sum(delta[:,i]>0)),rate_change_CI=ci[:,i].tolist()) for i,kind in enumerate(['FN','FP'])}
for name,data in [('summary',summary),('predictions',details),('contrasts',contrasts)]:
    (root/(name+'.json')).write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf8')
print(summary)
print(contrasts['hard_balanced vs tuned_checked'])
