import client                   from './jmap/Client.mjs';
import ModuleRegistry, {folderOf} from './ModuleRegistry.mjs';
import {download}               from './download.mjs';

/** pusher-js version the classic client sends (sf/rtm views/pusher.js) */
const PROTOCOL = 'protocol=7&client=js&version=8.6.0&flash=false';
/** the presence channel sf/rtm auth.php signs (classic go.rtmPresence) */
const PRESENCE = 'presence-online';

/**
 * @summary Real-time channel of sf/rtm (Sockudo, Pusher protocol), the neo counterpart of the classic
 * sf/rtm Module.js. While sf/rtm is available to the user, the App worker keeps one WebSocket
 * to the configured host, subscribes the user's channel `private-user.<id>` (signed by
 * `go/modules/sf/rtm/auth.php` with the session's CSRF token) and hands every message
 * `[package, module, method, args]` that PHP sends with `\go\modules\sf\rtm\Module::sendMessage()`
 * to the module's `rtm` key in ModuleRegistry.register():
 *
 *     rtm: {
 *         onRescanComplete: args => notify(...)
 *     }
 *
 * Only modules the user has access to receive messages. sf/rtm's own messages are handled here
 * (builtIns): `sendEntityChange` `[entityName, data]` fires `entityChange` `{entityName, data}`
 * for module views (classic added it to go.Db), `download` `{path|url}` saves a JMAP download
 * path or opens an http(s) URL in one window (classic: every tab). The connection is made again after a
 * drop (with a growing delay), on another user (userChanged) and stops on logout.
 *
 * After the user channel it subscribes `presence-online` (classic `go.rtmPresence`): isOnline(userId)
 * tells who is connected and `presenceChange` fires `{added, removed}` (user ids as strings)
 * whenever that set changes. The set is emptied on logout, userChanged and every drop.
 * One instance per App worker: every main window calls start().
 */
class Rtm {
    /** WebSocket class, replaceable in tests */
    WebSocket = globalThis.WebSocket
    /** reconnect delays in ms, the last one repeats */
    retryDelays = [1000, 2000, 5000, 10000, 30000]

    #socket     = null
    #settings   = null
    #userId     = null
    #off        = []
    #retries    = 0
    #retryTimer = null
    #pingTimer  = null
    #pongTimer  = null
    #activity   = 120000
    /** members of presence-online: user id (string) → user_info {id, displayName} */
    #members    = new Map()
    #listeners  = {}
    /** goes up with every stop(): an earlier start() or socket is dropped */
    #generation = 0

    /** handlers of sf/rtm's own messages ['sf', 'rtm', method, args] */
    builtIns = {
        sendEntityChange: ([entityName, data] = []) => entityName && data && this.#fire('entityChange', {entityName, data}),
        download        : args => this.download(args).catch(e => console.error('RTM: download', e))
    }

    /**
     * @summary Stops on logout and connects again for another user of the shared worker
     */
    constructor() {
        client.on('logout', () => this.stop());
        // the session expired: the login screen shows, MainView starts it again after the login
        client.on('unauthorized', () => this.stop());
        client.on('userChanged', () => {
            this.stop();
            this.start()
        })
    }

    /**
     * @summary Whether the socket is open and the user's channel is being subscribed
     * @returns {Boolean}
     */
    get connected() {
        return this.#socket?.readyState === 1
    }

    /**
     * @summary Listens to an event of this class: `presenceChange` with `{added, removed}`,
     * `entityChange` with `{entityName, data}` (pushed by sf/rtm sendEntityChange)
     * @param {String} event
     * @param {Function} fn
     * @returns {Function} removes the listener
     */
    on(event, fn) {
        (this.#listeners[event] ??= new Set()).add(fn);
        return () => this.#listeners[event].delete(fn)
    }

    /**
     * @summary Whether the user is connected to sf/rtm (a member of presence-online)
     * @param {Number|String} userId
     * @returns {Boolean}
     */
    isOnline(userId) {
        return this.#members.has(String(userId))
    }

    /**
     * @summary Connects for the logged-in user when sf/rtm is available and configured.
     * Idempotent: does nothing while it runs for the same user.
     * @returns {Promise<void>}
     */
    async start() {
        let me = this;

        if (!client.user || me.#userId === client.user.id || !ModuleRegistry.isAvailable('sf', 'rtm')) {
            return
        }

        me.#userId = client.user.id;

        const generation = me.#generation,
              settings   = await ModuleRegistry.getSettings('sf', 'rtm').catch(e => {
                  console.error('RTM: settings', e);
                  return null
              });

        if (generation !== me.#generation) {
            return
        }

        // a failed query: the next start() (another window, the next login) tries again
        if (!settings) {
            me.#userId = null;
            return
        }

        if (!settings.appKey || !settings.host) {
            console.warn('RTM: Sockudo settings not configured');
            return
        }

        me.#settings = settings;
        me.#connect()
    }

    /**
     * @summary Closes the connection and cancels a pending reconnect
     */
    stop() {
        let me = this;

        me.#generation++;
        me.#userId   = null;
        me.#settings = null;
        me.#retries  = 0;
        clearTimeout(me.#retryTimer);
        me.#clearTimers();

        const socket = me.#socket;
        me.#socket = null;
        socket?.close();
        me.#setMembers(new Map())
    }

    /**
     * @summary Hands a message to the `rtm` handler of the module it is for
     * @param {Array} message [package, module folder, method, args], the folder as the registry's folderOf()
     * @returns {Boolean} whether a handler took it
     */
    dispatch(message) {
        const [pkg, name, method, args] = Array.isArray(message) ? message : [],
              module = pkg === 'sf' && name === 'rtm' && Object.hasOwn(this.builtIns, method) ? {rtm: this.builtIns} : ModuleRegistry.getModules('rtm').find(m => m.package === pkg && folderOf(m) === name),
              fn     = Object.hasOwn(module?.rtm || {}, method) ? module.rtm[method] : null;

        if (typeof fn !== 'function') {
            this.#settings?.debug && console.log('RTM: no handler for', message);
            return false
        }

        try {
            fn(args)
        } catch (e) {
            console.error(`RTM: ${pkg}/${name} ${method}`, e)
        }

        return true
    }

    /**
     * @summary WebSocket URL of the configured host, wss when forced or the page is https (pusher-js useTLS)
     * @returns {String}
     */
    #url() {
        const s   = this.#settings,
              tls = s.forceTls || globalThis.location?.protocol === 'https:';

        return `${tls ? 'wss' : 'ws'}://${s.host}:${tls ? s.wssPort : s.wsPort}/app/${encodeURIComponent(s.appKey)}?${PROTOCOL}`
    }

    /**
     * @summary Opens the socket; a drop schedules the next attempt
     */
    #connect() {
        let me         = this,
            generation = me.#generation,
            socket     = new me.WebSocket(me.#url());

        me.#socket = socket;
        me.#settings.debug && console.log('RTM: connecting to ' + me.#settings.host + '...');

        // a server that never says connection_established is dropped like a silent one
        socket.onopen    = () => socket === me.#socket && me.#resetActivity();
        socket.onmessage = e => generation === me.#generation && socket === me.#socket && me.#onMessage(e.data);
        socket.onerror   = e => console.error('RTM: connection error', e);
        socket.onclose   = e => {
            if (generation !== me.#generation || socket !== me.#socket) {
                return
            }

            console.warn('RTM: disconnected', e.code);
            me.#socket = null;
            me.#clearTimers();
            me.#setMembers(new Map());

            // 4000: the server wants TLS, try wss at once; 4001-4099: it refuses this client (wrong key,
            // over quota…); 4200-4299: reconnect at once; as pusher-js
            const tlsRequired = e.code === 4000 && !me.#url().startsWith('wss:');

            if (e.code >= 4000 && e.code < 4100 && !tlsRequired) {
                return
            }

            tlsRequired && (me.#settings = {...me.#settings, forceTls: true});

            const delay = tlsRequired || (e.code >= 4200 && e.code < 4300) ? 0 : me.retryDelays[Math.min(me.#retries, me.retryDelays.length - 1)];

            me.#retries++;
            me.#retryTimer = setTimeout(() => generation === me.#generation && me.#connect(), delay)
        }
    }

    /**
     * @summary Sends a Pusher event when the socket is open
     * @param {String} event
     * @param {Object} [data]
     */
    #send(event, data = {}) {
        this.#socket?.readyState === 1 && this.#socket.send(JSON.stringify({event, data}))
    }

    /**
     * @summary Handles a Pusher frame: connection, ping, errors and the user channel's messages
     * @param {String} raw
     * @returns {Promise<void>}
     */
    async #onMessage(raw) {
        let me = this,
            message, data;

        try {
            message = JSON.parse(raw);
            data    = typeof message.data === 'string' ? JSON.parse(message.data) : message.data
        } catch (e) {
            console.warn('RTM: unreadable message', raw);
            return
        }

        me.#resetActivity();

        // the session already belongs to another user before userChanged stops this socket
        if (message.channel === PRESENCE && String(client.session?.userId) !== String(me.#userId)) {
            return
        }

        me.#settings.debug && console.log(`RTM: [${message.channel || 'connection'}] [${message.event}]`, data);

        switch (message.event) {
            case 'pusher:connection_established': {
                me.#retries  = 0;
                // the lower of the server's (seconds) and the setting's (ms) timeout, as pusher-js
                me.#activity = Math.min((data.activity_timeout || 120) * 1000, me.#settings.activityTimeout || 30000);
                me.#resetActivity();
                const socket = me.#socket;
                await me.#subscribe(data.socket_id, 'private-user.' + me.#userId, true);
                // not when the user channel failed and dropped this socket
                socket === me.#socket && socket.readyState === 1 && await me.#subscribe(data.socket_id, PRESENCE, false);
                break
            }
            case 'pusher:ping':
                me.#send('pusher:pong');
                break;
            case 'pusher:error':
                console.error('RTM: error', data);
                break;
            case 'pusher_internal:subscription_succeeded':
                console.log('RTM: subscribed to ' + message.channel);
                message.channel === PRESENCE && me.#setMembers(new Map(Object.entries(data.presence?.hash || {})));
                break;
            case 'pusher_internal:member_added':
                message.channel === PRESENCE && me.#setMembers(new Map(me.#members).set(String(data.user_id), data.user_info));
                break;
            case 'pusher_internal:member_removed':
                if (message.channel === PRESENCE) {
                    const members = new Map(me.#members);
                    members.delete(String(data.user_id));
                    me.#setMembers(members)
                }
                break;
            case 'message':
                // the session already belongs to another user before userChanged stops this socket
                message.channel === 'private-user.' + me.#userId && String(client.session?.userId) === String(me.#userId) && me.dispatch(data)
        }
    }

    /**
     * @summary Takes a new presence member set and fires presenceChange with the difference
     * @param {Map} members
     */
    #setMembers(members) {
        const added   = [...members.keys()].filter(id => !this.#members.has(id)),
              removed = [...this.#members.keys()].filter(id => !members.has(id));

        this.#members = members;
        (added.length || removed.length) && this.#fire('presenceChange', {added, removed})
    }

    /**
     * @summary Calls the listeners of an event; a failing one must not stop the others or a reconnect
     * @param {String} event
     * @param {Object} arg
     */
    #fire(event, arg) {
        this.#listeners[event]?.forEach(fn => {
            try {
                fn(arg)
            } catch (e) {
                console.error('RTM: ' + event + ' listener', e)
            }
        })
    }

    /**
     * @summary The URL an sf/rtm `download` message asks for: an http(s) `url` as is, else the JMAP download
     * path through api/download.php; any other scheme (javascript:, data:) is refused, as in classic
     * @param {Object} args {url} or {path}
     * @returns {String|null}
     */
    downloadUrl({url, path} = {}) {
        if (url) {
            return /^https?:\/\//i.test(url) ? url : null
        }

        return path ? client.apiUrl + 'download.php?blob=' + encodeURIComponent(path) : null
    }

    /**
     * @summary Handles an sf/rtm `download` message in the first window of this worker: a JMAP path or a
     * same-origin URL is saved through the download addon, another origin opens in a new tab without opener
     * (a popup blocker may stop it, as in classic: no user gesture)
     * @param {Object} args {url} or {path}, plus `name` (unused: the server names the file)
     * @returns {Promise<void>}
     */
    async download(args) {
        const url      = this.downloadUrl(args || {}),
              // shortcut: the first window, not the last focused one; upgrade when users run several tabs
              windowId = Object.keys(Neo.apps || {})[0];

        if (!url || !windowId) {
            url || console.warn('RTM: download rejected', args);
            return
        }

        !args.url || new URL(url).origin === globalThis.location?.origin
            ? await download(windowId, url)
            : await Neo.Main.windowOpen({url, windowId, windowName: '_blank', windowFeatures: 'noopener,noreferrer'})
    }

    /**
     * @summary Signs a channel for this socket through sf/rtm auth.php and subscribes it
     * @param {String} socketId
     * @param {String} channel
     * @param {Boolean} required a failure drops the socket to reconnect; otherwise it is only logged
     * @returns {Promise<void>}
     */
    async #subscribe(socketId, channel, required) {
        let me     = this,
            socket = me.#socket;

        try {
            const response = await fetch(client.baseUrl + 'go/modules/sf/rtm/auth.php', {
                method     : 'POST',
                credentials: 'same-origin',
                headers    : {'X-CSRF-Token': client.csrfToken || ''},
                body       : new URLSearchParams({socket_id: socketId, channel_name: channel})
            });

            if (!response.ok) {
                throw new Error(response.status + ' ' + response.statusText)
            }

            // a presence channel is signed together with the member's channel_data
            const {auth, channel_data} = await response.json();

            // a signature is only valid for the socket it was asked for
            socket === me.#socket && me.#send('pusher:subscribe', channel_data ? {channel, auth, channel_data} : {channel, auth})
        } catch (e) {
            console.error('RTM: subscription to ' + channel + ' failed', e);
            // reconnect (with the growing delay) rather than stay connected without the user channel
            required && socket === me.#socket && socket.close()
        }
    }

    /**
     * @summary Pings after a quiet activity timeout; no answer within the pong timeout drops the socket
     */
    #resetActivity() {
        let me = this;

        me.#clearTimers();
        me.#pingTimer = setTimeout(() => {
            me.#send('pusher:ping');
            me.#pongTimer = setTimeout(() => me.#socket?.close(), me.#settings?.pongTimeout || 10000)
        }, me.#activity)
    }

    /**
     * @summary Cancels the ping and pong timers
     */
    #clearTimers() {
        clearTimeout(this.#pingTimer);
        clearTimeout(this.#pongTimer)
    }
}

export default new Rtm();
