import client         from '../jmap/Client.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';

/**
 * @summary Tells the server which item the user has open, with User/setActiveItem (GOUI util/ActiveItem.ts).
 *
 * AI assistants connected through the MCP server use it to find out what "this contact" is. Only users who may use
 * business/mcp need it. Calls are buffered, so clicking through a list sends only the item the user stops at; the same
 * item is not sent again within 10 minutes (the server forgets it after 30).
 *
 *     activeItem.set('Contact', 5, 'John');
 */
class ActiveItem {
    /**
     * Milliseconds to wait for the user to stop clicking through items
     * @member {Number} delay=1000
     */
    delay = 1000
    /**
     * Milliseconds after which the same item is sent again
     * @member {Number} resendAfter=600000
     */
    resendAfter = 10 * 60 * 1000
    lastKey = null
    lastTime = 0
    timer = null
    pending = null

    /**
     * @summary Whether the server should be told about opened items: business/mcp is available to the user.
     * @returns {Boolean}
     */
    isEnabled() {
        return ModuleRegistry.isAvailable('business', 'mcp')
    }

    /**
     * @summary Sets the item the user opened, after the buffer.
     * @param {String} entity e.g. 'Contact'
     * @param {String|Number|Object} id
     * @param {String} [title=''] a title like the subject, never the content
     * @returns {Promise<Boolean>} false when the request failed (the caller may report the item again), true otherwise
     */
    set(entity, id, title = '') {
        let me = this;

        // a side feature must never break opening the item
        try {
            if (!client.user || !me.isEnabled()) {
                return Promise.resolve(true)
            }

            // the user in the key: another account logged in from another tab (shared worker) reports its own items;
            // the session's user, during an account switch client.user is still the previous one
            const userId = client.session?.userId ?? client.user.id,
                  key    = userId + ':' + entity + ':' + JSON.stringify(id),
                  now    = Date.now();

            // reloads of the open item (e.g. after a change by the assistant) need no request
            if (key === me.lastKey && now - me.lastTime < me.resendAfter) {
                return Promise.resolve(true)
            }

            me.lastKey  = key;
            me.lastTime = now;

            // a newer item replaces the pending one
            clearTimeout(me.timer);
            me.pending?.(true);

            return new Promise(resolve => {
                const failed = e => {
                    // the next showing of this item tries again
                    me.lastKey === key && (me.lastKey = null);
                    e && console.warn('User/setActiveItem', e);
                    resolve(false)
                };

                me.pending = resolve;
                me.timer   = setTimeout(() => {
                    me.pending = null;

                    // logged out or another user meanwhile: not this user's item
                    if (!client.user || (client.session?.userId ?? client.user.id) !== userId) {
                        failed();
                        return
                    }

                    client.call('User/setActiveItem', {entity, id, title: String(title ?? '')}).then(() => resolve(true), failed)
                }, me.delay)
            })
        } catch (e) {
            console.warn('User/setActiveItem', e);
            return Promise.resolve(false)
        }
    }
}

export default new ActiveItem();
