/** Fields needed to decide how a body is named in the browse UI. */
export interface BodyDisplayFields {
  name: string;
  isSoleBody: boolean;
  jurisdiction: { name: string };
}

/** Primary heading and supporting context for a body. */
export interface BodyDisplay {
  name: string;
  caption: string;
}

/**
 * Gives a sole-body place its place name as the main label and keeps the
 * official body name as context. Places with several bodies stay as they are.
 * @param body The body and its sole-body signal.
 * @returns The primary label and caption.
 */
export function bodyDisplay(body: BodyDisplayFields): BodyDisplay {
  return body.isSoleBody
    ? { name: body.jurisdiction.name, caption: body.name }
    : { name: body.name, caption: body.jurisdiction.name };
}

/**
 * Names a body with its place, for anywhere outside the place's own pages,
 * since many places have a "City Council".
 * @param name The body's name.
 * @param place Its place's name.
 * @returns Such as "City Council, City of Portland".
 */
export function bodyWithPlace(name: string, place: string): string {
  return `${name}, ${place}`;
}

/**
 * What a meeting's title says beyond its body's name, for lists that name the
 * body themselves.
 * @param displayTitle The meeting's title as shown.
 * @param body Its body's name.
 * @returns The title; only its label, such as "9:30 AM" from
 *   "City Council · 9:30 AM", when it's named for the body; or an empty
 *   string when that leaves nothing.
 */
export function titleBesideBody(
  displayTitle: string,
  body: string | null | undefined,
): string {
  if (!body) return displayTitle;
  if (displayTitle === body) return "";
  const named = `${body} · `;
  return displayTitle.startsWith(named)
    ? displayTitle.slice(named.length)
    : displayTitle;
}

/**
 * Whether a meeting's title is its body's name, with or without a label.
 * @param displayTitle The meeting's title as shown.
 * @param body Its body's name.
 * @returns True for "City Council" and "City Council · 9:30 AM".
 */
export function isNamedForBody(
  displayTitle: string,
  body: string | null | undefined,
): boolean {
  return titleBesideBody(displayTitle, body) !== displayTitle;
}

/**
 * Says who held a meeting, beside its title.
 * @param displayTitle The meeting's title as shown.
 * @param body Its convening body, if any.
 * @param body.name The body's name.
 * @param body.jurisdiction The place it belongs to.
 * @param body.jurisdiction.name The place's name.
 * @returns The body and place, or only the place when the title is already
 *   the body's name.
 */
export function heldBy(
  displayTitle: string,
  body: { name: string; jurisdiction: { name: string } } | undefined,
): string | undefined {
  if (!body) return undefined;
  return isNamedForBody(displayTitle, body.name)
    ? body.jurisdiction.name
    : bodyWithPlace(body.name, body.jurisdiction.name);
}
