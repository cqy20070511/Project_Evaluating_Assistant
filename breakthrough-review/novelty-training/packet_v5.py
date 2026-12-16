"""Evidence sidecar shared by the studio, score CLI, and benchmark."""
import json,sys
from evidence_v5 import Verifier,evidence
from policy_v5 import decide

def inspect(net,parts,s):
    try:
        if not s.get('context','').strip():raise ValueError('缺少与引文匹配的完整摘要。')
        if not 1<=len(parts)<=6 or not all(p.strip() for p in parts):raise ValueError('条件列表无效。')
        obs=[evidence(net,s['context'],p) for p in parts]
        return decide(s['id'],s['prior'],obs)
    except ValueError as e:
        return dict(id=s['id'],prior=s['prior'],decision=None,requiresReview=True,parts=[],error=str(e))

if __name__=='__main__':
    packet=json.load(sys.stdin.buffer)
    verifier=Verifier()
    print(json.dumps([inspect(verifier,packet['parts'],s) for s in packet['sources']],ensure_ascii=True,allow_nan=False))
