"""Only the adjudicator sees the prior. This is advisory in production."""
from copy import deepcopy

RULE={'support':.80,'low':.20,'rescue':.97,'min_anchor':.65,'delta':.25,
      'weak_limit':.95,'relaxed':.90,'max_unseen':2}

def label(score):
    return 'supported' if score>=RULE['support'] else ('missing' if score<RULE['low'] else 'uncertain')

def assess(raw,counterfactual=True):
    p=deepcopy(raw)
    base=p['score']
    p['fullStatus']=label(base)
    p['fullQuote']=p['quote']
    p['fullReason']='独立模型对完整条件的判断，未采用原评审结论。'
    grounded=True
    missing=False
    concern=False
    for t in p['tests']:
        delta=counterfactual and t['gain']>=RULE['delta'] and t['after']>=RULE['support']
        weak=counterfactual and t['missingFraction']==1 and base<RULE['weak_limit'] and t['after']>=RULE['relaxed']
        gap=t['numeric'] or (bool(t['absent']) and (delta or weak))
        t['relaxedQuote']=p['quote']
        t['relaxedStatus']=label(t['after'])
        t['relaxedReason']='仅改写主张，使用同一段引文重新核验。'
        if gap:
            t['status']='missing'
            t['reason']='未在摘要找到对应数值或数量。' if t['numeric'] else '未定位到完整限定，删去后独立模型支持较宽的主张。'
            missing=True
        elif not t['anchored'] or delta or base<RULE['support']:
            t['status']='uncertain'
            t['reason']=('删词后支持分明显提高，需核对限定与主张的关系。' if delta else
                         '引文不足以单独确认此限定，请核对等价表述及适用范围。')
        else:
            t['status']='supported'
            t['reason']='引文包含限定线索且整项支持分达标，仍需核对语义。'
        suspect=(t['kind']!='scope' or t['missingFraction']>=.5) and not t['anchored']
        if suspect or delta or gap:grounded=False
        if suspect or delta:concern=True
    p['canRescue']=grounded and base>=RULE['rescue'] and p['match']>=RULE['min_anchor'] and len(p['unseen'])<=RULE['max_unseen']
    p['gap']=missing
    p['concern']=concern or base<RULE['low']
    p['status']=('missing' if missing else 'supported' if p['fullStatus']=='supported' and all(t['status']=='supported' for t in p['tests']) else 'uncertain')
    p['reason']={'missing':'有必要限定未得到摘要证据支持。','supported':'完整主张通过核验，未发现明确的限定缺口。',
                 'uncertain':'整体分数或限定线索不足，不能据此确认完整覆盖。'}[p['status']]
    return p

def decide(source_id,prior,observations,counterfactual=True):
    if not observations:raise ValueError('没有可核验的主张。')
    parts=[assess(p,counterfactual) for p in observations]
    down=any(p['gap'] for p in parts)
    up=all(p['canRescue'] for p in parts)
    decision=None if prior is None else ((not down) if prior else up)
    flag=prior is None or decision!=prior or (prior and any(p['concern'] for p in parts))
    return dict(id=source_id,prior=prior,decision=decision,requiresReview=bool(flag),parts=parts)
