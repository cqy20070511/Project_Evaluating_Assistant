import unittest
from evidence_v5 import keys,probes
from packet_ledger import swaps,inspect
from relations_v5 import risks

class V5Tests(unittest.TestCase):
    def test_amounts(self):
        self.assertEqual(keys('2K'),keys('2,000'))
        self.assertEqual(keys('six'),keys('6'))
        self.assertEqual(keys('5.70%'),keys('5.70 percent'))
        self.assertNotEqual(keys('50%'),keys('5%'))
        self.assertTrue(any(t['term']=='at least 5.7 percent' for t in probes('observe improvements of at least 5.7 percent on six tasks')))
    def test_swaps(self):
        req='implement two clustering and three max-cut algorithms'
        quote='We present three clustering algorithms and two max-cut algorithms.'
        self.assertEqual(len(swaps(req,quote)),2)
        self.assertFalse(swaps(req,'Two clustering algorithms and three max-cut algorithms.'))
        self.assertTrue(any(hard for _,_,hard in risks('use five image and five text benchmarks','five image and text benchmarks','five image and text benchmarks')))
    def test_missing(self):
        for ctx in ('','仅有中文摘要，英文 NLI 不适用。'):
            z=inspect(None,['test two hypotheses'],dict(id='A',prior=True,context=ctx))
            self.assertIsNone(z['decision'])
            self.assertTrue(z['requiresReview'])
    def test_intervention(self):
        class Dummy:
            def entail(self,quote,part):return .02 if 'invertible' in part else .99
        req='learn an invertible mapping from initial noise to images'
        text='We learn a mapping from initial noise to images.'
        z=inspect(Dummy(),[req],dict(id='P1',context=text,prior=True))
        self.assertFalse(z['decision'])
        self.assertTrue(z['requiresReview'])
        t=next(t for t in z['parts'][0]['tests'] if t['term']=='invertible')
        self.assertEqual(t['relaxed'],'learn a mapping from initial noise to images')
        self.assertEqual(t['quote'],'')
        self.assertEqual(t['relaxedQuote'],text)
        self.assertAlmostEqual(t['gain'],.97)
        self.assertEqual(t['status'],'missing')
        self.assertIsNone(inspect(Dummy(),[req],dict(id='P1',context=text,prior=None))['decision'])
    def test_no_unanchored_upgrade(self):
        class Overconfident:
            def entail(self,*args):return .999
        item=inspect(Overconfident(),['use a rule-based engine to implement the plan'],
            dict(id='P1',context='We use an engine to implement the plan.',prior=False))
        self.assertFalse(item['decision'])
        self.assertTrue(any(t['term']=='rule-based' and t['status']=='uncertain' for t in item['parts'][0]['tests']))
if __name__=='__main__':unittest.main()
