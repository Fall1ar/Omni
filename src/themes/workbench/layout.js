import { createLayoutMount } from "../layout-mount.js";

const app = document.getElementById("classic-shell");

export const themeDefinition = {
    id: "workbench",
    name: "Workbench",
    layout: "workbench",
    description: "Плотная рабочая панель со split-view, вкладками и статусами процессов.",
    colors: {
        "--bg-primary": "#101814",
        "--bg-secondary": "#18231c",
        "--bg-surface": "#223126",
        "--bg-surface-hover": "#2d4031",
        "--bg-accent": "#354b35",
        "--text-primary": "#edf4e9",
        "--text-secondary": "#b5c5b0",
        "--text-muted": "#8b9b84",
        "--accent": "#b7e879",
        "--accent-hover": "#cbf394",
        "--accent-glow": "#b7e8792e",
        "--success": "#7ed9a2",
        "--warning": "#e9c477",
        "--error": "#f28b86",
        "--info": "#82c5df",
        "--border": "#334438",
        "--border-accent": "#526d52"
    }
};

export const workbenchLayout = createLayoutMount({
    root: document.getElementById("workbench-shell"),
    app,
    moves: [
        [app.querySelector(".header"), document.getElementById("workbench-header")],
        [document.getElementById("tabs-nav"), document.getElementById("workbench-tabs")],
        [app.querySelector('[data-tab-content="console"]'), document.getElementById("workbench-stage")],
        [app.querySelector('[data-tab-content="task-manager"]'), document.getElementById("workbench-stage")],
        [document.getElementById("ui-plugin-tabs"), document.getElementById("workbench-stage")],
        [document.getElementById("toast-container"), document.body],
        [document.getElementById("theme-settings"), document.body]
    ]
});

export function bindWorkbenchActions({ switchTab, openPluginHub, openThemeSettings }) {
    const rail = document.querySelector(".workbench-rail");
    rail.addEventListener("click", event => {
        const button = event.target.closest("[data-workbench-tab]");
        if (!button) return;

        const tab = button.dataset.workbenchTab;
        if (tab === "catalog") openPluginHub();
        else if (tab === "appearance") openThemeSettings();
        else switchTab(tab);
    });
}

export function updateWorkbenchNavigation(currentTab, themeSettingsEl) {
    const activeTab = currentTab === "task-manager"
        ? "task-manager"
        : currentTab === "console" || document.querySelector(`[data-tab-content="${CSS.escape(currentTab)}"]`)
            ? "console"
            : "";
    const selectedTab = !themeSettingsEl.hidden
        ? "appearance"
        : document.querySelector(".plugin-hub-backdrop")
            ? "catalog"
            : activeTab;

    document.querySelectorAll(".workbench-rail [data-workbench-tab]").forEach(button => {
        const isActive = button.dataset.workbenchTab === selectedTab;
        button.classList.toggle("workbench-rail__item--active", isActive);
        button.setAttribute("aria-current", isActive ? "page" : "false");
    });
}
