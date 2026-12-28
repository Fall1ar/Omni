export default function register(api) {
  const COPY = {
    en: {
      workspace: "Workspace", refreshTitle: "Refresh plugin list", refresh: "Refresh", tasks: "Tasks", hubTitle: "Plugin catalog", pluginHub: "Plugin Hub", settings: "Settings", plugins: "PLUGINS", filterPlugins: "Filter plugins…", consoleTitle: "System log", scrollBottom: "Scroll to bottom", clearLog: "Clear", closePanel: "Close panel", sendRequest: "Send request", taskManagerTitle: "Task manager", taskManagerSubtitle: "Active workers and uptime", noPlugins: "No plugins yet. Add one through Plugin Hub.", noFilterResults: "No plugins match this filter. Change the search.", noRegisteredPlugins: "No registered plugins", tablePlugin: "Plugin", tableType: "Type", tableStatus: "Status", tableVersion: "Version", tableUptime: "Uptime", tableActions: "Actions", start: "Start", stop: "Stop", restart: "Restart", open: "Open", method: "Method", jsonParams: "JSON parameters", workerPrefix: "Worker · ", command: "Command", sendTitle: "Send command", settingsEyebrow: "OMNI / PREFERENCES", settingsIntro: "Language and appearance for the Omni interface.", language: "Interface language", languageHelp: "Choose the language used by Omni controls and messages.", appearance: "Appearance", appearanceHelp: "Choose a built-in or imported Omni theme.", manageThemes: "Manage themes", done: "Done", close: "Close", saved: "Settings saved", themeManagerTitle: "Themes and appearance", defaultTheme: "Default", defaultThemeDescription: "Built-in Omni interface.", selectTheme: "Select theme", removeTheme: "Remove", hubDescription: "Manage your local plugin workspace", searchPlugins: "Search plugins", createPlugin: "Create plugin", newCollection: "New collection", pluginFolderPath: "Path to a plugin folder containing manifest.json", rootCollection: "Root collection", import: "Import", marketplace: "Catalog", marketplaceDescription: "Local catalog is ready.", installed: "installed", noMatchingPlugins: "No matching plugins", export: "Export", createTemplate: "Create template", runFile: "Run file", scriptStop: "Stop", scriptPath: "Path to a Python file", scriptInput: "Input for the running script", scriptSend: "Send", scriptEmpty: "Choose a .py file and select Run file. Output will appear here.", collectionTitle: "New collection", collectionHelp: "Create a group to organize your plugins.", collectionName: "Collection name", collectionPlaceholder: "For example, Work tools", cancel: "Cancel", createCollection: "Create collection", collectionEmpty: "Enter a collection name.", collectionError: "Could not create collection: ", creating: "Creating…", createdCollection: "Collection created", buildRelease: "Release", buildBeta: "Beta"
    },
    ru: {
      workspace: "Рабочее пространство", refreshTitle: "Обновить список плагинов", refresh: "Обновить", tasks: "Задачи", hubTitle: "Каталог плагинов", pluginHub: "Plugin Hub", settings: "Настройки", plugins: "ПЛАГИНЫ", filterPlugins: "Фильтр плагинов…", consoleTitle: "Системный журнал", scrollBottom: "Прокрутить вниз", clearLog: "Очистить", closePanel: "Закрыть панель", sendRequest: "Выполнить запрос", taskManagerTitle: "Диспетчер задач", taskManagerSubtitle: "Активные воркеры и время работы", noPlugins: "Плагинов пока нет. Добавьте их через Plugin Hub.", noFilterResults: "По этому фильтру ничего не найдено.", noRegisteredPlugins: "Нет зарегистрированных плагинов", tablePlugin: "Плагин", tableType: "Тип", tableStatus: "Статус", tableVersion: "Версия", tableUptime: "Время работы", tableActions: "Управление", start: "Запустить", stop: "Остановить", restart: "Перезапустить", open: "Открыть", method: "Метод", jsonParams: "Параметры JSON", workerPrefix: "Воркер · ", command: "Команда", sendTitle: "Отправка команды", settingsEyebrow: "OMNI / НАСТРОЙКИ", settingsIntro: "Язык и оформление интерфейса Omni.", language: "Язык интерфейса", languageHelp: "Выберите язык подписей и сообщений Omni.", appearance: "Оформление", appearanceHelp: "Выберите встроенную или импортированную тему Omni.", manageThemes: "Управлять темами", done: "Готово", close: "Закрыть", saved: "Настройки сохранены", themeManagerTitle: "Темы и оформление", defaultTheme: "Стандартная", defaultThemeDescription: "Встроенный интерфейс Omni.", selectTheme: "Выбрать тему", removeTheme: "Удалить", hubDescription: "Управление локальными плагинами", searchPlugins: "Поиск плагинов", createPlugin: "Создать плагин", newCollection: "Новая коллекция", pluginFolderPath: "Путь к папке плагина с manifest.json", rootCollection: "Корневая коллекция", import: "Импортировать", marketplace: "Каталог", marketplaceDescription: "Локальный каталог готов к работе.", installed: "установлено", noMatchingPlugins: "Подходящие плагины не найдены", export: "Экспортировать", createTemplate: "Создать шаблон", runFile: "Запустить файл", scriptStop: "Остановить", scriptPath: "Путь к файлу Python", scriptInput: "Ввод для запущенного скрипта", scriptSend: "Отправить", scriptEmpty: "Выберите файл .py. Вывод появится здесь.", collectionTitle: "Новая коллекция", collectionHelp: "Создайте группу для плагинов.", collectionName: "Название коллекции", collectionPlaceholder: "Например, Рабочие инструменты", cancel: "Отмена", createCollection: "Создать коллекцию", collectionEmpty: "Введите название коллекции.", collectionError: "Не удалось создать коллекцию: ", creating: "Создание…", createdCollection: "Создана коллекция", buildRelease: "Релиз", buildBeta: "Бета"
    },
    es: {
      workspace: "Espacio de trabajo", refreshTitle: "Actualizar lista de plugins", refresh: "Actualizar", tasks: "Tareas", hubTitle: "Catálogo de plugins", pluginHub: "Plugin Hub", settings: "Ajustes", plugins: "PLUGINS", filterPlugins: "Filtrar plugins…", consoleTitle: "Registro del sistema", scrollBottom: "Ir al final", clearLog: "Borrar", closePanel: "Cerrar panel", sendRequest: "Enviar solicitud", taskManagerTitle: "Administrador de tareas", taskManagerSubtitle: "Procesos activos y tiempo de actividad", noPlugins: "Aún no hay plugins. Añade uno desde Plugin Hub.", noFilterResults: "No hay plugins que coincidan con este filtro.", noRegisteredPlugins: "No hay plugins registrados", tablePlugin: "Plugin", tableType: "Tipo", tableStatus: "Estado", tableVersion: "Versión", tableUptime: "Tiempo activo", tableActions: "Acciones", start: "Iniciar", stop: "Detener", restart: "Reiniciar", open: "Abrir", method: "Método", jsonParams: "Parámetros JSON", workerPrefix: "Worker · ", command: "Comando", sendTitle: "Enviar comando", settingsEyebrow: "OMNI / AJUSTES", settingsIntro: "Idioma y apariencia de Omni.", language: "Idioma de la interfaz", languageHelp: "Elige el idioma de los controles y mensajes.", appearance: "Apariencia", appearanceHelp: "Elige un tema integrado o importado de Omni.", manageThemes: "Administrar temas", done: "Listo", close: "Cerrar", saved: "Ajustes guardados", themeManagerTitle: "Temas y apariencia", defaultTheme: "Predeterminado", defaultThemeDescription: "Interfaz integrada de Omni.", selectTheme: "Seleccionar tema", removeTheme: "Eliminar", hubDescription: "Administra tus plugins locales", searchPlugins: "Buscar plugins", createPlugin: "Crear plugin", newCollection: "Nueva colección", pluginFolderPath: "Ruta a la carpeta del plugin con manifest.json", rootCollection: "Colección raíz", import: "Importar", marketplace: "Catálogo", marketplaceDescription: "El catálogo local está listo.", installed: "instalados", noMatchingPlugins: "No se encontraron plugins", export: "Exportar", runFile: "Ejecutar archivo", scriptStop: "Detener", scriptPath: "Ruta a un archivo Python", scriptInput: "Entrada para el script activo", scriptSend: "Enviar", scriptEmpty: "Elige un archivo .py. La salida aparecerá aquí.", collectionTitle: "Nueva colección", collectionHelp: "Crea un grupo para organizar plugins.", collectionName: "Nombre de la colección", collectionPlaceholder: "Por ejemplo, Herramientas", cancel: "Cancelar", createCollection: "Crear colección", collectionEmpty: "Escribe un nombre para la colección.", collectionError: "No se pudo crear la colección: ", creating: "Creando…", createdCollection: "Colección creada", buildRelease: "Versión estable", buildBeta: "Beta"
    },
    zh: {
      workspace: "工作区", refreshTitle: "刷新插件列表", refresh: "刷新", tasks: "任务", hubTitle: "插件目录", pluginHub: "Plugin Hub", settings: "设置", plugins: "插件", filterPlugins: "筛选插件…", consoleTitle: "系统日志", scrollBottom: "滚动到底部", clearLog: "清空", closePanel: "关闭面板", sendRequest: "发送请求", taskManagerTitle: "任务管理器", taskManagerSubtitle: "活动进程与运行时间", noPlugins: "暂无插件。请从 Plugin Hub 添加。", noFilterResults: "没有符合筛选条件的插件。", noRegisteredPlugins: "没有已注册的插件", tablePlugin: "插件", tableType: "类型", tableStatus: "状态", tableVersion: "版本", tableUptime: "运行时间", tableActions: "操作", start: "启动", stop: "停止", restart: "重启", open: "打开", method: "方法", jsonParams: "JSON 参数", workerPrefix: "工作进程 · ", command: "命令", sendTitle: "发送命令", settingsEyebrow: "OMNI / 设置", settingsIntro: "设置 Omni 界面语言和外观。", language: "界面语言", languageHelp: "选择控件和提示信息使用的语言。", appearance: "外观", appearanceHelp: "选择 Omni 内置主题或导入的主题。", manageThemes: "管理主题", done: "完成", close: "关闭", saved: "设置已保存", themeManagerTitle: "主题与外观", defaultTheme: "默认", defaultThemeDescription: "Omni 内置界面。", selectTheme: "选择主题", removeTheme: "删除", hubDescription: "管理本地插件", searchPlugins: "搜索插件", createPlugin: "创建插件", newCollection: "新建集合", pluginFolderPath: "包含 manifest.json 的插件文件夹路径", rootCollection: "根集合", import: "导入", marketplace: "目录", marketplaceDescription: "本地目录已就绪。", installed: "个已安装", noMatchingPlugins: "未找到匹配的插件", export: "导出", runFile: "运行文件", scriptStop: "停止", scriptPath: "Python 文件路径", scriptInput: "输入到运行中的脚本", scriptSend: "发送", scriptEmpty: "选择一个 .py 文件，输出将显示在此处。", collectionTitle: "新建集合", collectionHelp: "创建分组以整理插件。", collectionName: "集合名称", collectionPlaceholder: "例如：工作工具", cancel: "取消", createCollection: "创建集合", collectionEmpty: "请输入集合名称。", collectionError: "无法创建集合：", creating: "正在创建…", createdCollection: "集合已创建", buildRelease: "正式版", buildBeta: "测试版"
    },
    ja: {
      workspace: "ワークスペース", refreshTitle: "プラグイン一覧を更新", refresh: "更新", tasks: "タスク", hubTitle: "プラグインカタログ", pluginHub: "Plugin Hub", settings: "設定", plugins: "プラグイン", filterPlugins: "プラグインを絞り込む…", consoleTitle: "システムログ", scrollBottom: "一番下へ", clearLog: "クリア", closePanel: "パネルを閉じる", sendRequest: "リクエストを送信", taskManagerTitle: "タスクマネージャー", taskManagerSubtitle: "実行中のプロセスと稼働時間", noPlugins: "プラグインはありません。Plugin Hub から追加してください。", noFilterResults: "条件に一致するプラグインはありません。", noRegisteredPlugins: "登録済みプラグインはありません", tablePlugin: "プラグイン", tableType: "種類", tableStatus: "状態", tableVersion: "バージョン", tableUptime: "稼働時間", tableActions: "操作", start: "起動", stop: "停止", restart: "再起動", open: "開く", method: "メソッド", jsonParams: "JSON パラメーター", workerPrefix: "ワーカー · ", command: "コマンド", sendTitle: "コマンド送信", settingsEyebrow: "OMNI / 設定", settingsIntro: "Omni の言語と外観を設定します。", language: "表示言語", languageHelp: "コントロールとメッセージの言語を選択します。", appearance: "外観", appearanceHelp: "Omni の標準テーマまたはインポートしたテーマを選択します。", manageThemes: "テーマを管理", done: "完了", close: "閉じる", saved: "設定を保存しました", themeManagerTitle: "テーマと外観", defaultTheme: "標準", defaultThemeDescription: "Omni の標準インターフェース。", selectTheme: "テーマを選択", removeTheme: "削除", hubDescription: "ローカルプラグインを管理", searchPlugins: "プラグインを検索", createPlugin: "プラグインを作成", newCollection: "コレクションを作成", pluginFolderPath: "manifest.json を含むプラグインフォルダーのパス", rootCollection: "ルートコレクション", import: "インポート", marketplace: "カタログ", marketplaceDescription: "ローカルカタログを利用できます。", installed: "件インストール済み", noMatchingPlugins: "一致するプラグインはありません", export: "エクスポート", runFile: "ファイルを実行", scriptStop: "停止", scriptPath: "Python ファイルのパス", scriptInput: "実行中のスクリプトへの入力", scriptSend: "送信", scriptEmpty: ".py ファイルを選択すると、出力がここに表示されます。", collectionTitle: "新しいコレクション", collectionHelp: "プラグインを整理するグループを作成します。", collectionName: "コレクション名", collectionPlaceholder: "例：作業用ツール", cancel: "キャンセル", createCollection: "コレクションを作成", collectionEmpty: "コレクション名を入力してください。", collectionError: "コレクションを作成できませんでした：", creating: "作成中…", createdCollection: "コレクションを作成しました", buildRelease: "正式版", buildBeta: "ベータ版"
    },
    de: {
      workspace: "Arbeitsbereich", refreshTitle: "Pluginliste aktualisieren", refresh: "Aktualisieren", tasks: "Aufgaben", hubTitle: "Plugin-Katalog", pluginHub: "Plugin Hub", settings: "Einstellungen", plugins: "PLUGINS", filterPlugins: "Plugins filtern…", consoleTitle: "Systemprotokoll", scrollBottom: "Zum Ende scrollen", clearLog: "Leeren", closePanel: "Panel schließen", sendRequest: "Anfrage senden", taskManagerTitle: "Aufgabenverwaltung", taskManagerSubtitle: "Aktive Prozesse und Laufzeit", noPlugins: "Noch keine Plugins. Füge eines über den Plugin Hub hinzu.", noFilterResults: "Keine Plugins passen zu diesem Filter.", noRegisteredPlugins: "Keine Plugins registriert", tablePlugin: "Plugin", tableType: "Typ", tableStatus: "Status", tableVersion: "Version", tableUptime: "Laufzeit", tableActions: "Aktionen", start: "Starten", stop: "Stoppen", restart: "Neustarten", open: "Öffnen", method: "Methode", jsonParams: "JSON-Parameter", workerPrefix: "Worker · ", command: "Befehl", sendTitle: "Befehl senden", settingsEyebrow: "OMNI / EINSTELLUNGEN", settingsIntro: "Sprache und Darstellung der Omni-Oberfläche.", language: "Oberflächensprache", languageHelp: "Wähle die Sprache für Bedienelemente und Meldungen.", appearance: "Darstellung", appearanceHelp: "Wähle ein integriertes oder importiertes Omni-Theme.", manageThemes: "Themes verwalten", done: "Fertig", close: "Schließen", saved: "Einstellungen gespeichert", themeManagerTitle: "Themes und Darstellung", defaultTheme: "Standard", defaultThemeDescription: "Integrierte Omni-Oberfläche.", selectTheme: "Theme auswählen", removeTheme: "Entfernen", hubDescription: "Lokale Plugins verwalten", searchPlugins: "Plugins suchen", createPlugin: "Plugin erstellen", newCollection: "Neue Sammlung", pluginFolderPath: "Pfad zu einem Pluginordner mit manifest.json", rootCollection: "Hauptsammlung", import: "Importieren", marketplace: "Katalog", marketplaceDescription: "Der lokale Katalog ist bereit.", installed: "installiert", noMatchingPlugins: "Keine passenden Plugins gefunden", export: "Exportieren", runFile: "Datei starten", scriptStop: "Stoppen", scriptPath: "Pfad zu einer Python-Datei", scriptInput: "Eingabe für das laufende Skript", scriptSend: "Senden", scriptEmpty: "Wähle eine .py-Datei. Die Ausgabe erscheint hier.", collectionTitle: "Neue Sammlung", collectionHelp: "Erstelle eine Gruppe, um Plugins zu ordnen.", collectionName: "Name der Sammlung", collectionPlaceholder: "Zum Beispiel: Werkzeuge", cancel: "Abbrechen", createCollection: "Sammlung erstellen", collectionEmpty: "Gib einen Sammlungsnamen ein.", collectionError: "Sammlung konnte nicht erstellt werden: ", creating: "Wird erstellt…", createdCollection: "Sammlung erstellt", buildRelease: "Release", buildBeta: "Beta"
    }
  };
  const EXTRA_COPY = {
    en: { backToSettings: "Back to settings", logEmpty: "The log is empty. Plugin activity and system events will appear here.", sending: "Sending…", invalidJson: "The JSON parameters are invalid.", requestSent: "Request sent to", newSubfolder: "New subfolder" },
    ru: { backToSettings: "Назад к настройкам", logEmpty: "Журнал пока пуст. События запуска и работы плагинов появятся здесь.", sending: "Отправка…", invalidJson: "Некорректный JSON в параметрах.", requestSent: "Запрос отправлен в", newSubfolder: "Новая вложенная папка" },
    es: { backToSettings: "Volver a ajustes", logEmpty: "El registro está vacío. La actividad aparecerá aquí.", sending: "Enviando…", invalidJson: "Los parámetros JSON no son válidos.", requestSent: "Solicitud enviada a", createTemplate: "Crear plantilla", newSubfolder: "Nueva subcarpeta" },
    zh: { backToSettings: "返回设置", logEmpty: "日志为空。插件活动和系统事件会显示在这里。", sending: "正在发送…", invalidJson: "JSON 参数无效。", requestSent: "请求已发送至", createTemplate: "创建模板", newSubfolder: "新建子文件夹" },
    ja: { backToSettings: "設定に戻る", logEmpty: "ログは空です。プラグインの動作がここに表示されます。", sending: "送信中…", invalidJson: "JSON パラメーターが正しくありません。", requestSent: "リクエストを送信しました：", createTemplate: "テンプレートを作成", newSubfolder: "サブフォルダーを作成" },
    de: { backToSettings: "Zurück zu Einstellungen", logEmpty: "Das Protokoll ist leer. Plugin-Aktivitäten erscheinen hier.", sending: "Wird gesendet…", invalidJson: "Die JSON-Parameter sind ungültig.", requestSent: "Anfrage gesendet an", createTemplate: "Vorlage erstellen", newSubfolder: "Unterordner erstellen" }
  };
  Object.entries(EXTRA_COPY).forEach(([code, entries]) => Object.assign(COPY[code], entries));
  const localeKey = "omni.ui.locale";
  const supportedLocales = ["en", "ru", "es", "zh", "ja", "de"];
  const appVersion = "0.2.1-beta";
  const isBetaBuild = /-(?:alpha|beta|rc)/i.test(appVersion);
  let locale = "en";
  try {
    const storedLocale = localStorage.getItem(localeKey);
    if (supportedLocales.includes(storedLocale)) locale = storedLocale;
  } catch { /* The default locale remains available for this session. */ }
  const t = (key) => COPY[locale][key] || COPY.en[key] || key;
  const setText = (element, value) => { if (element && element.textContent !== value) element.textContent = value; };
  const stateText = (state) => {
    const labels = {
      en: { ready: "Ready", spawned: "Running", busy: "Busy", stopped: "Stopped", dead: "Stopped", error: "Error", failed: "Error" },
      ru: { ready: "Готов", spawned: "Запущен", busy: "Занят", stopped: "Остановлен", dead: "Завершён", error: "Ошибка", failed: "Ошибка" },
      es: { ready: "Listo", spawned: "En ejecución", busy: "Ocupado", stopped: "Detenido", dead: "Detenido", error: "Error", failed: "Error" },
      zh: { ready: "就绪", spawned: "运行中", busy: "忙碌", stopped: "已停止", dead: "已停止", error: "错误", failed: "错误" },
      ja: { ready: "準備完了", spawned: "実行中", busy: "処理中", stopped: "停止", dead: "停止", error: "エラー", failed: "エラー" },
      de: { ready: "Bereit", spawned: "Aktiv", busy: "Beschäftigt", stopped: "Gestoppt", dead: "Gestoppt", error: "Fehler", failed: "Fehler" }
    };
    return labels[locale][state] || state || "Stopped";
  };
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
  const expandedFolders = new Set();
  let collectionPaths = [];
  let query = "";
  let uptimeTimer;
  let submitPending = false;
  let settingsSaveTimer;
  let themeManagerObserver;
  let returnToAppSettings = false;
  const appSettings = document.getElementById("omni-settings-dialog");
  let settingsOpener = null;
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

  function translateScriptRunner(content) {
    if (!content?.querySelector(".script-runner")) return;
    const path = content.querySelector("[data-runner-path]");
    const input = content.querySelector("[data-runner-input]");
    const run = content.querySelector("[data-runner-run]");
    const stop = content.querySelector("[data-runner-stop]");
    const send = content.querySelector("[data-runner-send]");
    if (path) path.placeholder = t("scriptPath");
    if (input) input.placeholder = t("scriptInput");
    if (run) run.textContent = t("runFile");
    if (stop) stop.textContent = t("scriptStop");
    if (send) send.textContent = t("scriptSend");
    const terminal = content.querySelector("[data-runner-terminal]");
    if (terminal) terminal.dataset.emptyLabel = t("scriptEmpty");
  }

  function translatePluginHub(dialog = document.querySelector(".plugin-hub")) {
    if (!dialog) return;
    const heading = dialog.querySelector("h2");
    const description = dialog.querySelector(".plugin-hub__header p:last-child");
    const close = dialog.querySelector("[data-hub-close]");
    const search = dialog.querySelector("[data-hub-search]");
    const create = dialog.querySelector("[data-hub-template]");
    const newCollection = dialog.querySelector("[data-hub-new-folder]");
    const path = dialog.querySelector("[data-hub-path]");
    const collection = dialog.querySelector("[data-hub-collection]");
    const importButton = dialog.querySelector("[data-hub-import]");
    setText(heading, t("pluginHub"));
    setText(description, t("hubDescription"));
    setText(close, t("close"));
    if (search) search.placeholder = t("searchPlugins");
    setText(create, t("createPlugin"));
    setText(newCollection, t("newCollection"));
    if (path) path.placeholder = t("pluginFolderPath");
    if (collection?.options[0]) collection.options[0].textContent = t("rootCollection");
    setText(importButton, t("import"));
    const marketTitle = dialog.querySelector(".plugin-hub__market strong");
    const marketCopy = dialog.querySelector(".plugin-hub__market span:not(.plugin-hub__badge)");
    const badge = dialog.querySelector(".plugin-hub__badge");
    setText(marketTitle, t("marketplace"));
    setText(marketCopy, ` ${t("marketplaceDescription")}`);
    setText(badge, `${api.plugins.all().length} ${t("installed")}`);
    dialog.querySelectorAll("[data-hub-export]").forEach((button) => setText(button, t("export")));
    const empty = dialog.querySelector(".plugin-list__empty");
    setText(empty, t("noMatchingPlugins"));
    dialog.querySelectorAll(".hub-card__state").forEach((element) => {
      const plugin = api.plugins.byName(element.closest(".hub-card")?.querySelector("[data-hub-export]")?.dataset.hubExport);
      if (plugin) setText(element, stateText(plugin.state));
    });
  }

  function translateThemeManager() {
    const modal = document.getElementById("theme-settings");
    if (!modal) return;
    const title = modal.querySelector("#theme-settings-title");
    setText(title, t("themeManagerTitle"));
    const create = modal.querySelector("[data-theme-create]");
    const exportButton = modal.querySelector("[data-theme-export]");
    const importButton = modal.querySelector("[data-theme-import]");
    const backButton = modal.querySelector("[data-theme-close]");
    setText(create, t("createTemplate"));
    setText(exportButton, t("export"));
    setText(importButton, t("import"));
    setText(backButton, t("backToSettings"));
    backButton?.setAttribute("aria-label", t("backToSettings"));
    const defaultNames = ["Стандартная", "Default", "Predeterminado", "默认", "標準", "Standard"];
    modal.querySelectorAll(".theme-choice").forEach((card) => {
      const name = card.querySelector(".theme-choice__copy strong");
      const description = card.querySelector(".theme-choice__copy > span");
      const select = card.querySelector(".theme-choice__select");
      const isDefault = card.dataset.omniDefaultTheme === "true" || (name && defaultNames.includes(name.textContent.trim()));
      if (isDefault) card.dataset.omniDefaultTheme = "true";
      if (isDefault) setText(name, t("defaultTheme"));
      if (isDefault) setText(description, t("defaultThemeDescription"));
      if (select && name) select.setAttribute("aria-label", `${t("selectTheme")} ${name.textContent}`);
      const badge = card.querySelector(".theme-choice__badge");
      if (badge && defaultNames.includes(badge.textContent.trim())) setText(badge, t("defaultTheme"));
      const remove = card.querySelector(".theme-choice__remove");
      if (remove) { setText(remove, t("removeTheme")); remove.setAttribute("aria-label", `${t("removeTheme")} ${name?.textContent || ""}`); }
    });
  }

  function applyLocale() {
    document.documentElement.lang = locale;
    root?.querySelectorAll("[data-i18n]").forEach((element) => { element.textContent = t(element.dataset.i18n); });
    root?.querySelectorAll("[data-i18n-title]").forEach((element) => { element.title = t(element.dataset.i18nTitle); });
    root?.querySelectorAll("[data-i18n-placeholder]").forEach((element) => { element.placeholder = t(element.dataset.i18nPlaceholder); });
    root?.querySelectorAll("[data-i18n-aria]").forEach((element) => { element.setAttribute("aria-label", t(element.dataset.i18nAria)); });
    const language = document.getElementById("setting-language");
    if (language) language.value = locale;
    const logEmpty = document.getElementById("log-output");
    if (logEmpty) logEmpty.dataset.emptyLabel = t("logEmpty");
    const buildLabel = document.getElementById("build-version-label");
    const buildDot = document.getElementById("build-channel-dot");
    if (buildLabel) buildLabel.textContent = `Omni v${appVersion} · ${t(isBetaBuild ? "buildBeta" : "buildRelease")}`;
    buildDot?.classList.toggle("is-beta", isBetaBuild);
    if (pluginList) renderPlugins();
    else if (taskManager) renderTaskManager();
    const worker = api.worker.current();
    if (workerBadge) workerBadge.textContent = worker ? `${t("workerPrefix")}${worker.display_name || worker.name}` : "";
    if (openSendPanel) { openSendPanel.textContent = t("command"); openSendPanel.title = t("sendTitle"); }
    if (worker && !worker.ui_schema?.title) {
      const title = document.getElementById("send-panel-title");
      if (title) title.textContent = `${t("command")} · ${worker.display_name || worker.name}`;
    }
    mounted.forEach((entry) => translateScriptRunner(entry.content));
    translatePluginHub();
    translateThemeManager();
  }

  function renderTaskManager(plugins = api.plugins.all() || []) {
    if (!taskManager) return;
    if (!plugins.length) {
      taskManager.innerHTML = `<div class="tm-empty">${t("noRegisteredPlugins")}</div>`;
      return;
    }
    taskManager.innerHTML = `<table class="tm-table"><thead><tr><th>${t("tablePlugin")}</th><th>${t("tableType")}</th><th>${t("tableStatus")}</th><th>${t("tableVersion")}</th><th>${t("tableUptime")}</th><th>${t("tableActions")}</th></tr></thead><tbody>${plugins.map((p) => {
      const running = isRunning(p);
      const state = attr(p.state || "stopped");
      const uptime = running && api.plugins.uptime ? api.plugins.uptime(p.name) : 0;
      const uptimeLabel = running && uptime ? api.dom.formatUptimeCompact(uptime) : "—";
      const actions = running
        ? `<button class="mini-btn restart" data-action="restart" data-plugin="${attr(p.name)}" title="${t("restart")}">↻</button><button class="mini-btn stop" data-action="stop" data-plugin="${attr(p.name)}">${t("stop")}</button>`
        : `<button class="mini-btn start" data-action="start" data-plugin="${attr(p.name)}">${t("start")}</button>`;
      return `<tr><td><div class="tm-name"><span class="tm-icon">${api.dom.getPluginIcon(p)}</span><strong>${esc(p.display_name || api.dom.formatPluginName(p.name))}</strong><span class="tm-id">${esc(p.name)}</span></div></td><td>${esc(p.type || "plugin")}</td><td><span class="plugin-state plugin-state--${state}">${esc(stateText(p.state))}</span></td><td class="tm-mono">${esc(p.version || "—")}</td><td class="tm-mono" data-uptime-plugin="${attr(p.name)}">${esc(uptimeLabel)}</td><td><div class="tm-actions">${actions}</div></td></tr>`;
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

  function openCollectionDialog(hub, closeHub, parentPath = "") {
    if (document.querySelector(".collection-dialog-backdrop")) return;
    const backdrop = document.createElement("div");
    backdrop.className = "collection-dialog-backdrop";
    backdrop.innerHTML = `<section class="collection-dialog" role="dialog" aria-modal="true" aria-labelledby="collection-dialog-title"><header class="collection-dialog__header"><div><span class="collection-dialog__eyebrow">PLUGIN HUB</span><h2 id="collection-dialog-title">${t("collectionTitle")}</h2><p>${t("collectionHelp")}</p></div><button type="button" class="btn-ghost-sm" data-collection-close aria-label="${t("close")}">✕</button></header><form class="collection-dialog__form"><label class="field-group"><span class="field-label">${t("collectionName")}</span><input class="input" name="collection-name" maxlength="64" autocomplete="off" placeholder="${t("collectionPlaceholder")}" required /></label><p class="collection-dialog__error" role="alert" aria-live="polite"></p><footer class="collection-dialog__actions"><button type="button" class="btn" data-collection-cancel>${t("cancel")}</button><button type="submit" class="btn btn--primary">${t("createCollection")}</button></footer></form></section>`;
    document.body.append(backdrop);
    const form = backdrop.querySelector(".collection-dialog__form");
    const input = form.querySelector("[name='collection-name']");
    const error = backdrop.querySelector(".collection-dialog__error");
    const close = () => { backdrop.remove(); hub?.querySelector("[data-hub-new-folder]")?.focus(); };
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
    });
    backdrop.querySelector("[data-collection-close]").addEventListener("click", close);
    backdrop.querySelector("[data-collection-cancel]").addEventListener("click", close);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) { error.textContent = t("collectionEmpty"); input.focus(); return; }
      const submit = form.querySelector("[type='submit']");
      submit.disabled = true;
      submit.setAttribute("aria-busy", "true");
      submit.textContent = t("creating");
      error.textContent = "";
      try {
        const collectionPath = parentPath ? `${parentPath}/${name}` : name;
        await api.collections.create(collectionPath);
        backdrop.remove();
        if (hub) {
          closeHub?.();
          await api.plugins.refresh();
          await api.hub.open();
        } else {
          await api.plugins.refresh();
        }
        await refreshCollections();
        api.toast.success(`${t("createdCollection")}: ${collectionPath}`);
      } catch (reason) {
        error.textContent = `${t("collectionError")}${String(reason)}`;
        submit.disabled = false;
        submit.removeAttribute("aria-busy");
        submit.textContent = t("createCollection");
      }
    });
    input.focus();
  }

  function updateTab(tabId) {
    const taskButton = document.getElementById("btn-task-manager");
    if (taskButton) {
      const active = tabId === "tasks";
      taskButton.classList.toggle("active", active);
      taskButton.setAttribute("aria-pressed", String(active));
    }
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
      translateScriptRunner(content);
      content.hidden = true;
      pluginTabs.append(button); pluginHost.append(content);
      mounted.set(p.name, { button, content });
    }
  }

  function folderSegments(plugin) {
    const pathSegments = String(plugin.path || "").split(/[\\/]+/).filter(Boolean);
    const pluginsIndex = pathSegments.map((part) => part.toLowerCase()).lastIndexOf("plugins");
    return pluginsIndex >= 0 ? pathSegments.slice(pluginsIndex + 1, -1) : [];
  }

  function makePluginTree(plugins) {
    const rootNode = { folders: new Map(), plugins: [] };
    const ensureFolder = (parent, segment, fullPath) => {
      if (!parent.folders.has(segment)) parent.folders.set(segment, { name: segment, path: fullPath, folders: new Map(), plugins: [] });
      return parent.folders.get(segment);
    };
    for (const path of collectionPaths) {
      const segments = String(path).split(/[\\/]+/).filter(Boolean);
      if (!segments.length) continue;
      let node = rootNode;
      let fullPath = "";
      for (const segment of segments) {
        fullPath = fullPath ? `${fullPath}/${segment}` : segment;
        node = ensureFolder(node, segment, fullPath);
      }
    }
    for (const plugin of plugins) {
      const segments = folderSegments(plugin);
      let node = rootNode;
      let fullPath = "";
      for (const segment of segments) {
        fullPath = fullPath ? `${fullPath}/${segment}` : segment;
        node = ensureFolder(node, segment, fullPath);
      }
      node.plugins.push(plugin);
    }
    return rootNode;
  }

  function renderPluginCard(p) {
    const active = isRunning(p);
    const name = attr(p.name);
    const state = attr(p.state || "stopped");
    return `<article class="plugin-card ${active ? "is-running" : ""}" data-plugin-card="${name}"><div class="plugin-card__main"><span class="plugin-card__icon">${api.dom.getPluginIcon(p)}</span><div class="plugin-card__info"><div class="plugin-card__title" title="${attr(p.display_name || p.name)}">${esc(p.display_name || api.dom.formatPluginName(p.name))}</div><div class="plugin-card__meta"><span class="plugin-badge-type">${esc(p.type || "plugin")}</span><span class="plugin-state plugin-state--${state}">${esc(stateText(p.state))}</span></div></div></div><div class="plugin-card__actions">${p.type === "app" && active ? `<button class="mini-btn open" data-action="open-tab" data-plugin="${name}" title="${t("open")}">${t("open")}</button>` : ""}${active ? `<button class="mini-btn restart" data-action="restart" data-plugin="${name}" title="${t("restart")}">↻</button><button class="mini-btn stop" data-action="stop" data-plugin="${name}">${t("stop")}</button>` : `<button class="mini-btn start" data-action="start" data-plugin="${name}">${t("start")}</button>`}</div></article>`;
  }

  function renderFolder(node, queryActive = false) {
    const pluginMarkup = node.plugins.sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name)).map(renderPluginCard).join("");
    const childFolders = [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name));
    const childMarkup = childFolders.map((folder) => renderFolder(folder, queryActive)).join("");
    const pluginCount = node.plugins.length + childFolders.reduce((sum, folder) => sum + folder.pluginCount, 0);
    node.pluginCount = pluginCount;
    const expanded = queryActive || expandedFolders.has(node.path);
    const contentId = `plugin-folder-content-${encodeURIComponent(node.path)}`;
    return `<section class="plugin-folder${expanded ? " is-open" : ""}" data-plugin-folder="${attr(node.path)}"><div class="plugin-folder__row"><button type="button" class="plugin-folder__toggle" data-folder-toggle aria-expanded="${expanded}" aria-controls="${attr(contentId)}"><svg class="plugin-folder__chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 3.5 5 4.5-5 4.5"></path></svg><svg class="plugin-folder__icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 5.5h5l1.7 2h8.3v7.8H2.5z"></path></svg><span class="plugin-folder__name" title="${attr(node.path)}">${esc(node.name)}</span><span class="plugin-folder__count">${pluginCount}</span></button><button type="button" class="plugin-folder__add" data-folder-create="${attr(node.path)}" title="${attr(t("newSubfolder"))}" aria-label="${attr(t("newSubfolder"))}">+</button></div><div class="plugin-folder__content" id="${attr(contentId)}" aria-hidden="${!expanded}"${expanded ? "" : " inert"}><div class="plugin-folder__children">${childMarkup}${pluginMarkup}</div></div></section>`;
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
    const tree = makePluginTree(plugins);
    const filteredRootPlugins = tree.plugins.filter((p) => `${p.name} ${p.display_name || ""} ${p.type || ""}`.toLowerCase().includes(query));
    const renderFilteredFolder = (node, parentMatches = false) => {
      const folderMatches = parentMatches || node.path.toLowerCase().includes(query);
      node.plugins = node.plugins.filter((p) => folderMatches || `${p.name} ${p.display_name || ""} ${p.type || ""}`.toLowerCase().includes(query));
      for (const [name, folder] of [...node.folders]) {
        renderFilteredFolder(folder, folderMatches);
        if (!folder.plugins.length && !folder.folders.size && query) node.folders.delete(name);
      }
    };
    if (query) for (const folder of tree.folders.values()) renderFilteredFolder(folder);
    const rootFolders = [...tree.folders.values()].sort((a, b) => a.name.localeCompare(b.name));
    const folderMarkup = rootFolders.map((folder) => renderFolder(folder, Boolean(query))).join("");
    const hasContent = filteredRootPlugins.length || folderMarkup;
    pluginList.innerHTML = hasContent ? `${filteredRootPlugins.sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name)).map(renderPluginCard).join("")}${folderMarkup}` : plugins.length || collectionPaths.length
      ? `<div class="plugin-empty" data-state="empty">${t("noFilterResults")}</div>`
      : `<div class="plugin-empty" data-state="empty">${t("noPlugins")}</div>`;
  }

  async function refreshCollections() {
    try { collectionPaths = await api.collections.list(); }
    catch { collectionPaths = []; }
    renderPlugins();
  }

  function renderWorker(worker) {
    const badge = document.getElementById("active-worker-badge");
    if (badge) {
      badge.textContent = worker ? `${t("workerPrefix")}${worker.display_name || worker.name}` : "";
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
    if (title) title.textContent = schema.title || `${t("command")} · ${worker.display_name || worker.name}`;
    const methods = Array.isArray(schema.methods) ? schema.methods : [];
    let html = methods.length ? `<label class="field-group"><span class="field-label">${t("method")}</span><select class="input" name="__method">${methods.map((method) => `<option value="${attr(method)}">${esc(method)}</option>`).join("")}</select></label>` : "";
    for (const field of (Array.isArray(schema.fields) ? schema.fields : [])) {
      const name = attr(field.name);
      html += `<label class="field-group"><span class="field-label">${esc(field.label || field.name)}</span><input class="input" name="${name}" type="${attr(field.type || "text")}" placeholder="${attr(field.placeholder || "")}" /></label>`;
    }
    if (!html) html = `<label class="field-group field-group--json"><span class="field-label">${t("jsonParams")}</span><textarea class="input input--json" name="__json" rows="2" placeholder="{}"></textarea></label>`;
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
    updateScrollButton();
  }

  listen(root, "click", (event) => {
    const folderToggle = event.target.closest("[data-folder-toggle]");
    if (folderToggle) {
      const folder = folderToggle.closest("[data-plugin-folder]");
      if (!folder) return;
      const path = folder.dataset.pluginFolder;
      const expanded = folderToggle.getAttribute("aria-expanded") !== "true";
      folderToggle.setAttribute("aria-expanded", String(expanded));
      folder.classList.toggle("is-open", expanded);
      const content = folder.querySelector(".plugin-folder__content");
      content?.setAttribute("aria-hidden", String(!expanded));
      if (expanded) { content?.removeAttribute("inert"); expandedFolders.add(path); }
      else { content?.setAttribute("inert", ""); expandedFolders.delete(path); }
      return;
    }
    const createFolder = event.target.closest("[data-folder-create]");
    if (createFolder) {
      openCollectionDialog(null, null, createFolder.dataset.folderCreate);
      return;
    }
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
  listen(document.getElementById("btn-refresh"), "click", () => { api.plugins.refresh(); refreshCollections(); });
  const scrollBottomButton = document.getElementById("btn-scroll-bottom");
  const updateScrollButton = () => {
    if (!logs || !scrollBottomButton) return;
    const awayFromBottom = logs.scrollHeight - logs.clientHeight - logs.scrollTop > 24;
    scrollBottomButton.classList.toggle("is-visible", awayFromBottom);
    scrollBottomButton.tabIndex = awayFromBottom ? 0 : -1;
    scrollBottomButton.setAttribute("aria-hidden", String(!awayFromBottom));
  };
  listen(document.getElementById("btn-clear-log"), "click", () => { logs?.replaceChildren(); updateScrollButton(); });
  listen(logs, "scroll", updateScrollButton);
  listen(scrollBottomButton, "click", () => { if (logs) logs.scrollTo({ top: logs.scrollHeight, behavior: "smooth" }); });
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
      translatePluginHub(dialog);
      dialog.querySelector("[data-hub-search]")?.addEventListener("input", () => queueMicrotask(() => translatePluginHub(dialog)));
      dialog.querySelector("[data-hub-search]")?.focus();
    });
  });
  listen(document.getElementById("btn-theme-settings"), "click", (event) => {
    settingsOpener = event.currentTarget;
    applyLocale();
    appSettings.hidden = false;
    document.getElementById("setting-language")?.focus();
  });
  const closeAppSettings = () => {
    if (!appSettings || appSettings.hidden) return;
    returnToAppSettings = false;
    appSettings.hidden = true;
    settingsOpener?.focus();
    settingsOpener = null;
  };
  listen(document.getElementById("btn-close-app-settings"), "click", closeAppSettings);
  listen(document.getElementById("btn-done-app-settings"), "click", closeAppSettings);
  listen(appSettings, "click", (event) => { if (event.target === appSettings) closeAppSettings(); });
  listen(appSettings, "keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeAppSettings(); return; }
    if (event.key !== "Tab") return;
    const items = [...appSettings.querySelectorAll("button:not(:disabled), select:not(:disabled), input:not(:disabled)")];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  listen(document.getElementById("setting-language"), "change", (event) => {
    locale = supportedLocales.includes(event.currentTarget.value) ? event.currentTarget.value : "en";
    try { localStorage.setItem(localeKey, locale); } catch { /* Keep the selected locale for this session. */ }
    applyLocale();
    const saved = document.getElementById("app-settings-saved");
    if (saved) saved.textContent = t("saved");
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => { if (saved) saved.textContent = ""; }, 1800);
  });
  listen(document.getElementById("btn-open-theme-manager"), "click", () => {
    returnToAppSettings = true;
    appSettings.hidden = true;
    api.settings.open();
    translateThemeManager();
    const modal = document.getElementById("theme-settings");
    if (themeManagerObserver) themeManagerObserver.disconnect();
    themeManagerObserver = new MutationObserver(() => {
      if (modal.hidden) {
        themeManagerObserver.disconnect();
        themeManagerObserver = null;
        if (returnToAppSettings) {
          returnToAppSettings = false;
          appSettings.hidden = false;
          document.getElementById("setting-language")?.focus();
        }
      }
      else translateThemeManager();
    });
    themeManagerObserver.observe(modal, { attributes: true, childList: true, subtree: true, attributeFilter: ["hidden"] });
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
      catch { api.toast.error(t("invalidJson")); return; }
    } else for (const [key, value] of data.entries()) if (key !== "__method") params[key] = value;
    submitPending = true;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
      submitButton.textContent = t("sending");
    }
    try { await api.worker.send(worker.name, method, params); api.toast.success(`${t("requestSent")} ${worker.name}`); }
    catch (error) { api.toast.error(String(error)); }
    finally {
      submitPending = false;
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
        submitButton.textContent = t("sendRequest");
      }
    }
  });

  cleanups.push(api.on("plugins", renderPlugins), api.on("log", appendLog), api.on("worker", renderWorker), api.on("tab", updateTab), api.on("collection:create-request", ({ hub, close }) => openCollectionDialog(hub, close)));
  applyLocale(); renderWorker(api.worker.current()); updateTab(api.tabs.current() || "console"); updateScrollButton();
  refreshCollections();
  uptimeTimer = setInterval(() => { if (api.tabs.current() === "tasks") updateTaskUptimes(); }, 1000);
  return () => {
    clearInterval(uptimeTimer);
    clearTimeout(settingsSaveTimer);
    themeManagerObserver?.disconnect();
    openSendPanel.remove();
    cleanups.forEach((cleanup) => { if (typeof cleanup === "function") cleanup(); });
  };
}
