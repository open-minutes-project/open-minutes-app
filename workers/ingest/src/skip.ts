/** Why a listed meeting isn't imported, when that isn't a failure. */

/**
 * A meeting none of whose bodies the source maps: a body the app doesn't
 * track, such as a district committee. Skipped, not failed.
 */
export class SkipMeeting extends Error {
  /**
   * @param message Why it was skipped.
   */
  constructor(message: string) {
    super(message);
    this.name = "SkipMeeting";
  }
}
