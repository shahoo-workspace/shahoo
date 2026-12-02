import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readScript = (name) =>
  readFileSync(new URL("./windows/" + name + ".ps1", import.meta.url), "utf8");

test("expired-hold task defines its repetition window and bounded execution policy", () => {
  const setup = readScript("setup-server");
  assert.match(
    setup,
    /\$workerTrigger = .*?-RepetitionInterval \(New-TimeSpan -Minutes 5\) -RepetitionDuration \(New-TimeSpan -Days 3650\)/,
  );
  assert.match(
    setup,
    /\$workerSettings = .*?-MultipleInstances IgnoreNew -ExecutionTimeLimit \(New-TimeSpan -Minutes 4\) -StartWhenAvailable/,
  );
  assert.match(
    setup,
    /"SHAHOO_Release_Expired_Holds".*?-Trigger \$workerTrigger -Settings \$workerSettings/,
  );
});

test("Windows worker and monitor share a success-only heartbeat in the logs directory", () => {
  const worker = readScript("release-expired-holds");
  const monitor = readScript("monitor-health");
  assert.match(
    worker,
    /release-expired-holds\.mjs\s+if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/,
  );
  assert.match(
    worker,
    /"logs\\worker"[\s\S]*WriteAllText\(\(Join-Path \$logDir "worker-heartbeat"\)/,
  );
  assert.match(
    monitor,
    /Join-Path \$ProjectRoot "logs\\worker\\worker-heartbeat"[\s\S]*if \(-not \$heartbeat\)[\s\S]*LastWriteTimeUtc\)\.TotalMinutes -gt 14/,
  );
});
