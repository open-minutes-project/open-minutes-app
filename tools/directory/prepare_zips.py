"""Build the offline ZIP-to-county snapshot. Usage and provenance in docs/national-directory.md."""

import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

# The directory lists all five boroughs under Manhattan's code.
NEW_YORK_CITY = "36061"
BOROUGHS = {"36005", "36047", "36081", "36085"}


def county_name(name, kind):
    """A county's everyday name, telling independent cities from counties."""
    if not kind:
        return name
    return f"City of {name}" if kind == "city" else f"{name} {kind}"


def shares(national, connecticut):
    """Each ZIP's share by county, using the codes in the government directory.

    `national` has (zip, county, land area) rows. Its Connecticut rows use the
    counties abolished in 2022, so `connecticut` replaces them with (zip,
    planning region, people) rows.
    """
    parts = defaultdict(lambda: defaultdict(float))
    replaced = set()
    for code, county, land in national:
        if county.startswith("09"):
            replaced.add(code)
        else:
            parts[code][NEW_YORK_CITY if county in BOROUGHS else county] += land
    if replaced.intersection(parts):
        raise ValueError("A Connecticut ZIP crosses the state line")
    for code, region, people in connecticut:
        parts[code][region] += people
    if missing := replaced.difference(parts):
        raise ValueError(f"No planning region for {sorted(missing)}")
    rows = []
    for code, counties in sorted(parts.items()):
        total = sum(counties.values())
        if not total:
            raise ValueError(f"Nothing to divide {code} by")
        rows += [[code, county, round(part / total, 4)]
                 for county, part in sorted(counties.items())]
    return rows


def read(folder, name):
    """Read one R data file as dictionaries."""
    import pyreadr

    return pyreadr.read_r(Path(folder) / "data" / f"{name}.rda")[name].to_dict("records")


def prepare(sfcensus, cwi):
    """Reject partial data before replacing the snapshot."""
    names = {row["state_fips"] + row["cty_fips"]:
             county_name(row["cty_name"], row["cty_desc"] if isinstance(row["cty_desc"], str) else "")
             for row in read(sfcensus, "counties")}
    names[NEW_YORK_CITY] = "New York City"
    regions = {}
    for row in read(cwi, "xwalk"):
        regions[row["town"]] = row["cog_fips"]
        names[row["cog_fips"]] = row["cog"].replace(" COG", " Planning Region")
    rows = shares(
        ((row["zcta"], row["state_fips"] + row["cty_fips"], row["subset_area_land"])
         for row in read(sfcensus, "zcta_county_rel")),
        ((row["zip"], regions[row["town"]], row["inter_pop"]) for row in read(cwi, "zip2town")),
    )
    used = {row[1] for row in rows}
    zips = {row[0] for row in rows}
    if len(zips) < 33000 or len({county[:2] for county in used}) != 51:
        raise ValueError("Check the ZIP count and state coverage")
    data = {"year": 2020, "counties": [[c, names[c]] for c in sorted(used)], "rows": rows}
    target = Path(__file__).resolve().parents[2] / "packages/db/data/zip-counties.json.gz"
    target.write_bytes(gzip.compress(
        json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode(), mtime=0))
    print(f"Prepared {len(rows):,} rows for {len(zips):,} ZIPs in {len(used):,} counties")


if __name__ == "__main__":
    prepare(sys.argv[1], sys.argv[2])
