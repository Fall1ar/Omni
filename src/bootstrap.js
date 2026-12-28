const overlayRoot = document.getElementById("theme-overlays");

async function loadMarkup(path, root) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(`Не удалось загрузить ${path}: HTTP ${response.status}`);
    }

    const template = document.createElement("template");
    template.innerHTML = await response.text();
    root.append(template.content);
}

try {
    await loadMarkup("core/overlays.html", overlayRoot);
    await import("./main.js");
} catch (error) {
    document.body.textContent = `Не удалось загрузить интерфейс Omni: ${error.message || error}`;
    throw error;
}