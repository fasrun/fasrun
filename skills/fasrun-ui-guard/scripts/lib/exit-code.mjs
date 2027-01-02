export const codes = { PASS: 0, BLOCKED: 2, FAIL: 1, ERROR: 3 };
export class Blocked extends Error {}
export function aggregate(checks) {
  let status = 'PASS';
  for (const check of checks) {
    if (!check.required && check.status === 'NOT_REQUIRED') continue;
    if (!Object.hasOwn(codes, check.status)) return 'ERROR';
    if (Object.keys(codes).indexOf(check.status) > Object.keys(codes).indexOf(status)) status = check.status;
  }
  return status;
}
