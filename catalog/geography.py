"""Coarse browse labels and offline matching. Never publish a source point."""
import json
import re
from pathlib import Path

REGIONS = {r[1] for r in json.loads(Path(__file__).with_name("regions.json").read_text())}
REGIONS.add("French waters")


def angle(value, axis):
    """Read either signed decimal degrees or UKHO degrees and minutes."""
    text = str(value).strip()
    if re.fullmatch(r"[-+]?\d+(?:\.\d+)?", text):
        return float(text)
    m = re.fullmatch(r"(\d{1,3})\s+(\d+(?:\.\d+)?)\s+([" + axis + "])", text)
    if m and float(m[2]) < 60:
        return (int(m[1]) + float(m[2]) / 60) * (-1 if m[3] in "SW" else 1)


def point(lat, lon):
    y, x = angle(lat, "NS"), angle(lon, "EW")
    if y is None or x is None or abs(y) >= 90 or abs(x) > 180 or (y == 0 and x == 0):
        return None
    return y, x


def region(p):
    """Approximate ocean areas and approaches for browsing, not maritime boundaries."""
    if p is None:
        return ""
    y, x = p
    if y < -60:
        return "Southern Ocean"
    if y >= 70:
        return "Arctic Ocean"
    # Named seas first. Keep coverage conservative around inland borders.
    if 41 <= y <= 49 and -93 <= x <= -76:
        if (46 <= y and x < -84) or (y <= 46.5 and x >= -88):
            return "Great Lakes"
        return ""
    if 51.5 <= y < 55.5 and -6.5 <= x <= -2.8:
        return "Irish Sea"
    if 48.5 <= y <= 51.2 and -5.75 <= x <= 1.6:
        return "English Channel"
    if 53.7 <= y <= 66 and 12 <= x <= 31:
        return "Baltic Sea"
    if 51 <= y < 62 and (-3.5 if y >= 55 else -1) <= x < 9:
        return "North Sea"
    if 41 <= y <= 48 and 28 <= x <= 42:
        return "Black Sea"
    if 30 <= y < 46 and -5.6 <= x <= 36:
        return "Mediterranean"
    if 12.5 <= y <= 30 and 32 <= x <= 43.5:
        return "Red Sea"
    if 24 <= y <= 31 and 47 <= x <= 56.5:
        return "Persian Gulf"
    if 1 <= y <= 23 and 103 <= x <= 120:
        return "South China Sea"
    if 18 <= y < 31 and -98 <= x <= -81 and (y >= 22 or x < -90):
        return "Gulf of Mexico"
    if 9 <= y < 22 and -89 <= x <= -60:
        return "Caribbean"
    # Larger ocean regions include their marginal waters. Don't infer an
    # ocean from longitude alone (e.g. the Caspian, inland canals and lakes).
    if y < 0:
        if (-65 if y > -41 else -67) <= x < 20:
            return "South Atlantic"
        if 20 <= x < (147 if y < -26 else 115):
            return "Indian Ocean"
        if x <= -80 or x >= 120 or (x <= -70 and y < -15):
            return "South Pacific"
    else:
        if ((-81 <= x < -5 and y >= 9) or (-60 <= x < 10 and y < 9)
                or (-5 <= x < 0 and y >= 46) or (y > 57 and -5 <= x <= 42)):
            return "North Atlantic"
        if y < 30 and 35 <= x <= 104:
            return "Indian Ocean"
        if x >= 105 or x <= -110 or (-110 < x <= -80 and y < 17):
            return "North Pacific"
    return ""


# Local place names in the museum's incident field. "At sea", "Unknown" and
# ambiguous names such as "Liverpool" alone are deliberately left unassigned.
NOVA_SCOTIA = re.compile(
    r"\b(?:Nova Scotia|Cape Breton|Sable Island|Cape Sable|Halifax|Bay of Fundy|Seal Island|"
    r"Port Morien|St\. Paul Island|Scatarie|Sydney Harbour|Northumberland Strait|Canso|Port Hood|"
    r"Louisbourg|Cape George|Mud Island|Lockeport|Brier Island|Port Mouton|Pictou|Chedabucto|"
    r"Cape North|Yarmouth|North Sydney|Hawkesbury|Main.a.Dieu|Glace Bay|Shelburne|Port Medway|"
    r"Parrsboro|Aspy Bay|Arichat|Sheet Harbour|Sambro|Point Aconi|Minas|Margaree|Gabarus|"
    r"Cape Negro|Bras d.Or|Annapolis|Port Hebert|Lunenburg|Digby|Port La Tour|Port Hastings|"
    r"Port Bickerton|Petit de Grat|Isle Madame|Little Hope Island|Chebucto|Tusket|Shag Harbour|"
    r"Pennant Point|Ingonish|Cobequid|Cape Smoky|Cape Fourchu|Barrington|Jeddore|Guysborough|"
    r"Ecum Secum|Cheticamp|West Arichat|Pugwash|Pubnico|Woods Harbour|Liscomb|Gulf of St\. Lawrence)\b",
    re.I,
)


def nova_scotia(location):
    if NOVA_SCOTIA.search(location):
        return "Nova Scotia"
    if location.strip().lower() in {"north atlantic", "georges bank"}:
        return "North Atlantic"
    return ""
