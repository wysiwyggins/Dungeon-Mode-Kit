/**
 * Levels in a stat's `thresholds`: points, as a fraction of its maximum, where
 * something happens (Actor.checkStatLevels).
 */

/** Whether a stat is at or past a level. */
export function isAtLevel(stat, level) {
    const fraction = stat.max > 0 ? stat.current / stat.max : 0;
    return level.above !== undefined ? fraction >= level.above : fraction <= level.below;
}

/** Whether level `a` lies past level `b`: lower for `below`, higher for `above`. */
export function isFurther(a, b) {
    return a.above !== undefined ? a.above > (b.above ?? -1) : a.below < (b.below ?? Infinity);
}

/**
 * Mark the levels stats begin at, so starting there isn't announced as arriving.
 * @param {Object} stats
 * @param {Object} [states] - Active states of an actor restored from a save made
 *   before levels were marked. One a level causes is taken to have come from it, so
 *   it still ends when the stat recovers.
 */
export function markStatLevels(stats, states = {}) {
    for (const stat of Object.values(stats)) {
        for (const level of stat?.thresholds || []) {
            level.active ??= isAtLevel(stat, level) || !!(level.state && states?.[level.state]);
        }
    }
}
