import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    confirmPluginImport,
    renderPermissionList,
    showPluginPermissionConfirmation
} from "../../src/plugin-import.js";

class FakeElement {
    constructor(tagName) {
        this.tagName = tagName;
        this.children = [];
        this.textContent = "";
        this.listeners = new Map();
    }

    set innerHTML(value) {
        throw new Error(`Unsafe HTML assignment: ${value}`);
    }

    append(...children) {
        this.children.push(...children);
    }

    replaceChildren(...children) {
        this.children = children;
    }

    setAttribute() {}

    addEventListener(type, handler) {
        this.listeners.set(type, handler);
    }

    remove() {
        this.removed = true;
    }

    focus() {}

    click() {
        this.listeners.get("click")?.({ target: this });
    }

    findByText(text) {
        if (this.textContent === text) return this;
        return this.children.map(child => child.findByText(text)).find(Boolean);
    }
}

class FakeDocument {
    constructor() {
        this.body = new FakeElement("body");
        this.listeners = new Map();
    }

    createElement(tagName) {
        return new FakeElement(tagName);
    }

    addEventListener(type, handler) {
        this.listeners.set(type, handler);
    }

    removeEventListener(type) {
        this.listeners.delete(type);
    }
}

test("canceling a permission review does not import", async () => {
    const calls = [];
    const result = await confirmPluginImport({
        source: "/plugins/example",
        collection: null,
        previewManifest: async source => {
            calls.push(["preview", source]);
            return { name: "example", permissions: ["fs:read"] };
        },
        confirmManifest: async manifest => {
            calls.push(["confirm", manifest.name]);
            return false;
        },
        importPlugin: async () => calls.push(["import"])
    });

    assert.equal(result, false);
    assert.deepEqual(calls, [
        ["preview", "/plugins/example"],
        ["confirm", "example"]
    ]);
});

test("confirmation imports only after preview", async () => {
    const calls = [];
    const manifest = { name: "example", permissions: ["net:download"] };
    const result = await confirmPluginImport({
        source: "/plugins/example",
        collection: "utilities",
        previewManifest: async source => {
            calls.push(["preview", source]);
            return manifest;
        },
        confirmManifest: async reviewed => {
            calls.push(["confirm", reviewed]);
            return true;
        },
        importPlugin: async (source, collection) => {
            calls.push(["import", source, collection]);
        }
    });

    assert.equal(result, true);
    assert.deepEqual(calls, [
        ["preview", "/plugins/example"],
        ["confirm", manifest],
        ["import", "/plugins/example", "utilities"]
    ]);
});

test("preview failures never reach confirmation or import", async () => {
    const calls = [];
    await assert.rejects(confirmPluginImport({
        source: "/plugins/missing",
        collection: null,
        previewManifest: async () => {
            calls.push("preview");
            throw new Error("manifest missing");
        },
        confirmManifest: async () => calls.push("confirm"),
        importPlugin: async () => calls.push("import")
    }), /manifest missing/);
    assert.deepEqual(calls, ["preview"]);
});

test("permission text is rendered literally and missing or empty permissions are handled", () => {
    const container = new FakeElement("div");
    const maliciousText = '<img src=x onerror="alert(1)">';
    const fakeDocument = new FakeDocument();

    renderPermissionList(container, [maliciousText], fakeDocument);
    assert.equal(container.children[0].tagName, "ul");
    assert.equal(container.children[0].children[0].textContent, maliciousText);

    renderPermissionList(container, undefined, fakeDocument);
    assert.equal(container.children[0].tagName, "p");
    assert.equal(container.children[0].textContent, "No permissions declared in the manifest.");
    renderPermissionList(container, [], fakeDocument);
    assert.equal(container.children[0].textContent, "No permissions declared in the manifest.");
});

test("confirmation dialog renders plugin-provided strings as text", async () => {
    const fakeDocument = new FakeDocument();
    const maliciousName = '<svg onload="alert(1)">';
    const confirmation = showPluginPermissionConfirmation({
        name: "example",
        display_name: maliciousName,
        permissions: [maliciousName]
    }, fakeDocument);
    const dialog = fakeDocument.body.children[0].children[0];

    assert.equal(dialog.children[1].textContent, `Review the permissions declared by ${maliciousName} before importing.`);
    assert.equal(dialog.children[3].children[0].children[0].textContent, maliciousName);
    dialog.findByText("Cancel").click();
    assert.equal(await confirmation, false);
    assert.equal(fakeDocument.listeners.has("keydown"), false);
});

test("permission confirmation resolves true only when Import plugin is selected", async () => {
    const fakeDocument = new FakeDocument();
    const confirmation = showPluginPermissionConfirmation({
        name: "example",
        permissions: []
    }, fakeDocument);
    fakeDocument.body.children[0].findByText("Import plugin").click();
    assert.equal(await confirmation, true);
});

test("classic, workbench, and studio route to the shared Plugin Hub", async () => {
    const read = path => readFile(new URL(path, import.meta.url), "utf8");
    const [main, workbench, studio] = await Promise.all([
        read("../../src/main.js"),
        read("../../src/themes/workbench/layout.js"),
        read("../../src/themes/studio/layout.js")
    ]);

    assert.match(main, /btnPluginHub\.addEventListener\("click", openPluginHub\)/);
    assert.match(main, /bindWorkbenchActions\(\{ switchTab, openPluginHub, openThemeSettings \}\)/);
    assert.match(main, /bindStudioActions\(\{[\s\S]*?openPluginHub,/);
    assert.match(workbench, /if \(tab === "catalog"\) openPluginHub\(\)/);
    assert.match(studio, /if \(tab === "catalog"\) openPluginHub\(\)/);
});
