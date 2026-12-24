// LAN listeners must be bound to one explicit RFC 1918 interface, never a wildcard.
export function isPrivateIPv4(host: string) {
  const parts = host.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168);
}

export const NODE_ENROLL_PATH = '/api/environment/v1/machines/enroll';
