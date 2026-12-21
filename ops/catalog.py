"""Create a bounded, deterministic D1 import from only the three public databases."""
from pathlib import Path
import sqlite3
out=Path('.staging')
out.mkdir(exist_ok=True, mode=0o700)
with (out/'catalog.sql').open('wb') as f:
    for name,tables in [('edition',{'blocks':12380}),('Atlas',{'atlas':43049,'atlas_info':1}),('World',{'chart_cells':3649,'waters':295,'gazetteer':70558,'gazetteer_terms':71965,'world_info':1})]:
        db=sqlite3.connect('file:'+name+'.sqlite?mode=ro',uri=True)
        assert {n for n, in db.execute("select name from sqlite_master where type='table'")}==set(tables)
        for t,c in tables.items():
            assert db.execute('select count(*) from '+t).fetchone()[0]==c,t
        for row in db.iterdump():
            if row in ('BEGIN TRANSACTION;','COMMIT;'): continue
            b=(row+'\n').encode()
            assert len(b)<100000
            f.write(b)
        db.close()
    # One indexed lookup for the frequently requested unfiltered global view.
    f.write(b"""CREATE TABLE world_totals(south INTEGER,west INTEGER,records INTEGER,PRIMARY KEY(south,west)) WITHOUT ROWID;
INSERT INTO world_totals SELECT CAST((y+360)/20 AS INTEGER)*5-90,CAST((x+720)/20 AS INTEGER)*5-180,count(*) FROM atlas GROUP BY 1,2;
""")
print('Public import bytes',(out/'catalog.sql').stat().st_size)
