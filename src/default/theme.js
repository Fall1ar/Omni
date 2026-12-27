// theme.js — поведение стандартной темы Omni.
// register(api) получает API ядра и рисует интерфейс. Возвращает функцию снятия.

export default function register(api) {
    const dom = api.dom;
    const E = dom.escapeHtml;
    const A = dom.escapeAttr;

    const pluginListEl = document.getElementById("plugin-list");
    const logOutputEl = document.getElementById("log-output");
    const btnRefresh = document.getElementById("btn-refresh");
    const btnClearLog = document.getElementById("btn-clear-log");
    const btnTaskManager = document.getElementById("btn-task-manager");
    const btnPluginHub = document.getElementById("btn-plugin-hub");
    const btnThemeSettings = document.getElementById("btn-theme-settings");
    const tabsNavEl = document.querySelector(".tabs-nav");
    const uiPluginTabsEl = document.getElementById("ui-plugin-tabs");
    const sendPanelEl = document.getElementById("send-panel");
    const sendPanelTitleEl = document.getElementById("send-panel-title");
    const schemaFormEl = document.getElementById("schema-form");
    const schemaFieldsEl = document.getElementById("schema-fields");
    const btnSchemaSubmit = document.getElementById("btn-schema-submit");

    let taskManagerQuery = "";
    let taskManagerSort = "state";
    let taskManagerInterval = null;

    // ── Plugin list ──────────────────────────────────────────────────────────

    function renderPlugins() {
        if (api.plugins.all().length === 0) {
            pluginListEl.innerHTML = '<div class="plugin-list__empty">Press <kbd>↻</kbd> to scan</div>';
            return;
        }
        const html = api.plugins.all().map(p => {
            const isRunning = p.state === "ready" || p.state === "spawned" || p.state === "busy";
            const icon = dom.getPluginIcon(p);
            const displayName = p.display_name || dom.formatPluginName(p.name);
            return `
                <div class="plugin-card ${isRunning ? 'plugin-card--active' : ''}"
                     data-name="${A(p.name)}" title="${A(p.description)}">
                    <div class="plugin-card__icon">${icon}</div>
                    <div class="plugin-card__info">
                        <div class="plugin-card__name">${E(displayName)}</div>
                        <div class="plugin-card__type">${E(p.type)}</div>
                    </div>
                    <button class="btn ${isRunning ? 'btn--stop' : 'btn--start'} btn--icon"
                            data-action="${isRunning ? 'stop' : 'start'}" data-name="${A(p.name)}"
                            title="${isRunning ? 'Stop' : 'Start'}">
                        ${isRunning ? '⏹' : '▶'}
                    </button>
                </div>`;
        }).join("");
        pluginListEl.innerHTML = html;
    }


    pluginListEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const name = btn.getAttribute("data-name");
        const action = btn.getAttribute("data-action");
        if (!name) return;
        if (action === "start") api.plugins.start(name);
        else if (action === "stop") api.plugins.stop(name);
    });

    // ── Log console ──────────────────────────────────────────────────────────

    const onLog = (entry) => {
        const div = document.createElement("div");
        div.className = `log-entry log-entry--${entry.level}`;
        div.innerHTML = `<span class="log-entry__time">${E(entry.time)}</span><span class="log-entry__plugin">[${E(entry.plugin)}]</span>${E(entry.text)}`;
        logOutputEl.appendChild(div);
        logOutputEl.scrollTop = logOutputEl.scrollHeight;
    };
    api.on("log", onLog);

    btnClearLog.addEventListener("click", () => { logOutputEl.innerHTML = ""; });

    // ── Send panel ───────────────────────────────────────────────────────────

    function updateSendPanel() {
        const plugin = api.worker.current();
        if (!plugin) {
            sendPanelEl.hidden = true;
            return;
        }
        sendPanelEl.hidden = false;
        sendPanelTitleEl.textContent = plugin.display_name || plugin.name;
        const schema = plugin.ui_schema || {};
        const fields = schema.fields || [];
        schemaFieldsEl.innerHTML = fields.map(field => {
            const name = field.name || "field";
            const type = field.type || "text";
            const label = field.label || name;
            const placeholder = field.placeholder || "";
            const inputType = type === "number" ? "number" : "text";
            return `
                <label class="schema-field">
                    <span class="schema-field__label">${E(label)}</span>
                    <input class="input input--wide schema-field__input" type="${A(inputType)}"
                           data-field="${A(name)}" placeholder="${A(placeholder)}" />
                </label>`;
        }).join("");
        btnSchemaSubmit.textContent = schema.submit_button || "Submit";
    }
    api.on("worker", updateSendPanel);
    updateSendPanel();

    btnSchemaSubmit.addEventListener("click", async () => {
        const plugin = api.worker.current();
        if (!plugin) return;
        const schema = plugin.ui_schema || {};
        const method = schema.method || "";
        if (!method) { api.toast.error("ui_schema must include method"); return; }
        const params = {};
        for (const field of schema.fields || []) {
            const name = field.name;
            if (!name) continue;
            const input = schemaFieldsEl.querySelector(`[data-field="${CSS.escape(name)}"]`);
            if (!input) continue;
            let value = input.value.trim();
            if (!value && field.type === "text") { api.toast.warning(`Fill in: ${field.label || name}`); return; }
            if (field.type === "number" && value) value = Number(value);
            params[name] = value;
        }
        try {
            await api.worker.send(plugin, method, params);
        } catch (err) { api.toast.error(String(err)); }
    });

    // ── Tabs ─────────────────────────────────────────────────────────────────

    function syncTabs() {
        // remove dynamic UI plugin tabs
        Array.from(tabsNavEl.querySelectorAll(".tab-btn")).forEach(btn => {
            if (btn.getAttribute("data-tab") === "console") return;
            if (btn.parentElement?.classList.contains("workbench-tab")) btn.parentElement.remove();
            else btn.remove();
        });
        const runningNames = api.plugins.running().filter(p => p.type === "app").map(p => p.name);
        Object.keys({}).forEach(() => {});

        // remove stale
        [...uiPluginTabsEl.querySelectorAll("[data-tab-content]")].forEach(el => {
            const name = el.getAttribute("data-tab-content");
            if (!runningNames.includes(name) && name !== "console" && name !== "task-manager") {
                el.remove();
            }
        });

        api.plugins.running().filter(p => p.type === "app").forEach(plugin => {
            if (!document.querySelector(`[data-tab="${plugin.name}"]`)) {
                const tabBtn = document.createElement("button");
                tabBtn.className = "tab-btn";
                tabBtn.setAttribute("data-tab", plugin.name);
                const tabText = document.createElement("span");
                tabText.textContent = plugin.display_name || plugin.name;
                tabBtn.appendChild(tabText);
                const closeBtn = document.createElement("span");
                closeBtn.className = "tab-btn__close";
                closeBtn.innerHTML = "×";
                closeBtn.addEventListener("click", (e) => { e.stopPropagation(); api.plugins.stop(plugin.name); });
                tabBtn.appendChild(closeBtn);
                tabBtn.addEventListener("click", () => api.tabs.switch(plugin.name));
                tabsNavEl.appendChild(tabBtn);
            }
            if (!document.querySelector(`[data-tab-content="${plugin.name}"]`)) {
                const content = api.tabs.createContent(plugin);
                uiPluginTabsEl.appendChild(content);
            }
        });

        // show tabs nav only when there are running app plugins
        tabsNavEl.hidden = api.plugins.running().filter(p => p.type === "app").length === 0;
    }
    api.on("plugins", syncTabs);
    syncTabs();

    // switch tab visual
    const onTab = (id) => {
        document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("tab-btn--active"));
        document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("tab-content--active"));
        const tabBtn = document.querySelector(`[data-tab="${id}"]`);
        const tabContent = document.querySelector(`[data-tab-content="${id}"]`);
        if (tabBtn) tabBtn.classList.add("tab-btn--active");
        if (tabContent) tabContent.classList.add("tab-content--active");
    };
    api.on("tab", onTab);
    onTab(api.tabs.current());

    tabsNavEl.addEventListener("click", (e) => {
        const tabBtn = e.target.closest(".tab-btn");
        if (tabBtn) {
            const tabId = tabBtn.getAttribute("data-tab");
            if (tabId) api.tabs.switch(tabId);
        }
    });

    // ── Header buttons ───────────────────────────────────────────────────────

    btnTaskManager.addEventListener("click", () => api.tabs.switch("task-manager"));
    btnPluginHub.addEventListener("click", () => api.hub.open());
    btnRefresh.addEventListener("click", () => api.plugins.refresh());
    btnThemeSettings.addEventListener("click", () => api.settings.open());

    // ── Task manager ─────────────────────────────────────────────────────────

    function updateTaskManager() {
        const panel = document.querySelector(".task-manager");
        if (!panel) return;

        if (!panel.querySelector("[data-tm-window]")) {
            panel.innerHTML = `
                <section class="tm-window" data-tm-window>
                    <header class="tm-titlebar">
                        <div class="tm-titlebar__left">
                            <span class="tm-titlebar__mark"></span>
                            <div><h2>Task Manager</h2><p>Omni plugin processes</p></div>
                        </div>
                        <div class="tm-titlebar__actions">
                            <button class="tm-icon-btn" data-tm-refresh title="Refresh" type="button">R</button>
                            <button class="tm-icon-btn tm-icon-btn--danger" data-tm-close title="Close" type="button">X</button>
                        </div>
                    </header>
                    <div class="tm-summary">
                        <div class="tm-summary__item"><span>Processes</span><strong data-tm-total>0</strong></div>
                        <div class="tm-summary__item tm-summary__item--live"><span>Running</span><strong data-tm-running>0</strong></div>
                        <div class="tm-summary__item"><span>Ready</span><strong data-tm-ready>0</strong></div>
                        <div class="tm-summary__item"><span>Stopped</span><strong data-tm-stopped>0</strong></div>
                    </div>
                    <div class="tm-toolbar">
                        <input class="tm-search" data-tm-search type="search" placeholder="Search process, path, PID" autocomplete="off" />
                        <select class="tm-select" data-tm-sort>
                            <option value="state">Sort: status</option>
                            <option value="name">Sort: name</option>
                            <option value="type">Sort: type</option>
                            <option value="pid">Sort: PID</option>
                        </select>
                        <button class="btn btn--ghost btn--small" data-tm-start-all type="button">Start all</button>
                    </div>
                    <div class="tm-process-table">
                        <table class="tm-table">
                            <thead><tr><th>Process</th><th>Status</th><th>PID</th><th>Type</th><th>Uptime</th><th>Location</th><th>Actions</th></tr></thead>
                            <tbody data-tm-body></tbody>
                        </table>
                    </div>
                </section>`;
            panel.querySelector("[data-tm-close]").addEventListener("click", () => api.tabs.switch("console"));
            panel.querySelector("[data-tm-refresh]").addEventListener("click", () => api.plugins.refresh());
            panel.querySelector("[data-tm-search]").addEventListener("input", (e) => { taskManagerQuery = e.target.value; updateTaskManager(); });
            panel.querySelector("[data-tm-sort]").addEventListener("change", (e) => { taskManagerSort = e.target.value; updateTaskManager(); });
            panel.querySelector("[data-tm-start-all]").addEventListener("click", async () => {
                for (const plugin of api.plugins.all().filter(p => !isPluginRunning(p))) await api.plugins.start(p.name);
            });
            panel.querySelector("[data-tm-body]").addEventListener("click", (e) => {
                const button = e.target.closest("[data-tm-action]");
                if (!button) return;
                const { tmAction: action, tmName: name } = button.dataset;
                if (action === "start") api.plugins.start(name);
                if (action === "stop") api.plugins.stop(name);
                if (action === "restart") api.plugins.restart(name);
            });
        }

        const windowEl = panel.querySelector("[data-tm-window]");
        const searchEl = windowEl.querySelector("[data-tm-search]");
        const sortEl = windowEl.querySelector("[data-tm-sort]");
        if (searchEl.value !== taskManagerQuery) searchEl.value = taskManagerQuery;
        if (sortEl.value !== taskManagerSort) sortEl.value = taskManagerSort;

        const running = api.plugins.all().filter(isPluginRunning);
        const ready = api.plugins.all().filter(p => p.state === "ready").length;
        const stopped = api.plugins.all().length - running.length;
        windowEl.querySelector("[data-tm-total]").textContent = api.plugins.all().length;
        windowEl.querySelector("[data-tm-running]").textContent = running.length;
        windowEl.querySelector("[data-tm-ready]").textContent = ready;
        windowEl.querySelector("[data-tm-stopped]").textContent = stopped;

        const query = taskManagerQuery.trim().toLowerCase();
        const stateRank = { busy: 0, ready: 1, spawned: 2, discovered: 3, dead: 4 };
        const visible = api.plugins.all().filter(p => {
            if (!query) return true;
            return [p.name, p.display_name, p.type, p.state, p.path, p.pid].some(v => String(v ?? "").toLowerCase().includes(query));
        }).sort((a, b) => {
            if (taskManagerSort === "state") return (stateRank[a.state] ?? 99) - (stateRank[b.state] ?? 99) || a.name.localeCompare(b.name);
            if (taskManagerSort === "pid") return (b.pid || 0) - (a.pid || 0) || a.name.localeCompare(b.name);
            if (taskManagerSort === "type") return String(a.type || "").localeCompare(String(b.type || "")) || a.name.localeCompare(b.name);
            return (a.display_name || a.name).localeCompare(b.display_name || b.name);
        });

        const tbody = windowEl.querySelector("[data-tm-body]");
        if (visible.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="tm-table__empty">No matching processes</td></tr>';
            return;
        }
        tbody.innerHTML = visible.map(p => {
            const running = isPluginRunning(p);
            const displayName = p.display_name || dom.formatPluginName(p.name);
            const uptime = running ? formatUptime(api.plugins.uptime(p.name)) : "-";
            const action = running ? "stop" : "start";
            const actionLabel = running ? "End task" : "Start";
            return `
                <tr class="${running ? 'tm-row--running' : ''}">
                    <td><div class="tm-plugin"><span class="tm-plugin__icon">${dom.getPluginIcon(p)}</span><div><span class="tm-plugin__name">${E(displayName)}</span><span class="tm-plugin__id">${E(p.name)}</span></div></div></td>
                    <td><span class="tm-status tm-status--${A(p.state)}">${E(p.state)}</span></td>
                    <td><span class="tm-pid">${p.pid ? E(p.pid) : '-'}</span></td>
                    <td><span class="tm-type">${E(p.type)}</span></td>
                    <td><span class="tm-uptime">${uptime}</span></td>
                    <td><span class="tm-path" title="${A(p.path || '')}">${E(p.path || '-')}</span></td>
                    <td><div class="tm-actions">
                        <button class="btn ${running ? 'btn--stop' : 'btn--primary'} btn--small" data-tm-action="${action}" data-tm-name="${A(p.name)}">${actionLabel}</button>
                        <button class="btn btn--ghost btn--small" data-tm-action="restart" data-tm-name="${A(p.name)}">Restart</button>
                    </div></td>
                </tr>`;
        }).join("");
    }

    function formatUptime(ms) {
        if (!ms) return "-";
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
        return `${seconds}s`;
    }

    api.on("plugins", () => { renderPlugins(); updateSendPanel(); syncTabs(); if (api.tabs.current() === "task-manager") updateTaskManager(); });
    api.on("tab", (id) => {
        if (id === "task-manager") {
            updateTaskManager();
            if (taskManagerInterval) clearInterval(taskManagerInterval);
            taskManagerInterval = setInterval(() => { if (api.tabs.current() === "task-manager") updateTaskManager(); }, 2000);
        } else {
            if (taskManagerInterval) { clearInterval(taskManagerInterval); taskManagerInterval = null; }
        }
    });

    renderPlugins();

    // ── Cleanup ──────────────────────────────────────────────────────────────

    return () => {
        api.off("log", onLog);
        api.off("plugins", renderPlugins);
        api.off("plugins", syncTabs);
        api.off("tab", onTab);
        if (taskManagerInterval) clearInterval(taskManagerInterval);
    };
}

