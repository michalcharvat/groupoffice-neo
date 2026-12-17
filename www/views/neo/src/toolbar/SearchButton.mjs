import Button      from '../button/Button.mjs';
import SearchField from '../../node_modules/neo.mjs/src/form/field/Search.mjs';
import Toolbar     from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import MenuList    from '../menu/List.mjs';
import {t} from '../Translate.mjs';
import {searchesWhileTyping} from '../form/searchWhileTyping.mjs';
import {toYmd, userNow} from '../DateUtil.mjs';

/** Characters of the last word before the filter names are suggested (ExtJS go.toolbar.SearchField minChars) */
const SUGGEST_MIN_CHARS = 2;

/**
 * @summary The last word of a search text when it is one to suggest filter names for: 2 characters or more, no colon
 * (already a filter).
 * @param {String|null} text
 * @returns {String} the word lowercased, '' for none
 */
export function suggestWord(text) {
    const word = String(text ?? '').split(' ').pop().toLowerCase();

    return word.length < SUGGEST_MIN_CHARS || word.includes(':') ? '' : word
}

/**
 * @summary The filter names to suggest for the last word of a search text, like the ExtJS search combo: each filter
 * whose title starts with the word as "Title" (inserts `name:`) and "Title (-)" (inserts `-name:`), a date filter
 * prefilled with `>today`. Nothing for a word shorter than 2 characters or one with a colon (already a filter).
 * @param {String|null} text the search text
 * @param {Object[]} filters filter definitions ({name, title, type})
 * @returns {{text: String, value: String}[]} sorted by text
 */
export function filterSuggestions(text, filters) {
    const word  = suggestWord(text),
          today = toYmd(userNow());

    return !word ? [] : filters
        .filter(f => f.title && String(f.title).toLowerCase().startsWith(word))
        .flatMap(f => {
            const value = f.name + ':' + (f.type === 'date' ? '>' + today : '');

            return [{text: f.title, value}, {text: f.title + ' (-)', value: '-' + value}]
        })
        .sort((a, b) => a.text.localeCompare(b.text))
}

/**
 * @summary Replaces the last word of a search text with a picked suggestion and a space (ExtJS ComboBoxMulti).
 * @param {String|null} text
 * @param {String} value
 * @returns {String}
 */
export function insertSuggestion(text, value) {
    const words = String(text ?? '').split(' ');

    words[words.length - 1] = value;
    return words.join(' ') + ' '
}

/**
 * The search field of the overlay: tells its button when the focus leaves, and owns its Escape (closes the
 * suggestions or the search bar, not a dialog around the list: GO.Window onEscape()).
 */
class SearchButtonField extends SearchField {
    static config = {
        className: 'GO.toolbar.SearchButtonField'
    }

    ownsEscapeKey() {
        return true
    }

    onFocusLeave(data) {
        super.onFocusLeave(data);
        this.fire('focusLeave', data)
    }
}

Neo.setupClass(SearchButtonField);

/**
 * @summary Toolbar search button that opens a search field over its toolbar
 *
 * GOUI searchbtn(): a search icon that lays a toolbar with a search field over its
 * own toolbar. Fires 'search' ({text}) 300ms after typing from 3 characters or emptying
 * the field, and right away on Enter for any text; the back chevron closes the overlay and
 * keeps the text on the button, like GOUI, and so does Escape (ExtJS). Fires 'toggle' ({open}) when the overlay
 * opens or closes.
 *
 * With `filters` typing a word of 2 characters suggests the filters whose title starts with it, so users find
 * the "name:value" syntax (ExtJS go.toolbar.SearchField); ArrowDown moves into the suggestions, Escape closes them.
 */
class SearchButton extends Button {
    static config = {
        className: 'GO.toolbar.SearchButton',
        icon     : 'search',
        tooltip  : t('Search'),
        /**
         * Filter definitions ({name, title, type}) to suggest, or a function returning a Promise of them (read
         * at the first suggestion); null: no suggestions
         * @member {Object[]|Function|null} filters=null
         */
        filters: null
    }

    /**
     * The open suggestion list
     * @member {GO.menu.List|null} suggestMenu=null
     */
    suggestMenu = null

    /**
     * @member {Neo.toolbar.Base|null} overlay=null
     */
    overlay = null
    /**
     * The text of the last 'search' event
     * @member {String} lastText=''
     */
    lastText = ''

    /**
     * @summary The text of the last 'search' event (a list reads its query like a search field's value).
     * @returns {String}
     */
    get value() {
        return this.lastText
    }

    destroy(...args) {
        clearTimeout(this.searchTimer);
        this.closeSuggestions();
        super.destroy(...args)
    }

    onClick(data) {
        super.onClick(data);
        this.open()
    }

    /**
     * @summary Shows the search field over the toolbar.
     */
    open() {
        let me = this;

        if (!me.overlay) {
            me.overlay = me.parent.add({
                module: Toolbar,
                cls   : ['go-toolbar-overlay'],
                items : [{
                    module : Button,
                    icon   : 'chevron_left',
                    handler: () => me.close()
                }, {
                    module   : SearchButtonField,
                    flex     : 1,
                    placeholderText: t('Search...'),
                    // also keeps Enter from submitting a Dialog around the list
                    keys     : {Enter: () => me.searchNow(), Escape: () => me.onEscape(), ArrowDown: () => me.focusSuggestions()},
                    listeners: {
                        change    : ({value}) => me.onSearchChange(value),
                        focusLeave: () => me.onFieldFocusLeave()
                    }
                }]
            })
        }

        me.overlay.hidden = false;
        me.fire('toggle', {open: true});
        me.timeout(50).then(() => me.overlay.items[1].focus())
    }

    /**
     * @summary Opens the field with a text the list is already filtered by (no 'search' fires).
     * @param {String} text
     */
    showSearch(text) {
        let me = this;

        me.lastText = text;
        me.open();
        me.overlay.items[1].value = text;
        me.toggleCls('go-search-active', !!text)
    }

    /**
     * @summary Escape in the field: closes the suggestions, without them the search bar (ExtJS back()).
     */
    onEscape() {
        this.menuOpen() ? this.closeSuggestions() : this.close()
    }

    close() {
        let me = this;

        // typing not searched yet stays unsearched, like the text on the button (ExtJS back() searches nothing)
        clearTimeout(me.searchTimer);
        me.closeSuggestions();
        // read again at the next open: the list's entity may be bound by then, a failed load gets another try
        me.filterDefs = null;
        me.overlay.hidden = true;
        // the text the list is filtered by, not a shorter one typed without Enter
        me.text = me.lastText || null;
        me.toggleCls('go-search-active', !!me.lastText);
        me.fire('toggle', {open: false})
    }

    /**
     * @summary Empties the search without a 'search' event (the list shows its rows unfiltered again by
     * itself, e.g. after new rows): closes the overlay, the button shows only its icon.
     */
    clearSearch() {
        let me = this;

        clearTimeout(me.searchTimer);
        me.lastText = '';
        me.closeSuggestions();

        if (me.overlay) {
            const field = me.overlay.items[1];

            // its change runs onSearchChange(): the timer it starts finds lastText '' and fires nothing
            field.value = null;
            clearTimeout(me.searchTimer);
            me.overlay.hidden = true
        }

        me.text = null;
        me.toggleCls('go-search-active', false);
        me.fire('toggle', {open: false})
    }

    /**
     * @summary Fires 'search' 300ms after typing from 3 characters or emptying the field
     * @param {String|null} value
     */
    onSearchChange(value) {
        let me = this;

        clearTimeout(me.searchTimer);
        me.toggleCls('go-search-active', !!value);

        if (searchesWhileTyping(value)) {
            me.searchTimer = setTimeout(() => me.fireSearch(value || ''), 300)
        }

        me.filters && me.suggest(value)
    }

    /**
     * @summary Shows the filters to suggest for the last word below the field, or closes the list without any.
     * @param {String|null} value the field text
     */
    async suggest(value) {
        let me  = this,
            gen = me.suggestGen = (me.suggestGen || 0) + 1;

        if (!suggestWord(value)) {
            me.closeSuggestions();
            return
        }

        // one load for the typing of an open bar: a promise, so overlapping suggestions share it
        me.filterDefs ||= Promise.resolve(Neo.isFunction(me.filters) ? me.filters() : me.filters);

        const defs = me.filterDefs;
        let filters;

        try {
            filters = await defs
        } catch (e) {
            console.error('SearchButton filters', e);
            me.filterDefs === defs && (me.filterDefs = null);
            return
        }

        const field = me.overlay?.items[1];

        // typed on, closed, or the focus left the field (Tab) while they loaded
        if (gen !== me.suggestGen || me.isDestroyed || me.overlay.hidden !== false || !field.containsFocus) {
            return
        }

        const suggestions = filterSuggestions(value, filters);

        me.closeSuggestions();

        if (suggestions.length) {
            me.suggestMenu = MenuList.showAt({
                appName : me.appName,
                windowId: me.windowId,
                target  : field.id,
                align   : {edgeAlign: 't0-b0'},
                // typing goes on in the field; ArrowDown moves into the list
                focusOnMount: false,
                cls     : ['go-menu', 'go-autocomplete-menu'],
                items   : suggestions.map(s => ({text: s.text, handler: () => me.pickSuggestion(s.value)}))
            });

            // Escape in the list hands the focus back to the input (neo looks for a component, the input is a node)
            me.suggestMenu.getFocusReturnTarget = () => ({
                focus: (data = {}) => field.focus({...(Neo.isObject(data) ? data : {}), children: false, id: field.id + '__input'})
            })
        }
    }

    /**
     * @summary Puts a picked filter name in place of the last word and goes on typing in the field.
     * @param {String} value e.g. "name:"
     */
    pickSuggestion(value) {
        const field = this.overlay.items[1];

        this.closeSuggestions();
        field.value = insertSuggestion(field.value, value);
        field.focus({children: false, id: field.id + '__input'})
    }

    /**
     * @summary ArrowDown: the focus into the shown suggestions (on mount when they are not mounted yet).
     */
    focusSuggestions() {
        const menu = this.menuOpen() && this.suggestMenu;

        menu && (menu.mounted ? menu.focusOnArrival() : (menu.focusOnMount = true))
    }

    /**
     * @summary Closes the suggestions, and drops a lookup still running, when the focus left the field and did
     * not go into them.
     */
    onFieldFocusLeave() {
        setTimeout(() => {
            const me = this;

            !me.isDestroyed && !(me.menuOpen() && me.suggestMenu.containsFocus) && !me.overlay?.items[1].containsFocus && me.closeSuggestions()
        }, 200)
    }

    /**
     * @returns {Boolean} the suggestions show (a menu destroys itself when it closes)
     */
    menuOpen() {
        return !!this.suggestMenu && !this.suggestMenu.isDestroyed && !this.suggestMenu.hidden
    }

    /**
     * @summary Hides the suggestions: the menu destroys itself once unmounted (MenuList.showAt()).
     */
    closeSuggestions() {
        this.suggestGen = (this.suggestGen || 0) + 1;
        this.menuOpen() && (this.suggestMenu.hidden = true);
        this.suggestMenu = null
    }

    /**
     * @summary Enter: fires 'search' right away, also for fewer than 3 characters
     */
    searchNow() {
        let me = this;

        clearTimeout(me.searchTimer);
        me.fireSearch(me.overlay.items[1].value || '', true)
    }

    /**
     * @summary Fires 'search' unless the text was searched last
     * @param {String} text
     * @param {Boolean} [force=false] also fire for the same text (Enter searches again)
     */
    fireSearch(text, force = false) {
        let me = this;

        if (force || text !== me.lastText) {
            me.lastText = text;
            me.fire('search', {text})
        }
    }
}

export default Neo.setupClass(SearchButton);
