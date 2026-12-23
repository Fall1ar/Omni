export function renderPermissionList(container, permissions, documentRef = document) {
    const entries = Array.isArray(permissions)
        ? permissions.filter(permission => typeof permission === "string")
        : [];

    if (entries.length === 0) {
        const emptyMessage = documentRef.createElement("p");
        emptyMessage.textContent = "No permissions declared in the manifest.";
        container.replaceChildren(emptyMessage);
        return;
    }

    const list = documentRef.createElement("ul");
    for (const permission of entries) {
        const item = documentRef.createElement("li");
        item.textContent = permission;
        list.append(item);
    }
    container.replaceChildren(list);
}

export function showPluginPermissionConfirmation(manifest, documentRef = document) {
    return new Promise(resolve => {
        const pluginName = manifest.display_name || manifest.name;
        const backdrop = documentRef.createElement("div");
        backdrop.className = "plugin-permission-backdrop";
        const dialog = documentRef.createElement("section");
        dialog.className = "plugin-permission-dialog";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-labelledby", "plugin-permission-title");

        const title = documentRef.createElement("h2");
        title.id = "plugin-permission-title";
        title.textContent = "Review plugin permissions";
        const description = documentRef.createElement("p");
        description.textContent = `Review the permissions declared by ${pluginName} before importing.`;
        const permissionHeading = documentRef.createElement("h3");
        permissionHeading.textContent = "Permissions";
        const permissionList = documentRef.createElement("div");
        permissionList.className = "plugin-permission-dialog__list";
        renderPermissionList(permissionList, manifest.permissions, documentRef);
        const note = documentRef.createElement("p");
        note.className = "plugin-permission-dialog__note";
        note.textContent = "These are declarations from the plugin manifest; Omni does not enforce them.";

        const actions = documentRef.createElement("footer");
        actions.className = "plugin-permission-dialog__actions";
        const cancelButton = documentRef.createElement("button");
        cancelButton.className = "btn btn--ghost";
        cancelButton.type = "button";
        cancelButton.textContent = "Cancel";
        const importButton = documentRef.createElement("button");
        importButton.className = "btn btn--primary";
        importButton.type = "button";
        importButton.textContent = "Import plugin";
        actions.append(cancelButton, importButton);
        dialog.append(title, description, permissionHeading, permissionList, note, actions);
        backdrop.append(dialog);

        let settled = false;
        const finish = confirmed => {
            if (settled) return;
            settled = true;
            documentRef.removeEventListener("keydown", handleKeydown);
            backdrop.remove();
            resolve(confirmed);
        };
        const handleKeydown = event => {
            if (event.key === "Escape") finish(false);
        };
        cancelButton.addEventListener("click", () => finish(false));
        importButton.addEventListener("click", () => finish(true));
        backdrop.addEventListener("click", event => {
            if (event.target === backdrop) finish(false);
        });
        documentRef.addEventListener("keydown", handleKeydown);
        documentRef.body.append(backdrop);
        cancelButton.focus();
    });
}

export async function confirmPluginImport({
    source,
    collection,
    previewManifest,
    confirmManifest,
    importPlugin
}) {
    const manifest = await previewManifest(source);
    if (!await confirmManifest(manifest)) return false;

    await importPlugin(source, collection);
    return true;
}
