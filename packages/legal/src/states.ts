// cspell:ignore ILCS NMSA SDCL
/**
 * Every state's (and DC's) open meetings law. Oregon's was checked against
 * the official text (docs/research/oregon-public-meetings-law.md). The rest
 * are from secondary sources and unverified: check each against its official
 * text before relying on it, then give it its own entry like Oregon's, with
 * `verifiedAt`, `act.url` and, once researched, its citation style.
 */
import type { StateProfile } from "./profile.ts";

/** Oregon, researched for the first bodies. */
const oregon: StateProfile = {
  code: "or",
  name: "Oregon",
  fips: "41",
  act: {
    name: "Public Meetings Law",
    citation: "ORS 192.610 to 192.705",
    url: "https://www.oregonlegislature.gov/bills_laws/ors/ors192.html",
  },
  governingBodyCitation: "ORS 192.610(5)",
  citations: {
    section: String.raw`ORS\s*(\d+\.\d+)`,
    prefix: "ORS ",
    lowercaseSubsections: true,
  },
  verifiedAt: "2026-12-12",
};

/** Postal code | name | FIPS | act's common name | act's citation. */
const unverified = `
al | Alabama | 01 | Open Meetings Act | Ala. Code § 36-25A-1 et seq.
ak | Alaska | 02 | Open Meetings Act | AS 44.62.310 to 44.62.319
az | Arizona | 04 | Open Meeting Law | A.R.S. § 38-431 et seq.
ar | Arkansas | 05 | Freedom of Information Act | Ark. Code Ann. § 25-19-106
ca | California | 06 | Ralph M. Brown Act | Cal. Gov. Code § 54950 et seq.
co | Colorado | 08 | Open Meetings Law | C.R.S. § 24-6-401 et seq.
ct | Connecticut | 09 | Freedom of Information Act | Conn. Gen. Stat. § 1-225 et seq.
de | Delaware | 10 | Freedom of Information Act | 29 Del. C. § 10001 et seq.
dc | District of Columbia | 11 | Open Meetings Act | D.C. Code § 2-571 et seq.
fl | Florida | 12 | Government in the Sunshine Law | Fla. Stat. § 286.011
ga | Georgia | 13 | Open Meetings Act | O.C.G.A. § 50-14-1 et seq.
hi | Hawaii | 15 | Sunshine Law | HRS § 92-1 et seq.
id | Idaho | 16 | Open Meeting Law | Idaho Code § 74-201 et seq.
il | Illinois | 17 | Open Meetings Act | 5 ILCS 120
in | Indiana | 18 | Open Door Law | Ind. Code § 5-14-1.5
ia | Iowa | 19 | Open Meetings Law | Iowa Code ch. 21
ks | Kansas | 20 | Open Meetings Act | K.S.A. 75-4317 et seq.
ky | Kentucky | 21 | Open Meetings Act | KRS 61.805 to 61.850
la | Louisiana | 22 | Open Meetings Law | La. R.S. 42:11 et seq.
me | Maine | 23 | Freedom of Access Act | 1 M.R.S. § 401 et seq.
md | Maryland | 24 | Open Meetings Act | Md. Code, Gen. Prov. § 3-101 et seq.
ma | Massachusetts | 25 | Open Meeting Law | M.G.L. c. 30A, §§ 18-25
mi | Michigan | 26 | Open Meetings Act | MCL 15.261 et seq.
mn | Minnesota | 27 | Open Meeting Law | Minn. Stat. ch. 13D
ms | Mississippi | 28 | Open Meetings Act | Miss. Code Ann. § 25-41-1 et seq.
mo | Missouri | 29 | Sunshine Law | RSMo ch. 610
mt | Montana | 30 | Open Meeting Law | MCA § 2-3-201 et seq.
ne | Nebraska | 31 | Open Meetings Act | Neb. Rev. Stat. § 84-1407 et seq.
nv | Nevada | 32 | Open Meeting Law | NRS ch. 241
nh | New Hampshire | 33 | Right-to-Know Law | RSA ch. 91-A
nj | New Jersey | 34 | Open Public Meetings Act | N.J.S.A. 10:4-6 et seq.
nm | New Mexico | 35 | Open Meetings Act | NMSA 1978 § 10-15-1 et seq.
ny | New York | 36 | Open Meetings Law | N.Y. Pub. Off. Law §§ 100-111
nc | North Carolina | 37 | Open Meetings Law | N.C.G.S. § 143-318.9 et seq.
nd | North Dakota | 38 | Open Records and Meetings Law | N.D.C.C. § 44-04-19 et seq.
oh | Ohio | 39 | Open Meetings Act | R.C. 121.22
ok | Oklahoma | 40 | Open Meeting Act | 25 O.S. § 301 et seq.
pa | Pennsylvania | 42 | Sunshine Act | 65 Pa.C.S. § 701 et seq.
ri | Rhode Island | 44 | Open Meetings Act | R.I. Gen. Laws § 42-46-1 et seq.
sc | South Carolina | 45 | Freedom of Information Act | S.C. Code § 30-4-10 et seq.
sd | South Dakota | 46 | Open Meetings Law | SDCL ch. 1-25
tn | Tennessee | 47 | Open Meetings Act | Tenn. Code Ann. § 8-44-101 et seq.
tx | Texas | 48 | Open Meetings Act | Tex. Gov't Code ch. 551
ut | Utah | 49 | Open and Public Meetings Act | Utah Code § 52-4-101 et seq.
vt | Vermont | 50 | Open Meeting Law | 1 V.S.A. § 310 et seq.
va | Virginia | 51 | Freedom of Information Act | Va. Code § 2.2-3700 et seq.
wa | Washington | 53 | Open Public Meetings Act | RCW 42.30
wv | West Virginia | 54 | Open Governmental Proceedings Act | W. Va. Code § 6-9A-1 et seq.
wi | Wisconsin | 55 | Open Meetings Law | Wis. Stat. §§ 19.81 to 19.98
wy | Wyoming | 56 | Public Meetings Act | Wyo. Stat. § 16-4-401 et seq.
`;

/**
 * Reads one row of the unverified table.
 *
 * @param line `code | name | FIPS | act | citation`.
 * @returns The profile.
 */
function row(line: string): StateProfile {
  const [code = "", name = "", fips = "", act = "", citation = ""] = line
    .split("|")
    .map((cell) => cell.trim());
  return { code, name, fips, act: { name: act, citation } };
}

/** All 50 states and DC, by name. */
export const states: readonly StateProfile[] = [
  ...unverified
    .trim()
    .split("\n")
    .map((line) => row(line)),
  oregon,
].toSorted((a, b) => a.name.localeCompare(b.name));
