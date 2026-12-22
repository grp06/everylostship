import unittest
from copy import deepcopy

import handoff
import score


class Study(unittest.TestCase):
    def test_rubric(self):
        for codes, expected in [('RR', 'R'), ('RP', 'P'), ('PW', 'W'), ('AA', 'A'),
                                ('RA', 'P'), ('RW', 'W'), ('AP', 'P')]:
            self.assertEqual(score.grade([(c, 'reason') for c in codes]), expected)
        with self.assertRaises(ValueError):
            score.grade([('R', 'reason')])

    def test_comparison(self):
        self.assertEqual(score.compare([('R', 'P'), ('R', 'W'), ('P', 'P')]),
                         dict(wins=2, losses=0, ties=1, exact_two_sided=0.5))

    def test_unavailable_citation(self):
        row = deepcopy(score.load()[0])
        row['reports']['independent'][0]['refs'].append('W2')
        with self.assertRaisesRegex(ValueError, 'citations'):
            score.validate(row)

    def test_screen_sees_no_grades_or_keys(self):
        case = handoff.example(5)
        self.assertEqual(set(handoff.screen(case)),
                         set('id topic question answer refs confidence next'.split()))
        packet = handoff.prepare(case, case['screen'])
        self.assertEqual(packet['limit'], 2)
        self.assertTrue(set(packet['used']).isdisjoint(case['revision']['extra'].values()))
        self.assertFalse({'answer', 'reference', 'reviews', 'screen'} & packet.keys())

    def test_cached_review(self):
        case = handoff.example(25)
        packet = handoff.review(case)
        self.assertEqual(packet['brief']['answer'], case['sparse']['solo']['answer'])
        self.assertIn('W6', packet['sources'])
        self.assertNotIn('audit', packet)
        self.assertNotIn('reference', packet)

    def test_stop_and_mismatched_id(self):
        case = handoff.example(1)
        self.assertIsNone(handoff.prepare(case, case['screen']))
        with self.assertRaises(ValueError):
            handoff.prepare(case, handoff.example(5)['screen'])

    def test_recorded_results(self):
        report = score.summarize(score.load())
        self.assertEqual([v['R'] for v in report['arms'].values()], [15, 15, 16])
        self.assertEqual(report['follow']['target']['R'], 4)
        self.assertEqual(report['follow']['broad']['R'], 2)
        self.assertEqual(report['routed']['R'], 20)
        rows = score.holdout()
        self.assertEqual(score.evaluate(rows)['checked'], [])
        stress = score.stress(rows)
        self.assertEqual(stress["missed"], [25, 26])
        self.assertEqual(stress["routed"]["R"], 4)
        self.assertEqual(stress["next_two"]["R"], 4)
        self.assertEqual(stress["audit"]["R"], 8)


if __name__ == '__main__':
    unittest.main()
