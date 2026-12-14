"""Pinned regional catalog editions. Raw files belong outside the checkout."""
import csv
import datetime
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

if __package__:
    from .geography import nova_scotia
else:
    from geography import nova_scotia

SOURCES = {
    "ns": {
        "title": "Marine Heritage Shipwrecks Database",
        "url": "https://data.novascotia.ca/Arts-Culture-and-History/Marine-Heritage-Shipwrecks-Database/rq3a-h5hk",
        "license": "Open Government Licence – Nova Scotia",
        "licenseUrl": "https://novascotia.ca/opendata/licence.asp",
        "edition": "2024-07-05",
        "credit": "Maritime Museum of the Atlantic. Contains information licensed under the Open Government Licence – Nova Scotia.",
        "scope": "The Nova Scotia collection includes incidents elsewhere. Regions use broad place names from reports. January 1 is shown as a year only where the day may be a placeholder.",
        "total": 4939, "selected": 4909,
        "sha256": "057579cc53bc3679cfac1c9ac24c6a6e94f1d4fc0f327902c673ba3ff8f6b8b3",
    },
    "fr": {
        "title": "Épaves et obstructions",
        "url": "https://diffusion.shom.fr/donnees/base-de-donnees-maritimes-et-littorales/epaves.html",
        "license": "CC BY-SA 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        "edition": "2026-02-17",
        "credit": "Shom, https://dx.doi.org/10.17183/EPAVES_OBSTRUCTIONS. Adapted selection with normalized dates and vessel types.",
        "scope": "French waters including overseas territories. Wrecks layer only. Aircraft and unnamed sites excluded. Dates come from event descriptions.",
        "total": 4787, "selected": 2085,
        "sha256": "9cfbc9f9503f263102ef355973d306e328da15a223c3be960a06f614ddd34a79",
    },
    "sa": {
        "title": "South Australian Register of Historic Shipwrecks",
        "url": "https://data.sa.gov.au/data/dataset/maritime-register-relic-images",
        "license": "CC BY 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
        "edition": "2017-05-18",
        "credit": "Government of South Australia, Department for Environment and Water. Adapted from the Maritime Register XML.",
        "scope": "South Australia and adjacent waters. The extract includes relics. Only named vessels outside marked protected zones are selected.",
        "total": 751, "selected": 685,
        "sha256": "fc9cf9605d07a0f2294b76083a03303078dcb0da7fdc4463484327a55da75ff5",
    },
    "wa": {
        "title": "Shipwrecks (WAM-002)",
        "url": "https://catalogue.data.wa.gov.au/dataset/shipwrecks",
        "license": "CC BY 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
        "edition": "2026-12-14 snapshot",
        "credit": "Western Australian Museum. Adapted historical fields from the public WAM-002 service.",
        "scope": "Western Australia. A subset of the museum register. Only named, dated ship records from the public map service are included.",
        "total": 305, "selected": 142,
        "sha256": "1f1cd778516cd551bd32785752e9282566dab7e517803d5d56be11bf910010ad",
    },
}


def _date(text, fmt):
    try:
        day = datetime.datetime.strptime(text, fmt).date()
        return day.isoformat() if 1400 <= day.year <= 2026 else ""
    except ValueError:
        return ""


def _year(text):
    return text if re.fullmatch(r"\d{4}", text) and 1400 <= int(text) <= 2026 else ""


def _ns(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for r in csv.DictReader(stream):
            name = re.sub(r"\s+-\s*\d{0,4}$", "", r["Vessel Name"]).replace("`", "'")
            day = _date(r["Date of Wreck"], "%Y-%m-%d")
            label = re.search(r"\s+-\s*(\d{4})$", r["Vessel Name"])
            if day and label and day[:4] != label[1]:
                day = ""
            elif not day and label:
                day = _year(label[1])
            if day.endswith("-01-01"):
                day = day[:4]
            event = r["Event"]
            if event in ("Unknown", "Register closed in 1", "Stauncheons & c. dem", "Smashed whilst on be",
                         "Loss of anchors and", "Foundered whilst under"):
                event = ""
            # No public primary key. Retain exact event variants, collapse exact repeats.
            key = "|".join((r["Vessel Name"], r["Date of Wreck"], r["Event"], r["Vessel Type"]))
            yield key, name, day, nova_scotia(r.get("Location of wreck", "")), r["Vessel Type"], event


def _french_date(text):
    # Only extract dates attached to the opening event, never a later survey date.
    event = re.match(r"^(?:a (?:été )?(?:coulé|sombré|torpillé|sabordé|fait naufrage|chaviré|bombardé)|"
                     r"s['’]est échoué|coulé|naufragé|^)(?: (?:le|en)|le) "
                     r"(?:([0-9]{1,2}/[0-9]{1,2}/)?|[a-zéûèî]+ )([0-9]{4})\b", text, re.I)
    if not event:
        return ""
    md, year = event.groups()
    return _date(md + year, "%d/%m/%Y") if md else _year(year)


def _fr(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for r in csv.DictReader(stream, delimiter="|"):
            kind, name = r["type_obj"], r["nom"]
            if kind in ("Aéronef", "Hélicoptère", "Multiple") or re.search(
                r"\b(?:avion|hydravion|hélicoptère|partie|peut-être|ou|proue|poupe)\b", name, re.I
            ):
                name = ""
            if kind in ("Inconnu", "Autre"):
                kind = ""
            yield r["inspireid"], name, _french_date(r["circ_nauf"]), "French waters", kind, ""


def _sa(path):
    root = ET.parse(path).getroot()
    kinds = {x[0].text: x[1].text for x in root.find("VesselTypes")}
    events = {x[0].text: x[1].text for x in root.find("WreckingEventTypes")}
    for r in root.find("MaritimeRecords"):
        name = r.findtext("Title").replace("&rsquo;", "’")
        if r.findtext("IsInProtectedZone") == "Yes" or re.search(r"\brelics?\b", name, re.I):
            name = ""
        day = _date(r.findtext("DateLost").split(" ")[0], "%d/%m/%Y") or _year(r.findtext("DateLostCircaYear"))
        kind = kinds.get(r.findtext("VesselType_ID"), "")
        cause = events.get(r.findtext("WreckingEventType_ID"), "")
        yield r.findtext("MaritimeRecord_ID"), name, day, "South Australia", kind, cause


def _wa(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("exceededTransferLimit"):
        raise ValueError("Incomplete Western Australian source")
    for f in data["features"]:
        r = f["attributes"]
        name = r["name"]
        if r["type_of_si"] != "Shipwreck" or re.search(r"\b(?:graveyard|site|wreck|station|expedition)\b", name, re.I):
            name = ""
        lost = r["when_lost"]
        # This field mixes formatted dates, years and spreadsheet serials.
        # Keep only plausible standalone years. Never decode a numeric serial.
        year = _year(lost)
        day = _date(lost, "%Y/%m/%d") or _date(lost, "%d/%m/%Y") or (year if year >= "1600" else "")
        yield r["unique_num"], name if day else "", day, "Western Australia", r["rig"], r["sunk_code"]


INPUTS = {"ns": ("ns.csv", _ns), "fr": ("fr.csv", _fr), "sa": ("sa.xml", _sa), "wa": ("wa-data.json", _wa)}


def extra(directory):
    """Yield only safe public history fields, with opaque record keys for reconciliation."""
    for source, (filename, reader) in INPUTS.items():
        path = Path(directory) / filename
        meta = SOURCES[source]
        if hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
            raise ValueError(f"Unexpected {source} edition. Review source changes before updating the manifest.")
        seen = set()
        count = 0
        for raw_key, name, day, region, kind, event in reader(path):
            count += 1
            name = " ".join(name.split())
            if (not re.fullmatch(r"[^\W\d_][\w .'’&()#-]{1,68}", name)
                    or re.search(r"\b(?:unnamed|unknown|unidentified|site|wreck|chart|latitude|longitude)\b|\d{5,}", name, re.I)):
                continue
            key = hashlib.sha256((source + ":" + str(raw_key)).encode()).hexdigest()[:24]
            if key in seen:
                if source == "ns":
                    continue
                raise ValueError(f"Duplicate record key in {source}")
            seen.add(key)
            yield dict(source=source, key=key, name=name, date=day, region=region,
                       type=kind if kind != "Unknown" else "", cause=event if event != "Unknown" else "",
                       flag="", status="")
        if count != meta["total"] or len(seen) != meta["selected"]:
            raise ValueError(f"Unexpected {source} row count")
