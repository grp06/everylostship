"""Conservative field readings of UKHO circumstances, never site details.

Only a year and constant vocabulary can leave this module. Events are mentions
in textual order, not a chronology or a classification of final loss.
"""

import re

# Some entries prefix the sentence with a day.month.year annotation.
_DATED = re.compile(r"(?:^|(?<=\. ))\d{1,2}[./]\d{1,2}[./]\d{2}(?:\d{2})? +")
# "Built in 1893" is useful. A refit, a former owner or a component is not.
_BUILD = re.compile(
    r"(?:^|\. )(?:THE )?(?:VESSEL,? (?:WAS )?)?BUILT (?:IN )?((?:1[5-9]|20)\d\d)"
    r"(?=$|\.(?: |$)|, | (?:BY|AT|IN|AS|WAS|OF|OWNED|AND|&)(?: |$))"
)
_UNCERTAIN = re.compile(
    r"[?]|\b(?:NOT|NEVER|MAY|MIGHT|COULD|WOULD|OR|UNCONFIRMED|UNLIKELY|DIDN'T|WASN'T|"
    r"POSSIB\w*|PROBAB\w*|BELIEV\w*|PRESUM\w*|THOUGHT|SUSPECT\w*|APPARENT\w*|"
    r"IF|FEARED|MAYBE|UNCLEAR|UNSURE|DENIED|REPORTEDLY|LIKELY|POTENTIALLY|RUMORED|"
    r"ASSUM\w*|PERHAPS|DOUBT\w*|ALLEG\w*|SEEM(?:S|ED)?|SUPPOS\w*|UNCERTAIN|INCORRECT|"
    r"ALTERNATIVE|CONFLICT\w*|UNTRUE|MISTAK\w*|DISPUT\w*|RUMOUR\w*|ERRONEOUS\w*)\b"
)

# Require an elliptical casualty statement or a direct vessel subject.
# Do not search for free-floating verbs, e.g. "her cargo caught fire",
# "a lifeboat capsized" or "collided with another ship which sank".
_HEAD = re.compile(
    r"(?:^|\. )(?:(?:THE )?(?:VESSEL|SHIP|SHE) )?(?:WAS )?(?:LATER |THEN )?"
)
_TERMS = {
    'sank': r"FOUNDERED|SANK(?= (?:IN|AT|OFF|DUE|DURING|WHIL\w*|AFTER|FOLLOWING|"
            r"ON|AS|BY|WHEN|UNDER|FROM|WITH|NEAR|SOME|BEFORE|SOUTH|NORTH|WEST|EAST|"
            r"EN|THROUGH|AND|OWING|HAVING|WITHIN|BELOW|BETWEEN|TO|ALONGSIDE|APPROX)\b|"
            r" \d+(?:\.\d+)?(?:M|NM| MILES?)\b|$|[.,]| \()|"
            r"(?:WAS )?(?:ATTACKED|CAPTURED) (?:AND|&) (?:WAS )?SUNK|"
            r"(?:SPRANG (?:A )?LEAK|TOOK WATER|BROKE IN TWO) (?:AND|&) (?:SANK|FOUNDERED)|"
            r"SUNK(?= (?:BY|DUE|IN|AS|OFF|AT|ON|AFTER|FOLLOWING|WHIL\w*|NEAR|TO|DURING)\b|[.,]|$)",
    'grounded': r"RAN AGROUND|WENT AGROUND|STRUCK GROUND|GROUNDED|STRANDED",
    'collided': r"COLLIDED WITH|IN COLLISION WITH|INVOLVED IN A COLLISION WITH",
    'caught fire': r"CAUGHT FIRE|CAUGHT ON FIRE|TOOK FIRE|SET ON FIRE",
    'was torpedoed': r"TORPEDOED(?= BY | AND SUNK| & SUNK| WITHOUT WARNING| ON (?:PORT|STBD|STARBOARD) SIDE|\.|$)",
    'was bombed': r"BOMBED(?= BY | AND SUNK| & SUNK|\.|$)",
    'was mined': r"MINED(?! AREA| WATERS| FIELD| HARBOUR)",
    'struck a mine': r"(?:HIT|STRUCK) (?:A )?MINE",
    'was scuttled': r"SCUTTLED",
    'was abandoned': r"ABANDONED(?= BY (?:HER |THE )?(?:CREW|OWNERS?)| AS | IN (?:A )?SINKING| AND SANK|\.|$)",
    'was beached': r"BEACHED",
    'capsized': r"CAPSIZED",
    'was wrecked': r"WRECKED(?= ON | IN | OFF | WHIL| AT | AFTER | FOLLOWING | BY |\.|$)",
    'broke up': r"BROKE UP",
    'was refloated': r"REFLOATED",
    'was run down': r"RUN DOWN BY|RUN DOWN AND SUNK|RUN DOWN & SUNK",
    'exploded': r"EXPLODED",
    'struck rocks': r"STRUCK (?:A ROCK|ROCKS)",
    'struck a reef': r"STRUCK (?:A )?REEF",
}
_VERBS = [re.compile(r"(?:" + pattern + r")\b") for pattern in _TERMS.values()]
_OBJECT = re.compile(
    r" (?:A|AN|THE|ANOTHER|HER|OTHER|ENEMY|TWO|SEVERAL)\b"
    r"(?! (?:YEAR|DAY|WEEK|MONTH|NEXT|FOLLOWING|FEW|MINUTES?|HOURS?)\b)"
)
_TRANSITIVE_SINK = re.compile(r" (?:AND|&) (?:LATER )?(?:SANK|SUNK)" + _OBJECT.pattern)
_WEATHER = re.compile(
    r"\b(?:IN|DURING|DUE TO|INTO|OWING TO) (?:A |AN )?(?:(?:VERY|STRONG|DENSE|"
    r"THICK|SEVERE|VIOLENT|WINTER|TROPICAL|HEAVY|FIERCE|FORCE \d+) )?"
    r"(FOG|STORM|GALE|HURRICANE|TYPHOON|CYCLONE|HEAVY WEATHER|ROUGH WEATHER|"
    r"BAD WEATHER|HEAVY SEAS|ROUGH SEAS|GALE FORCE WINDS)\b(?! WARNING| BAY)"
)


def extract(note):
    """Read one note. The caller must check the year against the catalog date."""
    s = _DATED.sub('', ' '.join((note or '').upper().split()))
    result = {}
    if not s or _UNCERTAIN.search(s):
        return result
    years = _BUILD.findall(s)
    if len(years) == 1 and s.count('BUILT') == 1 and int(years[0]) <= 2026:
        result['built'] = int(years[0])

    events = []
    for head in _HEAD.finditer(s):
        for label, pattern in zip(_TERMS, _VERBS):
            match = pattern.match(s, head.end())
            if not match:
                continue
            tail = s[match.end():].split('. ', 1)[0]
            if label != 'collided' and (_OBJECT.match(tail) or _TRANSITIVE_SINK.match(tail)):
                continue
            events.append(label)
            if label == 'sank' and re.match(r" (?:AFTER|FOLLOWING|IN) (?:A )?COLLISION\b", tail):
                events.append('collided')
            elif label == 'sank' and re.match(r" AFTER STRIKING (?:A )?MINE\b", tail):
                events.append('struck a mine')
            elif re.match(r" (?:AND|&) (?:LATER )?(?:SANK|SUNK|FOUNDERED)(?! [A-Z]+ SHIP| A | THE | AN )\b", tail):
                events.append('sank')
            elif label == 'was run down' and 'SUNK' in match[0]:
                events.append('sank')
            weather = _WEATHER.search(re.split(r"\b(?:WHICH|WHO|WHOSE)\b", tail, maxsplit=1)[0])
            if weather and 'weather' not in result:
                result['weather'] = weather[1].lower()
            break
    if events:
        result['events'] = list(dict.fromkeys(events))
    return result


if __name__ == '__main__':
    # Synthetic examples only. Run with python3 -B -m research.histories.events
    for note in (
        None, '', 'Engines built in 1897.', 'Rebuilt 1951.', 'Built 1937 or 1938.',
        'Built 1937. Built 1938.', 'Built 2098.', 'Built 1901-1903.',
        'Not torpedoed.', 'Sank?', 'Might have grounded.', 'Sank, possibly.',
        'Her cargo caught fire.', 'A lifeboat capsized.', 'Another ship sank.',
        'She sank the other vessel.', 'Scuttled an enemy submarine.',
        'Torpedoed and sunk another ship.', 'Mined area.', 'Abandoned ship.',
        'Stern sank in a storm.', 'No evidence that she sank.',
    ):
        assert extract(note) == {}, note
    assert extract('Built in 1893. Ran aground in dense fog. Was refloated.') == {
        'built': 1893, 'events': ['grounded', 'was refloated'], 'weather': 'fog'}
    assert extract('Collided with a tug which sank in a gale.') == {'events': ['collided']}
    assert extract('12.11.18 Torpedoed & sunk.') == {'events': ['was torpedoed', 'sank']}
    assert extract('Sank after striking a mine.') == {'events': ['sank', 'struck a mine']}
    assert extract('Stranded. Grounded. She capsized during heavy weather.') == {
        'events': ['grounded', 'capsized'], 'weather': 'heavy weather'}
