"""Render pinned pages for a local campaign. No network access."""
import argparse, hashlib, json, os, subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[2]
volumes = json.loads((root/'research/archive/volumes.json').read_text())


def render(sources, work, key, ocr):
    year, page = key.split('-')
    volume = volumes[year]
    if not 1 <= int(page) <= volume['pages'] or key != f'{int(year)}-{int(page)}':
        raise ValueError('Invalid page')
    pdf = sources / (year+'.pdf')
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != volume['sha256']:
        raise ValueError('Checksum mismatch for '+year)
    if ocr:
        target = work/'ocr'/(key+'.json')
        if not target.exists():
            subprocess.run(['python3', str(root/'research/folio/capture.py'), str(pdf),
                            '--out', str(target), '--year', year, '--pages', page,
                            '--ocr', ocr, '--url', 'https://archive.org/download/HECCR1890/'+year+'.pdf'], check=True)
    else:
        target = work/'scans'/key
        subprocess.run(['pdftoppm','-f',page,'-l',page,'-singlefile','-scale-to','2480',
                        '-jpeg','-jpegopt','quality=93',str(pdf),str(target)],check=True,timeout=60)
    print(key,flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('sources',type=Path)
    cli.add_argument('work',type=Path)
    cli.add_argument('keys',nargs='+')
    cli.add_argument('--ocr',choices=['vision','tesseract','embedded'])
    args=cli.parse_args()
    for directory in ['ocr','scans','raw']:
        (args.work/directory).mkdir(exist_ok=True,parents=True)
    for key in args.keys:
        render(args.sources,args.work,key,args.ocr)
