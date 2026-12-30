#!/usr/bin/env node
//
// Checks the machine editor's form (editors/scripts/machine-form.js) without a browser.
//
//   node tools/machine-form-check.mjs
//
// For every machine in data/machines.json: opening it changes nothing, retyping what's
// in each field changes nothing, and every choice the form offers gives a machine the
// engine accepts and can be undone. Also checks the Machines section that picks them.
// The page is a small stand-in, so this says nothing about how the form looks.
// Exits 1 if any check fails.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { startEngine, print } from './headless.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const library = JSON.parse(read('data/machines.json'));

// ---- A page with just enough in it ----

class Node {
    constructor(tag) {
        Object.assign(this, { tag, children: [], parentNode: null, listeners: {}, attributes: {}, dataset: {},
            style: {}, className: '', disabled: false, checked: false, title: '', _text: '', _value: '' });
        this.classList = { add: () => {}, remove: () => {}, toggle: () => {} };
    }
    get isConnected() { return true; }
    get value() {
        if (this.tag !== 'select') return this._value;
        return this.children.some(o => o._value === this._value) ? this._value : this.children[0]?._value ?? '';
    }
    set value(v) { this._value = String(v ?? ''); }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    set textContent(text) { this.children = []; this._text = String(text); }
    set innerHTML(html) { this.children = []; this._text = html; }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (['value', 'title', 'type', 'name'].includes(name)) this[name] = String(value);
        if (name === 'open') this.open = true;
    }
    append(...nodes) { for (const n of nodes) this.appendChild(typeof n === 'string' ? Object.assign(new Node('#text'), { _text: n }) : n); }
    appendChild(node) {
        if (node.parentNode) node.parentNode.children = node.parentNode.children.filter(c => c !== node);
        node.parentNode = this;
        this.children.push(node);
        return node;
    }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    insertAdjacentElement(_, node) { node.parentNode = this.parentNode; this.parentNode.children.push(node); }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    fire(type) {
        const event = { target: this, stopPropagation() {}, preventDefault() {} };
        for (let n = this; n; n = n.parentNode) for (const fn of n.listeners[type] ?? []) fn(event);
    }
    all() { return [this, ...this.children.flatMap(c => c.all())]; }
    querySelector(tag) { return this.all().find(n => n.tag === tag); }
    closest(selector) { for (let n = this; n; n = n.parentNode) if (`.${n.className}` === selector) return n; return null; }
}

const page = vm.createContext({
    console, structuredClone, queueMicrotask: () => {},
    document: { createElement: tag => new Node(tag), createTextNode: text => Object.assign(new Node('#text'), { _text: text }),
        getElementById: () => null, body: new Node('body') },
});
const scripts = ['ref-fields', 'proto-widgets', 'machine-widgets', 'machine-form'].map(name => read(`editors/scripts/${name}.js`));
vm.runInContext(`${scripts.join('\n')}
    var state = { mergedMachines: ${JSON.stringify(library)} }, root, draw;
    var isFloor = () => false, commit = () => {}, render = () => draw();
    for (const name of ['actor', 'entity', 'item', 'machine', 'key_machine']) RefFields.define(name, { names: () => [] });
    var openMachine = (def) => { state.machine = def; root = null; draw = () => { root = document.createElement('div'); root.append(...machineSections(def)); }; draw(); };
    var openLevel = (level, inherits) => { draw = () => { root = document.createElement('div'); root.append(sectionMachines(level, inherits).det); }; draw(); };`, page);

// ---- Checks ----

const engine = await startEngine('machine_showcase', { seed: 1 });
const complaint = (def) => engine.entityManager._unknownMachinePart(def);
const failures = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Key order doesn't matter once something has been switched off and on. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
const controls = (test) => page.root.all().filter(test);
const isField = (n) => n.tag === 'input' && ['text', 'number'].includes(n.type);
let tried = 0;

for (const [id, original] of Object.entries(library)) {
    const fail = (text) => failures.push(`${id}: ${text}`);
    const def = structuredClone(original);
    page.openMachine(def);
    if (!same(def, original)) fail('changed by being opened');

    for (const field of controls(isField)) {
        if (field.value === '') continue;
        const before = JSON.stringify(def);
        field.fire('input');
        field.fire('change');
        if (JSON.stringify(def) !== before) fail(`retyping "${field.value}" changed it: ${before} -> ${JSON.stringify(def)}`);
    }

    // Every choice in every dropdown, one at a time, then back.
    const selects = controls(n => n.tag === 'select').length;
    for (let s = 0; s < selects; s++) {
        page.openMachine(structuredClone(original));
        const select = () => controls(n => n.tag === 'select')[s];
        const chosen = select().value;
        for (const option of select().children.filter(o => !o.disabled && o.value !== chosen).map(o => o.value)) {
            page.openMachine(structuredClone(original));
            select().value = option;
            select().fire('change');
            tried++;
            const { machine } = page.state;
            // A name still to be filled in isn't a bad choice.
            const isUnfinished = JSON.stringify(machine).includes('""');
            const wrong = complaint(machine);
            if (wrong && !isUnfinished) fail(`choosing "${option}" over "${chosen}" gives: ${wrong}`);
            if (isUnfinished || !select()) continue;
            select().value = chosen;
            select().fire('change');
            const back = page.state.machine;
            if (!same(sorted(back), sorted(original))) fail(`"${option}" and back to "${chosen}" lost something: ${JSON.stringify(back)}`);
        }
    }

    // Room to area and back, the only-one switch twice, and every remove and add button.
    for (const isToggle of [n => n.type === 'radio', n => n.type === 'checkbox']) {
        page.openMachine(structuredClone(original));
        const count = controls(isToggle).length;
        for (let i = 0; i < count; i++) {
            page.openMachine(structuredClone(original));
            const was = controls(isToggle).map(n => n.checked);
            if (isToggle({ type: 'radio' }) && was[i]) continue;
            const press = (n) => { n.checked = !n.checked; n.fire('change'); };
            press(controls(isToggle)[i]);
            tried++;
            if (complaint(page.state.machine)) fail(`switch ${i}: ${complaint(page.state.machine)}`);
            press(controls(isToggle)[isToggle({ type: 'radio' }) ? was.indexOf(true) : i]);
            if (!same(sorted(page.state.machine), sorted(original))) fail(`switch ${i} and back lost something: ${JSON.stringify(page.state.machine)}`);
        }
    }
    page.openMachine(structuredClone(original));
    const buttons = controls(n => n.tag === 'button').length;
    for (let i = 0; i < buttons; i++) {
        page.openMachine(structuredClone(original));
        const button = controls(n => n.tag === 'button')[i];
        if (button.disabled) continue;
        button.fire('click');
        tried++;
        if (complaint(page.state.machine)) fail(`button ${button.textContent} ${i}: ${complaint(page.state.machine)}`);
    }
}

// A weighted pick: adding, weighing and dropping one, and "any" with changed odds.
{
    const def = { entrance: { kind: 'key', key_held_by: 'any' }, prizes: [{ holds: 'staff' }] };
    page.openMachine(def);
    const expect = (what, value) => { if (!same(def.entrance.key_held_by, value)) failures.push(`key_held_by, ${what}: ${JSON.stringify(def.entrance.key_held_by)}`); };
    const row = () => controls(n => n.className === 'names-row' || n.className === 'field-row names-row')[0];
    const inRow = (test) => row().all().filter(test);
    const add = (name) => {
        const [box] = inRow(n => n.className === 'pick-add');
        box.querySelector('input').value = name;
        box.querySelector('button').fire('click');
    };
    const weigh = (value) => { const [input] = inRow(n => n.type === 'number'); input.value = value; input.fire('input'); };
    const switchTo = (value) => { const [select] = inRow(n => n.tag === 'select'); select.value = value; select.fire('change'); };
    expect('opened', 'any');
    add('thief');
    expect('one added', ['any', 'thief']);
    add('thief');
    expect('the same again', ['any', 'thief']);
    weigh(0);
    expect('never', ['any', { id: 'thief', weight: 0 }]);
    add('crypt');
    switchTo('only');
    expect('only these', [{ id: 'thief', weight: 0 }, 'crypt']);
    weigh('');
    expect('weight cleared', ['thief', 'crypt']);
    switchTo('any');
    inRow(n => n.className === 'remove-btn')[0].fire('click');
    expect('one removed', ['any', 'crypt']);
    inRow(n => n.className === 'remove-btn')[0].fire('click');
    page.openMachine(def);
    if (inRow(n => n.className === 'pick-row').length) failures.push('key_held_by: rows left after removing them all');
}

// The section that picks machines for a level.
const levels = [
    [{}, true], [{}, false], [{ machines: false }, true],
    [{ mechanics: { treasure_room: 40 } }, false], [{ mechanics: { treasure_room: 40 } }, true],
    [{ machines: { chance: 20, from: [{ id: 'locked_vault' }] } }, true],
    [{ machines: [{ count: [1, 2], from: ['locked_vault', { id: 'swamp', weight: 2 }] }, { chance: 5, at_least_every: 3, from: ['lava_moat'] }] }, true],
];
for (const [original, inherits] of levels) {
    const name = JSON.stringify(original);
    const level = structuredClone(original);
    page.openLevel(level, inherits);
    if (!same(level, original)) failures.push(`${name}: changed by being opened`);
    const select = () => controls(n => n.tag === 'select')[0];
    const chosen = select().value;
    for (const value of select().children.map(o => o.value)) {
        select().value = value;
        select().fire('change');
        const isRight = { inherit: level.machines === undefined, none: level.machines === (inherits ? false : undefined), own: !!level.machines }[value];
        if (!isRight || level.mechanics?.treasure_room !== undefined && value !== chosen) failures.push(`${name}: ${value} gives ${JSON.stringify(level)}`);
    }
    const old = structuredClone(original);
    page.openLevel(old, inherits);
    const slider = controls(n => n.type === 'range')[0];
    if (slider) {
        slider.value = 65;
        slider.fire('input');
        const chance = [].concat(old.machines ?? [])[0]?.chance;
        if (chance !== 65 || old.mechanics?.treasure_room !== undefined) failures.push(`${name}: the slider gives ${JSON.stringify(old)}`);
    }
}

print(`${Object.keys(library).length} machines, ${tried} choices tried, ${failures.length} failures`);
for (const failure of failures.slice(0, 25)) print(`  ${failure.slice(0, 600)}`);
process.exit(failures.length ? 1 : 0);
