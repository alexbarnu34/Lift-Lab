import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Format shared with the Python seed (src/backend), which writes the demo hash:
//   scrypt$<N>$<r>$<p>$<salt hex>$<key hex>
// scrypt because Node (crypto.scryptSync) and Python (hashlib.scrypt) both have it built in: no extra dependency.
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return ["scrypt", N, R, P, salt.toString("hex"), key.toString("hex")].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const [algorithm, n, r, p, saltHex, keyHex] = stored.split("$");
  if (algorithm !== "scrypt" || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(actual, expected);
}
