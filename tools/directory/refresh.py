"""Fetch the directory's reference data and rebuild the snapshots that changed.

Run monthly by .github/workflows/directory-refresh.yml. Usage in docs/national-directory.md.
"""

import gzip
import hashlib
import json
import re
import sys
import tempfile
import urllib.error
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "packages/db/data"
GOVERNMENTS = DATA / "governments.json.gz"
ZIPS = DATA / "zip-counties.json.gz"
SOURCES = DATA / "sources.json"

CENSUS = "https://www2.census.gov/programs-surveys/gus/datasets/{year}/gov_units_{year}.zip"
# `HEAD` is each repository's default branch, whatever it is called.
PACKAGES = {
    "sfcensus": ("https://raw.githubusercontent.com/mvanhala/sfcensus/HEAD/data/{name}.rda",
                 ("counties", "zcta_county_rel")),
    "cwi": ("https://raw.githubusercontent.com/CT-Data-Haven/cwi/HEAD/data/{name}.rda",
            ("xwalk", "zip2town")),
}
# Names listed in the report before it says how many more there are.
LISTED = 25


def fetch(url):
    """A file's bytes, or None when the server says there is no such file."""
    request = urllib.request.Request(url, headers={"User-Agent": "OpenMinutes"})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def newest_release(pinned, this_year, get=fetch):
    """The newest yearly listing, never older than the one in use."""
    for year in range(max(this_year, pinned), pinned - 1, -1):
        archive = get(CENSUS.format(year=year))
        if archive is not None:
            return year, archive
    raise ValueError(f"The {pinned} listing is no longer at its address")


def load(path):
    """A snapshot's contents."""
    return json.loads(gzip.decompress(path.read_bytes()))


def totals(governments, zips):
    """The figures the tests expect, recorded so a refresh updates them."""
    rows = governments["rows"]
    return {
        "governments": {"total": len(rows), "active": sum(row[9] for row in rows)},
        "zips": {"zips": len({row[0] for row in zips["rows"]})},
    }


def listed(title, names):
    """A report section naming a few units, or nothing when there are none."""
    if not names:
        return []
    more = [f"- and {len(names) - LISTED:,} more"] if len(names) > LISTED else []
    return ["", f"**{title}: {len(names):,}**", "",
            *(f"- {name}" for name in names[:LISTED]), *more]


def compare_governments(old, new, linked):
    """What a reviewer needs to know about a new listing, as Markdown lines."""
    before = {row[0]: row for row in old["rows"]}
    after = {row[0]: row for row in new["rows"]}
    kinds = Counter(row[2] for row in before.values()), Counter(row[2] for row in after.values())

    def name(row):
        # The names come from the Census file, so keep them out of the Markdown.
        return f"`{row[1].replace('`', '')}` ({row[0]})"

    lines = [f"### Governments: {old['year']} to {new['year']}", "",
             "| Kind | Before | After |", "| --- | --- | --- |"]
    lines += [f"| {kind} | {kinds[0][kind]:,} | {kinds[1][kind]:,} |"
              for kind in sorted(kinds[0] | kinds[1])]
    missing = [name(before[unit]) if unit in before else unit
               for unit in linked if unit not in after]
    lines += listed("Linked to a place here but missing from the new listing", missing)
    lines += listed("New", [name(after[u]) for u in sorted(after.keys() - before.keys())])
    lines += listed("Gone", [name(before[u]) for u in sorted(before.keys() - after.keys())])
    lines += listed("Renamed", [f"{name(before[u])} is now {name(after[u])}"
                                for u in sorted(after.keys() & before.keys())
                                if before[u][1] != after[u][1]])
    return lines


def compare_zips(old, new):
    """How the ZIP shares changed, as Markdown lines."""
    before, after = ({tuple(row) for row in data["rows"]} for data in (old, new))
    changed = {row[0] for row in before ^ after}
    return ["### ZIP codes", "", f"{len(changed):,} ZIP codes have different counties or shares."]


def refresh_governments(sources):
    """Rebuild the listing from the newest release. Updates `sources`."""
    from prepare import prepare

    year, archive = newest_release(sources["governments"]["year"], date.today().year)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"gov_units_{year}.zip"
        path.write_bytes(archive)
        prepare(path, year)
    sources["governments"].update(
        year=year, url=CENSUS.format(year=year), sha256=hashlib.sha256(archive).hexdigest())


def refresh_zips():
    """Rebuild the ZIP shares from the two R packages' current data."""
    from prepare_zips import prepare

    with tempfile.TemporaryDirectory() as folder:
        for package, (url, names) in PACKAGES.items():
            data = Path(folder) / package / "data"
            data.mkdir(parents=True)
            for name in names:
                content = fetch(url.format(name=name))
                if content is None:
                    raise ValueError(f"{package} no longer has {name}")
                (data / f"{name}.rda").write_bytes(content)
        prepare(Path(folder) / "sfcensus", Path(folder) / "cwi")


def main(report):
    """Refresh both snapshots and describe any change in the file `report`.

    A snapshot with the same contents keeps its old bytes, since compression
    can differ between Python versions.
    """
    recorded = SOURCES.read_text()
    sources = json.loads(recorded)
    old_bytes = {path: path.read_bytes() for path in (GOVERNMENTS, ZIPS)}
    governments, zips = load(GOVERNMENTS), load(ZIPS)
    refresh_governments(sources)
    refresh_zips()
    new_governments, new_zips = load(GOVERNMENTS), load(ZIPS)
    if new_governments == governments:
        GOVERNMENTS.write_bytes(old_bytes[GOVERNMENTS])
        sources = json.loads(recorded)
    if new_zips == zips:
        ZIPS.write_bytes(old_bytes[ZIPS])
    for key, figures in totals(new_governments, new_zips).items():
        sources[key].update(figures)
    SOURCES.write_text(json.dumps(sources, indent=2) + "\n")
    linked = re.findall(r'^  "(\d{6})": "jurisdiction_',
                        (ROOT / "scripts/lib/directory.ts").read_text(), re.MULTILINE)
    lines = []
    if new_governments != governments:
        lines += compare_governments(governments, new_governments, linked)
    if new_zips != zips:
        lines += ["", *compare_zips(zips, new_zips)]
    Path(report).write_text("\n".join(lines or ["Nothing changed."]) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
