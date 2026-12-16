from audit_v4 import *
lock=json.loads((v4/'protocol.json').read_text())
assert lock['rule']==rule and all(sha(p)==h for p,h in lock['files'].items())
data=newrows()
assert lock['groups']==[x['group'] for x in data]
records=[]
nli_queries=0
for r in data:
    src=v4/'runs'/(r['group']+'.json')
    d=json.loads(src.read_text(encoding='utf8'))
    f=json.loads((v4/'checks'/src.name).read_text(encoding='utf8'))
    assert d['input']==r and sha(src)==f['baseline_hash'] and len(f['checks'])==len(d['cases'])==2
    v=d['margins']
    for i,(c,z) in enumerate(zip(d['cases'],f['checks'])):
        a=c['full']
        y=c['truth']
        old=a['decision']
        new=z['decision']
        assert isinstance(old,bool) and isinstance(new,bool) and y==(i==0)
        assert c['direct']==(v[i]>0) and c['local']==(min(v[2],v[3+i])>0)
        assert a['conflict']==(c['direct']!=c['local'])
        parts=[r['shared'],r['covered' if y else 'missing']]
        plain=independent=old
        if a['conflict']:
            assert new==old and z['route']=='v3_conflict' and old==(a['margin']>0)
        else:
            assert old==c['direct'] and [b['requirement'] for b in z['audit']]==parts
            for b in z['audit']:
                assert b['quote'] and r['full'][b['start']:b['end']]==b['quote']
                nli_queries+=1+len(b['tests'])
            independent=revise(a,z['audit'],rule)
            assert independent==z['independent']
            if independent!=old:
                assert new==(z['confirmation']['margin']>0)
            else:assert new==old
            if z['no_deletion']!=old:
                assert independent!=old
                plain=new
        records.append(dict(group=r['group'],title=r['title'],parts=parts,truth=y,conflict=a['conflict'],
            direct=c['direct'],local=c['local'],v3=old,nli_only=independent,no_deletion=plain,v4=new,
            focus=z.get('focus',[]),recheck='confirmation' in z))
err={}
s={}
for k in ('direct','local','v3','nli_only','no_deletion','v4'):
    e=np.array([r[k]!=r['truth'] for r in records],dtype=int).reshape(32,2)
    err[k]=e
    fn,fp=map(int,e.sum(axis=0))
    s[k]=dict(FP=fp,FN=fn,TP=32-fn,TN=32-fp,accuracy=float(1-e.mean()))
delta=err['v4']-err['v3']
ix=np.random.default_rng(414).integers(32,size=(40000,32))
ci=np.quantile(delta[ix].mean(axis=1),[.025,.975],axis=0)
s['change']={kind:dict(corrected=int(sum(delta[:,i]<0)),harmed=int(sum(delta[:,i]>0)),rate_change_ci=ci[:,i].tolist()) for i,kind in enumerate(['FN','FP'])}
s.update(conflicts=sum(r['conflict'] for r in records),common_errors=sum(not r['conflict'] and r['truth']!=r['v3'] for r in records),
    confirmation_calls=sum(r['recheck'] for r in records),nli_inputs_before_cache=nli_queries,
    both_lower=bool((delta.sum(axis=0)<0).all()),abstentions=0)
for name,content in [('summary',s),('cases',records)]:
    (v4/(name+'.json')).write_text(json.dumps(content,ensure_ascii=False,indent=2),encoding='utf8')
print(s)
for r in records:
    if r['v3']!=r['v4'] or r['v4']!=r['truth']:print(r['group'],r['parts'][1],r['truth'],r['v3'],r['v4'],r['focus'])
