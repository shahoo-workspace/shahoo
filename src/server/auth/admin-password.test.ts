import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  AdminPasswordBusyError,
  ADMIN_KDF_MAX_CONCURRENCY,
  ADMIN_SCRYPT_OPTIONS,
  LEGACY_SCRYPT_OPTIONS,
  adminPasswordNeedsUpgrade,
  hashAdminPassword,
  isAdminPasswordHash,
  verifyAdminPassword,
} from "./admin-password.mjs";
import { hashSecret, SCRYPT_OPTIONS, verifySecret } from "./crypto.ts";

const synthetic = "synthetic-password-only";
test("admin format uses bounded current cost and unique salts; OTP/legacy cost is unchanged", async () => {
  const first = await hashAdminPassword(synthetic);
  const second = await hashAdminPassword(synthetic);
  assert.notEqual(first, second);
  assert.ok(first.startsWith("s3$32768$8$3$"));
  assert.deepEqual(ADMIN_SCRYPT_OPTIONS, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  assert.equal(SCRYPT_OPTIONS, LEGACY_SCRYPT_OPTIONS);
  assert.equal(SCRYPT_OPTIONS.N, 16384);
  assert.equal(SCRYPT_OPTIONS.p, 1);
  assert.equal(await verifyAdminPassword(synthetic, first), true);
  assert.equal(await verifyAdminPassword("wrong-synthetic-password", first), false);
  assert.equal(adminPasswordNeedsUpgrade(first), false);
  assert.equal(
    verifySecret(synthetic, first),
    false,
    "pre-versioned/OTP verifier cannot read the new admin format",
  );
  const otp = hashSecret("123456");
  assert.equal(verifySecret("123456", otp), true);
  assert.ok(otp.startsWith("s2$"));
});
test("repository-generated legacy hashes remain valid and marked for operator migration", async () => {
  const legacy = hashSecret(synthetic);
  assert.equal(isAdminPasswordHash(legacy), true);
  assert.equal(adminPasswordNeedsUpgrade(legacy), true);
  assert.equal(await verifyAdminPassword(synthetic, legacy), true);
  assert.equal(await verifyAdminPassword("wrong-synthetic-password", legacy), false);
});
test("malformed formats, untrusted cost parameters and oversized inputs fail closed", async () => {
  const valid = await hashAdminPassword(synthetic);
  for (const bad of [
    "",
    "not-a-hash",
    valid.replace("32768", "1073741824"),
    valid.replace("$8$3$", "$8$30$"),
    valid + "=",
    valid.replace("s3$", "s4$"),
    "s2$" + "x".repeat(5000),
  ]) {
    assert.equal(isAdminPasswordHash(bad), false);
    assert.equal(await verifyAdminPassword(synthetic, bad), false);
  }
  assert.equal(await verifyAdminPassword("x".repeat(201), valid), false);
  await assert.rejects(() => hashAdminPassword("short"), /admin_password_invalid/);
});
test("offline generator emits the shared format from private stdin without echoing the synthetic input", async () => {
  const result = spawnSync(process.execPath, ["scripts/hash-admin-password.mjs", "--stdin"], {
    input: synthetic + "\n",
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout.includes(synthetic), false);
  assert.equal(isAdminPasswordHash(result.stdout.trim()), true);
  assert.equal(await verifyAdminPassword(synthetic, result.stdout.trim()), true);
  const rejected = spawnSync(process.execPath, ["scripts/hash-admin-password.mjs", "--stdin"], {
    input: "short\n",
    encoding: "utf8",
  });
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
});

test("admin KDF admission is bounded and recovers after concurrent work", async () => {
  const results = await Promise.allSettled(
    Array.from({ length: ADMIN_KDF_MAX_CONCURRENCY + 1 }, () => hashAdminPassword(synthetic)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, ADMIN_KDF_MAX_CONCURRENCY);
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof AdminPasswordBusyError);
  assert.equal(isAdminPasswordHash(await hashAdminPassword(synthetic)), true);
});
