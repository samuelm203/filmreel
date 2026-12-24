/** When a Stretch was finished, as it is typed: an ISO date, or a year if only that is known. */
export type FinishedOn = { text: string; onlyYear: boolean }

export const toFinishedOn = (finishedOn: string | null): FinishedOn => ({
  text: finishedOn ?? '',
  onlyYear: finishedOn?.length === 4,
})
