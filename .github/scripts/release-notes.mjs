import { readFile, writeFile } from "node:fs/promises";

const packageJson = JSON.parse(await readFile("package.json", "utf8"));
const expectedTag = `v${packageJson.version}`;
const tag = process.env.GITHUB_REF_NAME;

if (tag && tag !== expectedTag) {
  throw new Error(`Release tag ${tag} does not match package version ${packageJson.version}`);
}

const changelog = await readFile("CHANGELOG.md", "utf8");
const lines = changelog.split(/\r?\n/);
const heading = `## [${packageJson.version}]`;
const start = lines.findIndex((line) => line.startsWith(heading));

if (start < 0) {
  throw new Error(`CHANGELOG.md has no section for ${packageJson.version}`);
}

let end = start + 1;
while (end < lines.length && !lines[end].startsWith("## ")) end += 1;

const notes = lines.slice(start, end).join("\n").trim();
if (!notes) throw new Error(`Release notes for ${packageJson.version} are empty`);
await writeFile("release-notes.md", `${notes}\n`);
