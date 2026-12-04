// The only age bands the club runs. A child's age band is stored instead of a date of birth.
export const AGE_BANDS = ['2-4', '5-7', '8-10', '11-13'];

export function isAgeBand(value: string): boolean {
  return AGE_BANDS.includes(value);
}
