import assert from "node:assert/strict";
import test from "node:test";
import { createLayoutMount } from "../src/themes/layout-mount.js";

class Node {
    constructor(id = "") {
        this.id = id;
        this.className = "";
        this.children = [];
        this.parentNode = null;
        this.hidden = false;
        this.value = "";
        this.listeners = new Map();
    }

    appendChild(child) {
        child.parentNode?.removeChild(child);
        this.children.push(child);
        child.parentNode = this;
        return child;
    }

    insertBefore(child, reference) {
        child.parentNode?.removeChild(child);
        const index = this.children.indexOf(reference);
        this.children.splice(index < 0 ? this.children.length : index, 0, child);
        child.parentNode = this;
        return child;
    }

    removeChild(child) {
        this.children.splice(this.children.indexOf(child), 1);
        child.parentNode = null;
        return child;
    }

    replaceWith(replacement) {
        const parent = this.parentNode;
        const index = parent.children.indexOf(this);
        replacement.parentNode?.removeChild(replacement);
        parent.children.splice(index, 1, replacement);
        this.parentNode = null;
        replacement.parentNode = parent;
    }

    addEventListener(name, callback) {
        this.listeners.set(name, callback);
    }
}

test("layout switches move the same form node and preserve its state and handlers", () => {
    const app = new Node("app");
    const root = new Node("theme");
    const stage = new Node("stage");
    const form = new Node("plugin-form");
    const input = new Node("input");
    input.value = "unsaved input";
    let submits = 0;
    form.appendChild(input);
    form.addEventListener("submit", () => { submits += 1; });
    app.appendChild(form);

    const layout = createLayoutMount({
        root,
        app,
        moves: [[form, stage]],
        document: { createComment: () => new Node("placeholder") }
    });

    layout.mount();
    assert.equal(form.parentNode, stage);
    layout.unmount();
    assert.equal(form.parentNode, app);
    layout.mount();
    assert.equal(form.parentNode, stage);
    assert.equal(form.children[0].value, "unsaved input");
    form.listeners.get("submit")();
    assert.equal(submits, 1);
});
