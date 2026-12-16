from extract import *
def dataset(split):
    rows=[cases(l,split) for l in Path(split+'.txt').read_text(encoding='utf8').splitlines()]
    assert len({x['group'] for x in rows})==len(rows)
    features=[]
    for x in rows:
        f=np.load('features/'+x['group']+'.npz')
        assert json.loads(str(f['data']))==x
        features.append(f['h'])
    return rows,np.stack(features).astype(float)
def fit(x,w,reg):
    # Learn an antisymmetric rank-one update to the two untied output rows.
    # Full-batch logistic loss + L2, optimized in the span of training activations.
    y=np.tile([1,-1,1,1,-1],len(x))
    z=x.reshape(len(y),-1)/180
    base=z@(180*(w[0]-w[1]))
    gram=z@z.T
    alpha=np.zeros(len(y))
    step=1/(np.linalg.eigvalsh(gram)[-1]/(4*len(y))+reg)
    for _ in range(1200):
        grad=-y/(1+np.exp(np.clip(y*(base+gram@alpha),-60,60)))
        alpha-=step*(grad/len(y)+reg*alpha)
    delta=(alpha@z)/180
    return w+np.stack([delta,-delta])/2
def margins(x,w):
    return x@(w[0]-w[1])
def predict(m,check):
    if not check: return m[:,:2]>0
    # Evaluate both mandatory requirements separately, then require both.
    return (m[:,2:3]>0)&(m[:,3:5]>0)
if __name__=='__main__':
    rows,x=dataset('train')
    w=np.load('head.npy').astype(float)
    scores={}
    for reg in [0.1,0.01,0.001,0.0001,0.00001]:
        loss=0
        for i in range(len(x)):
            wt=fit(np.delete(x,i,0),w,reg)
            m=margins(x[i:i+1],wt)
            loss+=sum(int(np.sum(predict(m,c)!=[True,False])) for c in [False,True])
        scores[reg]=loss
    best=min(scores,key=scores.get)
    wt=fit(x,w,best)
    np.save('tuned.npy',wt)
    meta=dict(model=digest,tokens=[56,45],groups=[r['group'] for r in rows],cv_errors=scores,reg=best,
        delta_norm=float(np.linalg.norm(wt-w)),train_labels=[1,0,1,1,0],
        sha256={p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in ['train.txt','test.txt','engine.py','extract.py','fit.py','head.npy','tuned.npy']})
    Path('fit.json').write_text(json.dumps(meta,indent=2))
    print(scores,best,meta['delta_norm'])
