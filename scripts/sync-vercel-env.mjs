import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  const entries = {};
  const content = readFileSync(filePath, "utf8");
  let key = null;
  let valueLines = [];

  const flush = () => {
    if (!key) {
      return;
    }
    entries[key] = valueLines.join("\n");
    key = null;
    valueLines = [];
  };

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.trimStart().startsWith("#")) {
      continue;
    }

    if (!line.includes("=") && key) {
      valueLines.push(line);
      continue;
    }

    flush();
    const separatorIndex = line.indexOf("=");
    key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    valueLines.push(value);
  }

  flush();
  return entries;
}

function runVercel(args) {
  const result = spawnSync("pnpm", ["dlx", "vercel", ...args], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (result.status !== 0) {
    const message = (result.stderr || result.stdout || "").trim();
    throw new Error(message || `vercel ${args.join(" ")} failed`);
  }
}

const merged = {
  ...parseEnvFile(resolve(root, ".env")),
  ...parseEnvFile(resolve(root, ".env.local")),
};

console.log(`Syncing ${Object.keys(merged).length} variables to Vercel (production)...`);

for (const [name, value] of Object.entries(merged)) {
  console.log(`  → ${name}`);
  runVercel([
    "env",
    "add",
    name,
    "production",
    "--value",
    value,
    "--force",
    "--yes",
    "--sensitive",
  ]);
}

console.log("Done.");
