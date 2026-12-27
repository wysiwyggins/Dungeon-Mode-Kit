/**
 * DungeonEngine methods: the hold-to-zoom view (the `magnify` key). Only the
 * display changes: the canvas has twice the resolution it's shown at, so CSS
 * doubles it without blurring, and the scene, viewport and lighting are left
 * alone. UI windows would be magnified too, so they're hidden while it lasts.
 *
 * InputManager starts and stops it, and ignores other input in between.
 */

const MAGNIFY_SCALE = 2;

/**
 * Where to put the canvas on one axis, as a percentage of its size, so that a
 * point is centered without showing past the canvas's edges.
 * @param {number} fraction - The point's position along the axis, 0 to 1
 * @returns {number} From -100 (far edge) to 0 (near edge)
 */
function magnifyOffset(fraction) {
    const offset = 50 - 100 * MAGNIFY_SCALE * fraction;
    return Math.max(-100 * (MAGNIFY_SCALE - 1), Math.min(0, offset));
}

export const DungeonEngineMagnify = {
    /**
     * Zoom in on the player, or on the watched actor when there's no player.
     * @returns {boolean} False when there's nothing to zoom in on yet
     */
    startMagnify() {
        if (this.magnified) return true;
        if (!this.app || !this.renderer || !this.gameplayStarted) return false;
        if (this.renderer.splashActive || this.renderer.winActive) return false;
        if (!this.entityManager?.getPrimaryViewpoint()) return false;

        const app = this.app;
        const canvas = app.view;
        const tick = () => this.updateMagnify();
        this.magnified = { app, canvas, container: canvas.parentElement, tick, hidden: new Set() };

        this.renderer.hideTileHighlight();
        canvas.style.imageRendering = 'pixelated';
        canvas.style.transformOrigin = '0 0';
        // The enlarged canvas would otherwise add scrollbars to the page.
        if (canvas.parentElement) canvas.parentElement.style.overflow = 'hidden';

        this.updateMagnify();
        app.ticker.add(tick);
        return true;
    },

    /** Each frame: follow the actor, and hide any UI that has appeared since. */
    updateMagnify() {
        if (!this.magnified) return;
        if (this.renderer.winActive) {
            this.stopMagnify();
            return;
        }

        const { canvas, hidden } = this.magnified;

        // With nobody left to follow, the view stays where it was.
        const focus = this.entityManager?.getPrimaryViewpoint();
        if (focus) {
            const x = magnifyOffset((focus.x + 0.5 - this.sectionOriginX) / this.viewportWidth);
            const y = magnifyOffset((focus.y + 0.5 - this.sectionOriginY) / this.viewportHeight);
            canvas.style.transform = `translate(${x}%, ${y}%) scale(${MAGNIFY_SCALE})`;

            // Clip to the canvas's normal area: its container can be wider than it is.
            const left = -x / MAGNIFY_SCALE;
            const top = -y / MAGNIFY_SCALE;
            const rest = 100 - 100 / MAGNIFY_SCALE;
            canvas.style.clipPath = `inset(${top}% ${rest - left}% ${rest - top}% ${left}%)`;
        }

        // `renderable` rather than `visible`, which the UI uses for its own hiding.
        for (const sprite of [
            ...(this.interfaceManager?.boxes.values() ?? []),
            ...this.renderer.walkPathSprites,
            ...this.renderer.linePathSprites
        ]) {
            sprite.renderable = false;
            hidden.add(sprite);
        }
    },

    /** Back to the normal view. Safe to call when not zoomed. */
    stopMagnify() {
        if (!this.magnified) return;
        const { app, canvas, container, tick, hidden } = this.magnified;
        this.magnified = null;

        app.ticker?.remove(tick);
        for (const property of ['imageRendering', 'transformOrigin', 'transform', 'clipPath']) {
            canvas.style[property] = '';
        }
        if (container) container.style.overflow = '';
        for (const sprite of hidden) sprite.renderable = true;
    },
};
