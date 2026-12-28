"""Exercise the four public government sheets without downloading Census data."""

import unittest
from types import SimpleNamespace

from prepare import GENERAL, SHEETS, read_rows


def workbook():
    """The smallest supported government workbook and an unrelated pension sheet."""
    book = {"Pension": None}
    values = {"PARENT_CENSUS_ID_PID6": "100000", "POPULATION": "61,464",
              "SCHOOL_ENROLLMENT": "300"}
    for index, (name, columns) in enumerate(SHEETS.items()):
        row = {
            "CENSUS_ID_PID6": str(100000 + index), "UNIT_NAME": " TEST DISTRICT ",
            "UNIT_TYPE": "2 - City", "FIPS_STATE": "06", "FIPS_COUNTY": "001",
            "COUNTY_AREA_NAME": "EXAMPLE", "ACTIVE": "N" if index == 1 else "Y",
            "WEB_ADDRESS": None, "MAILING_ADDRESS": "Excluded",
        }
        for column in columns:
            row[column] = values.get(column, "Example")
        book[name] = SimpleNamespace(values=iter([tuple(row), tuple(row.values())]))
    return book


class GovernmentSheets(unittest.TestCase):
    def test_mapping(self):
        rows = list(read_rows(workbook()))
        self.assertEqual([r[2] for r in rows],
                         ["city", "special_district", "school_district", "school_district"])
        self.assertEqual(rows[0][1], "TEST DISTRICT")
        self.assertEqual(rows[0][3:6], ["06", "EXAMPLE", "001"])
        self.assertEqual(rows[1][9], 0)
        self.assertEqual(rows[-1][-4:-2], ["100000", "Example"])
        self.assertEqual([r[-2:] for r in rows],
                         [[61464, None], [None, None], [None, 300], [None, 300]])
        self.assertNotIn("Excluded", str(rows))

    def test_missing_column(self):
        book = workbook()
        book[GENERAL] = SimpleNamespace(values=iter([("UNIT_NAME",)]))
        with self.assertRaisesRegex(ValueError, "Unexpected columns"):
            list(read_rows(book))

    def test_bad_id(self):
        book = workbook()
        keys, row = book[GENERAL].values
        book[GENERAL].values = iter([keys, ("1", *row[1:])])
        with self.assertRaisesRegex(ValueError, "Invalid government"):
            list(read_rows(book))
