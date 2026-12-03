/**
 * @summary Tracks the one lookup the current selection started (e.g. the rank lookup of a picked crew member). A new
 * run() or drop() makes the previous lookup stale: its `isCurrent()` turns false, so it must not apply its answer, and
 * wait() no longer waits for it, also a wait() already running on it (it moves on to the new lookup, or ends on a
 * drop()).
 * wait() resolves once the current lookup settled: `waited` whether there was one, `ok` false when the lookup it
 * ended on failed (rejected or answered false).
 *
 *     const lookups = latestLookup();
 *     lookups.run(isCurrent => preselect(isCurrent));       // a pick
 *     lookups.drop();                                        // a clear
 *     const {waited, ok} = await lookups.wait(() => alive); // a Save
 *
 * @returns {{run: Function, drop: Function, wait: Function}}
 */
export function latestLookup() {
    let current = null,
        wake    = null,
        changed = new Promise(resolve => wake = resolve);

    // a waiter started on an older lookup re-checks what is current now
    const notify = () => {
        const fire = wake;

        changed = new Promise(resolve => wake = resolve);
        fire()
    };

    return {
        run(start) {
            const entry = {outcome: undefined};
            let settled;

            // set before start(): a wait() that start() itself triggers must have something to await
            entry.done = new Promise(resolve => settled = resolve);
            current    = entry;
            notify();
            // started at once: what the lookup compares against is read at the pick, not a tick later
            entry.promise = new Promise(resolve => resolve(start(() => current === entry)));
            // outcome: true / false once settled; the entry stays current, wait() tells old from new by it
            entry.promise.then(value => entry.outcome = value !== false, () => entry.outcome = false).then(settled);
            return entry.promise
        },
        drop() {
            current = null;
            notify()
        },
        async wait(isAlive = () => true) {
            const result = {waited: false, ok: true};

            // a lookup that ended before this Save was seen already (its error showed): nothing to wait for
            if (!current || current.outcome !== undefined) {
                return result
            }

            while (current && isAlive()) {
                const entry = current;

                result.waited = true;
                entry.outcome === undefined && await Promise.race([entry.done, changed]);

                // a pick or a clear while waiting (also one in the same turn as the answer): what is current decides
                if (current !== entry) {
                    continue
                }

                result.ok = entry.outcome !== false;
                break
            }

            return result
        }
    }
}
