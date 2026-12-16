"""Pilot only. Never reads V5 holdout."""
from evidence_v5 import *
import json,hashlib
digest=hashlib.sha256(Path('evidence_v5.py').read_bytes()).hexdigest()
net=Verifier()
out=[]
for v in ['v4','v3']:
    for f in sorted(Path(v,'runs').glob('*.json')):
        d=json.loads(f.read_text(encoding='utf8'))
        r=d['input']
        for k,c in zip(['covered','missing'],d['cases']):
            ev=[evidence(net,r['full'],s) for s in [r['shared'],r[k]]]
            out.append(dict(group=r['group'],parts=ev,truth=c['truth'],prior=c['full']['decision']))
    print(v,len(out),flush=True)
    Path('v5/development.json').write_text(json.dumps(dict(source=digest,rows=out),ensure_ascii=False),encoding='utf8')
