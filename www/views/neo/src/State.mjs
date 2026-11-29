import client from './jmap/Client.mjs';

/**
 * Component state in the browser's localStorage, as JSON under GOUI's key "state-<id>"
 * when no user is logged in and for names that stay in this browser.
 *
 * Like the classic GO.state.HttpProvider the state also follows the user to another browser: setState()
 * sends it to the server (core/Webclient/saveState, table neo_state) after SERVER_DELAY, the client
 * reads it with the session into `session.neoState` (core/Webclient/getState), and getState() prefers that copy over localStorage.
 *
 * The local copy of a state that goes to the server is per user ("state-user-<userId>-<id>"), so another
 * login in the same browser never reads it.
 *
 * The App worker has no localStorage: it goes through neo's LocalStorage main thread addon.
 */
const prefix = 'state-',
      SERVER_DELAY = 2000,
      // names the server takes (ClientState::NAME_PATTERN, MAX_VALUE_BYTES, MAX_PER_CALL)
      SERVER_ID = /^[A-Za-z0-9_.:\/-]{1,190}$/,
      SERVER_MAX_BYTES = 65535,
      SERVER_MAX_PER_CALL = 100,
      // per-browser markers: the module tabs (moduleTabs.mjs LAST_STATE, own server copy) and the
      // sf/workspaces tabs a window had last
      LOCAL_ONLY = ['go-module-tabs-last-', 'go-workspaces-last-'];

// name → JSON text, or null to remove the server copy; of pendingUser
let pending     = Object.create(null),
    pendingUser = null,
    timer       = null,
    // one request at a time, so an older value never overwrites a newer one
    sending     = Promise.resolve();

/**
 * The logged-in user, null while the shared worker switches accounts (the session of the next
 * account is there before its user): state is never stored for the wrong account
 * @returns {Number|null}
 */
function currentUserId() {
    const id = client.session?.userId;

    return id && client.user?.id === id ? id : null
}

/**
 * @summary A session without its user: the shared worker is switching accounts (logged out: no session).
 * @returns {Boolean}
 */
function switching() {
    return !!client.session && !currentUserId()
}

/**
 * The session's copy of the server state (core/Webclient/getState, read by Client#setSession())
 * @param {Object|null} session
 * @returns {Object|null} name → JSON text
 */
function serverValues(session) {
    if (!session) {
        return null
    }

    if (!session.neoState || Array.isArray(session.neoState)) {
        session.neoState = {}
    }

    return session.neoState
}

/**
 * @param {String} id
 * @returns {Boolean}
 */
function onServer(id) {
    return SERVER_ID.test(id) && id !== '__proto__' && !LOCAL_ONLY.some(p => id.startsWith(p))
}

/**
 * Sends the queued state now, after the request on its way. A batch that fails is queued again
 * (unless a newer value came) and goes with the next change.
 * @returns {Promise<void>}
 */
export function flushServerState() {
    const values = pending,
          userId = pendingUser,
          names  = Object.keys(values);

    clearTimeout(timer);
    timer   = null;
    pending = Object.create(null);

    if (names.length) {
        sending = sending.then(async () => {
            for (let i = 0; i < names.length; i += SERVER_MAX_PER_CALL) {
                // another account meanwhile: never store this user's state as theirs
                if (currentUserId() !== userId) {
                    return
                }

                const chunk = names.slice(i, i + SERVER_MAX_PER_CALL);

                try {
                    await client.call('core/Webclient/saveState', {state: Object.fromEntries(chunk.map(name => [name, values[name]]))});

                    // a window opened meanwhile has a session copy without these
                    const copy = currentUserId() === userId ? serverValues(client.session) : null;

                    copy && chunk.forEach(name => {
                        if (name in pending) {
                            return
                        }

                        if (values[name] === null) {
                            delete copy[name]
                        } else {
                            copy[name] = values[name]
                        }
                    })
                } catch (e) {
                    console.warn('State not stored on the server', e);
                    pendingUser === userId && chunk.forEach(name => {
                        name in pending || (pending[name] = values[name])
                    })
                }
            }
        }).catch(e => console.warn('State not stored on the server', e))
    }

    return sending
}

/**
 * Removes all server state of the user ("Reset windows and grids"; localStorage: Preferences.clearState())
 * @returns {Promise<void>}
 */
export async function resetServerState() {
    const userId = currentUserId();

    clearTimeout(timer);
    timer   = null;
    pending = Object.create(null);

    if (userId) {
        client.session.neoState = {};

        const run = sending.then(() => currentUserId() === userId && client.call('core/Webclient/saveState', {reset: true}));

        // a failed reset must not stop later saves
        sending = run.catch(() => {});
        await run
    }
}

/**
 * @summary The localStorage key of a state: per user for a state the server keeps per user
 * @param {String} id
 * @param {Number|null} userId
 * @returns {String}
 */
function localKey(id, userId) {
    return userId && onServer(id) ? `${prefix}user-${userId}-${id}` : prefix + id
}

async function storage(windowId) {
    return Neo.worker.App.getAddon('LocalStorage', windowId)
}

/**
 * @summary Reads a component state of the logged-in user.
 * @param {String} id
 * @param {String} windowId
 * @returns {Promise<Object>} the server copy, else the local one; {} when nothing is stored
 */
export async function getState(id, windowId) {
    const userId = currentUserId();

    // switching accounts: neither account's state is certain
    if (switching()) {
        return {}
    }

    const server = !userId || !onServer(id) ? undefined :
        pendingUser === userId && id in pending ? pending[id] : serverValues(client.session)[id];

    if (typeof server === 'string') {
        try {
            return JSON.parse(server)
        } catch (e) {
            // invalid JSON: the local copy
        }
    }

    try {
        const {value} = await (await storage(windowId)).readLocalStorageItem({key: localKey(id, userId), windowId});

        return value ? JSON.parse(value) : {}
    } catch (e) {
        // blocked storage or invalid JSON: behave as if nothing was stored
        return {}
    }
}

/**
 * @summary Stores a component state locally and, per user, on the server.
 * @param {String} id
 * @param {Object} state
 * @param {String} windowId
 */
export async function setState(id, state, windowId) {
    const value  = JSON.stringify(state),
          userId = currentUserId();

    if (switching()) {
        return
    }

    if (userId && onServer(id)) {
        // too long for the server: its older copy goes, the local one counts
        const fits = new TextEncoder().encode(value).length <= SERVER_MAX_BYTES;

        // a state of the previous account is not sent
        pendingUser !== userId && (pending = Object.create(null));
        pendingUser = userId;
        pending[id] = fits ? value : null;

        if (fits) {
            serverValues(client.session)[id] = value
        } else {
            delete serverValues(client.session)[id]
        }

        clearTimeout(timer);
        timer = setTimeout(flushServerState, SERVER_DELAY)
    }

    try {
        await (await storage(windowId)).updateLocalStorageItem({key: localKey(id, userId), value, windowId})
    } catch (e) {
        console.warn('Could not save state', id, e)
    }
}

/**
 * GOUI sizes are in dp: 1dp = .1rem and <html> font-size is --density (8.64px on desktop;
 * the mobile density only applies to the card layout, which has no splitters)
 * @param {String} windowId
 * @returns {Promise<Number>} px per dp
 */
export async function dpSize(windowId) {
    const style   = await Neo.main.DomAccess.getComputedStyle({id: 'document.body', style: '--density', windowId}),
          density = parseFloat(style['--density']);

    return (density || 8.64) / 10
}
