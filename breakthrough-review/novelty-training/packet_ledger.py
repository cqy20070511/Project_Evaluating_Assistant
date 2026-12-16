"""Studio wrapper. Preserve the frozen V5.1 suggestion, flag ambiguous number attachments."""
import sys,json
from copy import deepcopy
from packet_v51 import inspect as frozen,Verifier
from relations_v5 import numbers

def swaps(req,quote):
    claims=numbers(req)
    evidence=numbers(quote)
    by_number={n:set().union(*(terms for v,terms,_ in evidence if v==n)) for n,_,_ in claims}
    suspicious=set()
    for n,terms,span in claims:
        for other,words,span2 in claims:
            if other==n:continue
            # Ignore common head nouns such as "algorithms" in both sides of the comparison.
            a,b=by_number[n],by_number[other]
            if ((terms-words)&(b-a) and (words-terms)&(a-b)
                and not (terms-words)&(a-b) and not (words-terms)&(b-a)):
                suspicious.update([span,span2])
    return suspicious

def inspect(net,parts,s):
    return guard(frozen(net,parts,s))

def guard(result):
    """Apply the UI-only safeguards to a fresh or archived, frozen result."""
    row=deepcopy(result)
    row['policy']='5.1'
    row['extraReview']=False
    for p in row['parts']:
        if row['prior'] is True and p['status']!='supported' and not row['requiresReview']:
            row['extraReview']=row['requiresReview']=True
        suspect=swaps(p['requirement'],p['quote'])
        if suspect:
            row['extraReview']=row['requiresReview']=True
            p.update(status='uncertain',reason='数量可能分别属于不同的对象，请核实是否对调。')
            for t in p['tests']:
                if tuple(t['span']) in suspect:
                    t.update(status='uncertain',reason='引文中该数值更接近另一对象。')
    return row

if __name__=='__main__':
    packet=json.load(sys.stdin.buffer)
    net=Verifier()
    print(json.dumps([inspect(net,packet['parts'],s) for s in packet['sources']],ensure_ascii=True,allow_nan=False))
