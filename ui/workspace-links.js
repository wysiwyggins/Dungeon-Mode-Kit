/**
 * The "Load…" select on index.html. Picking an option opens the page in its
 * value. Also fills the "Your workspaces" group (#workspace-links) with the
 * prototypes made in the editors, which live in browser storage (OPFS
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

function option(value, text) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    return opt;
}

async function showWorkspaceLinks() {
    const section = document.getElementById('workspace-links');
    if (!section || !navigator.storage?.getDirectory || !window.isSecureContext) return;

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
        section.appendChild(option(`index.html?prototype=${encodeURIComponent(key)}`, playLabel));
        section.appendChild(option(`editors/prototype-editor.html?workspace=${encodeURIComponent(name)}`, `${label} — edit`));
    }
    section.hidden = false;
}

/** Open the picked page; drop focus so game keys (arrows) don't change the selection. */
function wireLoadSelect() {
    const select = document.querySelector('select.links');
    if (!select) return;
    select.addEventListener('change', () => {
        const href = select.value;
        select.blur();
        if (href) window.location.href = href;
    });
    // Coming back via the Back button can restore the last pick; show "Load…" again.
    window.addEventListener('pageshow', () => { select.selectedIndex = 0; });
}

wireLoadSelect();
showWorkspaceLinks().catch(e => console.warn('Workspace list unavailable:', e));
