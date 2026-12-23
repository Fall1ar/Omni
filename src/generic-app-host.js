const SAFE_FIELD_TYPES = new Set(["text", "number", "email", "url", "password", "checkbox"]);

function appendTextElement(document, parent, tagName, className, text) {
    const element = document.createElement(tagName);
    element.className = className;
    element.textContent = text == null ? "" : String(text);
    parent.appendChild(element);
    return element;
}

function formatResult(result) {
    const formatted = JSON.stringify(result, null, 2);
    return formatted === undefined ? String(result) : formatted;
}

export function selectAppPluginHost(plugin) {
    if (plugin?.type !== "app") return null;
    if (plugin.name === "manga_viewer") return "manga_viewer";
    if (plugin.name === "script_runner") return "script_runner";
    return "generic";
}

export function createGenericAppHost({
    document,
    plugin,
    request,
    getOperation = () => null,
    start = () => {},
    stop = () => {},
    onActivity = () => {}
}) {
    const root = document.createElement("section");
    root.className = "tab-content generic-app-host";
    root.setAttribute("data-tab-content", plugin.name);

    const header = document.createElement("header");
    header.className = "generic-app-host__header";
    const details = document.createElement("div");
    details.className = "generic-app-host__details";
    const title = appendTextElement(document, details, "h2", "generic-app-host__title", plugin.display_name || plugin.name);
    const description = appendTextElement(document, details, "p", "generic-app-host__description", plugin.description || "No description provided.");
    const metadata = appendTextElement(document, details, "p", "generic-app-host__metadata", "");
    header.appendChild(details);

    const status = appendTextElement(document, header, "span", "generic-app-host__status", "");
    const actions = document.createElement("div");
    actions.className = "generic-app-host__actions";
    const startButton = appendTextElement(document, actions, "button", "btn btn--primary", "Start");
    startButton.type = "button";
    const stopButton = appendTextElement(document, actions, "button", "btn btn--stop", "Stop");
    stopButton.type = "button";
    header.appendChild(actions);
    root.appendChild(header);

    const schema = plugin.ui_schema && typeof plugin.ui_schema === "object" ? plugin.ui_schema : null;
    const fields = Array.isArray(schema?.fields) ? schema.fields : [];
    const schemaPanel = document.createElement("section");
    schemaPanel.className = "generic-app-host__panel";
    schemaPanel.hidden = fields.length === 0;
    appendTextElement(document, schemaPanel, "h3", "generic-app-host__section-title", "Plugin form");
    if (schema) {
        const schemaDescription = typeof schema.description === "string" ? schema.description : "";
        if (schemaDescription) {
            appendTextElement(document, schemaPanel, "p", "generic-app-host__description", schemaDescription);
        }
    }
    const schemaForm = document.createElement("form");
    schemaForm.className = "generic-app-host__form";
    const schemaFields = new Map();
    for (const field of fields) {
        if (!field || typeof field !== "object" || typeof field.name !== "string" || !field.name) continue;
        const label = document.createElement("label");
        label.className = "generic-app-host__field";
        appendTextElement(document, label, "span", "generic-app-host__field-label", field.label || field.name);

        const requestedType = typeof field.type === "string" ? field.type : "text";
        const type = SAFE_FIELD_TYPES.has(requestedType) ? requestedType : "text";
        const input = document.createElement("input");
        input.className = "input input--wide";
        input.type = type;
        input.name = field.name;
        input.placeholder = typeof field.placeholder === "string" ? field.placeholder : "";
        input.required = Boolean(field.required);
        if (field.default !== undefined && ["string", "number"].includes(typeof field.default)) {
            input.value = String(field.default);
        }
        label.appendChild(input);
        schemaForm.appendChild(label);
        schemaFields.set(field.name, { input, field });
    }
    const schemaSubmit = appendTextElement(
        document,
        schemaForm,
        "button",
        "btn btn--primary",
        typeof schema?.submit_button === "string" ? schema.submit_button : "Submit"
    );
    schemaSubmit.type = "submit";
    schemaPanel.appendChild(schemaForm);
    root.appendChild(schemaPanel);

    const requestPanel = document.createElement("section");
    requestPanel.className = "generic-app-host__panel";
    appendTextElement(document, requestPanel, "h3", "generic-app-host__section-title", "Method request");
    const requestForm = document.createElement("form");
    requestForm.className = "generic-app-host__form";
    const methodLabel = document.createElement("label");
    methodLabel.className = "generic-app-host__field";
    appendTextElement(document, methodLabel, "span", "generic-app-host__field-label", "Method");
    const methodInput = document.createElement("input");
    methodInput.className = "input input--wide";
    methodInput.type = "text";
    methodInput.name = "method";
    methodInput.required = true;
    if (typeof schema?.method === "string") methodInput.value = schema.method;
    methodLabel.appendChild(methodInput);
    requestForm.appendChild(methodLabel);

    const paramsLabel = document.createElement("label");
    paramsLabel.className = "generic-app-host__field";
    appendTextElement(document, paramsLabel, "span", "generic-app-host__field-label", "JSON params");
    const paramsInput = document.createElement("textarea");
    paramsInput.className = "input input--wide generic-app-host__params";
    paramsInput.name = "params";
    paramsInput.value = "{}";
    paramsInput.spellcheck = false;
    paramsLabel.appendChild(paramsInput);
    requestForm.appendChild(paramsLabel);
    const requestSubmit = appendTextElement(document, requestForm, "button", "btn btn--primary", "Send request");
    requestSubmit.type = "submit";
    requestPanel.appendChild(requestForm);
    root.appendChild(requestPanel);

    const feedback = appendTextElement(document, root, "p", "generic-app-host__feedback", "");
    feedback.setAttribute("role", "status");
    const response = document.createElement("pre");
    response.className = "generic-app-host__response";
    response.setAttribute("aria-live", "polite");
    root.appendChild(response);

    const activityPanel = document.createElement("section");
    activityPanel.className = "generic-app-host__panel";
    appendTextElement(document, activityPanel, "h3", "generic-app-host__section-title", "Activity");
    const activityList = document.createElement("div");
    activityList.className = "generic-app-host__activity";
    activityPanel.appendChild(activityList);
    root.appendChild(activityPanel);
    let busy = false;
    let activityCount = 0;

    const setBusy = value => {
        busy = value;
        schemaSubmit.disabled = busy;
        requestSubmit.disabled = busy;
        startButton.disabled = busy || getOperation()?.status === "starting" || isRunning(plugin.state);
        stopButton.disabled = busy || getOperation()?.status === "stopping" || !isRunning(plugin.state);
    };

    const addActivity = (level, message) => {
        const line = document.createElement("p");
        const safeLevel = ["error", "warn", "response", "success"].includes(level) ? level : "info";
        line.className = `generic-app-host__activity-item generic-app-host__activity-item--${safeLevel}`;
        line.textContent = String(message);
        activityList.appendChild(line);
        activityCount += 1;
        if (activityCount > 30) {
            activityList.removeChild(activityList.firstChild);
            activityCount -= 1;
        }
    };

    const runRequest = async (method, params) => {
        if (busy) return;
        busy = true;
        setBusy(true);
        feedback.textContent = `Waiting for ${method}…`;
        feedback.dataset.level = "loading";
        response.textContent = "";
        addActivity("info", `→ ${method}`);
        onActivity("info", `→ ${method}`);
        try {
            const result = await request(plugin.name, method, params);
            response.textContent = formatResult(result);
            feedback.textContent = "Response received";
            feedback.dataset.level = "success";
            addActivity("response", `← ${method}`);
            onActivity("response", `← ${method}`);
        } catch (error) {
            const message = String(error?.message || error);
            response.textContent = message;
            feedback.textContent = `Request failed: ${message}`;
            feedback.dataset.level = "error";
            addActivity("error", `✗ ${method}: ${message}`);
            onActivity("error", `✗ ${method}: ${message}`);
        } finally {
            busy = false;
            setBusy(false);
        }
    };

    schemaForm.addEventListener("submit", event => {
        event.preventDefault();
        const method = typeof schema?.method === "string" ? schema.method.trim() : "";
        if (!method) {
            feedback.textContent = "The plugin schema does not define a method.";
            feedback.dataset.level = "error";
            return;
        }
        const params = {};
        for (const [name, { input, field }] of schemaFields) {
            const value = input.type === "checkbox" ? input.checked : input.value.trim();
            if (field.required && !value) {
                feedback.textContent = `Required: ${field.label || name}`;
                feedback.dataset.level = "error";
                input.focus();
                return;
            }
            if (input.type === "number" && value !== "") {
                const number = Number(value);
                if (!Number.isFinite(number)) {
                    feedback.textContent = `Enter a valid number for ${field.label || name}.`;
                    feedback.dataset.level = "error";
                    input.focus();
                    return;
                }
                if (!Number.isFinite(number)) {
                    feedback.textContent = `Enter a valid number for ${field.label || name}.`;
                    feedback.dataset.level = "error";
                    input.focus();
                    return;
                }
                params[name] = number;
            } else if (value !== "") {
                params[name] = value;
            }
        }
        runRequest(method, params);
    });

    requestForm.addEventListener("submit", event => {
        event.preventDefault();
        const method = methodInput.value.trim();
        if (!method) {
            feedback.textContent = "Enter a method name.";
            feedback.dataset.level = "error";
            methodInput.focus();
            return;
        }
        let params;
        try {
            params = JSON.parse(paramsInput.value);
        } catch (error) {
            feedback.textContent = `Invalid JSON params: ${error.message}`;
            feedback.dataset.level = "error";
            paramsInput.focus();
            return;
        }
        if (!params || typeof params !== "object" || Array.isArray(params)) {
            feedback.textContent = "JSON params must be an object.";
            feedback.dataset.level = "error";
            paramsInput.focus();
            return;
        }
        runRequest(method, params);
    });
    startButton.addEventListener("click", () => start(plugin.name));
    stopButton.addEventListener("click", () => stop(plugin.name));

    const update = (nextPlugin, operation = null) => {
        plugin = nextPlugin;
        title.textContent = plugin.display_name || plugin.name;
        description.textContent = plugin.description || "No description provided.";
        metadata.textContent = [
            plugin.name,
            plugin.type || "app",
            plugin.version ? `v${plugin.version}` : "",
            plugin.path || ""
        ].filter(Boolean).join(" · ");
        status.textContent = `Status: ${plugin.state || "unknown"}`;
        status.dataset.state = plugin.state || "unknown";
        const operationStatus = operation?.status === "error"
            ? ` ${operation.error}`
            : operation?.status === "starting"
                ? " Starting…"
                : operation?.status === "stopping"
                    ? " Stopping…"
                    : "";
        feedback.textContent = operationStatus || feedback.textContent;
        if (operationStatus) feedback.dataset.level = operation?.status === "error" ? "error" : "loading";
        setBusy(busy);
    };

    update(plugin, getOperation());
    return {
        element: root,
        update,
        activity: addActivity,
        request: runRequest
    };
}

function isRunning(state) {
    return ["ready", "spawned", "busy"].includes(state);
}
