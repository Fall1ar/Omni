import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(projectRoot, "src");
const themes = ["classic", "workbench", "studio"];
const errors = [];

async function collectFiles(directory) {
    const files = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            files.push(...await collectFiles(absolute));
        } else if (entry.isFile() && /\.(?:html|css|js)$/i.test(entry.name)) {
            files.push(absolute);
        }
    }
    return files;
}

function isExternal(reference) {
    return !reference
        || reference.startsWith("#")
        || reference.startsWith("//")
        || /^(?:[a-z][a-z\d+.-]*:)/i.test(reference);
}

async function checkLocalReference(reference, sourceFile) {
    const normalized = reference.trim().replaceAll("\\", "/");
    if (isExternal(normalized)) return;

    const pathname = normalized.split(/[?#]/, 1)[0];
    let decoded;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        errors.push(`${path.relative(projectRoot, sourceFile)}: invalid URL escape in '${reference}'`);
        return;
    }
    const target = decoded.startsWith("/")
        ? path.resolve(sourceRoot, `.${decoded}`)
        : path.resolve(path.dirname(sourceFile), decoded);
    const relative = path.relative(sourceRoot, target);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        errors.push(`${path.relative(projectRoot, sourceFile)}: local path escapes src/: '${reference}'`);
        return;
    }

    try {
        if (!(await stat(target)).isFile()) {
            errors.push(`${path.relative(projectRoot, sourceFile)}: local path is not a file: '${reference}'`);
        }
    } catch {
        errors.push(`${path.relative(projectRoot, sourceFile)}: missing local file '${reference}'`);
    }
}

function localReferences(content, file) {
    const references = [];
    if (file.endsWith(".html")) {
        for (const match of content.matchAll(/\b(?:src|href)\s*=\s*(["'])(.*?)\1/gi)) {
            references.push(match[2]);
        }
    } else if (file.endsWith(".css")) {
        for (const match of content.matchAll(/url\(\s*(?:(["'])(.*?)\1|([^)]*))\s*\)/gi)) {
            references.push(match[2] ?? match[3] ?? "");
        }
        for (const match of content.matchAll(/@import\s+(?:url\(\s*)?(["'])(.*?)\1/gi)) {
            references.push(match[2]);
        }
    } else if (file.endsWith(".js")) {
        for (const match of content.matchAll(/\b(?:import|export)\s+[^;]*?\s+from\s+["']([^"']+)["']/g)) {
            references.push(match[1]);
        }
        for (const match of content.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) {
            references.push(match[1]);
        }
    }
    return references;
}

async function checkRequiredThemeFiles() {
    const required = [
        "index.html",
        "bootstrap.js",
        "main.js",
        "styles.css",
        "styles/themes/settings.css",
        "themes/shared/overlays.html"
    ];
    for (const theme of themes) {
        required.push(
            `themes/${theme}/layout.html`,
            `themes/${theme}/layout.css`,
            `themes/${theme}/layout.js`
        );
    }
    for (const relative of required) {
        try {
            assert((await stat(path.join(sourceRoot, relative))).isFile());
        } catch {
            errors.push(`missing required frontend asset: src/${relative}`);
        }
    }
}

await checkRequiredThemeFiles();
const files = await collectFiles(sourceRoot);
const ids = new Map();

for (const file of files) {
    const content = await readFile(file, "utf8");
    if (file.endsWith(".html")) {
        for (const match of content.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)) {
            const id = match[2];
            const previous = ids.get(id);
            if (previous) {
                errors.push(`duplicate HTML id '${id}' in ${path.relative(projectRoot, previous)} and ${path.relative(projectRoot, file)}`);
            } else {
                ids.set(id, file);
            }
        }
    }
    for (const reference of localReferences(content, file)) {
        await checkLocalReference(reference, file);
    }
}

if (errors.length) {
    console.error(errors.map(error => `- ${error}`).join("\n"));
    process.exitCode = 1;
} else {
    console.log(`Frontend asset check passed (${files.length} HTML/CSS/JS files, ${ids.size} unique ids, ${themes.length} themes).`);
}
