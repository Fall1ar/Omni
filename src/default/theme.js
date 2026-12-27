export default function register(api) {
  const root = document.getElementById("omni-shell");
  const pluginList = document.getElementById("plugin-list");
  const logs = document.getElementById("log-output");
  const tabs = document.getElementById("tabs-nav");
  const pluginTabs = document.getElementById("ui-plugin-tabs");
  const pluginHost = document.getElementById("plugin-views-host");
  const taskManager = document.querySelector(".task-manager");
  const consoleView = document.getElementById("view-console");
  const tasksView = document.getElementById("view-tasks");
  const sendPanel = document.getElementById("send-panel");
  const schemaFields = document.getElementById("schema-fields");
  const workerBadge = document.getElementById("active-worker-badge");
  const cleanups = [];
  const mounted = new Map();
  let query = "";
  let uptimeTimer;
  let submitPending = false;
  const openSendPanel = document.createElement("button");
  openSendPanel.type = "button";
  openSendPanel.className = "worker-open-panel";
  openSendPanel.textContent = "Команда";
  openSendPanel.title = "Открыть панель команд воркера";
  openSendPanel.hidden = true;
  workerBadge?.after(openSendPanel);
  const esc = api.dom.escapeHtml;
  const attr = api.dom.escapeAttr;
  const isRunning = (plugin) => ["ready", "spawned", "busy"].includes(plugin.state);
  const listen = (element, event, handler) => {
    if (!element) return;
    element.addEventListener(event, handler);
    cleanups.push(() => element.removeEventListener(event, handler));
  };

  function renderTaskManager(plugins = api.plugins.all() || []) {
    if (!taskManager) return;
    if (!plugins.length) {
      taskManager.innerHTML = '<div class="tm-empty">Нет зарегистрированных плагинов</div>';
      return;
    }
    taskManager.innerHTML = `<table class="tm-table"><thead><tr><th>Плагин</th><th>Тип</th><th>Статус</th><th>Версия</th><th>Аптайм</th><th>Управление</th></tr></thead><tbody>${plugins.map((p) => {
      const running = isRunning(p);
      const state = attr(p.state || "stopped");
      const uptime = running && api.plugins.uptime ? api.plugins.uptime(p.name) : 0;
      const uptimeLabel = running && uptime ? api.dom.formatUptimeCompact(uptime) : "—";
      const actions = running
        ? `<button class="mini-btn restart" data-action="restart" data-plugin="${attr(p.name)}" title="Перезапустить">↻</button><button class="mini-btn stop" data-action="stop" data-plugin="${attr(p.name)}">Стоп</button>`
        : `<button class="mini-btn start" data-action="start" data-plugin="${attr(p.name)}">Запуск</button>`;
      return `<tr><td class="tm-name"><span class="tm-icon">${api.dom.getPluginIcon(p)}</span><strong>${esc(p.display_name || api.dom.formatPluginName(p.name))}</strong><span class="tm-id">${esc(p.name)}</span></td><td>${esc(p.type || "plugin")}</td><td><span class="plugin-state plugin-state--${state}">${esc(p.state || "stopped")}</span></td><td class="tm-mono">${esc(p.version || "—")}</td><td class="tm-mono" data-uptime-plugin="${attr(p.name)}">${esc(uptimeLabel)}</td><td><div class="tm-actions">${actions}</div></td></tr>`;
    }).join("")}</tbody></table>`;
  }

  function updateTaskUptimes() {
    if (!taskManager || !api.plugins.uptime) return;
    taskManager.querySelectorAll("[data-uptime-plugin]").forEach((cell) => {
      const plugin = api.plugins.byName(cell.dataset.uptimePlugin);
      const uptime = plugin && isRunning(plugin) ? api.plugins.uptime(plugin.name) : null;
      cell.textContent = uptime ? api.dom.formatUptimeCompact(uptime) : "—";
    });
  }

  function updateTab(tabId) {
    tabs?.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === tabId;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    if (consoleView) consoleView.hidden = tabId !== "console";
    if (tasksView) tasksView.hidden = tabId !== "tasks";
    if (pluginHost) pluginHost.hidden = tabId === "console" || tabId === "tasks";
    mounted.forEach((entry, name) => { entry.content.hidden = name !== tabId; });
  }

  function syncTabs(plugins) {
    if (!pluginTabs || !pluginHost) return;
    const active = new Set(plugins.filter((p) => p.type === "app" && isRunning(p)).map((p) => p.name));
    for (const [name, entry] of mounted) {
      if (!active.has(name)) {
        entry.button.remove(); entry.content.remove(); mounted.delete(name);
        if (api.tabs.current() === name) api.tabs.switch("console");
      }
    }
    for (const p of plugins) {
      if (p.type !== "app" || !isRunning(p) || mounted.has(p.name)) continue;
      const button = document.createElement("button");
      button.type = "button"; button.className = "tab-item plugin-tab-btn";
      button.dataset.tab = p.name;
      button.innerHTML = `<span class="tab-plugin-icon">${api.dom.getPluginIcon(p)}</span><span>${esc(p.display_name || api.dom.formatPluginName(p.name))}</span>`;
      const content = api.tabs.createContent(p);
      content.hidden = true;
      pluginTabs.append(button); pluginHost.append(content);
      mounted.set(p.name, { button, content });
    }
  }

  function renderPlugins() {
    const plugins = api.plugins.all() || [];
    const running = plugins.filter(isRunning).length;
    const stats = document.getElementById("sidebar-plugin-stats");
    const badge = document.getElementById("running-count-badge");
    if (stats) stats.textContent = `${running} / ${plugins.length}`;
    if (badge) badge.textContent = String(running);
    syncTabs(plugins);
    renderTaskManager(plugins);
    const filtered = plugins.filter((p) => `${p.name} ${p.display_name || ""} ${p.type || ""}`.toLowerCase().includes(query));
    pluginList.innerHTML = filtered.length ? filtered.map((p) => {
      const active = isRunning(p);
      const name = attr(p.name);
      const state = attr(p.state || "stopped");
      return `<article class="plugin-card ${active ? "is-running" : ""}" data-plugin-card="${name}"><div class="plugin-card__main"><span class="plugin-card__icon">${api.dom.getPluginIcon(p)}</span><div class="plugin-card__info"><div class="plugin-card__title" title="${attr(p.display_name || p.name)}">${esc(p.display_name || api.dom.formatPluginName(p.name))}</div><div class="plugin-card__meta"><span class="plugin-badge-type">${esc(p.type || "plugin")}</span><span class="plugin-state plugin-state--${state}">${esc(p.state || "stopped")}</span></div></div></div><div class="plugin-card__actions">${p.type === "app" && active ? `<button class="mini-btn open" data-action="open-tab" data-plugin="${name}" title="Открыть вкладку">Открыть</button>` : ""}${active ? `<button class="mini-btn restart" data-action="restart" data-plugin="${name}" title="Перезапустить">↻</button><button class="mini-btn stop" data-action="stop" data-plugin="${name}">Стоп</button>` : `<button class="mini-btn start" data-action="start" data-plugin="${name}">Старт</button>`}</div></article>`;
    }).join("") : plugins.length
      ? '<div class="plugin-empty" data-state="empty">По этому фильтру ничего не найдено. Измените запрос.</div>'
      : '<div class="plugin-empty" data-state="empty">Плагинов пока нет. Добавьте их через Plugin Hub.</div>';
  }

  function renderWorker(worker) {
    const badge = document.getElementById("active-worker-badge");
    if (badge) {
      badge.textContent = worker ? `Worker · ${worker.display_name || worker.name}` : "Нет воркера";
      badge.classList.toggle("has-worker", Boolean(worker));
    }
    if (!sendPanel || !schemaFields) return;
    if (!worker?.ui_schema) {
      sendPanel.hidden = true;
      openSendPanel.hidden = true;
      schemaFields.replaceChildren();
      return;
    }
    sendPanel.hidden = false;
    openSendPanel.hidden = true;
    const schema = worker.ui_schema;
    const title = document.getElementById("send-panel-title");
    if (title) title.textContent = schema.title || `Команда · ${worker.display_name || worker.name}`;
    const methods = Array.isArray(schema.methods) ? schema.methods : [];
    let html = methods.length ? `<label class="field-group"><span class="field-label">Метод</span><select class="input" name="__method">${methods.map((method) => `<option value="${attr(method)}">${esc(method)}</option>`).join("")}</select></label>` : "";
    for (const field of (Array.isArray(schema.fields) ? schema.fields : [])) {
      const name = attr(field.name);
      html += `<label class="field-group"><span class="field-label">${esc(field.label || field.name)}</span><input class="input" name="${name}" type="${attr(field.type || "text")}" placeholder="${attr(field.placeholder || "")}" /></label>`;
    }
    if (!html) html = '<label class="field-group field-group--json"><span class="field-label">JSON параметры</span><textarea class="input input--json" name="__json" rows="2" placeholder="{}"></textarea></label>';
    schemaFields.innerHTML = html;
  }

  function appendLog(entry) {
    if (!logs || !entry) return;
    const row = document.createElement("div");
    const level = ["error", "warning", "success", "info"].includes(entry.level) ? entry.level : "info";
    row.className = `log-line log-line--${level}`;
    row.innerHTML = `<span class="log-time">${esc(entry.time || "")}</span><span class="log-source">${esc(entry.plugin || "system")}</span><span class="log-msg">${esc(entry.text || "")}</span>`;
    logs.append(row);
    while (logs.children.length > 500) logs.firstElementChild.remove();
    logs.scrollTop = logs.scrollHeight;
  }

  listen(root, "click", (event) => {
    const button = event.target.closest("[data-action]");
    if (button) {
      const name = button.dataset.plugin;
      if (button.dataset.action === "start") api.plugins.start(name);
      else if (button.dataset.action === "stop") api.plugins.stop(name);
      else if (button.dataset.action === "restart") api.plugins.restart(name);
      else if (button.dataset.action === "open-tab") api.tabs.switch(name);
      return;
    }
    const tab = event.target.closest("#tabs-nav [data-tab]");
    if (tab) api.tabs.switch(tab.dataset.tab);
  });
  listen(document.getElementById("btn-refresh"), "click", () => api.plugins.refresh());
  listen(document.getElementById("btn-clear-log"), "click", () => logs?.replaceChildren());
  listen(document.getElementById("btn-scroll-bottom"), "click", () => { if (logs) logs.scrollTop = logs.scrollHeight; });
  listen(document.getElementById("btn-task-manager"), "click", () => api.tabs.switch("tasks"));
  listen(document.getElementById("btn-plugin-hub"), "click", () => {
    api.hub.open().then(() => {
      const backdrop = document.querySelector(".plugin-hub-backdrop");
      const dialog = backdrop?.querySelector(".plugin-hub");
      if (!backdrop || !dialog) return;
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "omni-plugin-hub-title");
      dialog.querySelector("h2")?.setAttribute("id", "omni-plugin-hub-title");
      const focusable = () => [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])")];
      const keydown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          dialog.querySelector("[data-hub-close]")?.click();
          return;
        }
        if (event.key !== "Tab") return;
        const items = focusable();
        if (!items.length) { event.preventDefault(); dialog.focus(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      };
      backdrop.addEventListener("keydown", keydown);
      dialog.querySelector("[data-hub-search]")?.focus();
    });
  });
  listen(document.getElementById("btn-theme-settings"), "click", () => {
    api.settings.open();
    document.querySelector("#theme-settings [data-theme-close]")?.focus();
  });
  listen(openSendPanel, "click", () => { sendPanel.hidden = false; openSendPanel.hidden = true; });
  listen(document.getElementById("btn-close-send-panel"), "click", () => {
    sendPanel.hidden = true;
    openSendPanel.hidden = !api.worker.current()?.ui_schema;
  });
  listen(document.getElementById("plugin-filter-input"), "input", (event) => { query = event.target.value.trim().toLowerCase(); renderPlugins(); });
  listen(document.getElementById("schema-form"), "submit", async (event) => {
    event.preventDefault();
    if (submitPending) return;
    const worker = api.worker.current();
    if (!worker) return;
    const submitButton = document.getElementById("btn-schema-submit");
    const data = new FormData(event.currentTarget);
    const method = String(data.get("__method") || "execute");
    const params = {};
    if (data.has("__json")) {
      try { Object.assign(params, JSON.parse(String(data.get("__json") || "{}").trim() || "{}")); }
      catch { api.toast.error("Некорректный JSON в параметрах"); return; }
    } else for (const [key, value] of data.entries()) if (key !== "__method") params[key] = value;
    submitPending = true;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
      submitButton.textContent = "Отправка…";
    }
    try { await api.worker.send(worker.name, method, params); api.toast.success(`Запрос отправлен в ${worker.name}`); }
    catch (error) { api.toast.error(String(error)); }
    finally {
      submitPending = false;
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
        submitButton.textContent = "Выполнить запрос";
      }
    }
  });

  cleanups.push(api.on("plugins", renderPlugins), api.on("log", appendLog), api.on("worker", renderWorker), api.on("tab", updateTab));
  renderPlugins(); renderWorker(api.worker.current()); updateTab(api.tabs.current() || "console");
  uptimeTimer = setInterval(() => { if (api.tabs.current() === "tasks") updateTaskUptimes(); }, 1000);
  return () => {
    clearInterval(uptimeTimer);
    openSendPanel.remove();
    cleanups.forEach((cleanup) => { if (typeof cleanup === "function") cleanup(); });
  };
}
