/**
 * Whether a click follows a link in place, rather than opening it in a new
 * tab or window, or being handled already.
 * @param event The click.
 * @returns True for an ordinary click.
 */
export function isPlainClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  );
}
