/**
 * Two confirmed stays overlap when date ranges intersect (exclusive of same-day turnover).
 * Same-day checkout 11:00 + check-in 15:00 is allowed: use strict inequality on dates.
 */
export function datesOverlap(
  aArrival: string,
  aDeparture: string,
  bArrival: string,
  bDeparture: string,
): boolean {
  return aArrival < bDeparture && aDeparture > bArrival;
}

export const OVERLAP_SQL = `
  status = 'confirmed'
  AND arrival_date < ?
  AND departure_date > ?
`;