"""Bounded, non-geocoded voyage and builder-town readings from the UKHO edition."""
import re


# Editorial list of city and port labels. No fuzzy correction, country inference
# or conversion to present-day names. No places inferred from text about a loss.
_NAMES = """
Aalesund|Aarhus|Abadan|Aberdeen|Abidjan|Abu Dhabi|Aden|Agadir|Aioi|Akitsu|Alblasserdam
Alexandria|Algeciras|Algiers|Alloa|Almeria|Amsterdam|Anan|Ancona|Annaba|Antofagasta
Antwerp|Aqaba|Archangel|Ardrossan|Arendal|Augusta|Aviles|Avonmouth|Ayr
Bahia Blanca|Balikpapan|Baltimore|Bandar Abbas|Bandar Khomeini|Bandar Shahpour|Bandar Shapur
Bandirma|Bangkok|Banjarmasin|Banjul|Barcelona|Bari|Barletta|Barranquilla|Barrow
Barrow-in-Furness|Barrow in Furness|Barry|Basrah|Bassein|Batangas|Bathurst|Batum|Bay City
Bayonne|Beaumont|Beira|Beirut|Belawan|Belfast|Benghazi|Bergen|Beverley|Bilbao|Bintulu
Birkenhead|Bizerta|Blaye|Blyth|Bodo|Bombay|Bona|Bordeaux|Boston|Boucau|Bougie|Boulogne
Bourgas|Bowling|Braila|Bremen|Bremerhaven|Brest|Brindisi|Brisbane|Bristol|Brixham
Bruges|Buckie|Budapest|Buenaventura|Buenos Aires|Burghead|Burntisland|Busan
Cadiz|Caen|Cagayan de Oro|Cagliari|Calais|Calcutta|Callao|Campbeltown|Canakkale|Cape Town
Capelle|Cardiff|Carrickfergus|Cartagena|Casablanca|Castellon|Cayenne|Cebu|Cette|Chalkis
Chalna|Charlestown|Chatham|Cherbourg|Chicago|Chioggia|Chiswick|Chittagong|Christiania
Christiansand|Civitavecchia|Clydebank|Cochin|Colombo|Conakry|Constanta|Constantza|Copenhagen
Corcubion|Cork|Corpus Christi|Corunna|Cowes|Cristobal|Cuxhaven
Dakar|Dalian|Dammam|Dampier|Danzig|Dartmouth|Davao|Deest|Devonport|Dieppe|Djakarta
Djibouti|Doha|Dordrecht|Douala|Dover|Drammen|Drogheda|Dubai|Dublin|Duisburg|Duluth
Dumai|Dumbarton|Dundalk|Dundee|Dundrum|Dunkirk|Durazzo|Durban|Durres
Elbing|Eleusis|Ellesmere Port|Elmshorn|Elsinore|Emden|Eregli|Esbjerg|Eyemouth
Falmouth|Famagusta|Fecamp|Ferrol|Findochty|Fiume|Fleetwood|Flensburg|Fowey|Foxhol
Fraserburgh|Frederikshavn|Frederikstad|Fredrikstad|Freetown|Fujairah
Galatz|Galveston|Galway|Garston|Gateshead|Gdansk|Gdynia|Gefle|Genoa|Georgetown|Ghent
Gibraltar|Gijon|Glasgow|Goole|Gorinchem|Gothenburg|Govan|Grangemouth|Granton|Granville
Gravesend|Great Yarmouth|Greenock|Greenore|Grimsby|Groningen|Guangzhou|Guayaquil
Haifa|Haiphong|Hakata|Halifax|Halmstad|Hamburg|Hardinxveld|Harlingen|Hartlepool
Harwich|Haugesund|Havana|Haverton Hill|Havre|Hayle|Helsinki|Hessle|Heusden|Heysham
Hiroshima|Hoboken|Hodeidah|Holyhead|Honfleur|Hong Kong|Houston|Huelva|Hull
IJmuiden|Imabari|Immingham|Inchon|Innoshima|Invergordon|Inverness|Ipswich|Iquique
Irvine|Iskenderun|Istanbul|Izmir
Jacksonville|Jakarta|Jarrow|Jeddah|Jounieh|Kandla|Kaohsiung|Karachi|Keelung|Kemi
Kiel|Kinghorn|Kingston|Kingston-upon-Hull|Kingstown|Kirkwall|Kobe|Kochi|Komatsushima
Kota Kinabalu|Kuching|Kudamatsu|Kure
La Goulette|La Pallice|La Plata|La Rochelle|La Seyne|La Spezia|Lagos|Lancaster
Landskrona|Larne|Larvik|Las Palmas|Lattakia|Lauzon|Le Havre|Le Trait|Leer|Leghorn|Leith
Leixoes|Leningrad|Lerwick|Limassol|Limerick|Lisbon|Littlehampton|Liverpool|Llanelli
London|Londonderry|Lorain|Lorient|Los Angeles|Lossiemouth|Lourenco Marques|Lowestoft|Lubeck
Macduff|Madras|Maizuru|Malaga|Maldon|Malmo|Manchester|Manila|Maputo|Maracaibo|Marbella
Marina di Carrara|Marseille|Marseilles|Maryport|Matadi|Matsue|Melbourne|Melilla|Mersin
Messina|Methil|Miami|Middlesbrough|Mihara|Milazzo|Milford Haven|Miri|Mobile|Mogadiscio
Moji|Mombasa|Monfalcone|Monrovia|Montevideo|Montreal|Montrose|Mormugao|Mostyn|Moulmein
Mukaishima|Murmansk|Muroran|Muscat
Nagasaki|Nagoya|Namsos|Nantes|Naples|Narvik|Nassau|New Holland|New Orleans|New York
Newcastle|Newcastle-upon-Tyne|Newcastle upon Tyne|Newhaven|Newlyn|Newport|Newport News
Newry|Niigata|North Shields|North Vancouver|Northwich|Norwich|Nouakchott|Novorossisk
Nyborg|Oban|Odda|Odense|Odessa|Oldenburg|Onomichi|Oporto|Oran|Osaka|Oskarshamn|Oslo|Ostend
Paisley|Palembang|Palermo|Papendrecht|Papenburg|Paramaribo|Partick|Pasajes|Pauillac
Penang|Penarth|Penmaenmawr|Penzance|Perama|Pesaro|Peterhead|Philadelphia|Pictou|Piraeus
Ploce|Plymouth|Pohang|Pontianak|Poole|Porsgrund|Porsgrunn|Port Arthur|Port au Prince
Port de Bouc|Port Elizabeth|Port Glasgow|Port Harcourt|Port Moresby|Port Natal|Port of Spain
Port Said|Port Sudan|Port Talbot|Porthmadog|Portishead|Portland|Porto Marghera|Porto Nogaro
Porto Torres|Portsmouth|Preston|Puerto Cortes|Pusan|Quebec|Queenstown
Ramsgate|Rangoon|Ras Tanura|Ravenna|Recife|Rendsburg|Renfrew|Reykjavik|Richmond|Riga
Rijeka|Rio de Janeiro|Rio Grande|Rochester|Rochefort|Rosario|Rosyth|Rostock|Rotterdam
Rouen|Runcorn
Saeki|Saigon|Saiki|Salerno|Salonica|Salvador|San Diego|San Francisco|San Juan|Sandakan
Sandefjord|Santander|Santo Domingo|Santos|Sarpsborg|Sasebo|Savannah|Savona|Scarborough
Schiedam|Seaham|Seattle|Selby|Semarang|Sete|Setoda|Setubal|Seville|Sfax|Shanghai|Shantou
Sharjah|Sharpness|Sheerness|Shekou|Shimizu|Shimonoseki|Shoreham|Shoreham-by-Sea|Sibu
Singapore|Skien|Skikda|Sorel|South Shields|Southampton|Southend|Southwick|Spezia|Split
St John|St Malo|St Nazaire|Stavanger|Stettin|Stockholm|Stockton|Stockton-on-Tees
Stockton on Tees|Stornoway|Stralsund|Sturgeon Bay|Suez|Sunderland|Sundsvall|Surabaya
Suva|Swansea|Sydney|Syracuse|Szczecin
Tacoma|Taganrog|Taichung|Takoradi|Tamano|Tampa|Taranto|Teignmouth|Tema|Terneuzen
Thessaloniki|Thessalonika|Thorne|Tilbury|Tobruk|Tokushima|Tokyo|Tonsberg|Toulon
Toyama|Trapani|Travemunde|Trelleborg|Treport|Trieste|Trincomalee|Tripoli|Trondheim
Troon|Tsingtao|Tunis|Turku|Tuticorin|Uddevalla|Ujung Pandang|Ullapool|Ulsan|Uwajima
Valencia|Valparaiso|Vancouver|Varberg|Varna|Vegesack|Venezia|Venice|Veracruz|Viareggio
Vigo|Visakhapatnam|Volos|Wabana|Wakamatsu|Wallsend|Wallsend-on-Tyne|Warnemunde
Waterford|Waterhuizen|Wellington|West Hartlepool|Westerbroek|Wexford|Weymouth|Whitby
Whitehaven|Whitstable|Wilhelmshaven|Wilmington|Wismar|Wivenhoe|Workington
Yokkaichi|Yokohama|Yokosuka|Ymuiden|Zaandam|Zamboanga|Zeebrugge
"""
_TOWNS = {town.upper(): town for town in _NAMES.strip().replace('\n', '|').split('|')}
# Require two literal endpoints in a single explicit clause. A voyage
# describes intent. It does not establish arrival or a casualty location.
_ROUTE = re.compile(
    r'(?:^|[.;] | WHIL(?:E|ST) |\bVESSEL, |\b(?:VESSEL|SHE) WAS )'
    r'(?:WAS |WHIL(?:E|ST) )?'
    r'(?:ON )?(?:PASSAGE (?:FROM )?|(?:EN[- ]ROUTE|VOYAGE) FROM )'
    r'([A-Z -]{2,30}?) (?:FOR|TO) ([A-Z -]{2,30}?)'
    r'(?=\.(?: |$)|$|,? (?:WITH|IN BALLAST|CARGO|WHEN|WAS|SANK|RAN)\b)'
)
_YARD = re.compile(
    r'(?:^|\. )(?:(?:THE )?VESSEL,? (?:WAS )?)?BUILT (?:IN )?((?:17|18|19|20)\d{2}) '
    r"(?:AT |BY ([A-Z0-9 &,'()/.-]{2,72}?), *)"
    r'([A-Z -]{2,30}?)(?=\.(?: |$)| BY | FOR THE |$|'
    r', (?:WITH|WAS|STRUCK|SANK|WHILST|RAN|OWNED|CAPSIZED|FOUNDERED|SUNK|STRANDED)\b)'
)
# A comma might begin a separate clause about the owner or accident.
_NON_BUILDER = re.compile(
    r'\b(?:FOR|BY|AT|ON|FROM|WAS|WITH|OWNED|SANK|SUNK|SHIPWRECKS|WRECKED|'
    r'PASSAGE|OFF|LOSS|LOST|BOILERS|ENGINE|OWNER|OWNERS|REGISTERED|MANAGED|AFTER|STRANDED|RAN|DAMAGED|COLLISION)\b'
)
_AMBIGUOUS = re.compile(
    r'\?|\b(?:NOT|NEVER|COULD|MIGHT|OR|POSSIBL\w*|PROBABL\w*|SUPPOSED\w*|UNCERTAIN|'
    r'DOUBT\w*|UNCONFIRMED|BELIEV\w*|ALLEG\w*|PRESUM\w*|THOUGHT|CONFLICT\w*|'
    r'DISPUT\w*|UNTRUE|INCORRECT|ALTERNATIVE|SUSPECT\w*)\b'
)
_SERVICE = re.compile(
    r'\b(?:HMS|USS|NAVAL|NAVY|MILITARY|WARSHIP|CONVOY|PATROL|TROOPS?|'
    r'BATTLESHIP|MINESWEEPER|LANDING CRAFT|DESTROYER|CORVETTE|CRUISER)\b'
)


def extract(note):
    """Return only literal historical labels. The caller screens the vessel."""
    s = ' '.join((note or '').upper().split())
    result = {}
    if not s or _AMBIGUOUS.search(s):
        return result
    if not _SERVICE.search(s) and len(re.findall(r'\b(?:PASSAGE|EN[- ]ROUTE|VOYAGE)\b', s)) == 1:
        m = _ROUTE.search(s)
        if m and m[1] != m[2] and all(town in _TOWNS for town in m.groups()):
            result['route'] = [_TOWNS[town] for town in m.groups()]
    if s.count('BUILT') == 1:
        m = _YARD.search(s)
        if m and int(m[1]) <= 2026 and m[3] in _TOWNS and not _NON_BUILDER.search(m[2] or ''):
            result['yard'] = _TOWNS[m[3]]
    return result
