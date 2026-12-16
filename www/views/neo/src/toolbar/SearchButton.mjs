import Button      from '../button/Button.mjs';
import SearchField from '../../node_modules/neo.mjs/src/form/field/Search.mjs';
import Toolbar     from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t} from '../Translate.mjs';
import {searchesWhileTyping} from '../form/searchWhileTyping.mjs';

/**
 * @summary Toolbar search button that opens a search field over its toolbar
 *
 * GOUI searchbtn(): a search icon that lays a toolbar with a search field over its
 * own toolbar. Fires 'search' ({text}) 300ms after typing from 3 characters or emptying
 * the field, and right away on Enter for any text; the back chevron closes the overlay and
 * keeps the text on the button, like GOUI. Fires 'toggle' ({open}) when the overlay opens or closes.
 */
class SearchButton extends Button {
    static config = {
        className: 'GO.toolbar.SearchButton',
        icon     : 'search',
        tooltip  : t('Search')
    }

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
                    module   : SearchField,
                    flex     : 1,
                    placeholderText: t('Search...'),
                    // also keeps Enter from submitting a Dialog around the list
                    keys     : {Enter: () => me.searchNow()},
                    listeners: {change: ({value}) => me.onSearchChange(value)}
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

    close() {
        let me = this;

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
