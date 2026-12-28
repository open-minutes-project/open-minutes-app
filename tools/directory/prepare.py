"""Build the offline reference snapshot. Usage and provenance in docs/national-directory.md."""

import gzip
import json
import re
import sys
import zipfile
from io import BytesIO
from pathlib import Path

GENERAL = "General Purpose"
SHEETS = {
    GENERAL: ("FIPS_PLACE", "POPULATION"),
    "Special District": ("FUNCTION_NAME",),
    "School District": ("SCHOOL_ENROLLMENT",),
    "DEP School Dist": ("SCHOOL_ENROLLMENT", "PARENT_CENSUS_ID_PID6", "PARENT_UNIT_NAME"),
}
REQUIRED = {"CENSUS_ID_PID6", "UNIT_NAME", "UNIT_TYPE", "FIPS_STATE",
            "FIPS_COUNTY", "COUNTY_AREA_NAME", "ACTIVE", "WEB_ADDRESS"}
KINDS = {"1": "county", "2": "city", "3": "township"}


def size(value):
    """A count of residents or students, or None where the sheet has none."""
    return None if value in (None, "") else int(str(value).replace(",", ""))


def read_rows(workbook):
    """Read governments only. A school's unit type can refer to its parent."""
    for title, required in SHEETS.items():
        rows = workbook[title].values
        columns = next(rows)
        if not REQUIRED.union(required).issubset(columns):
            raise ValueError(f"Unexpected columns for {title}")
        for values in rows:
            row = dict(zip(columns, values))
            if not any(values):
                continue
            unit = str(row["CENSUS_ID_PID6"])
            if not re.fullmatch(r"[0-9]{6}", unit) or row["ACTIVE"] not in ("Y", "N"):
                raise ValueError(f"Invalid government {unit} on {title}")
            if title == GENERAL:
                kind = KINDS[row["UNIT_TYPE"][0]]
            elif title == "Special District":
                kind = "special_district"
            else:
                kind = "school_district"
            yield [unit, row["UNIT_NAME"].strip(), kind, row["FIPS_STATE"],
                   row["COUNTY_AREA_NAME"], row["FIPS_COUNTY"], row.get("FIPS_PLACE"),
                   row.get("FUNCTION_NAME"), row["WEB_ADDRESS"], int(row["ACTIVE"] == "Y"),
                   row.get("PARENT_CENSUS_ID_PID6"), row.get("PARENT_UNIT_NAME"),
                   size(row.get("POPULATION")), size(row.get("SCHOOL_ENROLLMENT"))]


def prepare(path, year):
    """Reject a partial or ambiguous release before replacing the snapshot."""
    from openpyxl import load_workbook

    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as archive:
            name, = [item for item in archive.namelist() if item.endswith(".xlsx")]
            path = BytesIO(archive.read(name))
    book = load_workbook(path, read_only=True, data_only=True)
    rows = sorted(read_rows(book))
    if len(set(row[0] for row in rows)) != len(rows) or len({row[3] for row in rows}) != 51:
        raise ValueError("Duplicate Census ID or incomplete state coverage")
    if len(rows) < 90000 or year < 2026:
        raise ValueError("Check the release and row count")
    data = json.dumps({"year": year, "rows": rows}, separators=(",", ":")).encode()
    target = Path(__file__).resolve().parents[2] / "packages/db/data/governments.json.gz"
    target.write_bytes(gzip.compress(data, mtime=0))
    print(f"Prepared {len(rows):,} governments for {year}")


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), int(sys.argv[2]))
