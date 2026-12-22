"""Recalculate the collaboration study using only the recorded decisions."""
from collections import Counter
import json
from math import comb
from pathlib import Path
import random

ROOT = Path(__file__).parent
ARMS = ('solo', 'independent', 'chain')


def grade(votes):
    if len(votes) != 2 or any(g not in ('R', 'P', 'A', 'W') or not reason for g, reason in votes):
        raise ValueError('Expected two grades with reasons')
    codes = {v[0] for v in votes}
    if 'W' in codes:
        return 'W'
    if codes == {'R'}:
        return 'R'
    return 'A' if codes == {'A'} else 'P'


def result(answer):
    return grade(answer['reviews'])


def check_answer(answer, available):
    refs = answer['refs']
    if len(refs) != len(set(refs)) or not set(refs) <= available:
        raise ValueError(f'Invalid or unavailable citations {refs}')
    if answer['confidence'] not in ('high', 'medium', 'low') or not answer['next']:
        raise ValueError('Invalid confidence or missing next question')
    if not 1 <= len(answer['answer'].split()) <= 85:
        raise ValueError('Answer outside word limit')


def validate(row):
    n, sources = row['id'], row['sources']
    web = {f'W{i}' for i in range(1, 7)}
    archive = {k for k in sources if k.startswith('A')}
    if web | archive != set(sources) or len({sources[k] for k in web}) != 6:
        raise ValueError('Incomplete or duplicate web packet')
    if row['reference']['id'] != n or row['screen']['id'] != n or len(row['transitions']) != 2:
        raise ValueError('Mismatched records')
    roles = ['solo', 'combineA', 'combineB']
    random.Random(84000 + n).shuffle(roles)
    teams = ['combineA', 'combineB']
    if random.Random(840992 + n).randrange(2):
        teams.reverse()
    for arm, role in zip(ARMS, ['solo', *teams]):
        final = row['finals'][arm]
        if final['id'] != n or final['mask'] != 'XYZ'[roles.index(role)]:
            raise ValueError('Mismatched assignment')
        available = set(sources)
        if arm != 'solo':
            available = set()
            reports = row['reports'][arm]
            if len(reports) != 3:
                raise ValueError('Missing team member')
            for j, report in enumerate(reports, 1):
                packet = archive | {f'W{j}', f'W{j + 3}'}
                check_answer(report, packet | (available if arm == 'chain' else set()))
                available.update(report['refs'])
        check_answer(final, available)
        result(final)
    conditions = {'target', 'broad'} if result(row['finals']['chain']) != 'R' else set()
    if set(row.get('follow', {})) != conditions:
        raise ValueError('Incorrect paired follow-up selection')
    validate_screen(row, list(row.get('follow', {}).values()))


def validate_screen(row, additional):
    sources = row['sources']
    decision = row['screen']['decision']
    if decision not in ('check', 'stop') or (decision == 'check') != ('revision' in row):
        raise ValueError('Incomplete routing')
    if 'revision' in row:
        if 'finals' in row:
            grade(row['revision']['controlReviews'])
        additional.append(row['revision'])
    for answer in additional:
        extra = answer['extra']
        if set(extra) != {'N1', 'N2'} or len(set(extra.values()) - set(sources.values())) != 2:
            raise ValueError('Expected two fresh URLs')
        check_answer(answer, set(sources) | set(extra))
        result(answer)


def load():
    rows = json.loads((ROOT / 'cases.json').read_text())
    questions = json.loads((ROOT / 'questions.json').read_text())
    if [r['id'] for r in rows] != [q[0] for q in questions] or len(set(r['id'] for r in rows)) != 20:
        raise ValueError('Case IDs do not match')
    for row in rows:
        try:
            validate(row)
        except (KeyError, ValueError) as e:
            raise ValueError(f"Case {row['id']}: {e}") from e
    return rows


def compare(pairs):
    wins = losses = ties = 0
    for a, b in pairs:
        if (a == 'R') == (b == 'R'):
            ties += 1
        elif a == 'R':
            wins += 1
        else:
            losses += 1
    n = wins + losses
    tail = sum(comb(n, i) for i in range(min(wins, losses) + 1)) / 2**n
    return dict(wins=wins, losses=losses, ties=ties, exact_two_sided=min(1, 2 * tail))


def tally(answers):
    counts = Counter(result(a) for a in answers)
    return {**{k: counts[k] for k in 'RPAW'}, 'net': counts['R'] - counts['W'],
            'high_wrong': sum(result(a) == 'W' and a['confidence'] == 'high' for a in answers),
            'high_incomplete': sum(result(a) != 'R' and a['confidence'] == 'high' for a in answers),
            'disagreements': sum(a['reviews'][0][0] != a['reviews'][1][0] for a in answers)}


def measure(rows, arm):
    answers = [r['finals'][arm] for r in rows]
    words = reports = repeated = archive = 0
    for row, final in zip(rows, answers):
        readers = row['reports'].get(arm, [final])
        written = readers if arm == 'solo' else readers + [final]
        words += sum(len(a['answer'].split()) for a in written)
        reports += len(written)
        urls = [row['sources'][k] for a in readers for k in a['refs']]
        repeated += len(urls) - len(set(urls))
        archive += any(k.startswith('A') for k in final['refs'])
    return dict(**tally(answers), excluding_pilot=tally(answers[1:])['R'],
                reports=reports, answer_words=words, repeated_reader_urls=repeated,
                final_citations=sum(len(a['refs']) for a in answers), archive_finals=archive,
                batch_seconds=max(a['seconds'] for a in answers[1:]))


def summarize(rows):
    f = [r['finals'] for r in rows]
    paired = [r['follow'] for r in rows if 'follow' in r]
    checked = [r for r in rows if 'revision' in r]
    transitions = [[r['transitions'][i] for r in rows] for i in range(2)]
    return dict(
        arms={arm: measure(rows, arm) for arm in ARMS},
        comparisons={a+' vs '+b: compare((result(x[a]), result(x[b])) for x in f)
                     for a, b in [('chain', 'solo'), ('chain', 'independent'), ('independent', 'solo')]},
        unique_web=len({v for r in rows for k, v in r['sources'].items() if k.startswith('W')}),
        archive_pointers=sum(len(r['sources']) - 6 for r in rows),
        archive_cases=sum(len(r['sources']) > 6 for r in rows),
        key_overlap_cases=sum(bool(set(r['sources'].values()) & set(r['reference']['sources'])) for r in rows),
        transitions=[dict(Counter(t['label'] for t in stage),
                          independent=sum(t['independent'] for t in stage),
                          unsupported=sum(t['bad'] for t in stage)) for stage in transitions],
        follow={k: tally([r[k] for r in paired]) for k in ('target', 'broad')},
        target_vs_broad=compare((result(r['target']), result(r['broad'])) for r in paired),
        routed=tally([r.get('revision', r['finals']['solo']) for r in rows]),
        checked=[r['id'] for r in checked],
        missed=[r['id'] for r in rows if 'revision' not in r and result(r['finals']['solo']) != 'R'],
        recheck={r['id']: [result(r['finals']['solo']), grade(r['revision']['controlReviews']),
                            result(r['revision'])] for r in checked})


def holdout():
    rows = json.loads((ROOT / 'holdout.json').read_text())
    if [r['id'] for r in rows] != list(range(21, 29)):
        raise ValueError('Incomplete holdout')
    for row in rows:
        n = row['id']
        if row['screen']['id'] != n or row['reference']['id'] != n:
            raise ValueError('Mismatched case')
        masks = list('UV' if 'revision' in row else 'U')
        random.Random(1002 + n).shuffle(masks)
        for k, mask in zip(('solo', 'revision'), masks):
            if row[k]['mask'] != mask or row[k]['id'] != n:
                raise ValueError('Mismatched assignment')
        check_answer(row['solo'], set(row['sources']))
        validate_screen(row, [])
        audit = row['audit']
        labels = list('UV')
        random.Random(811 + n).shuffle(labels)
        if audit['id'] != n or audit['mask'] != labels[1]:
            raise ValueError('Wrong check assignment')
        check_answer(audit, set(row['sources']))
        grade(audit['controlReviews'])
    return rows


def evaluate(rows):
    before = [r['solo'] for r in rows]
    after = [r.get('revision', r['solo']) for r in rows]
    return dict(
        solo=tally(before), routed=tally(after),
        checked=[r['id'] for r in rows if 'revision' in r],
        missed=[r['id'] for r in rows if 'revision' not in r and result(r['solo']) != 'R'],
        paired=compare((result(a), result(b)) for a, b in zip(after, before)),
        cases={r['id']: [result(b), result(a)] for r, b, a in zip(rows, before, after)})


def stress(rows):
    trials = []
    controls = []
    pairs = []
    for row in rows:
        controls.append(dict(row['sparse']['solo'], reviews=row['audit']['controlReviews']))
        n, s = row['id'], row['sparse']
        sources = {k: v for k, v in row['sources'].items() if k not in ('W3', 'W4', 'W5', 'W6')}
        sides = ['target', 'rank']
        random.Random(934 + n).shuffle(sides)
        roles = ['solo', *sides] if 'target' in s else ['solo']
        random.Random(1354 + n).shuffle(roles)
        for role, mask in zip(roles, 'XYZ'):
            if s[role]['id'] != n or s[role]['mask'] != mask:
                raise ValueError('Mismatched stress assignment')
        check_answer(s['solo'], set(sources))
        trial = dict(id=n, sources=sources, solo=s['solo'], screen=s['screen'])
        if ('rank' in s) != ('target' in s) or s['screen']['id'] != n:
            raise ValueError('Unpaired follow-up')
        if 'target' in s:
            if s['rank']['extra'] != {'N1': row['sources']['W3'], 'N2': row['sources']['W4']}:
                raise ValueError('Control did not get the next two excerpts')
            trial['revision'] = s['target']
            pairs.append(s)
        validate_screen(trial, [s['rank']] if 'rank' in s else [])
        trials.append(trial)
    reread = [row['audit'] for row in rows]
    ranked = [row['sparse'].get('rank', row['sparse']['solo']) for row in rows]
    return dict(**evaluate(trials), next_two=tally(ranked),
                audit=tally(reread), audit_controls=tally(controls),
                audit_vs_control=compare((result(a), result(b)) for a, b in zip(reread, controls)),
                target_vs_next=compare((result(s['target']), result(s['rank'])) for s in pairs))


if __name__ == '__main__':
    fresh = holdout()
    print(json.dumps(dict(original=summarize(load()), holdout=evaluate(fresh),
                          stress=stress(fresh)), indent=2))
