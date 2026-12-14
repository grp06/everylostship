"""Local tests for regional importers. No network or historical files needed."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from catalog import extra


class RegionalSources(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def read(self, code, content, total, selected):
        file, reader = extra.INPUTS[code]
        raw = content.encode("utf-8")
        (self.root / file).write_bytes(raw)
        manifest = {"total": total, "selected": selected, "sha256": hashlib.sha256(raw).hexdigest()}
        with patch.dict(extra.INPUTS, {code: (file, reader)}, clear=True), patch.dict(extra.SOURCES, {code: manifest}):
            rows = list(extra.extra(self.root))
            self.assertEqual(len(rows), selected)
            self.assertEqual(rows, list(extra.extra(self.root)))
            self.assertNotIn("PRIVATE", json.dumps(rows))
            (self.root / file).write_bytes(raw + b" ")
            with self.assertRaisesRegex(ValueError, "Unexpected .* edition"):
                list(extra.extra(self.root))
        return rows

    def test_canadian_year_conflict_and_nonbreaking_space(self):
        rows = self.read("ns", """Vessel Name,Date of Wreck,Event,Vessel Type,Story
Snow\u00a0-\u00a01891,1891-01-01,Stranded,Schooner,PRIVATE
Snow\u00a0-\u00a01891,1891-01-01,Stranded,Schooner,PRIVATE
Rain - 1920,1921-04-04,Grounded,,PRIVATE
Ice - 1921,,Capsized,,PRIVATE
Unknown - 1883,1883-11-11,Missing,,PRIVATE
""", 5, 3)
        self.assertEqual([(x["name"], x["date"]) for x in rows], [("Snow", "1891"), ("Rain", ""), ("Ice", "1921")])

    def test_french_context_and_aircraft(self):
        rows = self.read("fr", """inspireid|nom|type_obj|circ_nauf|caract_obj
PRIVATE1|Étoile|Voilier|A coulé le 4/11/1917. PRIVATE|PRIVATE
PRIVATE2|Ciel|Aéronef|A sombré le 03/10/1934.|PRIVATE
PRIVATE3|Nuage|Goélette|A été repéré en 2019.|PRIVATE
""", 3, 2)
        self.assertEqual([x["date"] for x in rows], ["1917-11-04", ""])
        self.assertEqual(extra._french_date("A été coulé en janvier 1917."), "1917")
        self.assertEqual(extra._french_date("A coulé le 31/02/1890."), "")
        self.assertEqual(extra._french_date("S'est échoué le 21/04/1891."), "1891-04-21")

    def test_south_australia_uses_only_historical_fields(self):
        xml = """<root>
          <VesselTypes><row><id>7</id><label>Hulk</label></row></VesselTypes>
          <WreckingEventTypes><row><id>1</id><label>Abandoned</label></row></WreckingEventTypes>
          <MaritimeRecords>"""
        for i, (title, zone) in enumerate([("South", "No"), ("South Relics", "No"), ("Private", "Yes")]):
            xml += f"""<MaritimeRecord>
               <MaritimeRecord_ID>PRIVATE{i}</MaritimeRecord_ID><Title>{title}</Title>
               <IsInProtectedZone>{zone}</IsInProtectedZone><DateLost>23/02/1903 12:00:00 AM</DateLost>
               <VesselType_ID>7</VesselType_ID><WreckingEventType_ID>1</WreckingEventType_ID>
               <CurrentLocationOfWreck>PRIVATE</CurrentLocationOfWreck>
               </MaritimeRecord>"""
        rows = self.read("sa", xml + "</MaritimeRecords></root>", 3, 1)
        self.assertEqual(rows[0]["type"], "Hulk")
        self.assertEqual(rows[0]["cause"], "Abandoned")
        self.assertEqual(rows[0]["date"], "1903-02-23")

    def test_western_australia_excludes_serials_and_partial_responses(self):
        data = {"features": [{"attributes": {
            "unique_num": f"PRIVATE{i}", "name": "Star", "type_of_si": "Shipwreck",
            "rig": "Barque", "when_lost": day, "sunk_code": "Burnt",
        }} for i, day in enumerate(["1911/02/13", "07/08/1822", "1501", "18545"])]}
        rows = self.read("wa", json.dumps(data), 4, 2)
        self.assertEqual([r["date"] for r in rows], ["1911-02-13", "1822-08-07"])
        data["exceededTransferLimit"] = True
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            self.read("wa", json.dumps(data), 4, 2)


if __name__ == "__main__":
    unittest.main()
