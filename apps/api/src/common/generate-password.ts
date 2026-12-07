import { randomInt } from "crypto";

const PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";

/** Cryptographically strong temporary password (12–16 chars). */
export function generateTemporaryPassword(length = 14): string {
  let password = "";
  for (let i = 0; i < length; i++) {
    password += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return password;
}

/** One-shot plaintext for platform owners only; other staff never get it in the API. */
export function temporaryPasswordPayload(reveal: boolean, temporaryPassword: string) {
  return reveal ? { temporaryPassword } : {};
}
