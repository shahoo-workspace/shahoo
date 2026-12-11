import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// s2 remains the unchanged OTP/legacy policy. Never derive costs from stored input.
export const LEGACY_SCRYPT_OPTIONS = Object.freeze({
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
});
export const ADMIN_SCRYPT_OPTIONS = Object.freeze({
  N: 32768,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
});
export const ADMIN_KDF_MAX_CONCURRENCY = 2;
let activeKdfs = 0;
export class AdminPasswordBusyError extends Error {
  constructor() {
    super("admin_password_busy");
    this.name = "AdminPasswordBusyError";
  }
}
/** Per-process admission, not a distributed limiter. No unbounded KDF queue.
 * @template T @param {() => Promise<T>} work @returns {Promise<T>} */
async function withBudget(work) {
  if (activeKdfs >= ADMIN_KDF_MAX_CONCURRENCY) throw new AdminPasswordBusyError();
  activeKdfs += 1;
  try {
    return await work();
  } finally {
    activeKdfs -= 1;
  }
}
const PAD_SALT = Buffer.alloc(16);

/** @param {string} stored */
function parse(stored) {
  if (typeof stored !== "string" || stored.length > 200) return null;
  const current = /^s3\$32768\$8\$3\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/.exec(stored);
  const legacy = current ? null : /^s2\$([A-Za-z0-9_-]{16,86})\$([A-Za-z0-9_-]{43})$/.exec(stored);
  const parts = current ?? legacy;
  if (!parts) return null;
  const salt = Buffer.from(parts[1], "base64url");
  const digest = Buffer.from(parts[2], "base64url");
  if (
    salt.length < 8 ||
    salt.length > 64 ||
    digest.length !== 32 ||
    salt.toString("base64url") !== parts[1] ||
    digest.toString("base64url") !== parts[2]
  )
    return null;
  return { version: current ? "s3" : "s2", salt, digest };
}

/** @param {string} secret */
function validInput(secret) {
  return typeof secret === "string" && secret.length >= 10 && secret.length <= 200;
}

/** @param {string} secret @param {Buffer} salt @param {{N: number, r: number, p: number, maxmem: number}} options @returns {Promise<Buffer>} */
function derive(secret, salt, options) {
  return new Promise((resolve, reject) =>
    scrypt(secret, salt, 32, options, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** @param {string} stored */
export function isAdminPasswordHash(stored) {
  return parse(stored) !== null;
}
/** @param {string} stored */
export function adminPasswordNeedsUpgrade(stored) {
  return parse(stored)?.version === "s2";
}

/** New output only. Existing stored credentials are never rewritten here. @param {string} secret */
export async function hashAdminPassword(secret) {
  if (!validInput(secret)) throw new Error("admin_password_invalid");
  return withBudget(async () => {
    const salt = randomBytes(16);
    const digest = await derive(secret, salt, ADMIN_SCRYPT_OPTIONS);
    return `s3$32768$8$3$${salt.toString("base64url")}$${digest.toString("base64url")}`;
  });
}

/** Both supported formats perform one legacy and one current KDF, in sequence.
 * This keeps work comparable without blocking the JS event loop or trusting cost input.
 * @param {string} secret @param {string} stored */
export async function verifyAdminPassword(secret, stored) {
  if (!validInput(secret)) return false;
  const parsed = parse(stored);
  if (!parsed) return false;
  return withBudget(async () => {
    const legacy = await derive(
      secret,
      parsed.version === "s2" ? parsed.salt : PAD_SALT,
      LEGACY_SCRYPT_OPTIONS,
    );
    let current;
    try {
      current = await derive(
        secret,
        parsed.version === "s3" ? parsed.salt : PAD_SALT,
        ADMIN_SCRYPT_OPTIONS,
      );
      return timingSafeEqual(parsed.version === "s2" ? legacy : current, parsed.digest);
    } finally {
      legacy.fill(0);
      current?.fill(0);
    }
  });
}
