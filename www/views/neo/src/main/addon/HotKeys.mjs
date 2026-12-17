import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';

/**
 * Main thread side of window-wide keyboard shortcuts (GO.view.MainView `hotKeys` of main view
 * extensions, docs/neo-small-modules.md): a key combination works wherever the focus is, also on
 * the page body where no component gets the keydown.
 *
 * Combinations are written as modifiers + KeyboardEvent.code: "Ctrl+Alt+Digit1", "Ctrl+Alt+Shift+KeyZ".
 * The code, not the key: Alt changes the key on macOS ("¡" for Option+1) and on many layouts.
 * AltGr (Windows reports it as Ctrl+Alt) types characters (Czech: AltGr+1 = "~") and never matches.
 *
 * A match is prevented and sent as the custom DOM event goHotKey {combo} to the registered
 * component (the main view).
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/HotKeys', windowId}), then
 * register({id, combos, windowId}). `within: true` scopes the combinations to the component: they match
 * only while the focus is inside its element and not in a field, there before the window-wide ones
 * (GO.grid.GridPanel: Ctrl+A selects its rows instead of the page text).
 */
class HotKeys extends Base {
    static config = {
        className        : 'GO.main.addon.HotKeys',
        preloadFilesDelay: false,
        remote           : {
            app: ['register', 'unregister']
        }
    }

    /**
     * component id → Set of combinations
     * @member {Map} targets
     */
    targets = new Map()

    /**
     * ids registered with `within`
     * @member {Set} scoped
     */
    scoped = new Set()

    construct(config) {
        super.construct(config);

        let me = this;

        me.listeners = new AbortController();
        // capture: before a focused field or grid handles the key
        document.addEventListener('keydown', e => me.onKeyDown(e), {capture: true, signal: me.listeners.signal})
    }

    destroy(...args) {
        this.listeners?.abort();
        super.destroy(...args)
    }

    /**
     * @param {Object} data
     * @param {String} data.id the component that gets goHotKey
     * @param {String[]} data.combos
     * @param {Boolean} [data.within=false] only while the focus is inside the component, not in a field
     */
    register({id, combos, within = false}) {
        const set = new Set(combos || []);

        this.unregister({id});

        if (within) {
            // first in the map: a scoped id wins over a window-wide one of the same combination
            this.scoped.add(id);
            this.targets = new Map([[id, set], ...this.targets])
        } else {
            this.targets.set(id, set)
        }
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     */
    unregister({id}) {
        this.targets.delete(id);
        this.scoped.delete(id)
    }

    /**
     * @param {KeyboardEvent} e
     * @returns {String|null} "Ctrl+Alt+Shift+KeyZ"
     */
    static comboOf(e) {
        if (!e.code || e.repeat || e.getModifierState?.('AltGraph') || ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
            return null
        }

        return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', e.code].filter(Boolean).join('+')
    }

    /**
     * @param {KeyboardEvent} e
     */
    onKeyDown(e) {
        const combo = HotKeys.comboOf(e);

        if (!combo) {
            return
        }

        const t        = e.target,
              editable = ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName) || t?.isContentEditable;

        for (const [id, combos] of this.targets) {
            const el = document.getElementById(id);

            if (el && combos.has(combo) && (!this.scoped.has(id) || !editable && el.contains(t))) {
                e.preventDefault();
                e.stopPropagation();

                DomEvents.sendMessageToApp({
                    id,
                    path: DomEvents.getPathFromElement(el).map(node => DomEvents.getTargetData(node)),
                    type: 'goHotKey',
                    combo
                });
                return
            }
        }
    }
}

export default Neo.setupClass(HotKeys);
