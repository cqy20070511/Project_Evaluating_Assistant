"""Independent evidence checks. No paired example, previous answer or truth enters inspect()."""
import re, math, json
import numpy as np
from pathlib import Path
from tokenizers import Tokenizer
import onnxruntime as ort
directory=Path(__file__).resolve().parent/'v4'
stop=set('the a an in at with to use by of on and for from are is this as or each into its using their through it that how between show find report proposed paper method study'.split())
def stem(w):
    w=w.lower()
    return re.sub(r'(ing|ed|es|s)$','',w) if len(w)>5 else w
def words(s):
    return list(re.finditer(r'[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*',s))
def terms(s):
    return {stem(m.group()) for m in words(s) if m.group().lower() not in stop}
def select(context,part,parts):
    ss=list(re.finditer(r'.+?(?:[.?!](?=\s+[A-Z])|$)',context,re.S))
    target=terms(part)
    other=terms(' '.join(parts))
    candidates=[]
    for i,s in enumerate(ss):
        for end in ss[i:i+2]:
            lo,hi=s.start(),end.end()
            t=terms(context[lo:hi])
            candidates.append((len(t&target)+.15*len(t&other)-.001*len(t),lo,hi))
    _,lo,hi=max(candidates)
    return lo,hi
class Verifier:
    def __init__(self):
        opt=ort.SessionOptions()
        opt.intra_op_num_threads=3
        opt.inter_op_num_threads=1
        self.net=ort.InferenceSession(str(directory/'nli/model_quantized.onnx'),opt,providers=['CPUExecutionProvider'])
        self.tok=Tokenizer.from_file(str(directory/'nli/tokenizer.json'))
        assert json.loads((directory/'nli/config.json').read_text())['id2label']['1']=='entailment'
        self.cache={}
    def entail(self,evidence,part):
        key=evidence,part
        if key not in self.cache:
            ids=self.tok.encode(evidence,'The authors '+part+'.').ids
            if len(ids)>512: raise ValueError('Evidence exceeds verifier context')
            x=np.array([ids],dtype=np.int64)
            logits=self.net.run(None,{'input_ids':x,'attention_mask':np.ones_like(x)})[0][0].astype(float)
            p=np.exp(logits-max(logits))
            self.cache[key]=float(p[1]/sum(p))
        return self.cache[key]
    def inspect(self,context,parts):
        result=[]
        vocab=terms(context)
        for part in parts:
            lo,hi=select(context,part,parts)
            quote=context[lo:hi]
            base=self.entail(quote,part)
            checks=[]
            # Test unmatched words one at a time. Deletion is diagnostic, never evidence by itself.
            for m in words(part):
                term=m.group().lower()
                if term in stop or stem(term) in vocab:continue
                relaxed=' '.join((part[:m.start()]+' '+part[m.end():]).split())
                if not relaxed:continue
                p=self.entail(quote,relaxed)
                checks.append(dict(term=term,relaxed=relaxed,score=p,gain=p-base))
            result.append(dict(requirement=part,start=lo,end=hi,quote=quote,score=base,tests=checks))
        return result
def signals(audit):
    return min(r['score'] for r in audit),max([0.]+[t['gain'] for r in audit for t in r['tests']])
def revise(old,audit,rule):
    if old['conflict'] or not audit:return old['decision']
    support,gain=signals(audit)
    if old['decision'] and (support<rule['low'] or gain>rule['drop']):return False
    if not old['decision'] and support>rule['high'] and gain<=rule['drop']:return True
    return old['decision']
