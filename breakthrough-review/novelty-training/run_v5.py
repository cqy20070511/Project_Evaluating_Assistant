"""Lock adjudication before computing the first V5 result. Run after baseline_v5.py or resume."""
from baseline_v5 import dataset5,freeze,lock,sha,write,v5
from packet_v5 import inspect,Verifier
from evidence_v5 import TAGGER
from policy_v5 import RULE
from pathlib import Path
import json

def protocol(data):
    freeze(data)
    files=['run_v5.py','evidence_v5.py','policy_v5.py','packet_v5.py','v5/baselines.json','v5/labels.json']
    files += [str(p.relative_to(Path.cwd()).as_posix()) for p in sorted(TAGGER.glob('*.json'))]
    lock(v5/'protocol.json',dict(files={p:sha(p) for p in files},rule=RULE,
         primary='V5 advisory decisions vs V3 on all paired inputs, strict reductions in both FP and FN and no abstention',
         secondary='V4 automatic vs V5 advisory, no-deletion ablation. Count review flags separately, never as corrections.',
         n=len(data),groups=[d['group'] for d in data]))

if __name__=='__main__':
    data=dataset5()
    protocol(data)
    (v5/'checks').mkdir(exist_ok=True)
    net=Verifier()
    for i,r in enumerate(data,1):
        src=v5/'runs'/(r['group']+'.json')
        dst=v5/'checks'/src.name
        if not src.exists():continue
        if dst.exists():
            assert json.loads(dst.read_text(encoding='utf8'))['baseline']==sha(src)
            continue
        base=json.loads(src.read_text(encoding='utf8'))
        assert base['input']==r
        checks=[]
        for c,k in zip(base['cases'],['covered','missing']):
            record={'id':r['group'],'prior':c['full']['decision'],'context':r['full']}
            checks.append(inspect(net,[r['shared'],r[k]],record))
        write(dst,dict(baseline=sha(src),checks=checks))
        print(i,'of',len(data),flush=True)
    print('processed',len(list((v5/'checks').glob('*.json'))),'of',len(data))
