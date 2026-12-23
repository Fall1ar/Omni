function requestKey(plugin, requestId) {
    return JSON.stringify([plugin, String(requestId)]);
}

export function createPluginRequestBroker({
    send,
    schedule = setTimeout,
    cancel = clearTimeout,
    now = Date.now,
    timeoutMs = 10000,
    maxPendingRequests = 100,
    maxEarlyResponses = 100,
    earlyResponseTtlMs = 30000
}) {
    if (typeof send !== "function") throw new TypeError("send must be a function");
    const pending = new Map();
    const early = new Map();
    const requests = new Set();
    const stoppedPlugins = new Set();
    let disposed = false;

    const pruneEarly = () => {
        const cutoff = now() - earlyResponseTtlMs;
        for (const [key, entry] of early) {
            if (entry.receivedAt < cutoff) early.delete(key);
        }
        while (early.size > maxEarlyResponses) {
            early.delete(early.keys().next().value);
        }
    };

    const finish = (entry, error, result) => {
        if (entry.settled) return;
        entry.settled = true;
        if (entry.timeout !== undefined) cancel(entry.timeout);
        if (entry.key && pending.get(entry.key) === entry) pending.delete(entry.key);
        requests.delete(entry);
        if (error !== null && error !== undefined) entry.reject(error instanceof Error ? error : new Error(String(error)));
        else entry.resolve(result);
    };

    const settleFromEvent = (entry, event) => {
        if (event.event_type === "response") {
            finish(entry, null, event.data.result);
        } else {
            finish(entry, new Error(String(event.data.message || "Plugin request failed")));
        }
    };

    const takeEarly = key => {
        pruneEarly();
        const entry = early.get(key);
        if (!entry) return null;
        early.delete(key);
        return entry.event;
    };

    return {
        request(plugin, method, params = {}) {
            if (disposed) return Promise.reject(new Error("Plugin request broker is disposed"));
            if (typeof plugin !== "string" || !plugin || typeof method !== "string" || !method.trim()) {
                return Promise.reject(new TypeError("Plugin name and method are required"));
            }
            if (requests.size >= maxPendingRequests) {
                return Promise.reject(new Error("Too many pending plugin requests"));
            }

            if (stoppedPlugins.has(plugin)) {
                return Promise.reject(new Error("Plugin is stopped"));
            }
            const entry = {
                settled: false,
                plugin,
                resolve: null,
                reject: null,
                timeout: undefined,
                key: null
            };
            requests.add(entry);
            const promise = new Promise((resolve, reject) => {
                entry.resolve = resolve;
                entry.reject = reject;
            });
            entry.timeout = schedule(() => {
                if (entry.key && pending.get(entry.key) === entry) pending.delete(entry.key);
                finish(entry, new Error(`Timed out waiting for ${method}`));
            }, timeoutMs);

            Promise.resolve()
                .then(() => send(plugin, method, params))
                .then(requestId => {
                    if (entry.settled) return;
                    if (requestId === null || requestId === undefined || String(requestId) === "") {
                        finish(entry, new Error("Plugin request returned no request id"));
                        return;
                    }

                    const key = requestKey(plugin, requestId);
                    entry.key = key;
                    const earlyEvent = takeEarly(key);
                    if (earlyEvent) {
                        settleFromEvent(entry, earlyEvent);
                        return;
                    }

                    const previous = pending.get(key);
                    if (previous) finish(previous, new Error("Plugin reused an active request id"));
                    pending.set(key, entry);
                })
                .catch(error => finish(entry, error));

            return promise;
        },

        handleEvent(plugin, event, knownKey = null) {
            if (disposed || stoppedPlugins.has(plugin) || typeof plugin !== "string" || !event || typeof event !== "object") {
                return false;
            }
            const id = event.data?.id;
            if (id === null || id === undefined || String(id) === "") return false;
            const key = knownKey || requestKey(plugin, id);
            const pendingEntry = pending.get(key);
            if (pendingEntry) {
                if (event.event_type === "response") {
                    settleFromEvent(pendingEntry, event);
                    return true;
                } else if (event.event_type === "error") {
                    settleFromEvent(pendingEntry, event);
                    return true;
                }
            }
            if (event.event_type !== "response" && event.event_type !== "error") return false;

            pruneEarly();
            early.delete(key);
            early.set(key, { event, receivedAt: now() });
            pruneEarly();
            return false;
        },

        resumePlugin(plugin) {
            if (typeof plugin === "string" && plugin) stoppedPlugins.delete(plugin);
        },

        rejectPlugin(plugin, reason = "Plugin stopped") {
            stoppedPlugins.add(plugin);
            early.forEach((entry, key) => {
                if (key.startsWith(`[${JSON.stringify(plugin)},`)) early.delete(key);
            });
            for (const entry of [...requests]) {
                if (entry.plugin === plugin) finish(entry, new Error(reason));
            }
        },

        rejectAll(reason = "Application is shutting down") {
            if (disposed) return;
            disposed = true;
            for (const entry of [...pending.values()]) finish(entry, new Error(reason));
            for (const entry of [...requests]) finish(entry, new Error(reason));
            pending.clear();
            early.clear();
            stoppedPlugins.clear();
        },

        get pendingCount() {
            return requests.size;
        },
        get earlyCount() {
            pruneEarly();
            return early.size;
        }
    };
}
