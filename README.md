# Dungeon Mode Kit

## About DMK

DMK is a toolkit for making roguelike games using a javascript library called [ROT.js](https://ondras.github.io/rot.js/hp/) and the free/donation tilemap editor, [Tiled](https://www.mapeditor.org). It grew out of a series of art projects that used a spritesheet of specific tiles and a collection of sounds made by manipulating recordings of a small musical instrument called a sansula. Over time the spritesheet has grown large and more sounds have been added.

The goal is to separate the nuts and bolts javascript needed to make a game with ROT.js from human-readable data that can be tweaked and experimented with. I enjoy designing as a sort of recombinatory play, and I hope to develop a suite of editors that allows for that. Something like [Bitsy](https://www.bitsy.org) or [ZZT](https://zzt.org) for turn-based dungeon games.

--

## Setup

Since DMK isn't hosted yet, the only way to develop a game with it (called a prototype) is to clone it from github and install the associated vendor libraries. Open a terminal in the Dungeon Mode Kit directory and type

```bash
./setup.sh
```

This downloads JavaScript libraries into `lib/` directory. You can load up some sample prototypes in a web browser by serving the folder on localhost (VSCode's Go Live feature works). Opening `index.html` straight from disk (`file://`) won't work, because the editors and playtesting need a real localhost or https address.

## Making Your Own Prototype

The editors save your work in the browser's own storage, in a folder called a workspace. When you're happy with it, you download the workspace as a zip and drop it into `prototypes/`.

1. Open the locally served `index.html` and choose **Prototype Editor** from the Load menu.
2. Click **New…** and start from a blank prototype, one of the existing prototypes, or another workspace. The name you give it becomes its folder name.
3. Use the nav bar at the top of each editor to move between the prototype, actor, item, spell, personality, biome, machine and VFX editors. Each one has a **Save to Workspace** button (Ctrl/Cmd+S), and every editor tab sees the same workspace.
4. Click **Playtest ▸** in the nav bar to play it. Your workspaces are also listed under "Your workspaces" in the index page's Load menu.
5. Maps are made in [Tiled](https://www.mapeditor.org) and uploaded as `.tmj` files in the prototype editor's Maps section. Floors without a map are generated.
6. Click **Download zip** in the prototype editor. Unzip it into `prototypes/` and play it at `index.html?prototype=<name>`. Add the name to `data/prototypes.json` if you want it in the editors' prototype dropdowns. **Import zip…** loads a downloaded zip back into a workspace.

The browser can clear its storage when space runs low, and private windows throw it away when closed, so the downloaded zip is your real save.

Dungeon Mode Kit has a default /data/ folder that contains actors, items, and resources shared by the whole kit. Its prototype folders can contain their own versions of the same data, which either overrides or supplements the default data. The editors treat `data/` as read-only, and save your changes into the workspace.

## Reference Docs

- [GUIDED_PROTOTYPE.md](docs/GUIDED_PROTOTYPE.md) — The step-by-step setup for a new prototype
- [PROTOTYPE.md](docs/PROTOTYPE.md) — Full prototype config reference, map generation, item catalogs
- [MAP.md](docs/MAP.md) — Designer's guide to making maps in Tiled
- [TILES.pdf](docs/TILES.pdf) — Visual index of all tile names
- [TILED_KEY.md](docs/TILED_KEY.md) — Complete reference special tiles that spawn actors when used in a map layer called "wildcards"
- [ACTORS.md](docs/ACTORS.md) — Actor attributes, stats, personalities, behaviors
- [ITEMS.md](docs/ITEMS.md) — What an item is and the ways items act: carried, worn, used, thrown, identified
- [SPELLS.md](docs/SPELLS.md) — Spells cast by staffs, wands, scrolls and monsters: deliveries, effects, allies
- [TYPES.md](docs/TYPES.md) — Reusable actor and item defaults inherited via the `type` attribute
- [ENTITIES.md](docs/ENTITIES.md) — Entities are a base class that other entities inherit from, they can be used on their own for simple decorations
- [BIOMES.md](docs/BIOMES.md) — Depth-ranged bundles of monsters, items, hazards and generators
- [TILE_PATTERNS.md](docs/TILE_PATTERNS.md) — Rule-driven tile painting, authoring patterns from data
- [MOVEMENT.md](docs/MOVEMENT.md) — Order of operations when an actor moves or bumps into a tile
- [EPISTEMOLOGY.md](docs/EPISTEMOLOGY.md) — What the player character can see and know
- [SAVING.md](docs/SAVING.md) — Seed URLs and save/load
- [EDITOR_WORKSPACE.md](docs/EDITOR_WORKSPACE.md) — How editor workspaces, playtesting and zip downloads work
- [IDEAS.md](docs/IDEAS.md) - loose feature and bug notes, will be replaced by a kanban board soon
- [CHANGELOG.md](CHANGELOG.md) — Recent Version history
