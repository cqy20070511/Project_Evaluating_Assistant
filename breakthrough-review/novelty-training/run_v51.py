"""Confirm the V5.1 policy on B; replay A only for error analysis."""
import time,sys
from baseline_v5b import dataset5,first_batch,freeze,sha,v5,write,lock
from pathlib import Path
from packet_v5 import inspect as inspect5
from packet_v51 import inspect as inspect51,Verifier
import json

def read(path):
    return json.loads(path.read_text(encoding='utf8'))
def protocol(data):
    freeze(data)
    frozen=read(Path('v5/protocol.json'))
    assert all(sha(p)==h for p,h in frozen['files'].items())
    files=['run_v51.py','packet_v51.py','relations_v5.py','v5b/baselines.json','v5b/labels.json','v5/protocol.json']
    lock(v5/'protocol.json',dict(files={p:sha(p) for p in files},groups=[d['group'] for d in data],
         primary='V5.1 vs V3 on independent batch B. Strict reductions in BOTH false positive and false negative count. No abstentions.',
         secondary='V4 automatic, V5.0 and V5.1 advisory, component deletion ablation, flags on V3 errors.',
         adaptation='A used for V5.1 design only, never pool the two batches to claim out-of-sample performance.'))
def process(net,data,root,wait=False):
    (root/'checks51').mkdir(parents=True,exist_ok=True)
    for i,r in enumerate(data,1):
        src=root/'runs'/(r['group']+'.json')
        dst=root/'checks51'/src.name
        if not src.exists() and wait:
            start=time.time()
            while not src.exists() and time.time()-start<200:time.sleep(3)
        if not src.exists():break
        if dst.exists():
            found=read(dst)
            assert found['baseline']==sha(src) and found['protocol']==sha(v5/'protocol.json')
            continue
        base=read(src)
        assert base['input']==r
        checks=[]
        old=[]
        for c,k in zip(base['cases'],['covered','missing']):
            s=dict(id=r['group'],prior=c['full']['decision'],context=r['full'])
            parts=[r['shared'],r[k]]
            old.append(inspect5(net,parts,s))
            checks.append(inspect51(net,parts,s))
        if root.name=='v5':assert old==read(root/'checks'/src.name)['checks']
        write(dst,dict(protocol=sha(v5/'protocol.json'),baseline=sha(src),checks=checks,v50=old))
        print(root,i,'of',len(data),flush=True)
if __name__=='__main__':
    data=dataset5()
    protocol(data)
    net=Verifier()
    process(net,first_batch(),Path('v5'))
    process(net,data,v5,wait='--follow' in sys.argv)
