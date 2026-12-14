CREATE INDEX area_name ON wrecks(region,search,slug);
CREATE INDEX names ON wrecks(search,slug);
CREATE INDEX years ON wrecks(year,search,slug);
