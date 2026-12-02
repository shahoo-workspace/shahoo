import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`./windows/${file}.ps1`, import.meta.url), "utf8");

test("host registrations cannot silently return to SYSTEM or elevated tasks", () => {
  const setup = read("setup-server");
  assert.doesNotMatch(setup, /-User\s+["']SYSTEM["']/i);
  assert.match(read("identity"), /Principal.LogonType = 2/);
  assert.match(read("identity"), /Principal.RunLevel = 0/);
  for (const role of ["ShahooWorker", "ShahooDbBackup", "ShahooMediaBackup", "ShahooMonitor"]) {
    assert.match(setup, new RegExp(`-Account "${role}"`));
  }
  for (const right of [
    "SeBatchLogonRight",
    "SeDenyInteractiveLogonRight",
    "SeDenyRemoteInteractiveLogonRight",
    "SeDenyNetworkLogonRight",
  ]) {
    assert.ok(read("identity").includes(right));
  }
  assert.match(read("prepare-identities"), /Grant-ShahooBatchLogon \$name/);
  for (const file of ["install-service", "install-caddy-service"]) {
    assert.match(read(file), /"ObjectName", "NT SERVICE\\\$ServiceName"/);
    assert.match(read(file), /Protect-ShahooServiceRegistry \$ServiceName/);
  }
});

test("batch entry points select role-specific files instead of operator secrets", () => {
  const worker = read("release-expired-holds");
  assert.match(worker, /Read-ShahooTaskEnv.*?"\.env.worker"/);
  assert.match(read("backup-db"), /\$EnvFile = "\.env.backup"/);
  assert.match(read("backup-media"), /\$EnvFile = "\.env.media"/);
  assert.doesNotMatch(read("setup-server"), /-EnvFile \.env.admin/);
});

test("native CI exercises real service and all four task tokens", () => {
  const host = read("test-host");
  assert.match(host, /Test-ShahooServiceAccess/);
  assert.match(host, /Test-ShahooTaskAccess/);
  for (const name of [
    "SHAHOO_Release_Expired_Holds",
    "SHAHOO_Daily_Database_Backup",
    "SHAHOO_Daily_Media_Backup",
  ]) {
    assert.match(host, new RegExp(`Invoke-ShahooTestTask "${name}"`));
  }
  assert.match(host, /Test-ShahooMonitorTask/);
  const probe = read("test-identities");
  assert.match(probe, /Application identity isolation failed/);
  assert.match(probe, /Task registry isolation failed/);
  assert.match(probe, /Task backup-content isolation failed/);
});
