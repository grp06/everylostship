"""Produce a public bibliography from publisher manifests and reviewed study citations only."""
import json
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit

from library import DAS, GOV, MICHIGAN, PUBLIC, ROOT, HERE


def read(path):
    return json.loads(path.read_text())


def directory(folder):
    research = ROOT / 'research'
    books = []
    for key, v in read(HERE / 'registers.json').items():
        base = 'https://archive.org/download/' + key + '/'
        books.append(dict(title=v['title'], years=v['years'], license=v['license'] or None,
                          url='https://archive.org/details/' + key,
                          files=[dict(url=base + quote(name), sha256=sha) for name, sha in v['files']]))
    volumes = []
    for year, v in read(HERE / 'volumes.json').items():
        base = 'https://archive.org/download/HECCR1890/' + year
        volumes.append(dict(year=int(year), pages=v['pages'], pdf=base + '.pdf', sha256=v['sha256'],
                            text=base + '_djvu.txt', scan=base + '/page/n{leaf}.jpg'))
    reports = read(folder / 'maib-list.json')
    if reports['total'] != len(reports['results']):
        raise ValueError('Incomplete MAIB response')
    notices = []
    for row in reports['results']:
        if not row['link'].startswith('/maib-reports/'):
            raise ValueError('Unexpected MAIB link')
        notices.append(dict(title=row['title'], date=row['date_of_occurrence'],
                            url='https://www.gov.uk' + row['link']))
    citations = {}

    def add(topic, urls):
        for url in urls:
            u = urlsplit(url)
            if u.scheme != 'https' or not u.hostname or u.username or u.password:
                raise ValueError('Review study citation for ' + topic)
            citations.setdefault(topic, {})[url] = None

    questions = {n: f'{label} ({year})' for n, _, label, year, _ in
                 read(research / 'collaboration/questions.json')}
    for key in ('cases', 'holdout'):
        for item in read(research / f'collaboration/{key}.json'):
            topic = item.get('topic') or questions[item['id']]
            add(topic, item['sources'].values())
    for row in read(research / 'trial.json'):
        add(f"{row['name']} ({row['year']})", [url for _, url in row['links']])
    for row in read(research / 'prospective/results.json')['cases']:
        if row.get('url'):
            add(f"{row['name']} ({row['year']})", [row['url']])
    for row in read(research / 'field/replay.json'):
        if row['body'].get('url'):
            add(row['body'].get('anchor') or row['area'], [row['body']['url']])
    for topic, urls in read(HERE / 'references.json').items():
        add(topic, urls)
    return dict(
        catalog=read(PUBLIC / 'index.json')['files'],
        geography=['/data/atlas/index.json', '/data/world/index.json'],
        publisher="Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive",
        leaf='Subtract one from the PDF page including covers. Printed page numbers can differ.',
        returns=volumes, registers=sorted(books, key=lambda b: b['years']),
        collections=[
            dict(title='Dutch-Asiatic Shipping · Huygens Institute', url=DAS),
            dict(title='Michigan Underwater Preserves Council · Historical fields', url=MICHIGAN),
            dict(title='UK Marine Accident Investigation Branch · Report index', url=GOV)],
        reports=notices,
        studies={topic: list(urls) for topic, urls in sorted(citations.items())})


if __name__ == '__main__':
    result = directory(Path(sys.argv[1]))
    (PUBLIC / 'library.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
