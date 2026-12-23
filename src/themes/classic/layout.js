import { createLayoutMount } from "../layout-mount.js";

const app = document.getElementById("classic-shell");

export const themeDefinition = {
    id: "classic",
    name: "Классическая",
    layout: "classic",
    description: "Понятная навигация и список плагинов рядом с их рабочей консолью.",
    colors: {
        "--bg-primary": "#101722",
        "--bg-secondary": "#182230",
        "--bg-surface": "#202d3c",
        "--bg-surface-hover": "#29394b",
        "--bg-accent": "#30455a",
        "--text-primary": "#edf3fa",
        "--text-secondary": "#afbdcc",
        "--text-muted": "#8191a2",
        "--accent": "#72b7f5",
        "--accent-hover": "#91c9fb",
        "--accent-glow": "#72b7f529",
        "--success": "#67d7a3",
        "--warning": "#f0c36d",
        "--error": "#f27b86",
        "--info": "#72b7f5",
        "--border": "#2a3949",
        "--border-accent": "#43596e"
    }
};

export const classicLayout = createLayoutMount({
    root: app,
    app,
    moves: []
});
