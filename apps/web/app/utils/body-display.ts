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
