"""Paired validation. Fails closed on missing papers, changed runs, invalid evidence or abstentions."""
import json, sys
import numpy as np
from baseline_v5 import dataset5,sha,v5,write
from run_v5 import protocol
from policy_v5 import decide
from evidence_v5 import probes

def read(path):
    return json.loads(path.read_text(encoding='utf8'))
def main(mode='first'):
    if mode not in ('first','replay','confirm'):raise ValueError(mode)
    revised=mode!='first'
    root=v5
    fetch=dataset5
    policy=decide
    if revised:
        import run_v51 as confirm
        from packet_ledger import guard
        from relations_v5 import adjudicate
        policy=adjudicate
        confirm.protocol(confirm.dataset5())
        if mode=='confirm':root,fetch=confirm.v5,confirm.dataset5
    data=fetch()
    if mode!='confirm':protocol(data)
    labels=read(root/'labels.json')
    assert labels['holdout_sha256']==sha('holdout-'+root.name+'.txt')
    assert len(labels['records'])==len(data)
    rows=[]
    tests=0
    for r,tag in zip(data,labels['records']):
        assert all(tag[k]==r[k] for k in ('group','shared','covered','missing'))
        assert tag['evidence'] and all(r['full'][s['start']:s['end']]==s['quote'] for s in tag['evidence'])
        f=root/'runs'/(r['group']+'.json')
        base=read(f)
        checks=read(root/('checks51' if revised else 'checks')/f.name)
        if revised:assert checks['protocol']==sha(confirm.v5/'protocol.json')
        assert checks['baseline']==sha(f) and base['input']==r and len(base['cases'])==len(checks['checks'])==2
        m=base['margins']
        for i,(c,z) in enumerate(zip(base['cases'],checks['checks'])):
            assert c['truth']==(i==0) and c['direct']==(m[i]>0) and c['local']==(min(m[2],m[3+i])>0)
            old=c['full']
            assert old['conflict']==(c['direct']!=c['local'])
            assert old['decision']==((old['margin']>0) if old['conflict'] else c['direct'])
            a=c['v4']
            rev4=a['route']=='verify_disagreement'
            assert a['decision']==((a['confirmation']['margin']>0) if rev4 else old['decision'])
            assert z['prior']==old['decision'] and z['id']==r['group']
            parts=[r['shared'],r['covered' if i==0 else 'missing']]
            assert [p['requirement'] for p in z['parts']]==parts
            for p in z['parts']:
                assert p['quote'] and r['full'][p['start']:p['end']]==p['quote']==p['fullQuote']
                spans=probes(p['requirement']) if not revised else [dict(span=t['span']) for t in p['tests']]
                assert len(spans)==len(p['tests'])
                for t,probe in zip(p['tests'],spans):
                    tests+=1
                    lo,hi=t['span']
                    assert p['requirement'][lo:hi]==t['term'] and t['relaxed']!=p['requirement']
                    assert all(t[k]==v for k,v in probe.items())
                    assert t['quote'] in ('',p['quote']) and (t['status']!='supported' or t['quote'])
                    assert t['relaxedQuote']==p['quote'] and t['before']==p['score']
                    assert 0<=t['after']<=1 and 0<=t['before']<=1 and abs(t['gain']-t['after']+t['before'])<1e-9
            assert z==policy(z['id'],z['prior'],z['parts'])
            if revised:
                ui=guard(z)
                assert ui['decision']==z['decision']
            control=policy(z['id'],z['prior'],z['parts'],counterfactual=False)
            orig=checks['v50'][i] if revised else z
            assert orig==decide(z['id'],z['prior'],orig['parts'])
            assert all(isinstance(x,bool) for x in [z['decision'],a['decision'],control['decision'],old['decision']])
            rows.append(dict(group=r['group'],title=r['title'],category=tag['category'],parts=parts,
                truth=c['truth'],direct=c['direct'],local=c['local'],conflict=old['conflict'],
                v3=old['decision'],v4=a['decision'],no_deletion=control['decision'],v5=z['decision'],v50=orig['decision'],
                review4=rev4,review5=z['requiresReview'],review_union=rev4 or z['requiresReview'],
                **(dict(app_v5=ui['requiresReview'],app_union=rev4 or ui['requiresReview']) if revised else {}),
                triggers=[t['term'] for p in z['parts'] for t in p['tests'] if t['status']=='missing'],
                reason=tag['positive_basis' if not i else 'negative_gap']))
    stats={}
    n=len(data)
    outcomes={}
    for key in ['direct','local','v3','v4','no_deletion','v5']+(['v50'] if revised else []):
        err=np.array([row[key]!=row['truth'] for row in rows],dtype=int).reshape(n,2)
        fn,fp=map(int,err.sum(axis=0))
        stats[key]=dict(FP=fp,FN=fn,TP=n-fn,TN=n-fp,accuracy=round(float(1-err.mean()),5))
        outcomes[key]=err
    delta=outcomes['v5']-outcomes['v3']
    idx=np.random.default_rng(515).integers(n,size=(40000,n))
    ci=np.quantile(delta[idx].mean(axis=1),[.025,.975],axis=0)
    change={k:dict(corrected=int(sum(delta[:,i]<0)),harmed=int(sum(delta[:,i]>0)),rate_change_ci=ci[:,i].tolist()) for i,k in enumerate(['FN','FP'])}
    review={}
    for k in ['review4','review5','review_union']+(['app_v5','app_union'] if revised else []):
        flagged=[r for r in rows if r[k]]
        hits=sum(r['v3']!=r['truth'] for r in flagged)
        review[k]=dict(flagged=len(flagged),errors_flagged=hits,correct_flagged=len(flagged)-hits,
            unflagged_errors=int(outcomes['v3'].sum())-hits,unflagged=len(rows)-len(flagged))
    summary=dict(n=n,metrics=stats,changes=change,review=review,conflicts=sum(r['conflict'] for r in rows),probes=tests,
        strict_both_lower=bool((delta.sum(axis=0)<0).all()),abstentions=0,
        v5_changes_from_deletion=sum(r['v5']!=r['no_deletion'] for r in rows))
    summary.update(mode=mode,v5_policy='5.1' if revised else '5.0')
    prefix='replay-' if mode=='replay' else ''
    write(root/(prefix+'cases.json'),rows)
    write(root/(prefix+'summary.json'),summary)
    print(summary)
    for r in rows:
        if r['v3']!=r['truth'] or r['v5']!=r['truth']:
            print(r['group'],r['truth'],r['v3'],r['v5'],r['review5'],r['parts'][1],r['triggers'])
if __name__=='__main__':main(*sys.argv[1:])
