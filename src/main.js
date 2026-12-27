// main.js — ядро Omni Plugin Manager + движок тем (v3).
//
// Внешний вид приложения реализован темой: полноценным пакетом разметки,
// стилей и поведения. Ядро отвечает за данные/IPC и предоставляет теме API.

import { confirmPluginImport, showPluginPermissionConfirmation } from "./plugin-import.js";
import {
    THEME_STORAGE_KEY,
    loadDefaultTheme,
    listUserThemes,
    loadUserTheme,
    applyTheme,
    downloadDocument,
    themeExportDocument,
    themeTemplateDocument,
    parseThemeDocument,
    importThemeDocument,
    deleteUserTheme
} from "./theme-engine.js";

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

// ── DOM (core chrome) ────────────────────────────────────────────────────────

const layoutsRoot = document.getElementById("theme-layouts");
const stylesheetEl = document.getElementById("theme-stylesheet");
const themeSettingsEl = document.getElementById("theme-settings");

// ── State ────────────────────────────────────────────────────────────────────

let plugins = [];
let currentWorkerPlugin = null;
let currentTab = "console";
let uiPluginInstances = {};
let pluginStartTimes = {};
let customThemeSequence = 0;
const scriptRunnerRequests = new Map();
const scriptRunnerEarlyResults = new Map();

const listeners = new Map();
function on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => listeners.get(event)?.delete(handler);
}
function off(event, handler) {
    listeners.get(event)?.delete(handler);
}
function emit(event, payload) {
    for (const handler of listeners.get(event) || []) {
        try { handler(payload); } catch (error) { console.error(error); }
    }
}

// ── Log bus ──────────────────────────────────────────────────────────────────

function appendLog(plugin, level, text) {
    const time = new Date().toLocaleTimeString("en-US", { hour12: false });
    emit("log", { plugin, level, text, time });
}

// ── Plugin management ────────────────────────────────────────────────────────

async function refreshPlugins() {
    try {
        plugins = await invoke("list_plugins");
        updateWorker();
        emit("plugins", plugins);
        appendLog("system", "info", `Discovered ${plugins.length} plugin(s)`);
    } catch (err) {
        appendLog("system", "error", `Failed to discover plugins: ${err}`);
    }
}

function updateWorker() {
    const servicePlugins = plugins.filter(p =>
        p.type === "service" && p.ui_schema &&
        (p.state === "ready" || p.state === "spawned" || p.state === "busy")
    );
    const next = servicePlugins[0] || null;
    if (next?.name !== currentWorkerPlugin?.name) {
        currentWorkerPlugin = next;
        emit("worker", currentWorkerPlugin);
    }
}

async function startPlugin(name) {
    try {
        await invoke("start_plugin", { name });
        appendLog(name, "info", "Starting...");
        setTimeout(refreshPlugins, 800);
    } catch (err) {
        appendLog(name, "error", `Failed to start: ${err}`);
    }
}

async function stopPlugin(name) {
    try {
        await invoke("stop_plugin", { name });
        appendLog(name, "info", "Stopped");
        await refreshPlugins();
    } catch (err) {
        appendLog(name, "error", `Failed to stop: ${err}`);
    }
}

async function restartPlugin(name) {
    await stopPlugin(name);
    setTimeout(() => startPlugin(name), 500);
    Omni.toast.info(`Restarting ${name}...`);
}

const originalStartPlugin = startPlugin;
const originalStopPlugin = stopPlugin;

// ── Tabs ─────────────────────────────────────────────────────────────────────

function switchTab(tabId) {
    currentTab = tabId;
    emit("tab", tabId);
}

// ── UI plugin tabs ──────────────────────────────────────────────────────────

function createUIPluginTabContent(plugin) {
    if (plugin.name === "script_runner") {
        return createScriptRunnerTab(plugin);
    }
    const container = document.createElement("div");
    container.className = "tab-content";
    container.setAttribute("data-tab-content", plugin.name);
    container.innerHTML = `<section class="plugin-tab"><h2>${escapeHtml(plugin.display_name || plugin.name)}</h2></section>`;
    return container;
}

function createScriptRunnerTab(plugin) {
    const tabContent = document.createElement("div");
    tabContent.className = "tab-content";
    tabContent.setAttribute("data-tab-content", plugin.name);
    tabContent.innerHTML = `
        <section class="script-runner">
            <div class="script-runner__toolbar">
                <input class="input input--wide" data-runner-path placeholder="C:\\path\\to\\script.py" />
                <button class="btn btn--primary" data-runner-run>Run file</button>
                <button class="btn btn--stop" data-runner-stop>Stop</button>
            </div>
            <div class="script-runner__recent" data-runner-recent></div>
            <div class="script-runner__terminal" data-runner-terminal aria-live="polite"></div>
            <div class="script-runner__input-row">
                <input class="input input--wide" data-runner-input placeholder="Input for the running script" />
                <button class="btn btn--primary" data-runner-send>Send</button>
            </div>
        </section>`;
    uiPluginInstances[plugin.name] = { tabContent, plugin, write: null };

    const pathInput = tabContent.querySelector("[data-runner-path]");
    const input = tabContent.querySelector("[data-runner-input]");
    const terminal = tabContent.querySelector("[data-runner-terminal]");
    const write = (level, text) => {
        const line = document.createElement("div");
        line.className = `script-runner__line script-runner__line--${level}`;
        line.textContent = text;
        terminal.appendChild(line);
        terminal.scrollTop = terminal.scrollHeight;
    };
    uiPluginInstances[plugin.name].write = write;

    const refreshRecent = async () => {
        try {
            const recent = await scriptRunnerRequest(plugin, "list_recent");
            const recentEl = tabContent.querySelector("[data-runner-recent]");
            recentEl.replaceChildren(...recent.map((path) => {
                const button = document.createElement("button");
                button.className = "btn btn--ghost btn--small";
                button.textContent = path;
                button.title = path;
                button.addEventListener("click", () => { pathInput.value = path; });
                return button;
            }));
        } catch (err) { write("error", String(err)); }
    };
    const run = async () => {
        const path = pathInput.value.trim();
        if (!path) return write("warn", "Choose a .py file first.");
        try {
            const result = await scriptRunnerRequest(plugin, "run_script", { path });
            write("info", `Started: ${result.path}`);
            refreshRecent();
        } catch (err) { write("error", String(err)); }
    };
    const send = async () => {
        const text = input.value;
        if (!text) return;
        try {
            await scriptRunnerRequest(plugin, "send_input", { text });
            write("input", `> ${text}`);
            input.value = "";
        } catch (err) { write("error", String(err)); }
    };
    tabContent.querySelector("[data-runner-run]").addEventListener("click", run);
    tabContent.querySelector("[data-runner-stop]").addEventListener("click", async () => {
        try { await scriptRunnerRequest(plugin, "stop_script"); } catch (err) { write("error", String(err)); }
    });
    tabContent.querySelector("[data-runner-send]").addEventListener("click", send);
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") send(); });
    refreshRecent();
    return tabContent;
}

async function scriptRunnerRequest(plugin, method, params = {}) {
    const requestId = await invoke("send_to_plugin", { name: plugin.name, method, params });
    return new Promise((resolve, reject) => {
        const earlyResult = scriptRunnerEarlyResults.get(requestId);
        if (earlyResult) {
            scriptRunnerEarlyResults.delete(requestId);
            if (earlyResult.error) reject(new Error(earlyResult.error));
            else resolve(earlyResult.result);
            return;
        }
        const timeout = setTimeout(() => {
            scriptRunnerRequests.delete(requestId);
            reject(new Error(`Timed out waiting for ${method}`));
        }, 10000);
        scriptRunnerRequests.set(requestId, {
            resolve: (result) => { clearTimeout(timeout); resolve(result); },
            reject: (error) => { clearTimeout(timeout); reject(error); }
        });
    });
}

// ── Toasts ───────────────────────────────────────────────────────────────────

function showToast(message, type = "info", duration = 3000) {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;

    const icon = { success: "✓", error: "✗", warning: "⚠", info: "ⓘ" }[type] || "ⓘ";
    toast.innerHTML = `
        <span class="toast__icon">${icon}</span>
        <span class="toast__message">${escapeHtml(message)}</span>
    `;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("toast--visible"));
    setTimeout(() => {
        toast.classList.remove("toast--visible");
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ── Plugin Hub ───────────────────────────────────────────────────────────────

async function openPluginHub() {
    const opener = document.activeElement;
    let collections = [];
    try { collections = await invoke("list_collections"); } catch (err) { Omni.toast.error(String(err)); return; }
    const hub = document.createElement("div");
    hub.className = "plugin-hub-backdrop";
    hub.innerHTML = `
      <section class="plugin-hub">
        <header class="plugin-hub__header"><div><p class="plugin-hub__eyebrow">OMNI / EXTENSIONS</p><h2>Plugin Hub</h2><p>Manage your local plugin workspace</p></div><button class="btn btn--ghost" data-hub-close>Close</button></header>
        <div class="plugin-hub__actions"><input class="input input--wide" data-hub-search placeholder="Search plugins"/><button class="btn btn--ghost" data-hub-template>Create plugin</button><button class="btn btn--primary" data-hub-new-folder>New collection</button></div>
        <div class="plugin-hub__import"><input class="input input--wide" data-hub-path placeholder="Path to a plugin folder containing manifest.json"/><select class="input" data-hub-collection><option value="">Root collection</option>${collections.map(c => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join("")}</select><button class="btn btn--primary" data-hub-import>Import</button></div>
        <div class="plugin-hub__market"><div><strong>Marketplace</strong><span> Local catalog is ready. Remote sources can be added later without changing installed plugins.</span></div><span class="plugin-hub__badge">${plugins.length} installed</span></div>
        <div class="plugin-hub__grid" data-hub-grid></div>
      </section>`;
    document.body.appendChild(hub);
    const dialog = hub.querySelector(".plugin-hub");
    const closeHub = () => { hub.remove(); if (opener instanceof HTMLElement) opener.focus(); };
    const grid = hub.querySelector("[data-hub-grid]");
    const render = () => {
        const query = hub.querySelector("[data-hub-search]").value.toLowerCase();
        const selected = plugins.filter(p => `${p.name} ${p.display_name} ${p.description}`.toLowerCase().includes(query));
        grid.innerHTML = selected.map(p => `<article class="hub-card"><div class="hub-card__top"><span>${getPluginIcon(p)}</span><span class="hub-card__state hub-card__state--${escapeAttr(p.state)}">${escapeHtml(p.state)}</span></div><h3>${escapeHtml(p.display_name || p.name)}</h3><p>${escapeHtml(p.description || "No description provided.")}</p><footer><span>${escapeHtml(p.type)} · v${escapeHtml(p.version)}</span><button class="btn btn--ghost btn--small" data-hub-export="${escapeAttr(p.name)}">Export</button></footer></article>`).join("") || '<div class="plugin-list__empty">No matching plugins</div>';
    };
    render();
    hub.querySelector("[data-hub-close]").addEventListener("click", closeHub);
    hub.addEventListener("click", event => { if (event.target === hub) closeHub(); });
    hub.addEventListener("click", async event => {
        const exportButton = event.target.closest("[data-hub-export]");
        if (exportButton) {
            const destination = window.prompt("Existing folder for export:");
            if (!destination) return;
            try { await invoke("export_plugin", { name: exportButton.dataset.hubExport, destination }); Omni.toast.success("Plugin exported"); } catch (err) { Omni.toast.error(String(err)); }
        }
    });
    hub.querySelector("[data-hub-search]").addEventListener("input", render);
    hub.querySelector("[data-hub-template]").addEventListener("click", async () => {
        try { const path = await invoke("create_plugin_template"); Omni.toast.success(`Template saved: ${path}`); } catch (err) { Omni.toast.error(String(err)); }
    });
    hub.querySelector("[data-hub-new-folder]").addEventListener("click", async () => {
        const name = window.prompt("Collection name:"); if (!name) return;
        try { await invoke("create_collection", { name }); closeHub(); await refreshPlugins(); openPluginHub(); } catch (err) { Omni.toast.error(String(err)); }
    });
    hub.querySelector("[data-hub-import]").addEventListener("click", async () => {
        const source = hub.querySelector("[data-hub-path]").value.trim();
        const collection = hub.querySelector("[data-hub-collection]").value || null;
        if (!source) return Omni.toast.warning("Enter a plugin folder path");
        const importButton = hub.querySelector("[data-hub-import]");
        importButton.disabled = true;
        try {
            const imported = await confirmPluginImport({
                source,
                collection,
                previewManifest: source => invoke("preview_plugin_manifest", { source }),
                confirmManifest: showPluginPermissionConfirmation,
                importPlugin: (source, collection) => invoke("import_plugin", { source, collection })
            });
            if (!imported) return;
            closeHub();
            await refreshPlugins();
            Omni.toast.success("Plugin imported");
        } catch (err) {
            Omni.toast.error(String(err));
        } finally {
            if (hub.isConnected) importButton.disabled = false;
        }
    });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatPluginName(name) {
    return String(name).split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function getPluginIcon(plugin) {
    const typeIcons = { daemon: "⚙️", service: "🔧", app: "🎨", widget: "📊", tool: "🛠️", extension: "🧩", bridge: "🌉", hook: "🪝" };
    return typeIcons[plugin?.type] || "🔌";
}

function isPluginRunning(plugin) {
    return plugin && ["ready", "spawned", "busy"].includes(plugin.state);
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
}

function escapeAttr(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function formatUptimeCompact(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
}

// ── Theme Engine ─────────────────────────────────────────────────────────────

let activeThemeId = "default";
let activeThemeManifest = null;

function persistThemeSettings() {
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ activeThemeId })); }
    catch (error) { Omni.toast.error(`Не удалось сохранить тему: ${error.message || error}`); }
}

async function activateTheme(id) {
    let bundle;
    if (id === "default") {
        bundle = await loadDefaultTheme();
    } else {
        bundle = await loadUserTheme(id);
    }
    const meta = await applyTheme(bundle, {
        api: themeApi,
        container: layoutsRoot,
        stylesheet: stylesheetEl
    });
    activeThemeId = id;
    activeThemeManifest = meta;
    persistThemeSettings();
    renderThemeList();
    Omni.toast.success(`Тема «${meta.name}» применена`);
}

async function loadThemeSettings() {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        let id = "default";
        if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && typeof parsed.activeThemeId === "string") id = parsed.activeThemeId;
        }
        await activateTheme(id);
    } catch (error) {
        console.error(error);
        await activateTheme("default");
        Omni.toast.warning(`Не удалось загрузить сохранённую тему: ${error.message || error}`);
    }
}

// ── Theme settings panel (v3) ────────────────────────────────────────────────

function renderThemeList() {
    const list = themeSettingsEl.querySelector("[data-theme-list]");
    if (!list) return;
    const activeEl = themeSettingsEl.querySelector("[data-theme-active]");
    if (activeEl) activeEl.textContent = activeThemeManifest?.name || activeThemeId;

    const userThemesPromise = listUserThemes();
    userThemesPromise.then(userThemes => {
        const cards = [];

        // Стандартная тема
        const defaultCard = document.createElement("article");
        defaultCard.className = `theme-choice${activeThemeId === "default" ? " theme-choice--selected" : ""}`;
        defaultCard.innerHTML = `
            <button class="theme-choice__select" type="button" aria-pressed="${activeThemeId === "default"}" aria-label="Выбрать тему Стандартная">
                <span class="theme-choice__copy">
                    <strong>Стандартная</strong>
                    <span>Встроенный интерфейс Omni.</span>
                </span>
            </button>
            <span class="theme-choice__badge">Стандартная</span>`;
        defaultCard.querySelector(".theme-choice__select").addEventListener("click", async () => {
            if (activeThemeId !== "default") await activateTheme("default");
        });
        cards.push(defaultCard);

        for (const theme of userThemes) {
            const card = document.createElement("article");
            card.className = `theme-choice${activeThemeId === theme.id ? " theme-choice--selected" : ""}`;
            card.innerHTML = `
                <button class="theme-choice__select" type="button" aria-pressed="${activeThemeId === theme.id}" aria-label="Выбрать тему ${escapeAttr(theme.name)}">
                    <span class="theme-choice__copy">
                        <strong>${escapeHtml(theme.name)}</strong>
                        <span>${escapeHtml(theme.description || "Импортированная тема.")}</span>
                    </span>
                </button>
                <span class="theme-choice__badge">themes/</span>
                <button class="btn btn--ghost btn--small theme-choice__remove" type="button" aria-label="Удалить тему ${escapeAttr(theme.name)}">Удалить</button>`;
            card.querySelector(".theme-choice__select").addEventListener("click", async () => {
                if (activeThemeId !== theme.id) await activateTheme(theme.id);
            });
            card.querySelector(".theme-choice__remove").addEventListener("click", async () => {
                try {
                    await deleteUserTheme(theme.id);
                    if (activeThemeId === theme.id) await activateTheme("default");
                    else renderThemeList();
                    Omni.toast.info(`Тема «${theme.name}» удалена`);
                } catch (err) {
                    Omni.toast.error(String(err));
                }
            });
            cards.push(card);
        }

        list.replaceChildren(...cards);
    }).catch(err => Omni.toast.error(String(err)));
}

function openThemeSettings() {
    renderThemeList();
    themeSettingsEl.hidden = false;
}

function closeThemeSettings() {
    themeSettingsEl.hidden = true;
}

function initThemeSettings() {
    themeSettingsEl.querySelector("[data-theme-close]").addEventListener("click", closeThemeSettings);
    themeSettingsEl.addEventListener("click", event => { if (event.target === themeSettingsEl) closeThemeSettings(); });
    themeSettingsEl.addEventListener("keydown", event => {
        if (event.key === "Escape") { event.preventDefault(); closeThemeSettings(); }
    });

    themeSettingsEl.querySelector("[data-theme-export]").addEventListener("click", async () => {
        try {
            const bundle = activeThemeId === "default" ? await loadDefaultTheme() : await loadUserTheme(activeThemeId);
            const text = themeExportDocument(bundle.meta, bundle.files);
            const filename = (bundle.meta.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "omni-theme") + ".json";
            downloadDocument(text, filename);
            Omni.toast.success(`Тема «${bundle.meta.name}» экспортирована`);
        } catch (err) { Omni.toast.error(String(err)); }
    });

    const fileInput = themeSettingsEl.querySelector("[data-theme-file]");
    themeSettingsEl.querySelector("[data-theme-import]").addEventListener("click", () => { fileInput.value = ""; fileInput.click(); });
    fileInput.addEventListener("change", async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (file.size > 1024 * 1024) { Omni.toast.error("Файл темы слишком большой (максимум 1 МБ)."); return; }
        try {
            const text = await file.text();
            parseThemeDocument(text);
            await importThemeDocument(text);
            const manifest = parseThemeDocument(text).meta;
            await activateTheme(manifest.id);
            Omni.toast.success(`Тема «${manifest.name}» импортирована`);
        } catch (error) {
            Omni.toast.error(`Не удалось импортировать тему: ${error.message || error}`);
        }
    });

    themeSettingsEl.querySelector("[data-theme-create]").addEventListener("click", () => {
        const id = `my-theme-${Date.now()}`;
        const text = themeTemplateDocument(id, "Моя тема");
        downloadDocument(text, `${id}.json`);
        Omni.toast.info("Шаблон темы скачан. Отредактируйте его и импортируйте обратно.");
    });
}


// ── Theme API ────────────────────────────────────────────────────────────────

const themeApi = {
    version: 3,
    dom: {
        root: layoutsRoot,
        escapeHtml,
        escapeAttr,
        formatPluginName,
        getPluginIcon,
        formatUptimeCompact
    },
    plugins: {
        all: () => plugins,
        running: () => plugins.filter(isPluginRunning),
        byName: (name) => plugins.find(p => p.name === name),
        start: startPlugin,
        stop: stopPlugin,
        restart: restartPlugin,
        refresh: refreshPlugins,
        uptime: (name) => (name && pluginStartTimes[name]) ? Date.now() - pluginStartTimes[name] : null
    },
    worker: {
        current: () => currentWorkerPlugin,
        send: async (plugin, method, params = {}) => {
            if (!plugin) throw new Error("Нет активного плагина с ui_schema");
            const requestId = await invoke("send_to_plugin", { name: plugin.name, method, params });
            appendLog(plugin.name, "info", `→ ${method}() [${requestId.slice(0, 8)}...]`);
            return requestId;
        }
    },
    tabs: {
        current: () => currentTab,
        switch: switchTab,
        createContent: createUIPluginTabContent
    },
    hub: { open: openPluginHub },
    settings: { open: openThemeSettings, close: closeThemeSettings },
    toast: null,
    on,
    off
};

// ── Global Omni API ──────────────────────────────────────────────────────────

const Omni = {
    toast: {
        success: (m, d = 3000) => showToast(m, "success", d),
        error: (m, d = 4000) => showToast(m, "error", d),
        warning: (m, d = 3500) => showToast(m, "warning", d),
        info: (m, d = 3000) => showToast(m, "info", d)
    },
    plugins: {
        getAll: () => plugins,
        getRunning: () => plugins.filter(p => p.state === "ready" || p.state === "spawned"),
        getByName: (name) => plugins.find(p => p.name === name),
        start: (name) => startPlugin(name),
        stop: (name) => stopPlugin(name),
        restart: (name) => restartPlugin(name)
    }
};
window.Omni = Omni;
themeApi.toast = Omni.toast;

// ── Events from Tauri ────────────────────────────────────────────────────────

listen("plugin-event", (event) => {
    const ev = event.payload;
    switch (ev.event_type) {
        case "ready":
            appendLog(ev.plugin, "ready", "✓ Plugin is ready");
            refreshPlugins();
            break;
        case "response": {
            appendLog(ev.plugin, "response", `← [${ev.data.id?.slice(0, 8)}...] ${JSON.stringify(ev.data.result)}`);
            const pendingRequest = scriptRunnerRequests.get(ev.data.id);
            if (pendingRequest) {
                scriptRunnerRequests.delete(ev.data.id);
                pendingRequest.resolve(ev.data.result);
            } else if (ev.plugin === "script_runner") {
                scriptRunnerEarlyResults.set(ev.data.id, { result: ev.data.result });
            }
            break;
        }
        case "error": {
            const failedRequest = scriptRunnerRequests.get(ev.data.id);
            if (failedRequest) {
                scriptRunnerRequests.delete(ev.data.id);
                failedRequest.reject(new Error(ev.data.message));
            } else if (ev.plugin === "script_runner" && ev.data.id) {
                scriptRunnerEarlyResults.set(ev.data.id, { error: ev.data.message });
            }
            appendLog(ev.plugin, "error", `✗ [${ev.data.id?.slice(0, 8) || "?"}] ${ev.data.message} (code: ${ev.data.code})`);
            break;
        }
        case "log":
            appendLog(ev.plugin, ev.data.level || "info", ev.data.text);
            if (ev.plugin === "script_runner") {
                const inst = uiPluginInstances.script_runner;
                inst?.write?.(ev.data.level || "info", ev.data.text);
            }
            break;
        case "state_changed":
            appendLog(ev.plugin, "warn", `State → ${ev.data.state}`);
            refreshPlugins();
            break;
        default:
            appendLog(ev.plugin, "info", `Unknown event: ${JSON.stringify(ev)}`);
    }
});

// ── Override start/stop to track uptime ──────────────────────────────────────

startPlugin = async function(name) {
    await originalStartPlugin(name);
    pluginStartTimes[name] = Date.now();
    emit("plugins", plugins);
};
stopPlugin = async function(name) {
    await originalStopPlugin(name);
    delete pluginStartTimes[name];
    emit("plugins", plugins);
};

// ── Init ─────────────────────────────────────────────────────────────────────

initThemeSettings();
await loadThemeSettings();
appendLog("system", "info", "Omni Core initialized");
refreshPlugins();

setTimeout(() => { Omni.toast.success("Omni готов к работе!"); }, 500);
