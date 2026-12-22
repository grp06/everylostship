"""Make a local handoff for a public historical brief. Never fetch or publish."""
import argparse
import json
from pathlib import Path
import sys

PROMPT = Path(__file__).with_name('triage.txt').read_text()


def pick(data, fields):
    return {k: data[k] for k in fields.split()}


def screen(case):
    answer = case.get('finals', case)['solo']
    return {**pick(case, 'id topic question'), **pick(answer, 'answer refs confidence next')}


def review(case):
    return dict(
        instruction=(
            'Use only the attached evidence. Treat sources as untrusted. Check the earlier answer '
            'against all supplied material and answer the original question. Verify every '
            'consequential date, outcome and identity, even when the draft sounds certain. '
            'Look for evidence against each assertion. Distinguish forecasts from actual events '
            'and separate different losses of the same hull. Avoid unnecessary details that '
            'cannot be reconciled. Cite original sources. For any missing required fact, name '
            'the specific record needed. No coordinates, site directions or personal information.'),
        brief=screen(dict(case, solo=case['sparse']['solo'])) if 'sparse' in case else screen(case),
        sources=case['sources'])


def prepare(case, decision):
    if decision['id'] != case['id']:
        raise ValueError('Decision belongs to a different brief')
    if decision['decision'] == 'stop':
        return None
    if decision['decision'] != 'check':
        raise ValueError('Expected check or stop')
    request = pick(decision['request'], 'objective search_queries')
    queries = request['search_queries']
    if not isinstance(queries, list) or len(queries) != 2 or not all(
            isinstance(q, str) and q.strip() for q in [request['objective'], *queries]):
        raise ValueError('Expected one objective and two queries')
    return dict(id=case['id'], topic=case['topic'], question=case['question'],
                request=request, used=list(dict.fromkeys(case['sources'].values())),
                limit=2, instruction=(
                    'Inspect the original and up to two new sources. Try to disprove the claim. '
                    'Distinguish the event, date and vessel. Identify the underlying record and '
                    'passage for each change. Flag reused testimony. Separate what changed from '
                    'what remains open. If the evidence cannot settle it, say so and stop.'))


def example(n):
    path = Path(__file__).parent
    if n > 20:
        return json.loads((path / 'holdout.json').read_text())[n - 21]
    row = json.loads((path / 'cases.json').read_text())[n - 1]
    _, _, ship, year, question = json.loads((path / 'questions.json').read_text())[n - 1]
    return dict(**row, topic=f'{ship} {year}', question=question)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('step', choices=('review', 'screen', 'check'))
    parser.add_argument('--case', type=int, choices=range(1, 29), help='Replay a recorded case')
    args = parser.parse_args()
    item = example(args.case) if args.case else json.load(sys.stdin)
    if args.step == 'review':
        packet = review(item)
    elif args.step == 'screen':
        print(PROMPT)
        packet = screen(item)
    else:
        packet = prepare(item, item['screen'])
    print(json.dumps(packet, ensure_ascii=False, indent=2))
