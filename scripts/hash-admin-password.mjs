import { readFileSync } from "node:fs";
import { hashAdminPassword } from "../src/server/auth/admin-password.mjs";

// --stdin avoids placing a new operator password in command arguments/history.
const password =
  process.argv[2] === "--stdin"
    ? readFileSync(0, "utf8").replace(/\r?\n$/, "")
    : (process.argv[2] ?? "");
if (password.length < 10 || password.length > 200) {
  console.error(
    "Usage: node scripts/hash-admin-password.mjs --stdin (or a 10–200 character argument)",
  );
  process.exit(1);
}
process.stdout.write(`${await hashAdminPassword(password)}\n`);
