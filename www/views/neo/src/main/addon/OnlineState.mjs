import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';

/**
 * Main thread side of the "Browser is offline" dialog of GO.view.MainView (ExtJS
 * MainLayout.handleBrowserOnlineOffline()): the browser window's online / offline events, sent as the
 * custom DOM event goOnlineState {online} to the registered component. The window's events, not the
 * App worker's: a shared worker does not get them when only this window goes offline (DevTools, tests).
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/OnlineState', windowId}), then
 * register({id, windowId}).
 */
class OnlineState extends Base {
    static config = {
        className        : 'GO.main.addon.OnlineState',
        preloadFilesDelay: false,
        remote           : {
            app: ['register', 'unregister']
        }
    }

    /**
     * Ids of the components that get goOnlineState
     * @member {Set<String>} targets
     */
    targets = new Set()

    construct(config) {
        super.construct(config);

        let me = this;

        me.listeners = new AbortController();
        ['online', 'offline'].forEach(type =>
            window.addEventListener(type, () => me.send(type === 'online'), {signal: me.listeners.signal}))
    }

    destroy(...args) {
        this.listeners?.abort();
        super.destroy(...args)
    }

    /**
     * @param {Object} data
     * @param {String} data.id the component that gets goOnlineState
     * @returns {Boolean} navigator.onLine: an offline start fires no event, the component asks
     */
    register({id}) {
        this.targets.add(id);
        return navigator.onLine
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     */
    unregister({id}) {
        this.targets.delete(id)
    }

    /**
     * @param {Boolean} online
     * @protected
     */
    send(online) {
        this.targets.forEach(id => {
            const el = document.getElementById(id);

            el && DomEvents.sendMessageToApp({
                id,
                path: DomEvents.getPathFromElement(el).map(node => DomEvents.getTargetData(node)),
                type: 'goOnlineState',
                online
            })
        })
    }
}

export default Neo.setupClass(OnlineState);
