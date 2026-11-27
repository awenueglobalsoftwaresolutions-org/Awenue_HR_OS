import crypto from 'node:crypto';

// Many people in an office share one public IP address, so rate limits follow the signed-in session
// (a hash of the bearer token) and fall back to the IP only for anonymous requests.
export function sessionKey(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return `session:${crypto.createHash('sha256').update(header.slice(7)).digest('hex').slice(0, 32)}`;
  }
  return `ip:${req.ip}`;
}
