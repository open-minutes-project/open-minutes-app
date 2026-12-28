/**
 * The form value for picking someone from the list of people who may be
 * speaking, the same on the page and when the form is read. The list has each
 * name once.
 * @param person Someone on the list.
 * @param person.personId Their person record, if they have one.
 * @param person.name Their name.
 * @returns Their TypeID, or `as:` and their name.
 */
export function speakerOption(person: {
  personId: string | null;
  name: string;
}): string {
  return person.personId ?? `as:${person.name}`;
}
