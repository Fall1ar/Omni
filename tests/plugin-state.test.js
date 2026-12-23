import assert from "node:assert/strict";
import test from "node:test";
import { createPluginStatePipeline, normalizePluginSnapshot } from "../src/plugin-state.js";

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

test("normalizes plugin snapshots by stable name and preserves backend fields", () => {
    const snapshot = normalizePluginSnapshot([
        { name: "zeta", state: "discovered", custom_field: { value: 1 } },
        { name: "alpha", state: "ready" },
        { name: "zeta", state: "ready", custom_field: { value: 2 } }
    ]);

    assert.deepEqual(snapshot.map(plugin => plugin.name), ["alpha", "zeta"]);
    assert.equal(snapshot[1].custom_field.value, 1);
    assert.equal(snapshot[1].state, "discovered");
    assert.throws(() => normalizePluginSnapshot([{ state: "ready" }]), /entry 0 is invalid/);
});

test("latest concurrent scan wins and stale responses are ignored", async () => {
    const first = deferred();
    const second = deferred();
    const scans = [first, second];
    const pipeline = createPluginStatePipeline({ listPlugins: () => scans.shift().promise });
    const older = pipeline.refresh();
    const newer = pipeline.refresh();

    second.resolve([{ name: "new", state: "ready" }]);
    assert.equal((await newer).applied, true);
    first.resolve([{ name: "old", state: "ready" }]);
    assert.equal((await older).applied, false);
    assert.deepEqual(pipeline.plugins.map(plugin => plugin.name), ["new"]);
});

test("stale scan failures do not replace the latest request state", async () => {
    const first = deferred();
    const second = deferred();
    const scans = [first, second];
    const pipeline = createPluginStatePipeline({ listPlugins: () => scans.shift().promise });
    const older = pipeline.refresh();
    const newer = pipeline.refresh();

    second.resolve([{ name: "fresh", state: "ready" }]);
    await newer;
    first.reject(new Error("stale failure"));
    assert.equal((await older).applied, false);
    assert.equal(pipeline.scan.error, null);
    assert.deepEqual(pipeline.plugins.map(plugin => plugin.name), ["fresh"]);
});

test("failed scans retain the last snapshot and allow retry", async () => {
    let scanNumber = 0;
    const pipeline = createPluginStatePipeline({
        listPlugins: async () => {
            scanNumber += 1;
            if (scanNumber === 2) throw new Error("offline");
            return [{ name: "still-here", state: "ready" }];
        }
    });

    await pipeline.refresh();
    await assert.rejects(pipeline.refresh(), /offline/);
    assert.equal(pipeline.scan.error, "offline");
    assert.deepEqual(pipeline.plugins.map(plugin => plugin.name), ["still-here"]);

    await pipeline.refresh();
    assert.equal(pipeline.scan.error, null);
    assert.deepEqual(pipeline.plugins.map(plugin => plugin.name), ["still-here"]);
});

test("events received during a scan override stale state and retain event-only state", async () => {
    const scan = deferred();
    const pipeline = createPluginStatePipeline({ listPlugins: () => scan.promise });
    const refresh = pipeline.refresh();

    pipeline.applyEvent({ plugin: "known", event_type: "ready" });
    scan.resolve([{ name: "known", state: "discovered", backend_field: 4 }]);
    await refresh;
    assert.deepEqual(pipeline.plugins, [{ name: "known", state: "ready", backend_field: 4 }]);
});

test("event state is reconciled with the first scan started after the event", async () => {
    const scans = [
        [{ name: "known", state: "discovered" }],
        [{ name: "known", state: "discovered" }],
        [{ name: "known", state: "discovered" }]
    ];
    const pipeline = createPluginStatePipeline({ listPlugins: async () => scans.shift() });
    await pipeline.refresh();
    pipeline.applyEvent({ plugin: "known", event_type: "ready" });
    await pipeline.refresh();
    assert.equal(pipeline.plugins[0].state, "ready");
    await pipeline.refresh();
    assert.equal(pipeline.plugins[0].state, "discovered");
});

test("operation guards reject duplicates and remain pending until matching state", () => {
    const pipeline = createPluginStatePipeline({
        listPlugins: async () => [{ name: "runner", state: "discovered" }]
    });

    const token = pipeline.beginOperation("runner", "start");
    assert.ok(token);
    assert.equal(pipeline.beginOperation("runner", "start"), null);
    pipeline.operationSucceeded("runner", token);
    assert.equal(pipeline.getOperation("runner").status, "starting");
    pipeline.applyEvent({ plugin: "runner", event_type: "ready" });
    assert.equal(pipeline.getOperation("runner"), null);
    pipeline.dispose();
});

test("operation confirmation timeout surfaces a retryable error", () => {
    let timerId = 0;
    const timers = new Map();
    const pipeline = createPluginStatePipeline({
        listPlugins: async () => [],
        schedule: callback => {
            const id = ++timerId;
            timers.set(id, callback);
            return id;
        },
        cancel: id => timers.delete(id),
        operationTimeoutMs: 20
    });

    const token = pipeline.beginOperation("runner", "stop");
    pipeline.operationSucceeded("runner", token);
    const [confirmationTimer, callback] = timers.entries().next().value;
    timers.delete(confirmationTimer);
    callback();
    assert.equal(pipeline.getOperation("runner").status, "error");
    assert.match(pipeline.getOperation("runner").error, /did not confirm stop/);
    const retryToken = pipeline.beginOperation("runner", "stop");
    assert.ok(retryToken);
    const [commandTimer, commandTimeout] = timers.entries().next().value;
    timers.delete(commandTimer);
    commandTimeout();
    assert.match(pipeline.getOperation("runner").error, /command did not complete/);
    pipeline.dispose();
});
