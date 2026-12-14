"""Replay the frozen 50-case name comparison and the separate build year audit."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re

if __package__:
    from .freeze import HERE, dump, norm
else:
    from freeze import HERE, dump, norm

VOLUMES = json.loads((HERE.parent / 'trial-volumes.json').read_text())
ARMS = {'first': 'solo/A.json', 'solo': 'solo/B.json', 'a': 'team_a/A.json', 'b': 'team_b/B.json'}


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def verify_freeze(folder):
    frozen = read(HERE / 'frozen.json')
    for filename in ('questions.json', 'labels.json', 'protocol.md', 'freeze.py'):
        path = (folder if filename == 'labels.json' else HERE) / filename
        if sha256(path.read_bytes()).hexdigest() != frozen[filename]:
            raise ValueError(f'Input changed after study design was locked: {filename}')


def inspect(raw, question):
    expected = question['id']
    out = {k: raw[k] for k in ('name', 'built', 'page', 'line', 'viewed', 'reason')}
    if raw['id'] != expected:
        raise ValueError(f'Unexpected order at {expected}')
    year = question['date'][:4]
    for k in ('page', 'viewed', 'line'):
        if type(raw[k]) is not int or raw[k] < 0:
            raise ValueError(f'Invalid {k} for {expected}')
        if k != 'line' and raw[k] > VOLUMES[year]['pages']:
            raise ValueError(f'Page out of range for {expected}')
    if raw['name'] and (not norm(raw['name']) or not (raw['page'] or raw['line'])):
        raise ValueError(f'Prediction lacks a reference for {expected}')
    if raw['built'] is not None and not (type(raw['built']) is int and 1800 <= raw['built'] <= int(year)):
        raise ValueError(f'Invalid build year at {expected}')
    if not raw['reason'].strip() or re.search(r'https?://|°|\b\d+[. ]\d+[NEWS]\b', raw['name'] + raw['reason']):
        raise ValueError(f'Check public output at {expected}')
    return out


def combine(a, b):
    """Independent searches. Prefer A spelling when the normalized names agree."""
    if a and b and norm(a) != norm(b):
        return ''
    return a or b


def answer(name, label):
    result = 'abstain' if not name else 'correct' if norm(name) == norm(label) else 'wrong'
    return dict(name=name, result=result)


def summarize(cases, arm):
    totals = {s: sum(c[arm]['result'] == s for c in cases) for s in ('correct', 'wrong', 'abstain')}
    totals['score'] = totals['correct'] - totals['wrong']
    return totals


def score(folder, submissions):
    verify_freeze(folder)
    keys = read(folder / 'labels.json')
    questions = read(HERE / 'questions.json')
    review = read(HERE / 'review.json')
    if not len(keys) == len(questions) == len(submissions) == len(review) == 50:
        raise ValueError('All 50 questions require predictions and evidence reviews')
    cases = []
    for i, q in enumerate(questions):
        key, notes, row = keys[i], review[i], submissions[i]
        if not (i + 1 == key['id'] == q['id'] == notes['id'] == row['id']):
            raise ValueError(f'Case mismatch at {i + 1}')
        p = {arm: inspect(dict(row[arm], id=row['id']), q) for arm in ARMS}
        solo = answer(p['solo']['name'], key['name'])
        team = answer(combine(p['a']['name'], p['b']['name']), key['name'])
        year = int(q['date'][:4])
        page = notes['page']
        if page and not 0 < page <= VOLUMES[str(year)]['pages']:
            raise ValueError(f'Invalid published page at {i + 1}')
        if notes['built'] and (not page or notes['built'] > year):
            raise ValueError(f'Uncited year at {i + 1}')
        url = f'https://archive.org/download/HECCR1890/{year}.pdf#page={page}' if page else None
        cases.append({**key, **q, **notes, 'year': year, 'url': url, 'solo': solo, 'team': team})
    return dict(solo=summarize(cases, 'solo'), team=summarize(cases, 'team'), cases=cases)


def collect(folder):
    questions = read(HERE / 'questions.json')
    predictions = {arm: read(folder / file) for arm, file in ARMS.items()}
    if any(len(rows) != 50 for rows in predictions.values()):
        raise ValueError('Incomplete predictions')
    return [{'id': q['id'], **{k: inspect(rows[i], q) for k, rows in predictions.items()}}
            for i, q in enumerate(questions)]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fresh', type=Path, help='Score new submissions and a labels.json in this folder')
    args = parser.parse_args()
    base = args.fresh or HERE
    rows = collect(base) if args.fresh else read(HERE / 'predictions.json')
    result = score(base, rows)
    if args.fresh:
        dump(base / 'predictions.json', rows)
        dump(base / 'results.json', result)
    elif result != read(HERE / 'results.json'):
        raise ValueError('Published results differ from replay')
    print(json.dumps({k: v for k, v in result.items() if k != 'cases'}))
    for arm, passes in [('solo', ['first', 'solo']), ('team', ['a', 'b'])]:
        viewed = sum(bool(row[p]['viewed']) for row in rows for p in passes)
        verified = 0
        for c, row in zip(result['cases'], rows):
            if c[arm]['result'] != 'correct' or not c['built']:
                continue
            sources = ['solo'] if arm == 'solo' else passes
            proposed = {row[p]['built'] for p in sources
                        if norm(row[p]['name']) == norm(c['name']) and row[p]['built']}
            verified += proposed == {c['built']}
        print(arm, 'page inspections', viewed, 'exact names with reviewed build years', verified)
