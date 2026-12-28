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
  return displayTitle === body.name
    ? body.jurisdiction.name
    : bodyWithPlace(body.name, body.jurisdiction.name);
}
