const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function randomString(length = 22) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export function roomId() {
  return randomString(10);
}

export function playerId() {
  return `p_${randomString(12)}`;
}

export function secretToken() {
  return randomString(32);
}

export function streamId() {
  return `akw${randomString(24)}`;
}

export function operationId() {
  return `op_${randomString(16)}`;
}

export function gameId() {
  return `g_${randomString(12)}`;
}
