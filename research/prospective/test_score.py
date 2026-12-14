import unittest

if __package__:
    from . import score
else:
    import score


class StudyTest(unittest.TestCase):
    def test_independent_answers(self):
        for a, b, result in [('', '', ''), ('', 'Hero', 'Hero'), ('Hero', '', 'Hero'),
                             ('L’Espadon', 'L ESPADON', 'L’Espadon'), ('A', 'B', '')]:
            self.assertEqual(score.combine(a, b), result)

    def test_name_scoring(self):
        self.assertEqual(score.answer('L’Espadon', 'L ESPADON')['result'], 'correct')
        self.assertEqual(score.answer('Trans Sapphire', 'Trans Saphire')['result'], 'wrong')
        self.assertEqual(score.answer('', 'Hero')['result'], 'abstain')

    def test_replay(self):
        rows = score.read(score.HERE / 'predictions.json')
        study = score.score(score.HERE, rows)
        self.assertEqual(study, score.read(score.HERE / 'results.json'))
        self.assertEqual(study['team'], study['solo'])
        self.assertEqual(study['team'], dict(correct=35, wrong=6, abstain=9, score=29))
        cases = study['cases']
        self.assertEqual(len({r['slug'] for r in cases}), 50)
        self.assertEqual(sum(bool(r['built']) for r in cases), 26)
        self.assertEqual(sum(bool(r['url']) for r in cases), 44)
        self.assertEqual(len({r['url'] for r in cases if r['url']}), 40)
        self.assertEqual(sum(bool(r['a']['name'] and r['b']['name']) for r in rows), 40)
        for row, case in zip(rows, cases):
            self.assertEqual(score.norm(case['team']['name']), score.norm(case['solo']['name']))
            if case['team']['result'] == 'wrong':
                self.assertEqual(score.norm(row['a']['name']), score.norm(row['b']['name']))
        for arms, count in [(('first', 'solo'), 21), (('a', 'b'), 78)]:
            self.assertEqual(sum(bool(r[k]['viewed']) for k in arms for r in rows), count)

    def test_invalid_passes(self):
        sample = score.read(score.HERE / 'predictions.json')[0]
        question = score.read(score.HERE / 'questions.json')[0]
        for change in [dict(id=2), dict(page=999), dict(viewed=-1), dict(built=2100),
                       dict(page=0, line=0, name='Hero'), dict(reason='')]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                score.inspect({'id': 1, **sample['solo'], **change}, question)


if __name__ == '__main__':
    unittest.main()
