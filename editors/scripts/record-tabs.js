/* =========================================================================
   record-tabs.js — open records (items, actors, …) as tabs above the form
   -------------------------------------------------------------------------
   The page's form shows one record at a time; each tab remembers its own
   unsaved draft, so switching tabs never loses edits. A tab is:
     key       the saved record it points at (null for an unsaved new one)
     draft     the form's state when you left the tab (readForm() output)
     baseline  JSON of the form right after the tab was filled, so a tab with
               edits can be marked unsaved
   Drafts live in memory only; a page reload starts fresh.

   The page supplies the form functions:
     const tabs = RecordTabs.create({
         strip,                 element the tabs render into (.tab-strip)
         form,                  element whose input/change/click/drop events mean
                                "edited" (the form, or a frame holding a palette too)
         readForm,              () => record object from the form
         populateForm,          (key, obj) => fill the form
         clearForm,             () => blank form
         savedRecord,           key => saved object, or undefined
         currentKey,            () => the key field's value
         currentName,           () => the name field's value
         onSwitch,              tab => after the form shows another tab
         newLabel,              label for an unnamed new record ('new item')
     });
   Styles: .tab-strip / .tab / .tab-frame in assets/scss/editors/_widgets.scss.
   ========================================================================= */
const RecordTabs = (() => {
    'use strict';

    function create(opts) {
        const tabs = [];
        let active = null;
        let nextId = 1;

        const snapshot = () => JSON.stringify(opts.readForm());
        // The active tab compares the live form; others compare their draft
        // (a tab with no draft was never edited).
        function isUnsaved(tab) {
            if (tab === active) return snapshot() !== tab.baseline;
            return tab.draft != null && JSON.stringify(tab.draft) !== tab.baseline;
        }

        // Fill the form for `tab` and take its baseline. A tab that has never
        // been filled shows its saved record (or `initial` for a new one).
        function show(tab, initial) {
            active = tab;
            if (tab.draft) opts.populateForm(tab.draftKey ?? tab.key, tab.draft);
            else if (initial) opts.populateForm(tab.key ?? initial.key, initial.obj);
            else if (tab.key != null && opts.savedRecord(tab.key)) opts.populateForm(tab.key, opts.savedRecord(tab.key));
            else opts.clearForm();
            if (tab.baseline == null) tab.baseline = snapshot();
            tab.label = labelFor();
            render();
            if (opts.onSwitch) opts.onSwitch(tab);
        }

        // Remember the active tab's form before the form shows another one.
        function stash() {
            if (!active) return;
            active.draft = opts.readForm();
            active.draftKey = opts.currentKey();
            active.label = labelFor();
        }

        function labelFor() {
            return opts.currentName().trim() || opts.currentKey().trim() || opts.newLabel || 'new record';
        }

        function switchTo(tab) {
            if (tab === active) return;
            stash();
            show(tab);
        }

        function addTab(key, initial) {
            stash();
            const tab = { id: nextId++, key, draft: null, draftKey: null, baseline: null, label: '' };
            tabs.push(tab);
            show(tab, initial);
            return tab;
        }

        /* Switch to the tab already showing saved record `key`, or open one. */
        function open(key) {
            const existing = tabs.find(t => t.key === key);
            if (existing) { switchTo(existing); return existing; }
            return addTab(key);
        }

        /* Always a new tab: Duplicate, New from type (obj), New Blank (obj null). */
        function openNew(key, obj) {
            return addTab(null, obj ? { key, obj } : null);
        }

        /* Close `tab`, asking first if it has unsaved edits. Returns false if
           the user kept it. The last tab can't be closed. */
        function close(tab) {
            if (tabs.length <= 1) return false;
            if (isUnsaved(tab) && !window.confirm(`“${tab.label}” has unsaved changes. Close it anyway?`)) return false;
            const i = tabs.indexOf(tab);
            tabs.splice(i, 1);
            if (tab === active) {
                active = null;
                show(tabs[Math.min(i, tabs.length - 1)]);
            } else {
                render();
            }
            return true;
        }

        /* Drop every tab (the page's record set is changing). Asks once if any
           tab has unsaved edits; returns false if the user cancels. */
        function closeAll() {
            const unsaved = tabs.filter(isUnsaved);
            if (unsaved.length && !window.confirm(
                `Unsaved changes in ${unsaved.map(t => '“' + t.label + '”').join(', ')} will be lost. Continue?`)) return false;
            tabs.length = 0;
            active = null;
            render();
            return true;
        }

        /* The active tab now matches saved record `key` (after a save). */
        function markSaved(key) {
            if (!active) return;
            active.key = key;
            active.draft = null;
            active.baseline = snapshot();
            refreshLabel();
        }

        /* Re-read the active tab's label and unsaved mark (name typed, field edited). */
        function refreshLabel() {
            if (!active) return;
            active.label = labelFor();
            render();
        }

        function render() {
            const strip = opts.strip;
            strip.replaceChildren();
            for (const tab of tabs) {
                const el = document.createElement('div');
                el.className = 'tab' + (tab === active ? ' active' : '');
                el.setAttribute('role', 'tab');
                el.setAttribute('aria-selected', tab === active ? 'true' : 'false');
                el.tabIndex = 0;
                el.title = tab.key ?? 'not saved yet';

                const label = document.createElement('span');
                label.className = 'tab-label';
                label.textContent = tab.label;
                el.appendChild(label);
                if (isUnsaved(tab)) {
                    const dot = document.createElement('span');
                    dot.className = 'unsaved';
                    dot.textContent = '•';
                    dot.title = 'Unsaved changes';
                    el.appendChild(dot);
                }
                if (tabs.length > 1) {
                    const x = document.createElement('button');
                    x.type = 'button';
                    x.className = 'tab-close';
                    x.textContent = '×';
                    x.title = 'Close';
                    x.addEventListener('click', (e) => { e.stopPropagation(); close(tab); });
                    el.appendChild(x);
                }
                el.addEventListener('click', () => switchTo(tab));
                el.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTo(tab); }
                });
                strip.appendChild(el);
            }
        }

        // Any edit in the form can change the active tab's label or unsaved mark.
        let pending = 0;
        const onEdit = () => {
            cancelAnimationFrame(pending);
            pending = requestAnimationFrame(refreshLabel);
        };
        opts.form.addEventListener('input', onEdit);
        opts.form.addEventListener('change', onEdit);
        opts.form.addEventListener('click', onEdit);   // add/remove row buttons
        opts.form.addEventListener('drop', onEdit);    // dragged-in rows (behaviors)

        return { open, openNew, close, closeAll, markSaved, refreshLabel, get active() { return active; } };
    }

    return { create };
})();
