/**
 * The "Load…" select on index.html. Picking a prototype (an option with
 * data-prototype) loads it into the game on this page through loadLevel
 * (main.js); any other option opens the page in its value. Also fills the
 * "Your workspaces" group (#workspace-options) with the prototypes made in the editors, which live in browser storage (OPFS
 * dmk/workspaces/, see editors/scripts/workspace.js): one option to play each
 * and one to edit it, with a note when it has a saved game (dmk/saves/, see
 * core/saved-games.js). The group is shown only when there's at least one workspace.
 *
 * Reads only: nothing is created in storage just by opening the page.
 */

import { WORKSPACE_PREFIX } from '../core/workspace-playtest.js';

/** A folder under the storage root, or null if it doesn't exist yet. */
async function existingDirectory(path) {
    let dir = await navigator.storage.getDirectory();
    try {
        for (const part of path) dir = await dir.getDirectoryHandle(part);
        return dir;
    } catch {
        return null;
    }
}

async function entryNames(dir, kind) {
    const names = [];
    if (!dir) return names;
    for await (const [name, handle] of dir.entries()) {
        if (handle.kind === kind) names.push(name);
    }
    return names.sort();
}

/** The workspace's display name from its prototype.json, or null. */
async function displayName(workspaces, name) {
    try {
        const dir = await workspaces.getDirectoryHandle(name);
        const file = await (await dir.getFileHandle('prototype.json')).getFile();
        return JSON.parse(await file.text()).name || null;
    } catch {
        return null;
    }
}

function option(value, text, prototype = null) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    if (prototype) opt.dataset.prototype = prototype;
    return opt;
}

async function showWorkspaceLinks() {
    const group = document.getElementById('workspace-options');
    if (!group || !navigator.storage?.getDirectory || !window.isSecureContext) return;

    const workspaces = await existingDirectory(['dmk', 'workspaces']);
    const names = await entryNames(workspaces, 'directory');
    if (!names.length) return;
    const saves = new Set(await entryNames(await existingDirectory(['dmk', 'saves']), 'file'));

    for (const name of names) {
        const key = WORKSPACE_PREFIX + name;
        const title = await displayName(workspaces, name);
        let label = title || name;
        if (title && title !== name) label += ` (${name})`;
        const playLabel = saves.has(`${encodeURIComponent(key)}.json`) ? `${label} — game in progress` : label;
        group.appendChild(option(key, playLabel, key));
        group.appendChild(option(`editors/prototype-editor.html?workspace=${encodeURIComponent(name)}`, `${label} — edit`));
    }
    group.hidden = false;
}

/**
 * Load the picked prototype in place, or open the picked page. Drop focus so
 * game keys (arrows) don't change the selection.
 */
function wireLoadSelect() {
    const select = document.querySelector('select.load-menu');
    if (!select) return;
    select.addEventListener('change', async () => {
        const picked = select.selectedOptions[0];
        select.blur();
        const prototype = picked?.dataset.prototype;
        if (prototype) {
            select.selectedIndex = 0;
            // Before the game has started there's nothing to swap out, so open it fresh.
            if (window.engine && window.loadLevel) await window.loadLevel(prototype);
            else window.location.href = `index.html?prototype=${encodeURIComponent(prototype)}`;
        } else if (picked?.value) {
            window.location.href = picked.value;
        }
    });
    // Coming back via the Back button can restore the last pick; show "Load…" again.
    window.addEventListener('pageshow', () => { select.selectedIndex = 0; });
}

wireLoadSelect();
showWorkspaceLinks().catch(e => console.warn('Workspace list unavailable:', e));
