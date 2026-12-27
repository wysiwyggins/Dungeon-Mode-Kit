/**
 * DungeonEngine methods: player headstones. In a prototype with a `score_label`
 * and `headstones`, a player who dies with a new best score can inscribe one,
 * and it stands where they died in later runs. Kept by core/headstones.js.
 */

import { addHeadstone, readHeadstones } from '../../core/headstones.js';
import { Actor } from '../actor/actor.js';

const HEADSTONE_ACTOR = 'player_headstone';

export const DungeonEngineHeadstones = {
    /** Whether the run that just ended may leave a headstone: no controlled actor is left to play on. */
    canInscribeHeadstone() {
        const config = this.currentPrototype?.config;
        return !!(config?.score_label && config.headstones && this.inputManager && this.interfaceManager
            && this.entityManager.getControlledActors().length === 0);
    },

    /**
     * Ask the player who just died for a name and an epitaph, and keep the
     * headstone. `inscribingHeadstone` holds back "any key restarts" meanwhile.
     * The windows open straight from each other's callbacks, not after an await:
     * a phone only raises its keyboard during the tap that asked for it.
     */
    offerHeadstone(player, score) {
        const input = this.inputManager;
        const prototype = this.currentPrototype;
        const stone = {
            score,
            floor: this.currentFloor,
            x: player.x,
            y: player.y,
            width: this.mapManager.width,
            height: this.mapManager.height,
        };
        this.inscribingHeadstone = true;

        const finish = (message = '') => {
            this.inscribingHeadstone = false;
            input.playerDiedAt = performance.now();   // the keys just typed shouldn't restart
            input.showMessage(`${message}Press any key to restart`, { style: 'danger' });
        };
        const keep = (name, epitaph) => {
            const saved = addHeadstone(prototype.name,
                { ...stone, name, epitaph, date: new Date().toISOString() }, prototype.config.headstones.max);
            finish(saved ? 'The headstone is set. \n ' : 'The headstone could not be saved. \n ');
        };
        const askEpitaph = (name) => input.openTextInput({
            prompt: 'Epitaph (optional)',
            maxLength: 60,
            width: 24,
            allowEmpty: true,
            buttons: ['submit', { label: 'None', action: (value, handle) => handle.cancel() }],
            onSubmit: (epitaph) => keep(name, epitaph),
            onCancel: () => keep(name, ''),
        });
        const askName = () => input.openTextInput({
            prompt: 'Name',
            initial: this._lastInscribedName(prototype.name),
            maxLength: 20,
            buttons: ['submit', 'cancel'],
            onSubmit: askEpitaph,
            onCancel: () => finish(),
        });
        this.interfaceManager.showConfirmDialog('A new best. Inscribe a headstone?', askName, () => finish(),
            { primary: 'yes', labels: { yes: '(I)nscribe', no: '(S)kip' } });
    },

    _lastInscribedName(prototypeName) {
        const byDate = readHeadstones(prototypeName)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)));
        return byDate[0]?.name || '';
    },

    /**
     * Stand this floor's headstones where their players died, or on the nearest free
     * tile. The random numbers are put back afterwards, so a seed generates the same
     * run with or without them.
     */
    placeHeadstones() {
        const { config, name } = this.currentPrototype;
        if (!config.score_label || !config.headstones) return;
        const stones = readHeadstones(name).filter(s => s.floor === this.currentFloor);
        const data = this.currentPrototype.getActorData(HEADSTONE_ACTOR);
        if (!stones.length || !data) return;

        const em = this.entityManager;
        const rngState = ROT.RNG.getState();
        for (const stone of stones) {
            const free = this.mapManager.walkableTiles.filter(t =>
                !em.getActorAt(t.x, t.y) && !em.getItemAt(t.x, t.y));
            const tile = this.findFallLandingTile(stone, free);
            if (!tile) break;
            const actor = new Actor(tile.x, tile.y, HEADSTONE_ACTOR, data, this);
            const inscription = `Here lies ${stone.name}. ${stone.score} ${config.score_label}.`
                + (stone.epitaph ? ` "${stone.epitaph}"` : '');
            actor.setAttribute('description', inscription);
            actor.setAttribute('walk_description', inscription);
            em.addEntity(actor);
        }
        ROT.RNG.setState(rngState);
    },
};
