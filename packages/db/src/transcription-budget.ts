/** The daily and monthly limits that stop new Workers AI Whisper jobs. */

/** Audio minutes Whisper may use. */
export interface TranscriptionLimits {
  /**
   * Per UTC day. Workers AI's free allocation is about 214 Whisper minutes a
   * day, so staying under it costs nothing.
   */
  dayMinutes: number;
  /** Per month: the spending cap, in audio minutes. */
  monthMinutes: number;
}

/** Share of the monthly cap after which no new job starts. */
export const TRANSCRIPTION_PAUSE_AT = 0.9;

/**
 * Why no more jobs can start now, if that's so.
 * @param used Seconds used today and this month.
 * @param used.daySeconds Today.
 * @param used.monthSeconds This month.
 * @param limits The budget.
 * @param next The next job's seconds, if known.
 * @returns The reason, or null if the job fits.
 */
export function budgetStop(
  used: { daySeconds: number; monthSeconds: number },
  limits: TranscriptionLimits,
  next = 0,
): string | null {
  const month = limits.monthMinutes * 60 * TRANSCRIPTION_PAUSE_AT;
  if (used.monthSeconds + next > month) {
    return "paused: approaching the monthly transcription cap";
  }
  const day = limits.dayMinutes * 60;
  // One long recording may run past the daily allowance, so a day with
  // nothing started still starts one.
  if (
    used.daySeconds >= day ||
    (used.daySeconds > 0 && used.daySeconds + next > day)
  ) {
    return "waiting: today's transcription allowance is used";
  }
  return null;
}
