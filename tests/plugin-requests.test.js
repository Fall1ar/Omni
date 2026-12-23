import assert from "node:assert/strict";
import test from "node:test";
import { createPluginRequestBroker } from "../src/plugin-requests.js";

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

function fakeScheduler() {
    let sequence = 0;
    const timers = new Map();
    return {
        schedule(callback) {
            const id = ++sequence;
            timers.set(id, callback);
            return id;
        },
        cancel(id) {
            timers.delete(id);
        },
        fireAll() {
            const callbacks = [...timers.values()];
            timers.clear();
            callbacks.forEach(callback => callback());
        },
        get size() {
            return timers.size;
        }
    };
}

test("correlates an early response by plugin and request id", async () => {
    const sending = deferred();
    const broker = createPluginRequestBroker({ send: () => sending.promise });
    const result = broker.request("alpha", "lookup", { id: 1 });
    broker.handleEvent("alpha", { event_type: "response", data: { id: "request-1", result: { ok: true } } });
    sending.resolve("request-1");

    assert.deepEqual(await result, { ok: true });
    assert.equal(broker.pendingCount, 0);
    assert.equal(broker.earlyCount, 0);
});

test("correlates early errors and isolates identical ids across plugins", async () => {
    const sending = deferred();
    const broker = createPluginRequestBroker({ send: () => sending.promise });
    const earlyFailure = broker.request("alpha", "early-failure");
    broker.handleEvent("alpha", { event_type: "error", data: { id: "request-2", message: "early error" } });
    sending.resolve("request-2");
    await assert.rejects(earlyFailure, /early error/);

    const isolatedBroker = createPluginRequestBroker({ send: async () => "shared-id" });
    const first = isolatedBroker.request("alpha", "first");
    const second = isolatedBroker.request("beta", "second");
    await new Promise(resolve => setImmediate(resolve));
    isolatedBroker.handleEvent("alpha", { event_type: "response", data: { id: "shared-id", result: "alpha" } });
    assert.equal(await first, "alpha");
    assert.equal(isolatedBroker.pendingCount, 1);
    isolatedBroker.rejectPlugin("beta");
    await assert.rejects(second, /Plugin stopped/);
});

test("resolves normal responses and rejects plugin errors", async () => {
    const broker = createPluginRequestBroker({ send: async (_plugin, method) => method });
    const success = broker.request("alpha", "success");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(broker.handleEvent("alpha", { event_type: "response", data: { id: "success", result: 42 } }), true);
    assert.equal(await success, 42);

    const failure = broker.request("beta", "failure");
    await new Promise(resolve => setImmediate(resolve));
    broker.handleEvent("beta", { event_type: "error", data: { id: "failure", message: "nope" } });
    await assert.rejects(failure, /nope/);
});

test("bounds early responses and expires requests", async () => {
    const scheduler = fakeScheduler();
    let now = 0;
    const broker = createPluginRequestBroker({
        send: async () => "late",
        schedule: scheduler.schedule,
        cancel: scheduler.cancel,
        now: () => now,
        timeoutMs: 10,
        maxEarlyResponses: 2,
        earlyResponseTtlMs: 5
    });
    for (const id of ["one", "two", "three"]) {
        broker.handleEvent("alpha", { event_type: "response", data: { id, result: id } });
    }
    assert.equal(broker.earlyCount, 2);

    const request = broker.request("beta", "slow");
    scheduler.fireAll();
    await assert.rejects(request, /Timed out/);
    now = 10;
    assert.equal(broker.earlyCount, 0);
});

test("bounds requests while the transport has not returned ids", async () => {
    const pendingSend = deferred();
    const broker = createPluginRequestBroker({
        send: () => pendingSend.promise,
        maxPendingRequests: 1
    });
    const first = broker.request("alpha", "first");
    await assert.rejects(broker.request("alpha", "second"), /Too many pending/);
    broker.rejectAll("cleanup");
    await assert.rejects(first, /cleanup/);
    pendingSend.resolve("late");
});

test("rejects in-flight requests on plugin death and broker teardown", async () => {
    const firstSend = deferred();
    const broker = createPluginRequestBroker({
        send: (_plugin, method) => method === "death" ? firstSend.promise : new Promise(() => {})
    });
    const death = broker.request("alpha", "death");
    broker.rejectPlugin("alpha", "Plugin stopped");
    await assert.rejects(death, /Plugin stopped/);

    const teardown = broker.request("beta", "teardown");
    broker.rejectAll("Window closed");
    await assert.rejects(teardown, /Window closed/);
    firstSend.resolve("late-id");
    await Promise.resolve();
    assert.equal(broker.pendingCount, 0);
});

test("blocks requests after stop until an explicit plugin restart", async () => {
    const sentMethods = [];
    const broker = createPluginRequestBroker({
        send: async (_plugin, method) => {
            sentMethods.push(method);
            return "fresh-id";
        }
    });

    broker.rejectPlugin("alpha", "Plugin stopped");
    await assert.rejects(broker.request("alpha", "stale-form"), /Plugin is stopped/);
    assert.deepEqual(sentMethods, []);

    broker.resumePlugin("alpha");
    const freshRequest = broker.request("alpha", "fresh-form");
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(sentMethods, ["fresh-form"]);
    broker.handleEvent("alpha", {
        event_type: "response",
        data: { id: "fresh-id", result: "ok" }
    });
    assert.equal(await freshRequest, "ok");
});
