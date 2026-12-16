from cross_v3 import *
protocol=json.loads((root/'protocol.json').read_text())
for p,h in protocol['files'].items():assert sha(p)==h,p
data=rows()
assert protocol['groups']==[r['group'] for r in data]
records=[]
audit=[]
for x in data:
    r=json.loads((root/'runs'/(x['group']+'.json')).read_text(encoding='utf8'))
    assert r['input']==x and len(r['cases'])==2
    v=r['margins']
    for i,c in enumerate(r['cases']):
        assert c['truth']==(i==0) and c['direct']==(v[i]>0) and c['local']==(min(v[2],v[3+i])>0)
        conflict=c['direct']!=c['local']
        for k in ['excerpt','full']:
            z=c[k]
            assert z['conflict']==conflict and isinstance(z['decision'],bool)
            if conflict:assert z['tokens']>0 and z['decision']==(z['margin']>0)
            else:assert z['decision']==c['local'] and z['tokens']==0
        if conflict: assert c['full']['prompt_sha256']!=c['excerpt']['prompt_sha256']
        audit.append(dict(id=x['group'],title=x['title'],claim=x['shared']+' AND '+x['covered' if i==0 else 'missing'],
            truth=c['truth'],direct=c['direct'],local=c['local'],conflict=conflict,excerpt=c['excerpt']['decision'],full=c['full']['decision']))
    records.append(r)
truth=np.array([a['truth'] for a in audit])
err={k:(np.array([a[k] for a in audit])!=truth).reshape(-1,2) for k in ['direct','local','excerpt','full']}
s={}
for k,e in err.items():
    fn,fp=map(int,e.sum(axis=0))
    s[k]=dict(FP=fp,FN=fn,TP=32-fn,TN=32-fp,accuracy=float(1-e.mean()))
ix=np.random.default_rng(114).integers(32,size=(40000,32))
for k in ['local','direct','excerpt']:
    delta=err['full'].astype(int)-err[k]
    ci=np.quantile(delta[ix].mean(axis=1),[.025,.975],axis=0)
    s['vs_'+k]={kind:dict(corrected=int(sum(delta[:,i]<0)),harmed=int(sum(delta[:,i]>0)),rate_change_ci=ci[:,i].tolist()) for i,kind in enumerate(['FN','FP'])}
s['conflicts']=sum(a['conflict'] for a in audit)
s['common_errors']=int((err['direct']&err['local']).sum())
s['full_tokens']=sum(c['full']['tokens'] for r in records for c in r['cases'])
s['both_lower']=all(s['full'][k]<s['local'][k] for k in ['FP','FN'])
for name,stuff in [('summary',s),('cases',audit)]:
    (root/(name+'.json')).write_text(json.dumps(stuff,ensure_ascii=False,indent=2),encoding='utf8')
print(s)
