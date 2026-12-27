/* =========================================================================
   proto-guided.js — guided mode for new blank prototypes
   -------------------------------------------------------------------------
   A workspace made with New… → Blank prototype opens in guided mode: instead
   of every section at once, the form asks one question at a time and shows a
   section only once the answers it depends on are in. See
   docs/GUIDED_PROTOTYPE.md.

   Guided state is editor state, not prototype data, so it lives in
   localStorage (dmk.guided.<workspace>), never in the workspace: an exported
   zip, a duplicate or a server copy can't carry it. Ending guided mode
   (Finish or Show all settings) removes the key for good.

   Classic script in the shared global scope; loaded after proto-sections.js
   and before proto-workspace.js. renderForm() calls renderGuidedForm().
   ========================================================================= */
"use strict";

const Guided = (() => {
    const PREFIX = 'dmk.guided.';
    function get(name) {
        if (!name) return null;
        try { return JSON.parse(localStorage.getItem(PREFIX + name)); } catch { return null; }
    }
    function write(name, g) { localStorage.setItem(PREFIX + name, JSON.stringify(g)); }
    return {
        get,
        start(name) { write(name, { answers: {} }); },
        end(name) { localStorage.removeItem(PREFIX + name); },
        answer(name, id, value) {
            const g = get(name);
            if (!g) return;
            g.answers[id] = value;
            write(name, g);
        },
    };
})();

function isGuided() {
    return !!(state.protoName && state.proto && Guided.get(state.protoName));
}
function guidedAnswers() {
    const answers = Guided.get(state.protoName)?.answers || {};
    if (answers.inhabitants === 'new') answers.inhabitants = 'library';   // was a separate answer once
    return answers;
}

let guidedChanging = null;      // id of a step reopened with Change
let guidedApplying = false;     // an async apply() is writing; ignore more clicks
let guidedJustAnswered = null;  // id of the step answered this render, to open what it reveals

/* One sentence per generator, from the Map generator type tooltip. */
const GEN_TYPE_HINTS = {
    dungeon: 'Rooms and corridors, with loops and secret doors.',
    palladian: 'A symmetrical villa around a central sanctum. Good for a boss floor.',
    infernal: 'Caverns full of lava.',
    digger: 'Simple rooms and corridors.',
    cellular: 'Winding natural caves.',
    uniform: 'Evenly spread rooms, no walls or doors.',
    rogue: 'A grid of rooms, no walls or doors.',
    arena: 'One big empty box.',
    divided_maze: 'A maze.',
    icey_maze: 'A twisty maze.',
    eller_maze: 'A long, regular maze.',
};

/* ---------------------------------------------------------------------
   Steps
   Each step is { id, question, applies(a), choices(a) | fields(body),
   apply(value) (may be async; return false to cancel), isAnswered(), summary(a),
   current(a) (the answer the data amounts to, which wins over the stored one),
   reveal(a) -> [<details> sections shown under the answered step] }.
   `a` is the answers object.
   --------------------------------------------------------------------- */
const isLevel = a => a.kind === 'level';

const GUIDED_STEPS = [
    {
        id: 'kind',
        question: 'What are you making?',
        choices: () => [
            { value: 'level', label: 'A playable level', hint: 'A place the player explores: one level or several floors.' },
            { value: 'cutscene', label: 'A cutscene', hint: 'Frames drawn in Tiled, played like a flipbook before or between levels.' },
        ],
        apply(v) {
            const p = state.proto;
            if (v === 'cutscene') { if (!p.cutscene) p.cutscene = { flipbook: '', skippable: true }; }
            else delete p.cutscene;
        },
    },
    {
        id: 'name',
        question: 'What’s it called?',
        fields(body) {
            const p = state.proto;
            body.appendChild(fieldRow('Name', p, 'name', { tip: 'Shown to the player when it loads.' }));
            const tip = 'Intro text shown when the level loads.';
            const ta = el('textarea', { rows: 3, title: tip });
            ta.value = p.description || '';
            ta.addEventListener('input', () => {
                if (ta.value === '') delete p.description; else p.description = ta.value;
                commit();
            });
            body.appendChild(el('div', { class: 'field-row' }, labelEl('Description', tip), ta));
        },
        summary: () => state.proto.name || '(unnamed)',
        reveal(a) {
            if (a.kind !== 'cutscene') return [];
            const { det } = sectionCutscene();
            det.querySelector('.section-body').appendChild(fieldRow('Frame time (ms)', state.proto, 'turn_speed',
                { type: 'number', min: 1, tip: 'How long each frame shows, in milliseconds.' }));
            return [det];
        },
    },
    {
        id: 'floors',
        applies: isLevel,
        question: 'How many floors?',
        choices: () => [
            { value: 'one', label: 'One level', hint: 'A single, self-contained level.' },
            { value: 'several', label: 'Several floors', hint: 'A dungeon the player goes down through, floor by floor.' },
        ],
        apply(v) {
            const p = state.proto;
            if (v === 'several') { if (p.floors == null) p.floors = 3; }
            else { delete p.floors; delete p.biomes; delete p.floor_plan; delete p.levels; }
        },
        summary: a => a.floors === 'several' ? `${state.proto.floors ?? '?'} floors` : 'One level',
        reveal(a) {
            if (a.floors !== 'several') return [];
            const { det, body } = section('Floors');
            body.appendChild(fieldRow('floors', state.proto, 'floors', { type: 'number', min: 2,
                tip: 'How many floors the dungeon has.' }));
            return [det];
        },
    },
    {
        id: 'maps',
        applies: isLevel,
        question: 'Where do the maps come from?',
        choices: a => [
            { value: 'tiled', label: 'Drawn in Tiled', hint: 'You draw each map in Tiled and upload it here. You can upload later.' },
            { value: 'generated', label: 'Generated', hint: 'A new map is made each time the game is played.' },
            a.floors === 'several'
                ? { value: 'mix', label: 'Some of each', hint: 'Drawn maps for some floors, generated maps for the rest.' }
                : null,
        ].filter(Boolean),
        apply(v) {
            const p = state.proto;
            if (v !== 'tiled' || !p.map_generator) return;
            const tuned = Object.keys(p.map_generator.options || {}).length > 0;
            if (tuned && !window.confirm('Drawn maps don’t use the map generator. Remove its settings?')) return false;
            delete p.map_generator;
        },
        reveal: a => (a.maps === 'tiled' || a.maps === 'mix') ? [sectionMaps().det] : [],
    },
    {
        id: 'generator',
        applies: a => isLevel(a) && (a.maps === 'generated' || a.maps === 'mix'),
        question: 'What kind of map should be generated?',
        choices: () => GEN_TYPES.map(type => ({ value: type, label: type, hint: GEN_TYPE_HINTS[type],
            group: WALL_BUILDING_GEN_TYPES.includes(type) ? 'Full maps' : 'Open floor only' })),
        current: () => state.proto.map_generator?.type,
        apply(v) {
            const p = state.proto;
            if (!p.map_generator) p.map_generator = { type: v, options: {} };
            else p.map_generator.type = v;
        },
        // The answer alone isn't enough: choosing Drawn in Tiled since then
        // removed the generator.
        isAnswered: () => !!state.proto.map_generator?.type,
        summary: () => state.proto.map_generator.type,
        reveal: () => [sectionMapGenerator(state.proto).det],
    },
    {
        id: 'player',
        applies: isLevel,
        question: 'Who does the player play?',
        choices: () => [
            { value: 'default', label: 'The default adventurer', hint: 'The kit’s own player character. It has no stats, so no health or hunger to manage.' },
            { value: 'dungeon', label: 'Rodney, from The Dungeon', hint: 'A roguelike hero with health, hunger and combat stats: strength, accuracy and defense. Starts with a butter knife, torches and spikes.' },
            { value: 'own', label: 'Your own', hint: 'Make a player actor for this prototype in the actor editor.' },
            { value: 'hero', label: 'Nobody: it plays itself', hint: 'An automated hero explores, fights and tries to win while you watch.' },
        ],
        current: guidedPlayer,
        apply: guidedSetPlayer,
        summary: a => ({
            default: 'The default adventurer',
            dungeon: 'Rodney, from The Dungeon',
            own: state.protoActors.player ? 'Your own' : 'Your own (not made yet)',
            hero: 'Nobody: an automated hero',
        })[guidedPlayer(a)],
        reveal(a) {
            const who = guidedPlayer(a);
            if (who === 'default') return [];
            const { det, body } = section('Player');
            body.appendChild(el('div', { class: 'hint-inline' }, who === 'hero'
                ? 'The hero is this prototype’s “player” actor. Edit it to change its looks, stats and starting items.'
                : who === 'dungeon'
                    ? 'This prototype has its own copy of Rodney. Editing it won’t change The Dungeon.'
                : state.protoActors.player
                    ? 'This prototype has its own player actor.'
                    : 'An actor with the key “player” replaces the default adventurer in this prototype.'));
            if (who === 'dungeon') body.appendChild(guidedDungeonPlayerNotes());
            body.appendChild(editorLinkButton('actor-editor.html',
                state.protoActors.player ? { actor: 'player' } : { new: 'player' },
                !state.protoActors.player ? 'Make the player' : who === 'hero' ? 'Edit the hero' : 'Edit the player'));
            if (a.maps !== 'generated') {
                body.appendChild(el('div', { class: 'hint-inline' },
                    'On a map drawn in Tiled, the player starts wherever you place them.'));
            }
            return [det];
        },
    },
    {
        id: 'sight',
        applies: isLevel,
        question: 'What can the player see?',
        choices: () => VISIBILITY,   // biome-sections.js
        current: () => visibilityOf(state.proto.mechanics),
        apply: v => setVisibility(state.proto.mechanics || (state.proto.mechanics = {}), v),
        reveal() {
            if (visibilityOf(state.proto.mechanics) === 'everything') return [];
            const { det, body } = section('Explored places');
            body.appendChild(rememberExploredLine(state.proto.mechanics));
            return [det];
        },
    },
    {
        id: 'viewport',
        // Only when the map is bigger than the screen; see guidedMapTooBig().
        applies: a => isLevel(a) && guidedMapTooBig(),
        question: 'If the map is bigger than the screen, should the view scroll?',
        choices: () => [
            { value: 'whole', label: 'Show the whole map', hint: 'The game shows every tile, even if some don’t fit the window.' },
            { value: 'scroll', label: 'Scroll a smaller view', hint: 'The game shows part of the map and follows the player.' },
        ],
        apply(v) {
            const m = state.proto.mechanics || (state.proto.mechanics = {});
            if (v === 'scroll') {
                if (m.viewport_width == null) m.viewport_width = 40;
                if (m.viewport_height == null) m.viewport_height = 40;
            } else {
                delete m.viewport_width; delete m.viewport_height;
            }
        },
        reveal(a) {
            if (a.viewport !== 'scroll') return [];
            const m = state.proto.mechanics;
            const { det, body } = section('View size');
            body.appendChild(fieldGrid(
                fieldRow('width', m, 'viewport_width', { type: 'number', min: 1, tip: 'Visible columns.' }),
                fieldRow('height', m, 'viewport_height', { type: 'number', min: 1, tip: 'Visible rows.' }),
            ));
            return [det];
        },
    },
    {
        id: 'win',
        applies: isLevel,
        question: 'How is it won?',
        choices: a => [
            { value: 'item', label: 'Find an item', hint: 'The Amulet of Yendor, or an item you choose.' },
            { value: 'exit', label: 'Reach the exit', hint: 'Take the stairway down and out of the last floor.' },
            { value: 'conditions', label: 'Meet conditions', hint: 'Holding, wearing, killing or collecting things.' },
            { value: 'none', label: 'No win', hint: 'The game goes on until the player dies.' },
        ].filter(Boolean),
        apply(v) {
            const p = state.proto;
            delete p.win_conditions;
            if (v === 'item') {
                if (p.goal_item === null) delete p.goal_item;
                delete p.win_state;   // the engine's default: holding the goal item
            } else if (v === 'exit') {
                p.goal_item = null;
                p.win_state = { via: 'exit' };
            } else if (v === 'conditions') {
                p.goal_item = null;
                if (!p.win_state || p.win_state.via) p.win_state = { conditions: [], message: '' };
            } else {
                p.goal_item = null;
                p.win_state = null;
            }
        },
        reveal(a) {
            const p = state.proto;
            if (a.win === 'item') {
                const { det, body } = section('Goal item');
                body.appendChild(fieldRow('goal_item', p, 'goal_item', { ref: 'item', placeholder: 'amulet (default)',
                    tip: 'The item to find. Leave blank for the Amulet of Yendor.' }));
                body.appendChild(el('div', { class: 'hint-inline' }, a.floors === 'several'
                    ? 'It’s placed on the last floor. The player wins by carrying it back up and out through floor 1.'
                    : 'It’s placed somewhere on the level. The player wins by picking it up.'));
                return [det];
            }
            if (a.win === 'exit' && p.win_state) {
                const { det, body } = section('Exit');
                body.appendChild(el('div', { class: 'hint-inline' }, a.floors === 'several'
                    ? 'The last floor gets a stairway down. Taking it wins.'
                    : 'The level gets a stairway down. Taking it wins.'));
                body.appendChild(subTitle('Before they can leave (optional)',
                    'Conditions that must all be true before the exit lets the player out.'));
                body.appendChild(winConditionsEditor(p.win_state, 'conditions'));
                body.appendChild(fieldRow('message', p.win_state, 'message', { tip: 'Shown to the player when they win.' }));
                return [det];
            }
            if (a.win === 'conditions' && p.win_state) {
                const { det, body } = section('Win conditions');
                body.appendChild(el('div', { class: 'hint-inline' }, 'The player wins once all of these are true.'));
                body.appendChild(winConditionsEditor(p.win_state, 'conditions'));
                body.appendChild(fieldRow('message', p.win_state, 'message', { tip: 'Shown to the player when they win.' }));
                return [det];
            }
            return [];
        },
    },
    {
        id: 'inhabitants',
        applies: isLevel,
        question: 'Who lives here?',
        choices: a => [
            { value: 'nobody', label: 'Nobody', hint: 'No creatures appear at random.' },
            { value: 'library', label: 'Choose creatures', hint: 'Pick the kit’s creatures or make your own, and how often each appears.' },
            (a.floors === 'several' && a.maps !== 'tiled')
                ? { value: 'biomes', label: 'Ramp by depth with biomes', hint: 'Biomes choose what appears on each floor, getting harder as the player goes down.' }
                : null,
        ].filter(Boolean),
        apply(v) {
            const p = state.proto;
            if (v !== 'biomes' && Array.isArray(p.floor_plan)) {
                if (p.floor_plan.length && !window.confirm('Remove the biome plan?')) return false;
                delete p.floor_plan;
            }
            if (v === 'nobody') delete p.random_actors;
            else if (v === 'biomes') { if (!Array.isArray(p.floor_plan)) p.floor_plan = []; }
            else if (!p.random_actors) p.random_actors = {};
        },
        reveal(a) {
            const p = state.proto;
            if (a.inhabitants === 'biomes') return [sectionBiomePlan().det];
            if (a.inhabitants !== 'library') return [];
            if (!p.random_actors) p.random_actors = {};
            const { det, body } = section('Creatures');
            body.appendChild(el('div', { class: 'hint-inline' },
                'Each creature has a chance to appear and a count range.'
                + (a.maps !== 'generated' ? ' On a map drawn in Tiled you can also place creatures by hand.' : '')));
            body.appendChild(editorLinkButton('actor-editor.html', { new: 'actor' }, 'Make a new creature'));
            body.appendChild(spawnEditor(p, 'random_actors', 'actor', { creaturesOnly: true }));
            return [det];
        },
    },
    {
        id: 'treasure',
        applies: isLevel,
        question: 'What can be found?',
        choices: () => [
            { value: 'nothing', label: 'Nothing', hint: 'No items appear at random.' },
            { value: 'specific', label: 'Specific items', hint: 'Pick items and how often each appears.' },
            { value: 'categories', label: 'Random treasure by category', hint: 'Potions, scrolls, weapons… weighted, with a number of items per floor.' },
        ],
        apply(v) {
            const p = state.proto;
            if (v !== 'specific') delete p.random_items;
            if (v !== 'categories') { delete p.item_catalog; delete p.item_budget; }
            if (v === 'specific' && !p.random_items) p.random_items = {};
            if (v === 'categories' && !p.item_catalog) {
                p.item_catalog = { potion: { weight: 50 } };
                if (!p.item_budget) p.item_budget = { base: 2, extra_chance: 40, max_extra: 3 };
            }
        },
        reveal(a) {
            const p = state.proto;
            if (a.treasure === 'categories') {
                const { det } = sectionItemCatalog();
                det.querySelector('.section-body').prepend(
                    editorLinkButton('item-editor.html', { new: 'item' }, 'Make a new item'));
                return [det];
            }
            if (a.treasure !== 'specific') return [];
            if (!p.random_items) p.random_items = {};
            const { det, body } = section('Items');
            body.appendChild(el('div', { class: 'hint-inline' },
                'Each item has a chance to appear and a count range. A category (potion, scroll…) rolls a random one of its kind.'));
            body.appendChild(editorLinkButton('item-editor.html', { new: 'item' }, 'Make a new item'));
            body.appendChild(spawnEditor(p, 'random_items', 'item'));
            return [det];
        },
    },
    {
        id: 'hazards',
        applies: isLevel,
        question: 'Any hazards or puzzles?',
        choices: () => [
            { value: 'none', label: 'None', hint: 'No traps, fungus or switch puzzles.' },
            { value: 'some', label: 'Choose some', hint: 'Hidden traps, fungus patches, and lever-and-gate puzzles.' },
        ],
        apply(v) {
            if (v === 'none') { delete state.proto.traps; delete state.proto.fungus; delete state.proto.switch_puzzles; }
        },
        reveal(a) {
            if (a.hazards !== 'some') return [];
            const { det, body } = section('Hazards and puzzles');
            trapsSwitchesBody(state.proto, body);
            return [det];
        },
    },
    {
        id: 'touches',
        applies: isLevel,
        question: 'Finishing touches?',
        choices: () => [
            { value: 'skip', label: 'Skip for now', hint: 'You can set these after Finish.' },
            { value: 'now', label: 'Set them now', hint: 'Sound, speed, linked prototypes, floor tiles and variables.' },
        ],
        summary: a => a.touches === 'now' ? 'Set below' : 'Skipped',
        reveal(a) {
            if (a.touches !== 'now') return [];
            const p = state.proto;
            const { det, body } = section('Presentation');
            body.appendChild(selectRow('Loaded sound', p, 'loaded_sound', state.soundIds,
                { tip: 'Played once when the level finishes loading.' }));
            body.appendChild(fieldRow('Turn speed (ms)', p, 'turn_speed', { type: 'number', min: 1,
                tip: 'Milliseconds per turn tick. Lower is faster. Default 50.' }));
            body.appendChild(fieldRow('Next prototype', p, 'next_level', { ref: 'prototype',
                tip: 'Loaded when the player goes down from the last floor.' }));
            body.appendChild(fieldRow('Last prototype', p, 'previous_level', { ref: 'prototype',
                tip: 'Reached by going back up the entrance stairway.' }));
            body.appendChild(fieldRow('Intro cutscene', p, 'intro_cutscene', { ref: 'prototype',
                tip: 'A cutscene prototype played before this level begins.' }));
            const out = [det];
            // A drawn map supplies its own floor tiles.
            if (a.maps !== 'tiled') out.push(sectionDefaultFloor(p).det);
            out.push(sectionVoidTile(p).det, sectionVariables().det);
            return out;
        },
    },
];

/* A `player` with an AI personality. One that states none keeps the base player's. */
function isSelfPlaying(player) {
    return !!player.personality && player.personality !== 'player';
}

/* How the Dungeon player's stats work. No starting values: those can be edited. */
function guidedDungeonPlayerNotes() {
    const notes = [
        ['Hunger', 'Nutrition runs down every turn, faster with more strength. Warnings appear as it gets low, then starving brings fainting and nausea, and at zero the player dies. Eating restores it, so include food when you choose what can be found.'],
        ['Health', 'Heals a little each turn, and each point healed uses a point of nutrition.'],
        ['Strength', 'Scales the damage the player deals. 10 is normal, and Rodney starts at half that.'],
        ['Accuracy', 'The percent chance to hit, before the target’s defense.'],
        ['Defense', 'Each point makes the player a little harder to hit. Armor adds to it.'],
    ];
    return el('ul', { class: 'hint-inline' },
        ...notes.map(([name, text]) => el('li', {}, el('strong', {}, name + ': '), text)));
}

/* Who plays, from the workspace's actors.json: 'hero' for an AI-run `player`,
   'dungeon' for one copied from The Dungeon (edited or not), 'own' for any
   other `player` (or one still to be made), else 'default'.
   undefined until the step is answered. */
function guidedPlayer(answers) {
    const player = state.protoActors.player;
    if (player) return isSelfPlaying(player) ? 'hero' : answers.player === 'dungeon' ? 'dungeon' : 'own';
    if (answers.player === undefined) return undefined;
    return answers.player === 'own' ? 'own' : 'default';
}

/* Make actors.json match the player answer. Returns false if cancelled. */
async function guidedSetPlayer(value) {
    const existing = state.protoActors.player;
    if (value === 'default') {
        if (!existing) return;
        if (!window.confirm('This prototype’s own player actor will be deleted. Use the default adventurer?')) return false;
        await Workspace.removeEntry('actors.json', 'player');
        delete state.protoActors.player;
    } else {
        let player;
        if (value === 'dungeon') {
            if (existing) {
                // Already Rodney: keep any edits.
                if (guidedPlayer(guidedAnswers()) === 'dungeon') return;
                if (!window.confirm('This prototype’s own player actor will be replaced. Use Rodney from The Dungeon?')) return false;
            }
            player = (await fetchJSON('../prototypes/dungeon/actors.json')).player;
            if (!player) throw new Error('The Dungeon’s player couldn’t be loaded');
        } else if (value === 'hero') {
            player = structuredClone(existing || {
                ...state.baseActors.player,
                stats: { health: 10 },
                default_items: ['torch'],
            });
            const attributes = { ...player.attributes };
            // Room to pick up the goal, whatever it starts with.
            const slots = attributes.inventory ?? state.baseActors.player?.attributes?.inventory ?? 0;
            const slotsNeeded = (player.default_items?.length || 0) + 1;
            attributes.inventory = existing ? Math.max(slots, slotsNeeded) : 10;
            player.attributes = attributes;
            if (!isSelfPlaying(player)) player.personality = 'hero';
        } else {
            if (!existing || !isSelfPlaying(existing)) return;
            player = structuredClone(existing);
            player.personality = 'player';
        }
        await Workspace.putEntry('actors.json', 'player', player);
        state.protoActors.player = player;
    }
    rebuildMergedIds();
}

/* A button that opens another editor on this workspace, in its own tab. */
function editorLinkButton(page, params, label) {
    const q = new URLSearchParams({ workspace: state.protoName, ...params });
    return el('a', { class: 'add-btn', href: `${page}?${q}`, target: '_blank' }, label);
}

/* Is floor 1's map bigger than the screen at the game's tile size (20×30 css
   px)? Uses the uploaded map.tmj, else the generator's size (30×30 when unset,
   the Architect default). Unknown (no map drawn yet) counts as no. */
const GAME_TILE_CSS = { width: 20, height: 30 };
function guidedMapTooBig() {
    const p = state.proto;
    let size = state.mapFiles.get('map.tmj');
    if (!size?.width && p.map_generator) {
        const o = p.map_generator.options || {};
        size = { width: o.map_width || 30, height: o.map_height || 30 };
    }
    if (!size?.width || !size?.height) return false;
    // Room the game page leaves for the map: minus the sidebar and header.
    const roomW = window.innerWidth - 320;
    const roomH = window.innerHeight - 120;
    return size.width * GAME_TILE_CSS.width > roomW || size.height * GAME_TILE_CSS.height > roomH;
}

/* ---------------------------------------------------------------------
   Rendering
   --------------------------------------------------------------------- */
function guidedChoices(step, a) {
    return step.choices ? step.choices(a) : [];
}

/* The step's answer: what the data says if the step can tell, else what was
   picked. The stored pick alone goes stale when another editor changes things. */
function guidedValue(step, answers) {
    return step.current ? step.current(answers) : answers[step.id];
}

function guidedIsAnswered(step, a) {
    if (a[step.id] === undefined) return false;
    const v = guidedValue(step, a);
    if (step.isAnswered && !step.isAnswered(a)) return false;
    // A choice that no longer applies (Some of each after going back to one
    // floor) doesn't count.
    if (step.choices && !guidedChoices(step, a).some(c => c.value === v)) return false;
    return true;
}

function guidedSummary(step, a) {
    if (step.summary) return step.summary(a);
    return guidedChoices(step, a).find(c => c.value === guidedValue(step, a))?.label || '';
}

function guidedAnswer(step, value) {
    Guided.answer(state.protoName, step.id, value);
    guidedChanging = null;
    guidedJustAnswered = step.id;
    commit();
    render();
}

function guidedStepCard(step, num, a, open) {
    const card = el('div', { class: 'guided-step ' + (open ? 'open' : 'done') });
    const head = el('div', { class: 'guided-step-head' },
        el('span', { class: 'guided-step-number' }, String(num)),
        el('span', { class: 'guided-step-question' }, step.question));
    card.appendChild(head);

    if (!open) {
        head.appendChild(el('span', { class: 'guided-step-summary' }, guidedSummary(step, a)));
        head.appendChild(el('button', { type: 'button', onclick: () => { guidedChanging = step.id; render(); } }, 'Change'));
        return card;
    }

    const actions = el('div', { class: 'guided-step-actions' });
    if (step.fields) {
        const body = el('div', { class: 'guided-step-body' });
        step.fields(body);
        card.appendChild(body);
        actions.appendChild(el('button', { type: 'button', class: 'btn-accent', onclick: () => guidedAnswer(step, true) }, 'Continue'));
    } else {
        const current = guidedValue(step, a);
        let list, group;
        for (const c of guidedChoices(step, a)) {
            if (!list || c.group !== group) {
                group = c.group;
                if (group) card.appendChild(el('div', { class: 'group-title' }, group));
                list = el('div', { class: 'guided-choices' });
                card.appendChild(list);
            }
            list.appendChild(el('button', {
                type: 'button',
                class: 'guided-choice' + (c.value === current ? ' selected' : ''),
                onclick: async () => {
                    if (guidedApplying) return;
                    guidedApplying = true;
                    try {
                        if (step.apply && await step.apply(c.value) === false) return;
                        guidedAnswer(step, c.value);
                    } catch (error) {
                        console.error(error);
                        setStatus('couldn’t save that answer: ' + error.message);
                    } finally {
                        guidedApplying = false;
                    }
                },
            }, el('strong', {}, c.label), c.hint ? el('span', { class: 'guided-choice-hint' }, c.hint) : null));
        }
    }
    if (guidedChanging === step.id) {
        actions.prepend(el('button', { type: 'button', onclick: () => { guidedChanging = null; render(); } }, 'Keep'));
    }
    if (actions.children.length) card.appendChild(actions);
    return card;
}

/* The guided form: answered steps (each followed by what it revealed), then
   the first open step. Later steps wait until it's answered. */
function renderGuidedForm(root) {
    const a = guidedAnswers();
    const steps = GUIDED_STEPS.filter(s => !s.applies || s.applies(a));
    const openIndex = steps.findIndex(s => guidedChanging === s.id || !guidedIsAnswered(s, a));

    root.appendChild(el('div', { class: 'guided-progress' },
        openIndex === -1 ? 'All steps answered.' : `Step ${openIndex + 1} of ${steps.length}`));

    steps.forEach((step, i) => {
        if (openIndex !== -1 && i > openIndex) return;
        const open = i === openIndex;
        root.appendChild(guidedStepCard(step, i + 1, a, open));
        if (open || !step.reveal) return;
        for (const det of step.reveal(a)) {
            if (guidedJustAnswered === step.id) det.setAttribute('open', '');
            root.appendChild(det);
        }
    });
    guidedJustAnswered = null;

    if (openIndex === -1) root.appendChild(guidedEndCard(a));
}

function guidedEndCard(a) {
    const text = a.kind === 'cutscene'
        ? 'Upload the flipbook above, then Finish. Finish shows every setting, and the guided steps won’t come back.'
        : 'That’s every step. Playtest it from the bar above, change any answer, or Finish to see all of this prototype’s settings. The guided steps won’t come back after Finish.';
    return el('div', { class: 'guided-step open' },
        el('div', { class: 'guided-step-body' }, text),
        el('div', { class: 'guided-step-actions' },
            el('button', { type: 'button', class: 'btn-accent', onclick: () => endGuided(false) }, 'Finish')));
}

/* Leave guided mode for good (Finish, or Show all settings with `ask`). */
function endGuided(ask) {
    if (!isGuided()) return;
    if (ask && !window.confirm('Show every setting? The guided steps won’t come back for this prototype.')) return;
    Guided.end(state.protoName);
    guidedChanging = null;
    updateWorkspaceButtons();
    render();
}
