/** Every state and DC: postal code, name and Census FIPS code. */
import type { StateProfile } from "./profile.ts";

/** Postal code | name | FIPS. */
const table = `
al | Alabama | 01
ak | Alaska | 02
az | Arizona | 04
ar | Arkansas | 05
ca | California | 06
co | Colorado | 08
ct | Connecticut | 09
de | Delaware | 10
dc | District of Columbia | 11
fl | Florida | 12
ga | Georgia | 13
hi | Hawaii | 15
id | Idaho | 16
il | Illinois | 17
in | Indiana | 18
ia | Iowa | 19
ks | Kansas | 20
ky | Kentucky | 21
la | Louisiana | 22
me | Maine | 23
md | Maryland | 24
ma | Massachusetts | 25
mi | Michigan | 26
mn | Minnesota | 27
ms | Mississippi | 28
mo | Missouri | 29
mt | Montana | 30
ne | Nebraska | 31
nv | Nevada | 32
nh | New Hampshire | 33
nj | New Jersey | 34
nm | New Mexico | 35
ny | New York | 36
nc | North Carolina | 37
nd | North Dakota | 38
oh | Ohio | 39
ok | Oklahoma | 40
or | Oregon | 41
pa | Pennsylvania | 42
ri | Rhode Island | 44
sc | South Carolina | 45
sd | South Dakota | 46
tn | Tennessee | 47
tx | Texas | 48
ut | Utah | 49
vt | Vermont | 50
va | Virginia | 51
wa | Washington | 53
wv | West Virginia | 54
wi | Wisconsin | 55
wy | Wyoming | 56
`;

/**
 * Reads one row of the table.
 *
 * @param line `code | name | FIPS`.
 * @returns The profile.
 */
function row(line: string): StateProfile {
  const [code = "", name = "", fips = ""] = line
    .split("|")
    .map((cell) => cell.trim());
  return { code, name, fips };
}

/** All 50 states and DC, by name. */
export const states: readonly StateProfile[] = table
  .trim()
  .split("\n")
  .map((line) => row(line))
  .toSorted((a, b) => a.name.localeCompare(b.name));
