// theme-engine.js — Движок тем Omni (v3).
//
// Тема — это полноценный пакет интерфейса: разметка (markup), стили (styles)
// и поведение (behavior, ES-модуль). Функциональность ядра не меняется —
// тема получает API ядра и сама рисует/управляет интерфейсом.
//
//   default-тема   → src/default/ (входит в приложение, загружается через fetch)
//   свои темы      → папка themes/ на диске (через IPC: list_themes,
//                    read_theme_files, import_theme, delete_theme)
//
// Формат пакета (экспорт/импорт) — единый JSON:
// {
//   "format": "omni-theme",
//   "version": 3,
//   "theme": { "id", "name", "description", "author",
//               "files": { "markup": "...", "styles": "...", "behavior": "..." } },
//   "files": { "<имя файла>": "содержимое", ... }
// }

const THEME_FORMAT = "omni-theme";
const THEME_VERSION = 3;
export const THEME_STORAGE_KEY = "omni.theme.v3";

export const invoke = typeof window !== "undefined" && window.__TAURI__?.core?.invoke;

// ── Пакеты тем ───────────────────────────────────────────────────────────────

export function themeExportDocument(meta, files) {
    return JSON.stringify({
        format: THEME_FORMAT,
        version: THEME_VERSION,
        theme: meta,
        files
    }, null, 2);
}

/// Метаданные темы: id, name, description, author, files{markup,styles,behavior}.
export function normalizeThemeMeta(candidate) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
        throw new Error("Тема должна быть JSON-объектом.");
    }
    const meta = candidate.theme && candidate.theme.id ? candidate.theme : candidate;
    const id = String(meta.id ?? "").trim();
    const name = String(meta.name ?? "").trim();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || id === "default") {
        throw new Error("Недопустимый id темы: строчные буквы, цифры, «-», «_» (до 64), не «default».");
    }
    if (!name || name.length > 40) {
        throw new Error("Название темы должно содержать от 1 до 40 символов.");
    }
    const roles = meta.files && typeof meta.files === "object" ? meta.files : {};
    for (const role of ["markup", "styles", "behavior"]) {
        if (typeof roles[role] !== "string" || !roles[role]) {
            throw new Error(`В теме отсутствует файл для роли «${role}».`);
        }
    }
    return {
        id,
        name,
        description: String(meta.description ?? "").slice(0, 200),
        author: String(meta.author ?? "").slice(0, 60),
        files: { markup: roles.markup, styles: roles.styles, behavior: roles.behavior }
    };
}

export function parseThemeDocument(text) {
    let documentData;
    try {
        documentData = JSON.parse(text);
    } catch {
        throw new Error("Файл не является JSON.");
    }
    if (!documentData || documentData.format !== THEME_FORMAT || documentData.version !== THEME_VERSION) {
        throw new Error(`Ожидается файл Omni Theme v${THEME_VERSION} (format: "${THEME_FORMAT}").`);
    }
    const meta = normalizeThemeMeta(documentData);
    const files = {};
    for (const [role, file] of Object.entries(meta.files)) {
        if (typeof documentData.files?.[file] !== "string") {
            throw new Error(`В файле отсутствует содержимое «${file}» (роль ${role}).`);
        }
        files[role] = documentData.files[file];
    }
    return { meta, files };
}

// ── Загрузка ─────────────────────────────────────────────────────────────────

async function fetchText(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(`Не удалось загрузить ${path}: HTTP ${response.status}`);
    }
    return response.text();
}

async function loadThemeFiles(meta) {
    const files = {};
    for (const role of ["markup", "styles", "behavior"]) {
        files[role] = await fetchText(meta.files[role]);
    }
    return files;
}

/// Стандартная тема из src/default/ (входит в приложение).
export async function loadDefaultTheme() {
    const manifest = JSON.parse(await fetchText("default/manifest.json"));
    const theme = manifest?.theme || {};
    const meta = {
        id: "default",
        name: theme.name || "Стандартная",
        description: theme.description || "",
        author: theme.author || "Omni",
        files: theme.files || { markup: "layout.html", styles: "theme.css", behavior: "theme.js" }
    };
    const files = {};
    for (const role of ["markup", "styles", "behavior"]) {
        files[role] = await fetchText(`default/${meta.files[role]}`);
    }
    return { meta, files };
}

export async function listUserThemes() {
    if (!invoke) return [];
    return await invoke("list_themes");
}

export async function loadUserTheme(id) {
    if (!invoke) throw new Error("Доступ к темам недоступен вне Omni.");
    const files = await invoke("read_theme_files", { themeId: id });
    const info = (await listUserThemes()).find(theme => theme.id === id);
    const meta = normalizeThemeMeta({
        id,
        name: info?.name || id,
        description: info?.description || "",
        author: info?.author || "",
        files: files
    });
    return { meta, files };
}

// ── Применение ───────────────────────────────────────────────────────────────

async function importBehaviorModule(code) {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    try {
        const module = await import(url);
        return module?.default;
    } finally {
        URL.revokeObjectURL(url);
    }
}

/// Применяет тему: подмешивает стили, монтирует разметку и запускает поведение.
/// Возвращает функцию очистки (unregister), которую движок сохраняет.
export async function applyTheme(bundle, { api, container, stylesheet }) {
    const previous = container.__omniThemeUnregister;
    if (typeof previous === "function") {
        try { previous(); } catch (error) { console.error("Ошибка снятия предыдущей темы:", error); }
    }
    container.__omniThemeUnregister = null;

    if (stylesheet) stylesheet.textContent = bundle.files.styles;

    const template = document.createElement("template");
    template.innerHTML = bundle.files.markup;
    container.replaceChildren(template.content);

    const register = await importBehaviorModule(bundle.files.behavior);
    if (typeof register !== "function") {
        throw new Error("Файл поведения темы должен экспортировать register(api) по умолчанию.");
    }
    container.__omniThemeUnregister = (await register(api)) ?? null;
    return bundle.meta;
}

// ── Импорт / экспорт / удаление / шаблон ────────────────────────────────────

export function downloadDocument(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function exportThemeBundle(bundle) {
    return themeExportDocument(bundle.meta, bundle.files);
}

export async function importThemeDocument(text) {
    parseThemeDocument(text); // валидация на клиенте (быстрая ошибка)
    if (!invoke) throw new Error("Импорт тем доступен только внутри Omni.");
    return await invoke("import_theme", { json: text });
}

export async function deleteUserTheme(id) {
    if (!invoke) throw new Error("Удаление тем доступно только внутри Omni.");
    await invoke("delete_theme", { themeId: id });
}

/// Шаблон новой темы: минимальный работающий интерфейс на API ядра.
export function themeTemplateDocument(id, name) {
    const meta = {
        id,
        name,
        description: "Моя тема Omni — шаблон",
        author: "",
        files: { markup: "layout.html", styles: "theme.css", "behavior": "theme.js" }
    };
    return themeExportDocument(meta, {
        "layout.html": [
            '<div class="app" id="custom-shell">',
            "    <header class=\"header\">",
            '        <h1 class="header__title">Omni</h1>',
            '        <div class="header__actions">',
            '            <button id="btn-refresh" class="btn btn--ghost" title="Обновить">↻</button>',
            '            <button id="btn-hub" class="btn btn--ghost">Hub</button>',
            "        </div>",
            "    </header>",
            "    <div class=\"workspace\">",
            '        <aside class="sidebar">',
            '            <div class="sidebar__header"><h2 class="sidebar__title">Плагины</h2></div>',
            '            <div id="plugin-list" class="plugin-list"></div>',
            "        </aside>",
            '        <main class="main-content">',
            '            <div class="console">',
            '                <div class="console__header"><h2 class="console__title">Лог</h2></div>',
            '                <div id="log-output" class="log-output"></div>',
            "            </div>",
            "        </main>",
            "    </div>",
            "</div>"
        ].join("\n"),
        "theme.css": [
            "/* Моя тема — используйте CSS-переменные ядра: --bg-primary, --accent, --border … */",
            ":root {",
            "    --bg-primary: #101014;",
            "    --accent: #ff7849;",
            "}",
            ".app { display: flex; flex-direction: column; height: 100vh; padding: 12px; gap: 10px; }",
            ".header { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 12px; }",
            ".header__title { font-size: 18px; font-weight: 700; background: linear-gradient(135deg, var(--accent), var(--accent-hover)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }",
            ".workspace { display: flex; gap: 12px; flex: 1; min-height: 0; }",
            ".sidebar { width: 300px; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }",
            ".main-content { flex: 1; display: flex; flex-direction: column; }",
            ".console { flex: 1; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; }",
            ".log-output { flex: 1; overflow-y: auto; font-family: var(--font-mono); font-size: 11.5px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 8px; padding: 8px; }"
        ].join("\n"),
        "theme.js": [
            "// register(api) получает API ядра Omni: plugins, log, hub, toast, on().",
            "export default function register(api) {",
            "    const list = document.getElementById(\"plugin-list\");",
            "    const log = document.getElementById(\"log-output\");",
            "",
            "    function renderPlugins() {",
            "        list.replaceChildren(...api.plugins.all().map(plugin => {",
            "            const row = document.createElement(\"div\");",
            "            row.className = \"plugin-card\";",
            "            const name = document.createElement(\"span\");",
            "            name.textContent = api.plugins.running().some(p => p.name === plugin.name) ? \"▶ \" : \"\";",
            "            name.textContent += plugin.display_name || plugin.name;",
            "            const button = document.createElement(\"button\");",
            "            button.className = \"btn btn--ghost btn--small\";",
            "            button.textContent = \"Старт\";",
            "            button.addEventListener(\"click\", () => api.plugins.start(plugin.name));",
            "            row.append(name, button);",
            "            return row;",
            "        }));",
            "    }",
            "",
            "    const onPlugins = () => renderPlugins();",
            "    const onLog = entry => {",
            "        const line = document.createElement(\"div\");",
            "        line.textContent = `[${entry.plugin}] ${entry.text}`;",
            "        log.appendChild(line);",
            "        log.scrollTop = log.scrollHeight;",
            "    };",
            "",
            "    document.getElementById(\"btn-refresh\").addEventListener(\"click\", () => api.plugins.refresh());",
            "    document.getElementById(\"btn-hub\").addEventListener(\"click\", () => api.hub.open());",
            "",
            "    api.on(\"plugins\", onPlugins);",
            "    api.on(\"log\", onLog);",
            "    renderPlugins();",
            "",
            "    return () => {",
            "        api.off(\"plugins\", onPlugins);",
            "        api.off(\"log\", onLog);",
            "    };",
            "}"
        ].join("\n")
    });
}
