/**
 * The form value for picking someone from the list of people who may be
 * speaking, the same on the page and when the form is read. The list has each
 * name once.
 * @param person Someone on the list.
 * @param person.name Their name.
 * @returns `as:` and their name.
 */
export function speakerOption(person: { name: string }): string {
  return `as:${person.name}`;
}
