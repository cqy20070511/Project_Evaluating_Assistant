from fit import *
from extra_v2 import extra
from blind_v2 import root,holdout
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def records():
    train,x=dataset('train')
    seen,t=dataset('test')
    for row,h in zip(train+seen,np.concatenate([x,t])):
        yield row,h,[1,-1,1,1,-1],'standard'
    for r in extra():
        f=np.load(root/'extra'/(r['group']+'.npz'))
        assert json.loads(str(f['data']))==r
        yield r,f['h'],[-1,-1],'extra'
    stress=Path('stress.txt').read_text().splitlines()
    assert len(stress)==len(seen)
    for r,line in zip(seen,stress):
        s=dict(r)
        s['covered'],s['missing']=line.split('|')
        f=np.load('features/stress-'+s['group']+'.npz')
        assert json.loads(str(f['data']))==s
        # shared part is already in standard
        yield s,f['h'][[0,1,3,4]],[1,-1,1,-1],'stress'
def optimize(x,y,w,balanced,group):
    # Same optimizer, regularizer and steps as v1, with optional per-class averaging.
    reg=.001
    z=x.astype(float)/180
    base=z@(180*(w[0]-w[1]))
    gram=z@z.T
    wt=np.full(len(y),1/len(y))
    if balanced:
        for g in np.unique(group):
            for label in (-1,1):
                mask=(group==g)&(y==label)
                wt[mask]=.5/(len(np.unique(group))*sum(mask))
                assert np.isclose(sum(wt[mask]),.5/40)
    step=1/(np.linalg.eigvalsh(gram)[-1]*wt.max()/4+reg)
    alpha=np.zeros(len(y))
    for _ in range(1200):
        grad=-wt*y/(1+np.exp(np.clip(y*(base+gram@alpha),-60,60)))
        alpha-=step*(grad+reg*alpha)
    d=(alpha@z)/180
    return w+np.stack([d,-d])/2, float(sum(wt[y==1]))
if __name__=='__main__':
    items=list(records())
    groups={r['group'] for r,*_ in items}
    test=holdout()
    assert len(groups)==40 and not groups.intersection(r['group'] for r in test)
    assert not {r['source'] for r,*_ in items}.intersection(r['source'] for r in test)
    w=np.load('head.npy').astype(float)
    manifest=dict(primary='hard_balanced checked vs tuned checked; require both error counts strictly lower',
        secondary='direct and checked for each head; no abstention; paired paper bootstrap',
        training_groups=sorted(groups),test_groups=[r['group'] for r in test],base=digest,reg=.001,arms={})
    for name,hard,bal in [('standard',False,False),('balanced',False,True),('hard',True,False),('hard_balanced',True,True)]:
        rows=[i for i in items if hard or i[3]=='standard']
        y=np.concatenate([i[2] for i in rows])
        x=np.concatenate([i[1] for i in rows])
        assert np.isfinite(x).all()
        group=np.concatenate([np.repeat(r['group'],len(labels)) for r,_,labels,_ in rows])
        weights,mass=optimize(x,y,w,bal,group)
        assert np.linalg.norm(weights-w)>0
        np.save(root/(name+'.npy'),weights)
        manifest['arms'][name]=dict(positive=int(sum(y>0)),negative=int(sum(y<0)),positive_loss_mass=mass,delta_norm=float(np.linalg.norm(weights-w)))
    (root/'training.json').write_text(json.dumps([dict(**r,kind=k,labels=y) for r,_,y,k in items],indent=2))
    files=['train_v2.py','blind_v2.py','extra_v2.py','extract.py','fit.py','engine.py','test.txt','stress.txt','train.txt','extra-v2.txt','holdout-v2.txt','head.npy','tuned.npy','v2/training.json','compare_v2.py']+['v2/'+n+'.npy' for n in manifest['arms']]
    manifest['sha256']={p:sha(p) for p in files}
    (root/'freeze.json').write_text(json.dumps(manifest,indent=2))
    print(manifest['arms'])

