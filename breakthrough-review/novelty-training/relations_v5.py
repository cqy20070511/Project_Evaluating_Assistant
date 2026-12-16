"""V5.1: protect quantifier-to-object binding. Developed on V5 batch A only."""
import re
from collections import Counter
from evidence_v5 import NUM,keys,normalize,score_window
from policy_v5 import decide,label

NUMBER=r'\b(?:\d+(?:\.\d+)?|'+ '|'.join(NUM)+r')\b'
WORD=r'[a-z]+(?:-[a-z]+)*'
IGNORE={'the','and','for','or','to','at','by','of','using','on','in','among','with','as','per','from'}
DIST=r'\b(?:each|every|per|apiece|respectively|individually)\b'
# Start a counterfactual only for aligned strings in the proposed requirement.
RELATIONS=[
 (r'\b(?:each|every|per)\b',DIST,'逐个对象'),
 (r'\b(?:throughout|always|universally)\b',r'\b(?:throughout|always|entire|all stages|every stage|universally)\b','全程或普遍成立'),
 (r'\b(?:simultaneous(?:ly)?|jointly|concurrently)\b',r'\b(?:simultaneous(?:ly)?|joint(?:ly)?|concurrent(?:ly)?|at the same time|together)\b','同时成立'),
 (r'\b(?:exclusively|solely|only)\b',r'\b(?:exclusively|only|solely|entirely|alone)\b','排他限制'),
 (r'\b(?:independent(?:ly)? of|without|excluding)\b[^,.;]*?\b(?:and|or)\s+[^,.;]+',None,'并列条件的作用域')
]

def numbers(text):
    # Count once per written mention, not versions, dimensions, or subparts of decimal numbers.
    found=list(re.finditer(NUMBER,text.lower()))
    result=[]
    for i,m in enumerate(found):
        end=found[i+1].start() if i+1<len(found) else len(text)
        tail=re.split(r'[.,;:()]|\b(?:or|and)\b',text[m.end():end].lower())[0]
        nouns=[w for w in re.findall(WORD,tail) if w not in IGNORE][:5]
        result.append((NUM.get(m[0],m[0]),set().union(*(keys(w) for w in nouns)),m.span()))
    return result

def risks(req,quote,context):
    ns=numbers(req)
    qs=numbers(quote)
    nt=Counter(n for n,_,_ in ns)
    qt=Counter(n for n,_,_ in qs)
    for n,nouns,span in ns:
        if not nouns or n not in qt:continue
        if nt[n]>qt[n] and not re.search(DIST,quote,re.I):
            yield span,'多次分配的数量在同一引文中只得到部分支持，不能把总数分配给各组。',True
        for alt,other,_ in ns:
            if n==alt or alt not in qt or not (other-nouns):continue
            attached=lambda v:set().union(*(t for num,t,_ in qs if num==v))
            if ((nouns-other)&attached(alt) and not (nouns-other)&attached(n)
                    and (other-nouns)&attached(n) and not (other-nouns)&attached(alt)):
                yield span,'引文中的两组数量与主张中的对象交叉对应，需核对各自归属。',True
    for pattern,alias,kind in RELATIONS:
        for m in re.finditer(pattern,req,re.I):
            if alias and re.search(alias,quote,re.I):continue
            if alias is None:
                # Remove only the coordinated tail, keeping the first condition.
                join=re.search(r'\s+(?:and|or)\s+',m[0],re.I)
                yield (m.start()+join.start()+1,m.end()),'并列对象是否都受同一否定或独立关系约束，需分别核实。',False
            else:
                # If a paraphrase occurs elsewhere in the abstract require a manual check.
                explicit=not re.search(alias,context,re.I) and (kind!='逐个对象' or bool(ns))
                yield m.span(),kind+'未在同一引文中得到对应证据。',explicit

def enhance(net,ctx,part):
    req=part['requirement']
    # Do not create counterfactuals by deleting a fragment of a number or identifier (1B, 3D).
    def complete_span(t):
        a,b=t['span']
        return not ((a and req[a-1].isalnum()) or (b<len(req) and req[b].isalnum()))
    part['tests']=[t for t in part['tests'] if complete_span(t)]
    lookup={tuple(t['span']):t for t in part['tests']}
    for span,reason,hard in risks(req,part['quote'],ctx):
        if span not in lookup:
            a,b=span
            if a and req[a-1].isalnum() or b<len(req) and req[b].isalnum():continue
            relaxed=' '.join((req[:a]+' '+req[b:]).split())
            if len(keys(relaxed))<2:continue
            after=score_window(net,ctx,(part['start'],part['end']),relaxed)
            if after is None:raise ValueError('删词结果超过模型输入限制。')
            lookup[span]=dict(term=req[a:b],span=list(span),relaxed=relaxed,rawDeletion=relaxed,kind='binding',
                before=part['score'],after=after,gain=after-part['score'],absent=[],missingFraction=0,
                quote='',anchored=False,numeric=False)
            part['tests'].append(lookup[span])
        t=lookup[span]
        t['bindingReason']=reason
        t['bindingGap']=hard
    return part

def adjudicate(source_id,prior,observations,counterfactual=True):
    result=decide(source_id,prior,observations,counterfactual)
    # Retain the alert, but never let a high NLI score by itself overturn a negative prior.
    if prior is False and result['decision']:
        result['decision']=all(re.search(r'(?<!\w)'+re.escape(p['requirement'])+r'(?!\w)',p['quote'],re.I)
                               for p in result['parts'])
    for p in result['parts']:
        flagged=[t for t in p['tests'] if t.get('bindingReason')]
        if not flagged:continue
        for t in flagged:
            t['status']='missing' if t['bindingGap'] else 'uncertain'
            t['reason']=t['bindingReason']
        hard=any(t['bindingGap'] for t in flagged)
        p.update(status='missing' if hard or p['gap'] else 'uncertain',
                 reason='数量、范围或并列关系需逐一对应原文，不能只看整句支持分。',canRescue=False,concern=True)
        if prior is True or result['decision']:result['requiresReview']=True
        if prior is not None and (not prior or hard):result['decision']=False
    return result
