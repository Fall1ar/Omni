import assert from "node:assert/strict";
import test from "node:test";
import { createGenericAppHost, selectAppPluginHost } from "../src/generic-app-host.js";

class Element {
    constructor(tagName) {
        this.tagName = tagName;
        this.children = [];
        this.attributes = new Map();
        this.listeners = new Map();
        this.dataset = {};
        this.className = "";
        this.textContent = "";
        this.value = "";
        this.disabled = false;
    }

    appendChild(child) {
        this.children.push(child);
        child.parentNode = this;
        return child;
    }

    removeChild(child) {
        this.children.splice(this.children.indexOf(child), 1);
        child.parentNode = null;
        return child;
    }

    setAttribute(name, value) {
        this.attributes.set(name, String(value));
    }

    addEventListener(name, callback) {
        this.listeners.set(name, callback);
    }

    submit() {
        this.listeners.get("submit")?.({ preventDefault() {} });
    }

    focus() {}
}

const document = { createElement: tagName => new Element(tagName) };

function findByClass(root, className) {
    if (root.className === className) return root;
    for (const child of root.children) {
        const found = findByClass(child, className);
        if (found) return found;
    }
    return null;
}

test("selects built-in adapters and a generic host for other app plugins", () => {
    assert.equal(selectAppPluginHost({ name: "manga_viewer", type: "app" }), "manga_viewer");
    assert.equal(selectAppPluginHost({ name: "script_runner", type: "app" }), "script_runner");
    assert.equal(selectAppPluginHost({ name: "unknown", type: "app" }), "generic");
    assert.equal(selectAppPluginHost({ name: "unknown", type: "worker" }), null);
});

test("renders plugin-controlled text safely and submits JSON method requests", async () => {
    const requests = [];
    const maliciousText = '<img src=x onerror=alert(1)>';
    const host = createGenericAppHost({
        document,
        plugin: {
            name: "third_party",
            type: "app",
            state: "ready",
            display_name: maliciousText,
            description: maliciousText,
            ui_schema: { method: "lookup", fields: [{ name: "query", label: maliciousText, required: true }] }
        },
        request: async (...args) => {
            requests.push(args);
            return { text: maliciousText };
        }
    });

    assert.equal(findByClass(host.element, "generic-app-host__title").textContent, maliciousText);
    assert.equal(host.element.innerHTML, undefined);
    const method = findByClass(host.element, "generic-app-host__field-label");
    assert.equal(method.textContent, maliciousText);

    const requestForm = findByClass(host.element, "generic-app-host__form");
    const forms = [];
    const collect = node => {
        if (node.tagName === "form") forms.push(node);
        node.children.forEach(collect);
    };
    collect(host.element);
    const jsonForm = forms[1];
    const methodInput = jsonForm.children[0].children.find(child => child.tagName === "input");
    const paramsInput = jsonForm.children[1].children.find(child => child.tagName === "textarea");
    methodInput.value = "lookup";
    paramsInput.value = '{"query":"safe"}';
    jsonForm.submit();
    await new Promise(resolve => setImmediate(resolve));

    assert.deepEqual(requests, [["third_party", "lookup", { query: "safe" }]]);
    assert.equal(findByClass(host.element, "generic-app-host__response").textContent, JSON.stringify({ text: maliciousText }, null, 2));
    assert.ok(requestForm);
});

test("shows request failures inline without rendering response markup", async () => {
    const host = createGenericAppHost({
        document,
        plugin: { name: "broken-app", type: "app", state: "ready" },
        request: async () => { throw new Error("<script>not markup</script>"); }
    });
    const forms = [];
    const collect = node => {
        if (node.tagName === "form") forms.push(node);
        node.children.forEach(collect);
    };
    collect(host.element);
    const form = forms[1];
    form.children[0].children.find(child => child.tagName === "input").value = "fail";
    form.submit();
    await new Promise(resolve => setImmediate(resolve));

    assert.match(findByClass(host.element, "generic-app-host__feedback").textContent, /Request failed/);
    assert.equal(findByClass(host.element, "generic-app-host__response").textContent, "<script>not markup</script>");
    assert.equal(host.element.innerHTML, undefined);
});
