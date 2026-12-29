# National directory

How the list of US governments and the ZIP code lookup work, and how their data
is refreshed.

## Searching the directory

Browse is at `/find`. It opens with every place that has records here, by state,
then searches the whole directory. `?show=bodies` lists every public body here,
and `?show=places` with a name, state or type filters the places with records
here. `/bodies` and `/jurisdictions` redirect with their filters. For the same
places as JSON, use
`GET /api/directory?q=Kansas+City&state=mo&kind=city&page=1`. The query, state
(two-letter code), type and one-based page are optional, and `show=places` keeps
only places with records here. Results include the release year, total, page
size (25), page and rows. Each row has a Census ID or local jurisdiction ID, a
path for a linked place and a numeric tracking flag (1 when an enabled source
maps to a body), plus `population` or, for school districts, `enrollment` where
the Census lists it. Larger places come first; those without a size follow by
name. This endpoint serves the finder. Its response contains no request history.

The [Census Bureau's Government Units Listing][census] covers all 50 states and
DC. `packages/db/data/sources.json` records the release in use, its address and
checksum, and the totals the tests expect. Pension systems and mailing addresses
are excluded. There is no nationwide list of individual boards here. See
[ADR 0018](adr/0018-national-discovery.md) for linking, requests and opt-in
rules.

## Refreshing the data

The Census Bureau publishes a new listing each September. The
[Refresh directory data](../.github/workflows/directory-refresh.yml) workflow
checks for one on the 3rd of each month, rebuilds the listing and the ZIP code
file below, and opens a pull request when either changed. It reports the counts,
new, missing and renamed units, and any missing unit that is linked to a place
here (`scripts/lib/directory.ts`). Review those and merge.

- Actions can open the pull request only if **Allow GitHub Actions to create and
  approve pull requests** is on in the repository's Actions settings. Otherwise
  it opens an issue that links to the branch.
- GitHub turns off scheduled workflows in a public repository after 60 days
  without activity, and emails about failed ones.
- To refresh by hand, run the workflow from the Actions tab, or run
  `uv run --no-project --with openpyxl==3.1.5 --with pyreadr==0.5.6 python tools/directory/refresh.py report.md`.
- The deploy checks the snapshot digest after D1 migrations. A changed file
  triggers one transactional D1 file import, which can briefly pause database
  access. An unchanged snapshot is skipped. Actions records the totals and
  compares source IDs and schedule flags before and after the load. To revert a
  data release, restore the previous snapshot in Git and redeploy. Local edits
  and links survive a refresh.

## ZIP codes

The home page finds a visitor's county by ZIP code, from
`packages/db/data/zip-counties.json.gz`, which loads with the directory. Each
row is the share of a ZIP in one county, using the directory's county codes.

- The shares come from land areas in the Census Bureau's [2020 ZCTA-to-county
  file][zcta], read from a copy in the [sfcensus][] R package.
- New York City's five boroughs count as one, as in the directory.
- Connecticut's planning regions replaced its counties in 2022, so its shares
  are of people instead, from the ZIP-to-town lookup in the [cwi][] R package.
- Some ZIPs aren't in the Census file. They fall back to the visitor's city or
  state.

The same workflow rebuilds this file from both packages' current data. The
Census Bureau redraws these areas once a decade, so changes should be rare.

[zcta]:
  https://www.census.gov/programs-surveys/geography/technical-documentation/records-layout/2020-zcta-record-layout.html
[sfcensus]: https://github.com/mvanhala/sfcensus
[cwi]: https://github.com/CT-Data-Haven/cwi
[census]: https://www.census.gov/programs-surveys/gus/data/publicusefiles.html
