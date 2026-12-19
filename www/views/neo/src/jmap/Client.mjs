/**
 * Group Office JMAP client for the neo.mjs App worker.
 *
 * Auth follows GO's browser model: the HttpOnly cookie set by api/auth.php
 * authenticates every request (same-origin fetch sends it from the worker too),
 * every POST carries the CSRF token from the session. The access token is never
 * stored client-side.
 *
 * Method calls made in the same tick are batched into one api/jmap.php request.
 */
import {userFormat} from '../Format.mjs';
import {setUserTimeZone} from '../DateUtil.mjs';
import {t}          from '../Translate.mjs';

/** Times a set refused with stateMismatch is sent again while the changes of others do not touch its records */
const MAX_RETRIES = 3;

/** User properties the shell keeps in client.user */
export const USER_PROPERTIES = ['id', 'username', 'displayName', 'avatarId', 'dateFormat', 'timeFormat', 'language',
    'start_module', 'theme', 'themeColorScheme', 'isAdmin', 'mute_sound', 'mute_reminder_sound',
    'mute_new_mail_sound', 'confirmOnMove', 'timezone', 'firstWeekday', 'decimalSeparator', 'thousandsSeparator',
    'currency', 'shortDateInList', 'auto_punctuation'];

class Client {
    /** Web root of Group Office, e.g. "/" */
    baseUrl = '/'
    #authDomainsSeq = 0

    /** JMAP session (api/jmap.php GET or api/auth.php login response) */
    session = null
    /** Logged-in core User (USER_PROPERTIES) */
    user = null
    /** Milliseconds a JMAP, legacy or login request may take, like ExtJS Ext.Ajax.timeout (overrides.js); 0: none */
    timeout = 30000

    #csrfToken = null
    #securityToken = null
    #queue = []
    #flushScheduled = false
    #callId = 0
    #listeners = {}
    #sseAbort = null
    #sseTimer = null
    /** 'unauthorized' fired for this session: further expired answers do not reset the login screen again */
    #expiredFired = false
    #sseTypes = new Set()
    #states = {}
    /** entity type → the state the client's data is at, sent as ifInState with Entity/set: moves on the
     * client's own sets too, which #states must not (see #baseState()) */
    #setStates = {}
    /** entity type → Set of states the client's own sets moved past: a late push or check of one must not move #setStates back */
    #passedStates = {}
    /** "entity\nsinceState" → the running Entity/changes call: the stores of one type share it on a push */
    #changeCalls = new Map()

    get apiUrl() {
        return this.baseUrl + 'api/'
    }

    /**
     * The session's CSRF token (go.User.session.CSRFToken), for pages outside the
     * webclient that post to the API themselves, e.g. the PDF editor's viewer
     * @returns {String|null}
     */
    get csrfToken() {
        return this.#csrfToken
    }

    on(event, fn) {
        (this.#listeners[event] ??= new Set()).add(fn);
        return () => this.#listeners[event].delete(fn)
    }

    fire(event, data) {
        this.#listeners[event]?.forEach(fn => {
            // one failing listener must not keep the others from it: a stateChange is not sent twice
            try {
                fn(data)
            } catch (e) {
                console.error(event, e)
            }
        })
    }

    /**
     * Restores the session from the cookie (or remember-me handled by index.php).
     * @returns {Promise<Object|null>} the session, or null when not logged in
     */
    async restoreSession() {
        const response = await this.#fetch(this.apiUrl + 'jmap.php', {credentials: 'same-origin'});

        if (response.status === 401) {
            return null
        }

        if (!response.ok) {
            throw Client.#serverError(response)
        }

        await this.#setSession(await Client.#read(response, 'json'));
        return this.session
    }

    /**
     * @summary Reads the authentication domains of the session again (go.login.DomainCombo.reloadDomains()).
     *
     * After authenticator profiles (IMAP, LDAP servers) changed. Fires 'authDomains' {domains}.
     * @returns {Promise<String[]>}
     */
    async reloadAuthDomains() {
        // an older answer arriving last must not bring back a removed domain
        const seq      = ++this.#authDomainsSeq,
              response = await this.#fetch(this.apiUrl + 'jmap.php', {credentials: 'same-origin'});

        if (!response.ok) {
            throw Client.#serverError(response)
        }

        const domains = (await Client.#read(response, 'json')).auth?.domains || [];

        if (seq !== this.#authDomainsSeq) {
            return domains
        }

        this.session && (this.session.auth = {...this.session.auth, domains});
        this.fire('authDomains', {domains});
        return domains
    }

    /**
     * @param {String} username
     * @param {String} password
     * @param {Boolean} rememberLogin
     * @returns {Promise<{success: Boolean, message?: String}>}
     */
    async login(username, password, rememberLogin=false) {
        return this.#authRequest({username, password, rememberLogin})
    }

    /**
     * Next login step of a user with more authenticators (2FA): the loginToken of
     * login() and the data of the pending authenticators.
     * @param {String} loginToken
     * @param {Object} authenticators e.g. {otpauthenticator: {otp_code: '123456'}}
     * @param {Boolean} rememberLogin
     * @returns {Promise<{success: Boolean, message?: String, loginToken?: String, authenticators?: String[], errors?: Object}>}
     *   errors: authenticator id → {field: {code, description}}
     */
    async authenticate(loginToken, authenticators, rememberLogin=false) {
        return this.#authRequest({loginToken, authenticators, rememberLogin})
    }

    /**
     * POST api/auth.php: 201 logged in, 200/400 with a loginToken: authenticators pending
     * @param {Object} body
     * @returns {Promise<Object>}
     */
    async #authRequest(body) {
        const response = await this.#fetch(this.apiUrl + 'auth.php', {
            method     : 'POST',
            credentials: 'same-origin',
            headers    : {'Content-Type': 'application/json'},
            body       : JSON.stringify(body)
        });

        let data = null;

        try {
            data = await response.json()
        } catch (e) {
            // empty or non-JSON error body; a body cut off by the timeout is a timeout
            if (e?.name === 'TimeoutError') {
                throw Client.#transportError(e)
            }
        }

        if (response.status === 201) {
            delete data.accessToken; // the cookie carries it
            await this.#setSession(data);
            return {success: true}
        }

        // more authenticators (2FA), or their data was wrong (400 with errors)
        if ((response.status === 200 || response.status === 400) && data?.loginToken) {
            return {success: false, loginToken: data.loginToken, authenticators: data.authenticators || [], errors: data.errors || null}
        }

        if (response.status === 503) {
            return {success: false, message: t("Sorry, maintenance mode is enabled and you can't login right now. Please come back later or contact your system administrator")}
        }

        // account disabled, IP filter or allow group: the reason is only in the status text, which HTTP/2 drops
        if (response.status === 403) {
            return {success: false, message: response.statusText ? t('Account disabled') + ': ' + t(response.statusText) : t('Account disabled')}
        }

        return {success: false, message: data?.validationErrors ? t('Wrong username or password.') : (response.statusText || t('Login failed'))}
    }

    async logout() {
        const response = await fetch(this.apiUrl + 'auth.php', {
            method     : 'DELETE',
            credentials: 'same-origin',
            headers    : this.#headers()
        });

        // 401: the session was gone already
        if (!response.ok && response.status !== 401) {
            throw new Error(`Logout failed: ${response.status} ${response.statusText}`)
        }

        this.stopPush();
        this.session    = null;
        this.user       = null;
        this.#csrfToken = null;
        this.#securityToken = null;
        this.fire('logout')
    }

    /**
     * @summary Takes the logged-in user's (changed) properties: the date, time and number formats,
     * the first weekday and the time zone follow (Format.mjs userFormat).
     * @param {Object|null} user User with USER_PROPERTIES
     */
    setUser(user) {
        this.user = user && this.user?.id === user.id ? {...this.user, ...user} : user || null;

        user?.dateFormat && (userFormat.dateFormat = user.dateFormat);
        user?.timeFormat && (userFormat.timeFormat = user.timeFormat);
        // an empty thousands separator is valid ("1234,5")
        ['decimalSeparator', 'thousandsSeparator', 'firstWeekday', 'currency', 'shortDateInList'].forEach(key => {
            user && user[key] != null && (userFormat[key] = user[key])
        });
        user && 'timezone' in user && setUserTimeZone(user.timezone)
    }

    /**
     * @returns {Boolean} the user may manage users (core capability, like go.User.capabilities)
     */
    get mayChangeUsers() {
        return !!this.session?.capabilities?.['go:core:core']?.mayChangeUsers
    }

    /**
     * @returns {Boolean} the user may manage groups (core capability mayChangeGroups)
     */
    get mayChangeGroups() {
        return !!this.session?.capabilities?.['go:core:core']?.mayChangeGroups
    }

    /**
     * @returns {Boolean} the user may manage custom fields (core capability mayChangeCustomFields)
     */
    get mayChangeCustomFields() {
        return !!this.session?.capabilities?.['go:core:core']?.mayChangeCustomFields
    }

    /**
     * @returns {Boolean} the user is in the Admins group (go.User.isAdmin)
     */
    get isAdmin() {
        return !!this.user?.isAdmin
    }

    hasCapability(name) {
        return !!this.session?.capabilities?.[name]
    }

    /**
     * @summary Queues one JMAP method call. Calls made in the same tick share one HTTP request.
     *
     * `headers` are extra request headers (a credential the server reads from a header, sf/bakalari
     * `X-Bakalari-Credentials`): such a call goes in a request of its own, so no other call carries them.
     *
     *     client.call('SfBakalariAccount/connect', params, {headers: {'X-Bakalari-Credentials': encoded}})
     *
     * `origin`, with an Entity/set: the store or component that made the change and already shows it (see the
     * 'change' event).
     * @param {String} method e.g. "Note/get"
     * @param {Object} args
     * @param {Object} [options] {headers, origin}
     * @returns {Promise<Object>} the method response arguments
     */
    call(method, args={}, {headers=null, origin=null}={}) {
        return new Promise((resolve, reject) => {
            const call = {method, args, id: 'c' + (++this.#callId), resolve, reject, origin, headers};

            if (headers) {
                this.#send([call], headers);
                return
            }

            this.#enqueue(call)
        })
    }

    /**
     * @summary Queues a call for the next request (one per tick).
     * @param {Object} call
     */
    #enqueue(call) {
        this.#queue.push(call);

        if (!this.#flushScheduled) {
            this.#flushScheduled = true;
            queueMicrotask(() => this.#flush())
        }
    }

    /**
     * Entity/query + Entity/get in one request using a result reference.
     * @returns {Promise<{list: Object[], total: Number, ids: String[]}>}
     */
    async queryGet(entity, {filter, sort, position=0, limit, properties, queryArgs: extra}={}) {
        // extra Entity/query arguments (classic store baseParams, e.g. {viewType: 'combo'})
        const queryArgs = {...extra, filter, sort, position, calculateTotal: true};

        if (limit) {
            queryArgs.limit = limit
        }

        // both calls are queued in the same tick → one request
        const id     = 'c' + (this.#callId + 1),
              query  = this.call(entity + '/query', queryArgs),
              get    = this.call(entity + '/get', {'#ids': {resultOf: id, path: '/ids'}, properties}),
              [q, g] = await Promise.all([query, get]);

        this.#baseState(entity, g.state);

        // state: what the list is at, for GO.data.JmapStore's own change check. Unknown when the type changed between
        // the query and the get (another request committed in between): the ids may be older than the get's state
        return {list: g.list, total: q.total, ids: q.ids, state: q.queryState === undefined || q.queryState === g.state ? g.state : undefined}
    }

    /**
     * @summary Entity/query alone (ids, total, queryState), as queryGet() asks it.
     * @param {String} entity
     * @param {Object} [opts] {filter, sort, position, limit, queryArgs}
     * @returns {Promise<Object>} the query response
     */
    query(entity, {filter, sort, position=0, limit, queryArgs: extra}={}) {
        return this.call(entity + '/query', {...extra, filter, sort, position, calculateTotal: true, ...limit ? {limit} : {}})
    }

    /**
     * @summary Entity/changes since a state (GOUI AbstractDataSource updateFromServer()); calls running for the same
     * entity and state are shared, so the stores of a type ask once per push.
     * @param {String} entity
     * @param {String} sinceState
     * @returns {Promise<{created: String[], updated: String[], destroyed: String[], newState: String}>} rejects on
     * cannotCalculateChanges and when not all changes fit in one answer (hasMoreChanges): the caller reloads
     */
    changes(entity, sinceState) {
        const key = entity + '\n' + sinceState;

        if (!this.#changeCalls.has(key)) {
            const promise = this.call(entity + '/changes', {sinceState}).then(changes => {
                if (changes.hasMoreChanges || changes.newState === undefined) {
                    throw Object.assign(new Error('more changes'), {type: 'cannotCalculateChanges'})
                }
                return changes
            });

            this.#changeCalls.set(key, promise);
            promise.catch(() => {}).finally(() => this.#changeCalls.delete(key))
        }

        return this.#changeCalls.get(key)
    }

    async get(entity, ids, properties) {
        const response = await this.call(entity + '/get', {ids, properties});
        this.#baseState(entity, response.state);
        return response.list
    }

    /**
     * @summary Entity/set with errors turned into exceptions (`error.response` holds the set response).
     * @param {String} entity
     * @param {Object} args
     * @param {Object} [origin] the store or component that already shows the change (see call())
     * @returns {Promise<Object>} the set response
     */
    async set(entity, {create, update, destroy, ifInState, '#ifInState': ifInStateRef}, origin = null) {
        const response = await this.call(entity + '/set', {create, update, destroy, ifInState, '#ifInState': ifInStateRef}, {origin}),
              errors   = {...response.notCreated, ...response.notUpdated, ...response.notDestroyed},
              first    = Object.values(errors)[0];

        if (first) {
            // the response tells a partly failed set's updated records
            throw Object.assign(new Error(Client.describeSetError(first)), {response})
        }

        return response
    }

    /**
     * Uploads a file as a JMAP blob (api/upload.php). XMLHttpRequest, not fetch: only XHR
     * reports upload progress. GO.jmap.Uploader adds the queue, size limit and progress UI.
     * @param {File|Blob} file
     * @param {Object} [options]
     * @param {Function} [options.onProgress] called with (loaded, total) bytes
     * @param {AbortSignal} [options.signal] aborts the upload, the promise rejects with an AbortError
     * @returns {Promise<Object>} {blobId, name, size, type}
     */
    upload(file, {onProgress, signal}={}) {
        return new Promise((resolve, reject) => {
            const xhr     = new XMLHttpRequest(),
                  headers = {
                      ...this.#headers(),
                      'Content-Type': file.type || 'application/octet-stream',
                      // RFC 5987, decoded by Request::headerDecode()
                      'X-File-Name' : "UTF-8''" + encodeURIComponent(file.name || 'file')
                  },
                  abort = () => xhr.abort();

            if (signal?.aborted) {
                reject(new DOMException('Upload aborted', 'AbortError'));
                return
            }

            file.lastModified && (headers['X-File-LastModified'] = String(Math.round(file.lastModified / 1000)));

            xhr.open('POST', this.apiUrl + 'upload.php');
            xhr.withCredentials = true;
            Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));

            onProgress && xhr.upload.addEventListener('progress', e => {
                onProgress(e.loaded, e.lengthComputable ? e.total : file.size)
            });

            signal?.addEventListener('abort', abort, {once: true});

            xhr.addEventListener('loadend', () => {
                signal?.removeEventListener('abort', abort)
            });

            xhr.addEventListener('load', () => {
                let body = null;

                try {
                    body = JSON.parse(xhr.responseText)
                } catch (e) {
                    // an HTML error page
                }

                if (xhr.status >= 200 && xhr.status < 300 && body) {
                    resolve(body)
                } else {
                    // upload.php answers 413 with {error: "File exceeds maximum size of … bytes"}
                    reject(new Error(t('Upload failed') + ': ' + (body?.error || `${xhr.status} ${xhr.statusText}`)))
                }
            });

            xhr.addEventListener('error', () => reject(new Error(t('Upload failed'))));
            xhr.addEventListener('abort', () => reject(new DOMException('Upload aborted', 'AbortError')));

            xhr.send(file)
        })
    }

    /**
     * URL of a legacy controller action (index.php?r=...), e.g. a file download
     * @param {String} route e.g. "files/file/download"
     * @param {Object} params
     * @returns {String}
     */
    legacyUrl(route, params={}) {
        const query = new URLSearchParams({r: route, security_token: Client.securityToken(), ...params});
        return this.baseUrl + 'index.php?' + query
    }

    /**
     * The legacy security token (GO.securityToken) of the current session, from the JMAP
     * session response: a login gives the PHP session a new one, so a token rendered with
     * the page is stale after a login in place
     * @returns {String}
     */
    static securityToken() {
        return client.#securityToken || ''
    }

    /**
     * @summary Calls a legacy controller action (GO.request in the ExtJS client)
     * @param {String} route e.g. "files/folder/list"
     * @param {Object|FormData} params form parameters; a FormData is posted as multipart, e.g. with a File for $_FILES
     * @param {Object} [options]
     * @param {String} [options.method='POST'] 'GET' for actions that save on POST and load on GET
     *     (the AbstractModelController update/create forms, e.g. core/cron/update)
     * @param {Number} [options.timeout=this.timeout] milliseconds, 0: none (classic GO.request `timeout`, e.g.
     *     5 minutes for files/folder/compress)
     * @returns {Promise<Object>} the JSON response; success: false becomes an exception with the
     *     response as `error.response`
     */
    async legacy(route, params={}, {method='POST', timeout=this.timeout}={}) {
        const response = await this.#legacyFetch(route, params, method, timeout),
              text     = await Client.#read(response, 'text');

        let data;

        try {
            data = Client.parseLegacyJson(text)
        } catch (e) {
            throw response.ok ? new Error(`${route} failed: ${response.status} ${response.statusText}`) : Client.#serverError(response)
        }

        // legacy controllers answer a session without user with 200 + redirectToLogin, not 401
        if (data.success === false && data.redirectToLogin) {
            throw this.#expired()
        }

        if (!response.ok || data.success === false) {
            const message = data.feedback || data.message;

            // the response goes along, e.g. for its validationErrors
            throw Object.assign(message ? new Error(message) : (response.ok ? new Error(`${route} failed`) : Client.#serverError(response)), {response: data})
        }

        return data
    }

    /**
     * Calls a legacy controller action that answers with something else than JSON,
     * e.g. the XML of summary/rssFeed/proxy
     * @param {String} route
     * @param {Object} params form parameters
     * @returns {Promise<String>} the response body
     */
    async legacyText(route, params={}) {
        const response = await this.#legacyFetch(route, params),
              text     = await Client.#read(response, 'text');

        // a session without user answers 200 with JSON (see legacy())
        if (response.ok && text.trimStart().startsWith('{')) {
            let data = null;

            try {
                data = Client.parseLegacyJson(text)
            } catch (e) {
                // text that only starts like JSON
            }

            if (data?.success === false && data.redirectToLogin) {
                throw this.#expired()
            }
        }

        if (!response.ok) {
            let message = null;

            try {
                const data = Client.parseLegacyJson(text);
                message = data.feedback || data.message
            } catch (e) {
                // not JSON
            }

            throw message ? new Error(message) : Client.#serverError(response)
        }

        return text
    }

    /**
     * The session expired (401, or a legacy redirectToLogin): stops the push, which #setSession() starts
     * again after the next login, and fires 'unauthorized' once per session
     * shortcut: an expired answer to a request of the previous session that arrives after the next login fires again;
     * a per-request session generation if that shows up
     * @returns {Error} to throw
     */
    #expired() {
        if (!this.#expiredFired) {
            this.#expiredFired = true;
            this.stopPush();
            this.fire('unauthorized')
        }

        return new Error('Not authenticated')
    }

    /**
     * @summary Sends a legacy controller request with the session headers.
     * @param {String} route
     * @param {Object|FormData} params form parameters, a FormData as multipart
     * @param {String} [method='POST']
     * @param {Number} [timeout=this.timeout] milliseconds, 0: none
     * @returns {Promise<Response>}
     */
    async #legacyFetch(route, params, method='POST', timeout=this.timeout) {
        const get      = method === 'GET',
              // a FormData goes as multipart (an upload into $_FILES); fetch sets its Content-Type with the boundary
              form     = params instanceof FormData,
              headers  = {...this.#headers(), ...get ? {} : {'Content-Type': 'application/x-www-form-urlencoded'}, 'X-Requested-With': 'XMLHttpRequest'};

        form && delete headers['Content-Type'];

        // an upload (FormData) may take longer than a request: ExtJS forms had no timeout there either
        const response = await this.#fetch(get ? this.legacyUrl(route, params) : this.legacyUrl(route), {
            method,
            credentials: 'same-origin',
            // the session needs the CSRF token like JMAP (else Access denied); as an AJAX
            // request GO answers errors with JSON instead of its HTML exception page
            headers,
            ...get ? {} : {body: form ? params : new URLSearchParams(params)}
        }, form ? 0 : timeout);

        if (response.status === 401) {
            throw this.#expired()
        }

        return response
    }

    /**
     * Legacy controllers may put JavaScript functions into their JSON ("startjs:...:endjs",
     * e.g. a file's open handler) which ExtJS evaluates. They become null here.
     * @param {String} text
     * @returns {Object}
     */
    static parseLegacyJson(text) {
        try {
            return JSON.parse(text)
        } catch (e) {
            // fall through: remove function literals outside strings
        }

        let out = '', i = 0, inString = false;

        while (i < text.length) {
            const c = text[i];

            if (inString) {
                out += c;
                c === '\\' ? (out += text[++i]) : c === '"' && (inString = false);
                i++;
                continue
            }

            if (c === '"') {
                inString = true
            } else if (text.startsWith('function', i)) {
                // skip to the matching closing brace of the function body
                let depth = 0, j = text.indexOf('{', i), str = false;

                for (; j < text.length; j++) {
                    const d = text[j];

                    if (str) {
                        d === '\\' ? j++ : (d === str && (str = false))
                    } else if (d === '"' || d === "'") {
                        str = d
                    } else if (d === '{') {
                        depth++
                    } else if (d === '}' && --depth === 0) {
                        break
                    }
                }

                out += 'null';
                i = j + 1;
                continue
            }

            out += c;
            i++
        }

        return JSON.parse(out)
    }

    static describeSetError(error) {
        if (error.validationErrors) {
            return Object.entries(error.validationErrors)
                .map(([field, e]) => `${field}: ${e.description || e.code}`)
                .join('\n')
        }

        return error.description || error.type || t('Save failed')
    }

    /**
     * Server-Sent Events for the given entity types. GO sends "state" events with
     * a map of entity name → state, plus "ping". EventSource can't be used in all
     * worker setups consistently, so the stream is read with fetch.
     * The types of all calls within a short while go into one stream: a page that sets up many stores
     * would else abort and open a stream per store.
     * @param {String[]} types entity names, e.g. ["Note", "NoteBook"]
     */
    watch(types) {
        const before = this.#sseTypes.size;
        types.forEach(t => this.#sseTypes.add(t));

        if (this.#sseTypes.size !== before) {
            clearTimeout(this.#sseTimer);
            this.#sseTimer = setTimeout(() => this.#startPush(), 100)
        }
    }

    stopPush() {
        clearTimeout(this.#sseTimer);
        this.#sseAbort?.abort();
        this.#sseAbort = null
    }

    async #startPush() {
        this.stopPush();

        if (!this.session?.eventSourceUrl) {
            return
        }

        const abort = this.#sseAbort = new AbortController(),
              // POST body as the 26 client: the names in the query string hit the request line limit (414)
              body  = JSON.stringify([...this.#sseTypes]);

        let retry = 0;

        while (!abort.signal.aborted) {
            try {
                const token    = this.#csrfToken,
                      response = await fetch(this.apiUrl + 'sse.php', {
                    method     : 'POST',
                    body,
                    credentials: 'same-origin',
                    headers    : {...this.#headers(), Accept: 'text/event-stream'},
                    signal     : abort.signal
                });

                // a 401 for the token of a session another tab replaced meanwhile: retry with the new one
                if (response.status === 401 && token === this.#csrfToken) {
                    this.#expired();
                    return
                }

                if (!response.ok || !response.body) {
                    throw new Error('SSE ' + response.status)
                }

                // no reload after a reconnect: the stream's first event has the current states, #applyStates()
                // fires stateChange only for the types that changed meanwhile (the server ends every stream
                // after PushDispatcher::MAX_LIFE_TIME)
                retry = 0;
                await this.#readEvents(response.body, abort.signal)
            } catch (e) {
                if (abort.signal.aborted) {
                    return
                }
                console.warn('GO push connection lost, reconnecting', e)
            }

            retry++;
            await new Promise(r => setTimeout(r, Math.min(30000, 1000 * 2 ** Math.min(retry, 5))))
        }
    }

    async #readEvents(body, signal) {
        const reader  = body.pipeThrough(new TextDecoderStream()).getReader();
        let   buffer  = '';

        while (!signal.aborted) {
            const {value, done} = await reader.read();

            if (done) {
                return
            }

            buffer += value;

            let end;

            while ((end = buffer.indexOf('\n\n')) > -1) {
                const block = buffer.slice(0, end);
                buffer = buffer.slice(end + 2);
                this.#onEvent(block)
            }
        }
    }

    #onEvent(block) {
        let event = 'message', data = '';

        block.split('\n').forEach(line => {
            if (line.startsWith('event:')) {
                event = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
                data += line.slice(5).trim()
            }
        });

        if (event !== 'state' || !data) {
            return
        }

        this.#applyStates(JSON.parse(data), true)
    }

    /**
     * @summary Asks the server for the current state of entity types (`<Entity>/get {ids: []}`) and fires
     * 'stateChange' as a push would for those that moved: the stores showing them reload. For a pull to refresh,
     * where the push connection may have missed a change (phone asleep, connection lost).
     * @param {String[]} entities
     * @returns {Promise<String[]>} the entity types that changed; rejects when no type could be read
     */
    async checkState(entities) {
        const before  = entities.map(entity => this.#states[entity]),
              // allSettled: a type the user may not read must not hide the change of another
              results = await Promise.allSettled(entities.map(entity => this.call(entity + '/get', {ids: []}))),
              states  = {};

        // offline: the pull failed, it did not find the list up to date
        if (results.length && results.every(({status}) => status === 'rejected')) {
            throw results[0].reason
        }

        // a push that moved a type meanwhile is newer than this answer
        results.forEach(({value}, i) => value?.state !== undefined && this.#states[entities[i]] === before[i] &&
            (states[entities[i]] = value.state));

        return this.#applyStates(states)
    }

    /**
     * @summary Moves the known states to the server's and fires 'stateChange' for the types that changed.
     * @param {Object} states entity type => state
     * @param {Boolean} [push] from the push connection: the sent state moves with the next Entity/get answer, the
     * state of a push can differ from the one a JMAP request gives (the SSE process keeps an old ACL part of an ACL
     * entity's state, GO core `PushDispatcher::checkChanges()`), and the server compares ifInState with the latter
     * @param {Object|null} [origin] the origin of the own set that moved the states (#followOwnSet()), in the event
     * @returns {String[]} the changed types
     */
    #applyStates(states, push = false, origin = null) {
        const changed = [];

        // only pushes and checks move known states (see #baseState()); a type never fetched yet
        // has no store to reload
        Object.entries(states).forEach(([entity, state]) => {
            // the lists reload on stateChange: the client's data is at this state now, unless an own set
            // already moved past it (a push or check that answered late)
            // a state an own set moved past (a push or check that answered late): the lists followed the set already,
            // taking it would fire stateChange for it and for the set's state again
            if (this.#passedStates[entity]?.has(state)) {
                return
            }

            if (push) {
                // no state known yet (no get since the login): the push's is better than none
                entity in this.#setStates || (this.#setStates[entity] = state)
            } else {
                this.#setStates[entity] = state
            }

            if (!(entity in this.#states)) {
                this.#states[entity] = state
            } else if (this.#states[entity] !== state) {
                this.#states[entity] = state;
                changed.push(entity)
            }
        });

        changed.length && this.fire('stateChange', origin ? {changed, states, origin} : {changed, states});
        return changed
    }

    /**
     * The state of the first fetch of a type is the baseline the first push is compared
     * with. Later fetches must not move it: a dialog that saves and reads back its entity
     * would take the new state, and the push of its own change would no longer reload the
     * lists showing it.
     * @param {String} entity
     * @param {String} state
     */
    #baseState(entity, state) {
        state !== undefined && !(entity in this.#states) && (this.#states[entity] = state);
        state !== undefined && !(entity in this.#setStates) && (this.#setStates[entity] = state)
    }

    /**
     * @summary Adds ifInState to the Entity/set calls of a request (as GO 26's JmapDataSource): the server
     * refuses the set with stateMismatch when the type changed since the client's data, so a stale client
     * does not overwrite a newer change unnoticed (see #retry()). A later set of the same type in the request takes the
     * state the one before it left (a result reference): it fails when that one failed.
     * @param {Object[]} calls
     */
    #addIfInState(calls) {
        const previous = {};

        calls.forEach(c => {
            const entity = /^(\w+)\/set$/.exec(c.method)?.[1];

            if (!entity || !c.args || typeof c.args !== 'object') {
                return
            }

            const own = c.args.ifInState !== undefined || c.args['#ifInState'] !== undefined;

            if (!own && previous[entity]) {
                c.args       = {...c.args, '#ifInState': {resultOf: previous[entity], path: '/newState'}};
                c.chainedOn  = previous[entity];
                c.autoState  = true
            // only watched types: push keeps their state current, another type's state would refuse every set
            } else if (!own && this.#sseTypes.has(entity) && this.#setStates[entity] !== undefined) {
                c.args      = {...c.args, ifInState: this.#setStates[entity]};
                c.autoState = true
            }

            // names an id of its request (`#…`): a retry in a new request could not resolve it
            c.autoState && (c.namesRef = JSON.stringify({...c.args, '#ifInState': undefined}).includes('"#'));

            // a set without a state (unwatched type) starts no chain
            (c.args.ifInState !== undefined || c.args['#ifInState'] !== undefined) && (previous[entity] = c.id)
        })
    }

    /**
     * @summary The answer of every Entity/get gives the state to send (as GO 26's data source state follows its
     * reads), unless an own set already moved past it: a stale state would refuse the next set as a conflict.
     * @param {Object} call the queued call
     * @param {Object} args the answer
     */
    #afterGet(call, args) {
        const entity = /^(\w+)\/get$/.exec(call.method)?.[1];

        if (entity && args?.state !== undefined) {
            this.#passedStates[entity]?.has(args.state) || (this.#setStates[entity] = args.state)
        }
    }

    /**
     * @summary The sets of a type refused with stateMismatch, with the state the client added (GO 26's
     * JmapDataSource retries the same way): reads what changed since that state, which reloads the lists of the
     * type, and sends the sets again when none of their records changed (a create, or a change to another
     * record), up to MAX_RETRIES times: others may change the type again meanwhile (a busy type such as Comment).
     * Otherwise, or when the changes can't be read, they reject: the user decides. The first set is sent
     * with exactly the state the changes were read to, the others chain on it: an own set in the meantime must not
     * let it pass unchecked.
     * @param {String} entity
     * @param {Object[]} calls the refused calls in request order; the first one carried the state
     * @param {String} conflictText
     */
    async #retry(entity, calls, conflictText) {
        const sinceState = calls[0].args.ifInState;

        try {
            const ids     = calls.flatMap(({args}) => [...Object.keys(args.update ?? {}), ...(args.destroy ?? [])].map(String)),
                  changes = await this.call(entity + '/changes', {sinceState}),
                  touched = new Set([...changes.updated ?? [], ...changes.destroyed ?? []].map(String));

            // an incomplete page's state is only a cursor: the lists reload from the server state
            if (changes.hasMoreChanges || changes.newState === undefined) {
                throw new Error('more changes')
            }

            this.#applyStates({[entity]: changes.newState});

            if (!ids.some(id => touched.has(id))) {
                calls.forEach((c, i) => {
                    const {ifInState, '#ifInState': ref, ...args} = c.args;
                    i === 0 && (args.ifInState = changes.newState);
                    // fresh ids: the chain in the new request must not name a call of the old one
                    this.#enqueue({...c, args, id: 'c' + (++this.#callId), chainedOn: undefined, autoState: true, retried: (c.retried || 0) + 1})
                });
                return
            }
        } catch (e) {
            this.checkState([entity]).catch(e => console.warn('checkState', e))
        }

        calls.forEach(c => c.reject(Object.assign(new Error(conflictText), {type: 'stateMismatch'})))
    }

    /**
     * @summary Follows an Entity/set answer: the state it left when it started from the known one;
     * on stateMismatch reads the server state, which reloads the lists of the type (stateChange).
     * @param {String} method
     * @param {Object} args the answer, or the error arguments
     * @param {Boolean} failed
     */
    #afterSet(method, args, failed) {
        const entity = /^(\w+)\/set$/.exec(method)?.[1];

        if (!entity) {
            return
        }

        if (!failed) {
            // a set that changed nothing (all refused per record) moved past no state
            if (args?.newState !== undefined && args.newState !== args.oldState && args.oldState === this.#setStates[entity]) {
                const passed = this.#passedStates[entity] ??= new Set();

                // the last 50 (a Set keeps insertion order), enough for the pushes still on their way
                passed.size >= 50 && passed.delete(passed.values().next().value);
                passed.add(args.oldState);
                this.#setStates[entity] = args.newState
            }
        } else if (args?.type === 'stateMismatch') {
            this.checkState([entity]).catch(e => console.warn('checkState', e))
        }
    }

    /**
     * @summary Moves the known state of the type to the one an own Entity/set left and fires 'stateChange' as its push
     * would (GOUI DataSourceStore reloads on its data source's change): the lists show an own create, destroy or
     * update right away, also while the push connection is down. A store that patched the change (#fireChange()) is
     * at that state already and reloads nothing, and the push of it brings no change. The sent state moves as with a
     * push: by #afterSet() only, when the set started from it. A type with no known state yet takes the set's oldState
     * first: a first load in the same request as the set may have read before it, and is told so. The event carries the
     * set's `origin` when it has one: a GO.form.Dialog takes a change made from inside it without asking.
     * @param {Object} call the queued call
     * @param {Object} args the answer
     */
    #followOwnSet(call, args) {
        const entity = /^(\w+)\/set$/.exec(call.method)?.[1];

        if (!entity || args?.newState === undefined) {
            return
        }

        entity in this.#states || args.oldState === undefined || (this.#states[entity] = args.oldState);
        this.#applyStates({[entity]: args.newState}, true, call.origin || null)
    }

    /**
     * @summary Fires 'change' after a successful Entity/set (GOUI AbstractDataSource 'change'): {entity, changes:
     * {created, updated, destroyed, oldState, newState}, origin, patches, serverUpdated, sent}. `patches`: per updated id the
     * properties sent with those the server set merged over them (sent ids only); `serverUpdated`: the server's part alone. A
     * GO.data.JmapStore that is the origin, or whose components all belong to it, patches its records instead of
     * reloading.
     * @param {Object} call the queued call
     * @param {Object} args the answer
     */
    #fireChange(call, args) {
        const entity = /^(\w+)\/set$/.exec(call.method)?.[1];

        if (!entity || !args) {
            return
        }

        const sent    = call.args?.update || {},
              updated = args.updated || {},
              patches = {};

        // the ids sent only: an entity the server updated besides them (a related one) has no known patch
        Object.keys(sent).forEach(id => patches[id] = {...sent[id], ...updated[id]});

        try {
            this.fire('change', {
                entity,
                changes: {
                    created  : Object.values(args.created || {}).map(c => c?.id),
                    updated  : Object.keys(updated),
                    destroyed: args.destroyed || [],
                    oldState : args.oldState,
                    newState : args.newState
                },
                origin       : call.origin || null,
                patches,
                // the sent update object itself: a store tells its own save() by it
                sent         : call.args?.update || null,
                serverUpdated: updated
            })
        } catch (e) {
            // a listener must not keep the call from answering
            console.error('change', e)
        }
    }

    /**
     * @summary fetch() with the request timeout; a timeout or an unreachable server rejects with a
     * translated message (Client.#transportError())
     * @param {String} url
     * @param {Object} init fetch options
     * @param {Number} [timeout=this.timeout] milliseconds, 0: none
     * @returns {Promise<Response>}
     */
    async #fetch(url, init, timeout=this.timeout) {
        try {
            return await fetch(url, timeout ? {...init, signal: AbortSignal.timeout(timeout)} : init)
        } catch (e) {
            // fetch() itself rejects with a TypeError only when the request could not be sent
            throw Client.#transportError(e, e instanceof TypeError)
        }
    }

    /**
     * Translated error of a request that timed out or could not be sent (ExtJS Jmap.js, StoreTrait,
     * common.js), titled "Request error"; `transport: true` lets the app show it when no caller catches it
     * @param {Error} e
     * @param {Boolean} [unreachable=false] the request was not sent (no connection)
     * @returns {Error} the translated error, or e itself when it is another error
     */
    static #transportError(e, unreachable=false) {
        if (e?.transport) {
            return e
        }

        const message = e?.name === 'TimeoutError' ? t('The request timed out. The server took too long to respond. Please try again.') :
            unreachable ? t('Failed to send the request to the server. Please check your internet connection.') : null;

        return message ? Object.assign(new Error(message, {cause: e}), {title: t('Request error'), transport: true}) : e
    }

    /**
     * Reads the body of a response; the request timeout can also fire while it is read
     * @param {Response} response
     * @param {String} method 'json' or 'text'
     * @returns {Promise<*>}
     */
    static async #read(response, method) {
        try {
            return await response[method]()
        } catch (e) {
            throw Client.#transportError(e)
        }
    }

    /**
     * A server answer with an HTTP error and no message of its own (ExtJS legacy JsonStore)
     * @param {Response} response
     * @returns {Error}
     */
    static #serverError(response) {
        // without the query: a legacy URL carries the security token
        console.warn('Request failed', String(response.url).split('?')[0], response.status, response.statusText);

        return Object.assign(new Error(t('An error occurred on the webserver. Contact your system administrator and supply the detailed error.')),
            {title: t('Request error'), transport: true, status: response.status})
    }

    #headers() {
        const headers = {'Content-Type': 'application/json'};

        if (this.#csrfToken) {
            headers['X-CSRF-Token'] = this.#csrfToken
        }

        return headers
    }

    /**
     * @summary Takes a new session: its user, neo component state, installed modules and view layouts (core/Webclient/getState), then fires login.
     * @param {Object} session
     * @returns {Promise<void>}
     */
    async #setSession(session) {
        const previousUserId = this.session?.userId;

        this.#expiredFired = false;

        this.#csrfToken     = session.CSRFToken;
        this.#securityToken = session.securityToken;
        delete session.CSRFToken;
        delete session.securityToken;
        // the same user again (another tab): keep the old copy until the new one is read
        if (previousUserId === session.userId) {
            session.neoState         = this.session.neoState;
            session.installedModules = this.session.installedModules;
            session.viewLayouts      = this.session.viewLayouts
        }
        this.session = session;
        // another tab of the same user keeps the data of this one: keep its states, or the first push would
        // take a foreign change without a stateChange and the next set would send it
        if (previousUserId !== session.userId) {
            this.#states       = {};
            this.#setStates    = {};
            this.#passedStates = {}
        }

        // one request; the state is in place before setUser() lets State.mjs read it
        const [[user], webclientState] = await Promise.all([
            this.get('User', [session.userId], USER_PROPERTIES),
            // without it components fall back to localStorage
            this.call('core/Webclient/getState').catch(() => ({}))
        ]);

        session.neoState         = webclientState.state ?? {};
        session.installedModules = webclientState.installedModules ?? session.installedModules ?? [];
        // layouts of views for everyone (src/ViewLayout.mjs)
        session.viewLayouts      = webclientState.viewLayouts ?? session.viewLayouts ?? {};
        this.setUser(user);

        // another tab of this browser logged in as someone else (shared worker)
        if (previousUserId && previousUserId !== session.userId) {
            this.fire('userChanged', session)
        }

        // push stops on logout; restart it for the watched types
        if (this.#sseTypes.size && !this.#sseAbort) {
            this.#startPush()
        }

        this.fire('login', session)
    }

    /**
     * @summary Sends the queued calls in one request.
     * @returns {Promise<void>}
     */
    #flush() {
        const calls = this.#queue;
        this.#queue = [];
        this.#flushScheduled = false;
        return this.#send(calls)
    }

    /**
     * @summary Posts calls in one request and settles each call's promise.
     * @param {Object[]} calls
     * @param {Object|null} [headers] extra request headers; they don't replace the session's
     */
    async #send(calls, headers=null) {
        let responses;

        this.#addIfInState(calls);

        // header names are case-insensitive: an extra "content-type" must not join the session's Content-Type
        const session = this.#headers(),
              taken   = new Set(Object.keys(session).map(name => name.toLowerCase())),
              extra   = Object.fromEntries(Object.entries(headers || {}).filter(([name]) => !taken.has(name.toLowerCase())));

        try {
            const response = await this.#fetch(this.apiUrl + 'jmap.php', {
                method     : 'POST',
                credentials: 'same-origin',
                headers    : {...extra, ...session},
                body       : JSON.stringify(calls.map(c => [c.method, c.args, c.id]))
            });

            if (response.status === 401) {
                throw this.#expired()
            }

            if (!response.ok) {
                throw Client.#serverError(response)
            }

            responses = await response.json();

            // a proxy or PHP notice page can answer 200 with other JSON: every call must still settle
            // args may be any JSON (a count method answers a number), the method and the call id are strings
            if (!Array.isArray(responses) || !responses.every(r => Array.isArray(r) && typeof r[0] === 'string' && typeof r[2] === 'string')) {
                throw new Error(t('Malformed response from the server'))
            }
        } catch (e) {
            // the timeout can also fire while the body is read
            const error = Client.#transportError(e);
            calls.forEach(c => c.reject(error));
            return
        }

        const byId      = {},
              conflicts = new Set(),
              retries   = new Map(),
              // refused call id → id of the set that carried the state (the root of its chain)
              retrying  = new Map();
        const conflictText = t('Someone else changed this data meanwhile, so your change was not saved. Check the current data and save again.');
        responses.forEach(([method, args, id]) => byId[id] = {method, args});

        calls.forEach(c => {
            const r = byId[c.id];

            if (!r) {
                c.reject(new Error('No response for ' + c.method))
            } else if (r.method === 'error') {
                // type: JMAP error type, e.g. 'unauthorized'
                // only strings: a message object would throw in new Error() and leave the other calls pending
                // a chained set fails with invalidResultReference when the set before it failed: a conflict only when that one was
                const conflict = r.args?.type === 'stateMismatch' || (conflicts.has(c.chainedOn) && r.args?.type === 'invalidResultReference'),
                      text     = conflict
                    ? conflictText
                    : [r.args?.message, r.args?.type].find(v => typeof v === 'string' && v) || 'JMAP error';

                conflict && conflicts.add(c.id);

                // a state the client added and refused at most MAX_RETRIES times: #retry() decides. Not a set chained on one
                // that is not retried (a caller's own state), with extra headers, or naming an id of this request
                if (conflict && c.autoState && (c.retried || 0) < MAX_RETRIES && !c.headers && !c.namesRef && (!c.chainedOn || retrying.has(c.chainedOn))) {
                    // per chain: two chains of a type in one request (a resend and a new set) sent different states
                    const root = c.chainedOn ? retrying.get(c.chainedOn) : c.id;

                    retrying.set(c.id, root);
                    retries.has(root) ? retries.get(root).push(c) : retries.set(root, [c]);
                    return
                }

                this.#afterSet(c.method, r.args, true);
                c.reject(Object.assign(new Error(text), {type: r.args?.type}))
            } else {
                this.#afterSet(c.method, r.args, false);
                this.#afterGet(c, r.args);
                this.#fireChange(c, r.args);
                this.#followOwnSet(c, r.args);
                c.resolve(r.args)
            }
        });

        // the first of each chain carried the state: a chained one joins only the retry of the set it chains on
        retries.forEach(refused => this.#retry(/^(\w+)\//.exec(refused[0].method)[1], refused, conflictText))
    }
}

const client = new Client();

export default client;
