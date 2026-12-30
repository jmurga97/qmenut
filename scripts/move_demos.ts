// One-off: gives the production demos their `<slug>.dev.qmenut.app` address (KV theme, branch, NFC card links).
// A demo is a branch at `<slug>.qmenut.app` whose restaurant owner is `showcase+…@qmenut.app`.
//
//   bun scripts/move_demos.ts            shows what would change, writes nothing
//   bun scripts/move_demos.ts --apply    writes to production; safe to run again if it stops halfway
//
// Delete this file once the demos have moved.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { $ } from "bun";

const TARGET = ["--env", "production", "--remote"];
const API_DIRECTORY = resolve(import.meta.dir, "../apps/api");

interface Demo {
  branchId: string;
  host: string;
  cards: number;
}

const newHost = (host: string): string => host.replace(/\.qmenut\.app$/, ".dev.qmenut.app");
const sqlList = (values: string[]): string => values.map((value) => `'${value.replaceAll("'", "''")}'`).join(", ");
const cardHost = "substr(url, 9, instr(substr(url, 9), '/') - 1)"; // Host of `https://<host>/…`.

async function query<T>(sql: string): Promise<T[]> {
  const output = await $`bun run --silent wrangler d1 execute DB ${TARGET} --yes --json --command ${sql}`
    .cwd(API_DIRECTORY)
    .quiet()
    .text();
  const batches = JSON.parse(output.slice(output.indexOf("["))) as { results: T[] }[];
  return batches.flatMap((batch) => batch.results);
}

async function readThemes(directory: string, hosts: string[]): Promise<Record<string, string | null>> {
  const file = join(directory, "keys.json");
  await Bun.write(file, JSON.stringify(hosts));
  const output = await $`bun run --silent wrangler kv bulk get ${file} --binding TENANT_THEME ${TARGET}`
    .cwd(API_DIRECTORY)
    .quiet()
    .text();
  return JSON.parse(output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1)) as Record<string, string | null>;
}

async function moveDemos(directory: string, apply: boolean): Promise<void> {
  const demos = await query<Demo>(`
    SELECT b.id AS branchId, b.custom_domain AS host,
      (SELECT count(*) FROM stands WHERE ${cardHost} = b.custom_domain) AS cards
    FROM branches b
    WHERE b.custom_domain LIKE '%.qmenut.app' AND b.custom_domain NOT LIKE '%.dev.qmenut.app'
      AND EXISTS (
        SELECT 1 FROM restaurant_users ru JOIN users u ON u.id = ru.user_id
        WHERE ru.restaurant_id = b.restaurant_id AND ru.role_code = 'owner' AND u.email LIKE 'showcase+%@qmenut.app'
      )
    ORDER BY b.custom_domain`);
  if (demos.length === 0) {
    console.log("Nothing to move: every demo already has its .dev address.");
    return;
  }

  const hosts = demos.map((demo) => demo.host);
  const themes = await readThemes(directory, hosts);
  const missing = hosts.filter((host) => typeof themes[host] !== "string");
  if (missing.length > 0) throw new Error(`No theme in KV for ${missing.join(", ")}. Nothing was written.`);

  for (const { host, cards } of demos) console.log(`${host} → ${newHost(host)}${cards ? `  (${cards} card)` : ""}`);
  const cards = demos.reduce((total, demo) => total + demo.cards, 0);
  console.log(`\n${demos.length} demos, ${cards} card links.`);
  if (!apply) {
    console.log("Dry run: nothing was written. Add --apply to write to production.");
    return;
  }

  // Themes first: a renamed branch without its theme would show the default design.
  const version = String(Date.now());
  const entries = hosts.flatMap((host) => [
    { key: newHost(host), value: themes[host] },
    { key: `menuVersion:${newHost(host)}`, value: version },
  ]);
  const file = join(directory, "themes.json");
  await Bun.write(file, JSON.stringify(entries));
  await $`bun run --silent wrangler kv bulk put ${file} --binding TENANT_THEME ${TARGET}`.cwd(API_DIRECTORY).quiet();

  // Cards before branches: a second run finds its work through the branches still to rename.
  await query(`
    UPDATE stands SET url = replace(url, '.qmenut.app/', '.dev.qmenut.app/') WHERE ${cardHost} IN (${sqlList(hosts)});
    UPDATE branches SET custom_domain = replace(custom_domain, '.qmenut.app', '.dev.qmenut.app')
      WHERE id IN (${sqlList(demos.map((demo) => demo.branchId))}) AND custom_domain IN (${sqlList(hosts)});`);

  const moved = sqlList(hosts.map((host) => newHost(host)));
  const [after] = await query<{ branches: number; cards: number }>(`
    SELECT (SELECT count(*) FROM branches WHERE custom_domain IN (${moved})) AS branches,
      (SELECT count(*) FROM stands WHERE ${cardHost} IN (${moved})) AS cards`);
  if (after?.branches !== demos.length || after.cards < cards) {
    throw new Error(`Expected ${demos.length} demos and ${cards} cards, found ${JSON.stringify(after)}. Run it again.`);
  }
  console.log(`✓ Moved ${after.branches} demos and ${after.cards} card links. Next: deploy, then move the domains.`);
}

const directory = mkdtempSync(join(tmpdir(), "qmenut-demos-"));
try {
  await moveDemos(directory, process.argv.includes("--apply"));
} catch (error) {
  const stderr = error instanceof $.ShellError ? error.stderr.toString() : "";
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}\n${stderr}`);
  process.exitCode = 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
