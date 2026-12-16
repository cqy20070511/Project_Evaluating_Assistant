from baseline_v4 import *
from qualifier_v4 import Verifier,signals,revise
from itertools import product
if __name__=='__main__':
    model=Verifier()
    dev=[]
    for r in rows():
        d=json.loads((root/'runs'/(r['group']+'.json')).read_text(encoding='utf8'))
        assert d['input']==r
        for c,k in zip(d['cases'],['covered','missing']):
            if not c['full']['conflict']:
                a=model.inspect(r['full'],[r['shared'],r[k]])
                dev.append(dict(id=r['group'],truth=c['truth'],old=c['full'],audit=a))
    (v4/'development.json').write_text(json.dumps(dev,indent=2))
    table=[]
    for low,high,drop in product([0,.001,.01,.05,.1,.2,.4],[1,.99,.95,.9,.8,.65,.5],[1,.8,.5,.25,.1]):
        rule=dict(low=low,high=high,drop=drop)
        err=[r for r in dev if revise(r['old'],r['audit'],rule)!=r['truth']]
        fp=sum(not r['truth'] for r in err)
        fn=len(err)-fp
        table.append(dict(rule=rule,fp=fp,fn=fn))
    best=min(table,key=lambda x:(x['fp']+x['fn'],max(x['fp'],x['fn'])))
    print(best,len(dev))
    print([(r['id'],r['truth'],signals(r['audit'])) for r in dev if r['truth']!=r['old']['decision']])
    (v4/'grid.json').write_text(json.dumps(table,indent=2))
    (v4/'rule.json').write_text(json.dumps(best,indent=2))
