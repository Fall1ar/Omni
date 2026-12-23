const RUNNING_STATES = new Set(["ready", "spawned", "busy"]);
const ACTIVE_OPERATION_STATES = new Set(["starting", "stopping"]);

function stableValue(value) {
    if (Array.isArray(value)) return `[${value.map(stableValue).join(",")}]`;
    if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableValue(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
}

export function normalizePluginSnapshot(snapshot) {
    if (!Array.isArray(snapshot)) {
        throw new TypeError("Plugin scan must return an array");
    }

    const byName = new Map();
    for (const [index, candidate] of snapshot.entries()) {
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)
            || typeof candidate.name !== "string" || candidate.name.length === 0) {
            throw new TypeError(`Plugin scan entry ${index} is invalid`);
        }

        const plugin = { ...candidate };
        const existing = byName.get(plugin.name);
        if (!existing || stableValue(plugin) < stableValue(existing)) {
            byName.set(plugin.name, plugin);
        }
    }

    return [...byName.values()].sort((left, right) => (
        left.name < right.name ? -1 : left.name > right.name ? 1 : 0
    ));
}

function isRunning(state) {
    return RUNNING_STATES.has(state);
}

export function createPluginStatePipeline({
    listPlugins,
    onChange = () => {},
    schedule = setTimeout,
    cancel = clearTimeout,
    operationTimeoutMs = 15000
}) {
    if (typeof listPlugins !== "function") {
        throw new TypeError("listPlugins must be a function");
    }

    let plugins = [];
    let pluginByName = new Map();
    let scanSequence = 0;
    let eventSequence = 0;
    let operationSequence = 0;
    let scan = { loading: false, error: null };
    const eventStates = new Map();
    const operations = new Map();

    const notify = () => onChange({
        plugins,
        scan: { ...scan },
        operations: new Map(operations)
    });

    const clearOperation = (name, operation = operations.get(name)) => {
        if (!operation || operations.get(name) !== operation) return;
        if (operation.timeout !== undefined) cancel(operation.timeout);
        operations.delete(name);
    };

    const timeOutOperation = (name, operation, message) => {
        operation.timeout = schedule(() => {
            if (operations.get(name) !== operation) return;
            operation.status = "error";
            operation.error = message;
            operation.timeout = undefined;
            notify();
        }, operationTimeoutMs);
    };

    const reconcileOperation = (name, state) => {
        const operation = operations.get(name);
        if (!operation) return;
        if ((operation.action === "start" && isRunning(state))
            || (operation.action === "stop" && !isRunning(state))) {
            clearOperation(name, operation);
        }
    };

    const replacePlugin = (name, update) => {
        const plugin = pluginByName.get(name);
        if (!plugin) return false;
        pluginByName.set(name, update(plugin));
        plugins = [...pluginByName.values()];
        return true;
    };

    return {
        get plugins() {
            return plugins;
        },
        get scan() {
            return { ...scan };
        },
        getOperation(name) {
            const operation = operations.get(name);
            return operation ? { action: operation.action, status: operation.status, error: operation.error ?? null } : null;
        },
        isOperationBusy(name) {
            return ACTIVE_OPERATION_STATES.has(operations.get(name)?.status);
        },

        async refresh() {
            const requestSequence = ++scanSequence;
            const eventSequenceAtStart = eventSequence;
            scan = { loading: true, error: null };
            notify();

            let result;
            try {
                result = await listPlugins();
            } catch (error) {
                if (requestSequence !== scanSequence) return { applied: false };
                scan = { loading: false, error: String(error?.message || error) };
                notify();
                throw error;
            }

            if (requestSequence !== scanSequence) return { applied: false };

            let nextPlugins;
            try {
                nextPlugins = normalizePluginSnapshot(result);
            } catch (error) {
                scan = { loading: false, error: String(error?.message || error) };
                notify();
                throw error;
            }
            for (const [name, eventState] of eventStates) {
                const plugin = nextPlugins.find(item => item.name === name);
                const needsEventState = eventState.sequence > eventSequenceAtStart || !eventState.appliedToScan;
                if (plugin) {
                    if (plugin.state === eventState.state) {
                        eventStates.delete(name);
                    } else if (needsEventState) {
                        plugin.state = eventState.state;
                        eventState.appliedToScan = true;
                    } else {
                        eventStates.delete(name);
                    }
                } else {
                    const previous = pluginByName.get(name);
                    if (previous && needsEventState) {
                        nextPlugins.push({ ...previous, state: eventState.state });
                        eventState.appliedToScan = true;
                    } else {
                        eventStates.delete(name);
                    }
                }
            }

            plugins = nextPlugins.sort((left, right) => (
                left.name < right.name ? -1 : left.name > right.name ? 1 : 0
            ));
            pluginByName = new Map(plugins.map(plugin => [plugin.name, plugin]));
            for (const plugin of plugins) reconcileOperation(plugin.name, plugin.state);

            scan = { loading: false, error: null };
            notify();
            return { applied: true, plugins };
        },

        applyEvent(event) {
            const name = event?.plugin;
            const state = event?.event_type === "ready"
                ? "ready"
                : event?.event_type === "state_changed" && typeof event.data?.state === "string"
                    ? event.data.state
                    : null;
            if (typeof name !== "string" || state === null) return false;

            const sequence = ++eventSequence;
            eventStates.set(name, { sequence, state, appliedToScan: false });
            replacePlugin(name, plugin => ({ ...plugin, state }));
            reconcileOperation(name, state);
            notify();
            return true;
        },

        beginOperation(name, action) {
            if (action !== "start" && action !== "stop") throw new TypeError("Unsupported plugin operation");
            if (this.isOperationBusy(name)) return null;

            const previous = operations.get(name);
            clearOperation(name, previous);
            const operation = {
                action,
                status: action === "start" ? "starting" : "stopping",
                token: ++operationSequence
            };
            operations.set(name, operation);
            timeOutOperation(name, operation, `Plugin ${action} command did not complete within ${operationTimeoutMs}ms`);
            notify();
            return operation.token;
        },

        operationSucceeded(name, token) {
            const operation = operations.get(name);
            if (!operation || operation.token !== token || !ACTIVE_OPERATION_STATES.has(operation.status)) return false;
            if (operation.timeout !== undefined) cancel(operation.timeout);
            timeOutOperation(name, operation, `Plugin did not confirm ${operation.action} within ${operationTimeoutMs}ms`);
            notify();
            return true;
        },

        operationFailed(name, token, error) {
            const operation = operations.get(name);
            if (!operation || operation.token !== token) return false;
            if (operation.timeout !== undefined) cancel(operation.timeout);
            operation.timeout = undefined;
            operation.status = "error";
            operation.error = String(error?.message || error);
            notify();
            return true;
        },

        dispose() {
            for (const [name, operation] of operations) clearOperation(name, operation);
            eventStates.clear();
        }
    };
}
