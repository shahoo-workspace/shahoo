import { createHash, createHmac } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { LocalDiskStorage, S3ObjectStorage, objectNameForStorageKey, openStorage, openStorageForKey } from "./disk.ts";

const config = {
  endpoint: new URL("https://objects.example.test/storage"),
  bucket: "shahoo-media",
  region: "auto",
  accessKeyId: "test-access-key",
  secretAccessKey: "test-secret-key",
  prefix: "site/media",
};

test("S3 adapter signs PUT, GET and DELETE and preserves endpoint path prefix", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: URL; init: RequestInit }> = [];
  globalThis.fetch = async (input, init = {}) => {
    requests.push({ url: new URL(String(input)), init });
    if (init.method === "GET") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    return new Response(null, { status: 200 });
  };
  try {
    const storage = new S3ObjectStorage(config);
    const name = "med-12345678-abcd.jpg";
    await storage.put(name, new Uint8Array([7, 8, 9]));
    const read = await storage.read(name);
    await storage.remove(name);
    assert.deepEqual([...read ?? []], [1, 2, 3]);
    assert.equal(requests.length, 3);
    assert.deepEqual(requests.map((request) => request.init.method), ["PUT", "GET", "DELETE"]);
    for (const request of requests) {
      assert.equal(request.url.pathname, `/storage/shahoo-media/site/media/${name}`);
      const headers = new Headers(request.init.headers);
      assert.match(headers.get("authorization") ?? "", /^AWS4-HMAC-SHA256 Credential=test-access-key\//);
      assert.match(headers.get("x-amz-date") ?? "", /^\d{8}T\d{6}Z$/);
      assert.equal(headers.get("x-amz-content-sha256")?.length, 64);
    }
    assert.deepEqual([...new Uint8Array(requests[0].init.body as ArrayBuffer)], [7, 8, 9]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("S3 adapter rejects unsafe object names before network access", async () => {
  const storage = new S3ObjectStorage(config);
  await assert.rejects(() => storage.put("../escape.jpg", new Uint8Array([1])), /unsafe_name/);
  assert.equal(storage.storageKey("med-12345678-abcd.jpg"), "s3:med-12345678-abcd.jpg");
});

test("storage configuration fails closed and local disk is never a serverless production fallback", () => {
  assert.equal(openStorage({ NODE_ENV: "production", STORAGE_PROVIDER: "s3" } as NodeJS.ProcessEnv), null);
  assert.equal(openStorage({ NODE_ENV: "production", STORAGE_PROVIDER: "local" } as NodeJS.ProcessEnv), null);
  assert.equal(openStorage({
    NODE_ENV: "production", STORAGE_PROVIDER: "s3", STORAGE_S3_ENDPOINT: "https://objects.example.test",
    STORAGE_S3_BUCKET: "shahoo-media", STORAGE_S3_REGION: "auto",
    STORAGE_S3_ACCESS_KEY_ID: "key", STORAGE_S3_SECRET_ACCESS_KEY: "secret",
  } as NodeJS.ProcessEnv) instanceof S3ObjectStorage, true);
});

test("provider-qualified media keys resolve only safe local or S3 object names", () => {
  assert.equal(objectNameForStorageKey("local:med-12345678-abcd.png"), "med-12345678-abcd.png");
  assert.equal(objectNameForStorageKey("s3:med-12345678-abcd.png"), "med-12345678-abcd.png");
  assert.equal(objectNameForStorageKey("external:hash"), null);
  assert.equal(objectNameForStorageKey("s3:../private.png"), null);
  assert.equal(objectNameForStorageKey("s3:bad name.png"), null);
});

test("local storage refuses path traversal names", async () => {
  const storage = new LocalDiskStorage("/tmp/shahoo-media-test");
  await assert.rejects(() => storage.put("../escape.jpg", new Uint8Array([1])), /unsafe_name/);
});


test("S3 adapter accepts Neon Object Storage AWS-standard environment variables", () => {
  const storage = openStorage({
    NODE_ENV: "production",
    STORAGE_PROVIDER: "s3",
    STORAGE_S3_BUCKET: "shahoo-media",
    AWS_ENDPOINT_URL_S3: "https://br-test.storage.c-1.eu-central-1.aws.neon.tech",
    AWS_REGION: "eu-central-1",
    AWS_ACCESS_KEY_ID: "nak_test_access",
    AWS_SECRET_ACCESS_KEY: "nsk_test_secret",
  } as NodeJS.ProcessEnv);
  assert.ok(storage instanceof S3ObjectStorage);
  assert.equal(storage.storageKey("med-12345678-abcd.jpg"), "s3:med-12345678-abcd.jpg");
});

test("S3 PUT signature uses canonical alphabetically ordered headers", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: URL | RequestInfo, init: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init.headers);
    const date = headers.get("x-amz-date")!;
    const day = date.slice(0, 8);
    const names = ["content-type", "host", "x-amz-content-sha256", "x-amz-date"];
    const canonicalHeaders = names.map(name =>
      name + ":" + (name === "host" ? url.host : headers.get(name)) + "\n",
    ).join("");
    const signedHeaders = names.join(";");
    const canonical = ["PUT", url.pathname, "", canonicalHeaders, signedHeaders,
      headers.get("x-amz-content-sha256")].join("\n");
    const scope = day + "/" + config.region + "/s3/aws4_request";
    const stringToSign = ["AWS4-HMAC-SHA256", date, scope,
      createHash("sha256").update(canonical).digest("hex")].join("\n");
    let signingKey: string | Buffer = "AWS4" + config.secretAccessKey;
    for (const component of [day, config.region, "s3", "aws4_request"]) {
      signingKey = createHmac("sha256", signingKey).update(component).digest();
    }
    const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
    assert.equal(headers.get("authorization"),
      "AWS4-HMAC-SHA256 Credential=" + config.accessKeyId + "/" + scope +
      ", SignedHeaders=" + signedHeaders + ", Signature=" + signature);
    return new Response(null, { status: 200 });
  });
  await new S3ObjectStorage(config).put("med-12345678-abcd.jpg", new Uint8Array([1, 2, 3]));
});


test("S3 requests abort stalled transport for every operation", async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", (milliseconds: number) => {
    assert.equal(milliseconds, 30_000);
    return controller.signal;
  });
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    });
  });
  const storage = new S3ObjectStorage(config);
  const name = "med-12345678-abcd.jpg";
  const operations = [storage.put(name, new Uint8Array([1])), storage.read(name), storage.remove(name)];
  const results = Promise.allSettled(operations);
  controller.abort(new DOMException("Synthetic deadline", "TimeoutError"));
  for (const result of await results) {
    assert.equal(result.status, "rejected");
    if (result.status === "rejected") assert.equal(result.reason.name, "TimeoutError");
  }
});

test("S3 preserves missing-object and failed-response semantics", async (t) => {
  let status = 404;
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status }));
  const storage = new S3ObjectStorage(config);
  const name = "med-12345678-abcd.jpg";
  assert.equal(await storage.read(name), null);
  await storage.remove(name);
  await assert.rejects(() => storage.put(name, new Uint8Array([1])), /s3_put_failed_404/);
  status = 503;
  await assert.rejects(() => storage.read(name), /s3_get_failed_503/);
  await assert.rejects(() => storage.remove(name), /s3_delete_failed_503/);
});

test("S3 GET deadline remains active while consuming the response body", async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) =>
    new Response(new ReadableStream({
      start(stream) {
        init.signal!.addEventListener("abort", () => stream.error(init.signal!.reason), { once: true });
      },
    })),
  );
  const pending = new S3ObjectStorage(config).read("med-12345678-abcd.jpg");
  controller.abort(new DOMException("Synthetic body deadline", "TimeoutError"));
  await assert.rejects(() => pending, { name: "TimeoutError" });
});

test("recorded-provider resolution preserves upload selection and fails closed on invalid or unavailable configuration", () => {
  const env = {
    NODE_ENV: "production", STORAGE_PROVIDER: "s3", ALLOW_LOCAL_STORAGE: "true",
    STORAGE_LOCAL_DIR: "/synthetic-local-media", STORAGE_S3_ENDPOINT: "https://objects.example.test",
    STORAGE_S3_BUCKET: "fixture", STORAGE_S3_REGION: "auto", STORAGE_S3_ACCESS_KEY_ID: "synthetic-only",
    STORAGE_S3_SECRET_ACCESS_KEY: "synthetic-only",
  };
  const name = "med-12345678-abcd.jpg";
  assert.ok(openStorageForKey(`local:${name}`, env) instanceof LocalDiskStorage);
  assert.ok(openStorageForKey(`s3:${name}`, env) instanceof S3ObjectStorage);
  assert.ok(openStorage(env) instanceof S3ObjectStorage);
  assert.equal(env.STORAGE_PROVIDER, "s3");
  const local = { ...env, STORAGE_PROVIDER: "local" };
  assert.ok(openStorageForKey(`s3:${name}`, local) instanceof S3ObjectStorage);
  assert.ok(openStorage(local) instanceof LocalDiskStorage);
  assert.equal(openStorageForKey(`local:${name}`, { ...env, ALLOW_LOCAL_STORAGE: "false" }), null);
  assert.equal(openStorageForKey(`s3:${name}`, { ...local, STORAGE_S3_BUCKET: "" }), null);
  assert.equal(openStorageForKey(`local:${name}`, { ...env, STORAGE_S3_BUCKET: "" }), null);
  assert.equal(openStorageForKey(`local:${name}`, { ...env, STORAGE_PROVIDER: "unknown" }), null);
  for (const key of [name, `foreign:${name}`, "local:../escape.jpg", `local:${name}:extra`]) {
    assert.equal(openStorageForKey(key, env), null);
  }
});
