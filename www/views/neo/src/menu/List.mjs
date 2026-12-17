import MenuList  from '../../node_modules/neo.mjs/src/menu/List.mjs';
import MenuModel from '../../node_modules/neo.mjs/src/menu/Model.mjs';
import MenuStore from '../../node_modules/neo.mjs/src/menu/Store.mjs';
import FileInput from '../component/FileInput.mjs';
import {copyAndNotify, setCopyValueById} from '../clipboard.mjs';
import uploader     from '../jmap/Uploader.mjs';

/**
 * @summary neo's menu model with `text` kept as is: neo's String type deletes `<…>` ("Jane <jane@example.org>" would
 * show "Jane").
 * @description `Html` only keeps the string; the item still renders it as a vdom text node, which neo escapes.
 * neo merges the fields by name, so only `text` is listed.
 * @class GO.menu.Model
 * @extends Neo.menu.Model
 */
class Model extends MenuModel {
    static config = {
        className: 'GO.menu.Model',
        fields   : [{name: 'text', type: 'Html'}]
    }
}

Neo.setupClass(Model);

/**
 * @summary GO menu list with item icons, images, details and badges.
 *
 * GO menu: items may name a Material Symbols icon like GOUI's btn({icon}).
 *
 *     items: [{text: 'Edit', icon: 'edit', handler}, {separator: true}, {text: 'Delete', icon: 'delete', disabled: true}]
 *
 * An item's `iconColor` colours its icon with a classic hue (ExtJS `iconCls: 'ic-picture-as-pdf red'`): blue, red,
 * pink, purple, cyan, green, orange, brown, yellow or bluegrey (the --hue-* tokens).
 * An item's `badge` shows a count at its end (header main menu, see src/Badges.mjs), `badgeColor` its CSS colour.
 * An item's `image` (URL) shows a picture instead of the icon, e.g. a bookmark's logo.
 * An item's `detail` shows a muted text after its own, e.g. the address book of an organization.
 * An item with `checked: true|false` is a check item (ExtJS menu checkitem): a check box icon in place of
 * `icon`. The menu doesn't toggle it: the handler changes the state and the next menu shows it
 * (`{text: t('Show archived'), checked: showArchived, handler: toggle}`). With a `group` (ExtJS checkitem
 * `group`) it is a radio item: a radio button icon, one of the group checked
 * (`{text: t('High'), group: 'priority', checked: priority === 1, handler}`). shortcut: no menuitemcheckbox /
 * aria-checked, neo's menu has no `menu` role to hold them; add both together when the menu gets ARIA roles.
 * A check item with `keepOpen: true` (no `group`) is neo's own: a click toggles `record.checked`, the menu stays
 * open and the handler gets the record (GO.form.Chips `multiSelect`).
 *
 * An item with `upload` opens the browser's file chooser (GO.component.FileInput options `accept`, `multiple`,
 * `directory`, `autoUpload`); its `handler` gets `{files}` (File objects) once files are chosen, or with
 * `autoUpload` `{blobs}` once they are uploaded, not the record on the click:
 *
 *     {text: 'Upload files', icon: 'upload', upload: {autoUpload: true}, handler: ({blobs}) => ...}
 *     {text: 'Upload folder', upload: {directory: true}, handler: ({files}) => ...}
 *
 * The item is a `<label for>` of a hidden GO.component.FileInput the menu mounts in the body, so a click opens the
 * chooser with the user's gesture and the input outlives the closing menu; Enter clicks it through the
 * main-thread addon WS/FileChooser (neo's Navigator turns it into a click on the item element).
 *
 * An item with `copyValue` copies that text in its click (core setCopyValue(), copied on the main thread, so
 * older Safari counts the click as the gesture) and says "Value copied to clipboard"; an own `handler` replaces
 * the message and gets the answer from writeText() of the same text (classic ⋮ "Copy …" items, sf sftp):
 *
 *     {text: t('Copy connection command'), icon: 'content_copy', copyValue: command}
 *
 * GO.button.Button uses it for its `menu`.
 * @class GO.menu.List
 * @extends Neo.menu.List
 */
class List extends MenuList {
    static config = {
        className: 'GO.menu.List',
        cls         : ['go-menu'],
        displayField: 'text',
        store       : {module: MenuStore, model: Model}
    }

    /**
     * Material icon per item index: the menu model has no `icon` field
     * @member {String[]} itemIcons=[]
     */
    itemIcons = []

    /**
     * Classic hue name of the icon per item index (`iconColor`), like itemIcons
     * @member {String[]} itemIconColors=[]
     */
    itemIconColors = []

    /**
     * Badge text per item index, like itemIcons
     * @member {String[]} itemBadges=[]
     */
    itemBadges = []

    /**
     * CSS colour of the badge per item index (`badgeColor`, src/Badges.mjs color()), null for the default
     * @member {String[]} itemBadgeColors=[]
     */
    itemBadgeColors = []

    /**
     * Image URL per item index, like itemIcons
     * @member {String[]} itemImages=[]
     */
    itemImages = []

    /**
     * Muted text after the item text per item index, like itemIcons
     * @member {String[]} itemDetails=[]
     */
    itemDetails = []

    /**
     * Hidden GO.component.FileInput per item index of an `upload` item, created on the first render
     * @member {Array<GO.component.FileInput|null>} itemUploads=[]
     */
    itemUploads = []

    /**
     * The `copyValue` per item index (null: none)
     * @member {Array<String|null>} itemCopyValues=[]
     */
    itemCopyValues = []

    /**
     * {upload, handler} per item index of an `upload` item
     * @member {Array<Object|null>} itemUploadConfigs=[]
     */
    itemUploadConfigs = []

    /**
     * @summary Takes the icon, badge, image and detail of each item, also of items set later (GO.menu.StoreMenu).
     * @param {Object[]|null} value
     * @param {Object[]|null} oldValue
     * @protected
     */
    afterSetItems(value, oldValue) {
        let me    = this,
            items = value || [];

        me.itemIcons   = items.map(item => typeof item?.checked !== 'boolean' ? item?.icon || null
            : item.group ? (item.checked ? 'radio_button_checked' : 'radio_button_unchecked')
            : item.checked ? 'check_box' : 'check_box_outline_blank');
        me.itemIconColors = items.map(item => item?.iconColor || null);
        me.itemBadges  = items.map(item => item?.badge || null);
        me.itemBadgeColors = items.map(item => item?.badgeColor || null);
        me.itemImages  = items.map(item => item?.image || null);
        me.itemDetails = items.map(item => item?.detail || null);

        me.destroyUploads();
        me.itemUploadConfigs = items.map(item => item?.upload ? {upload: item.upload, handler: item.handler} : null);
        // items replaced while shown (GO.detail.Panel loadMoreMenu() after "Loading..."): forget the old ones
        me.mounted && me.registerCopyValues(false);
        me.itemCopyValues    = items.map(item => typeof item?.copyValue === 'string' ? item.copyValue : null);
        // neo would call the handler with the record on the click: it runs once files are chosen
        value = value && value.map(item => item?.upload ? {...item, handler: null}
            : typeof item?.copyValue === 'string' && !item.handler ? {...item, handler: () => me.onCopyItem(item.copyValue)} : item)
            // neo 14.2 would toggle a boolean `checked` itself, keep the menu open and draw its own tick: GO's check
            // item is the icon above and its handler (the menu closes as before)
            .map(item => typeof item?.checked === 'boolean' && !(item.keepOpen && !item.group) ? (({checked, ...rest}) => rest)(item) : item);

        super.afterSetItems(value, oldValue);
        me.mounted && me.registerCopyValues(true)
    }

    /**
     * @summary The hidden upload button of an `upload` item, mounted in the body on first use.
     * @param {Number} index
     * @returns {GO.component.FileInput|null}
     */
    getItemUpload(index) {
        let me     = this,
            config = me.itemUploadConfigs[index];

        if (!config) {
            return null
        }

        // shortcut: the button stays in the window of the first render, recreate it if menus ever move between windows
        if (!me.itemUploads[index]) {
            const {upload} = config,
                  button   = Neo.create(FileInput, {
                      appName  : me.appName,
                      windowId : me.windowId,
                      cls      : ['go-menu-upload'],
                      multiple : upload.multiple ?? true,
                      directory: !!upload.directory,
                      accept   : upload.accept || null
                  });

            button.on('files', ({files}) => me.onUploadFiles(button, config, files));
            button.addDomListeners({cancel: () => {button.choosing = false; me.onUploadDone(button)}, vnodeId: button.getInputId()});
            button.initVnode(true);
            me.itemUploads[index] = button
        }

        return me.itemUploads[index]
    }

    /**
     * @summary Calls the item's handler with the chosen files, or with `autoUpload` uploads them first.
     * @param {GO.component.FileInput} button
     * @param {Object} config {upload, handler}
     * @param {File[]} files
     * @returns {Promise<void>}
     * @protected
     */
    async onUploadFiles(button, {upload, handler}, files) {
        let me = this;

        // the chooser closed; a later one of the same button may open while this upload runs
        button.choosing = false;
        button.uploads  = (button.uploads || 0) + 1;

        try {
            if (upload.autoUpload) {
                // failures are notified by the uploader
                const blobs = await uploader.uploadMany(files, {component: button});
                blobs.length && me.callback(handler, me, [{blobs}])
            } else {
                me.callback(handler, me, [{files}])
            }
        } finally {
            button.uploads--;
            me.onUploadDone(button)
        }
    }

    /**
     * @summary The chooser of an upload button closed or its upload ended: a button the menu left behind
     * when it was destroyed or got new items goes once neither is open.
     * @param {GO.component.FileInput} button
     * @protected
     */
    onUploadDone(button) {
        let me = this;

        !button.choosing && !button.uploads && (me.isDestroyed || !me.itemUploads.includes(button)) &&
            !button.isDestroyed && button.destroy(true)
    }

    /**
     * @summary Destroys the hidden upload buttons (items replaced, menu destroyed); one whose chooser is open
     * stays until it closes: a showAt() menu is destroyed right after the click that opened it.
     * @protected
     */
    destroyUploads() {
        this.itemUploads.forEach(button => button && !button.choosing && !button.uploads && button.destroy(true));
        this.itemUploads = []
    }

    /**
     * @summary Fires `destroy` first: neo fires no such event, and a field that opened the menu
     * (GO.form.SelectField, DateRangeField, RecurrenceField) lets go of it on this one. Removes the DOM of
     * a floating menu that is still shown.
     * @param {...*} args
     */
    destroy(...args) {
        let me                                     = this,
            {mounted, mountFlight, vdom, windowId} = me,
            remove                                 = () => Neo.applyDeltas(windowId, {action: 'removeNode', id: vdom.id});

        me.fire('destroy', {component: me});
        me.destroyUploads();
        mounted && me.registerCopyValues(false);

        // neo leaves the DOM of a floating menu destroyed while shown (options changed, its field destroyed);
        // destroy(true) removes a mounted node itself, but a mount flight landing after destroy() inserts it again
        if (me.floating) {
            mounted ? !args[0] && remove() : mountFlight?.then(remove, Neo.emptyFn)
        }

        super.destroy(...args)
    }

    /**
     * @summary A click on an `upload` item outside its label opens the chooser: Enter, which neo's Navigator
     * turns into a click on the item element. A click on the label opened it already.
     * @param {Object} node
     * @param {Object} data
     */
    onItemClick(node, data) {
        let me     = this,
            record = me.store.get(me.getItemRecordId(node.id)),
            button = record && !record.disabled && me.getItemUpload(me.store.indexOf(record));

        // shortcut: a chooser the browser refuses to open (no change, no cancel) keeps its hidden input, one per refusal
        button && (button.choosing = true);

        if (button && !data.path?.some(el => el.cls?.includes('go-menu-upload-label'))) {
            const {windowId} = me,
                  id         = button.getInputId();

            Neo.Main.importAddon({name: 'WS/FileChooser', windowId})
                .then(() => Neo.ns('GO.main.addon.FileChooser').open({id, windowId}))
                .catch(e => {
                    console.error('GO.menu.List file chooser', e);
                    button.choosing = false;
                    me.onUploadDone(button)
                })
        }

        super.onItemClick(node, data)
    }

    /**
     * @summary Lets the main thread copy the `copyValue` of the shown items in their click, or forgets them.
     * @param {Boolean} register
     * @protected
     */
    registerCopyValues(register) {
        let me = this;

        me.itemCopyValues.forEach((text, index) => {
            const record = text !== null && me.store?.getAt(index);

            record && setCopyValueById(me.windowId, me.getItemId(record), register ? text : null).catch(e => console.error('GO.menu.List copyValue', e))
        })
    }

    /**
     * @summary The handler of a `copyValue` item without its own: reports the copy made in the click.
     * @param {String} text
     * @returns {Promise<void>}
     * @protected
     */
    async onCopyItem(text) {
        // the menu is destroyed once it closed (showAt()): the toast goes to its window
        await copyAndNotify({appName: this.appName, windowId: this.windowId}, text)
    }

    /**
     * @summary Adds the icon or image, the detail and the badge to the item content.
     * @param {Object} record
     * @param {Number} index
     * @returns {Object[]|String}
     */
    createItemContent(record, index) {
        const checkable = typeof record.checked === 'boolean',
              // a keepOpen check item: GO's check box from its live state instead of neo's tick
              content   = checkable ? super.createItemContent(record, index).filter(node => !node.cls?.includes('neo-menu-check'))
                  : super.createItemContent(record, index),
              icon    = checkable ? (record.checked ? 'check_box' : 'check_box_outline_blank') : this.itemIcons[index],
              badge   = this.itemBadges[index],
              image   = this.itemImages[index],
              detail  = this.itemDetails[index];

        if (image && Array.isArray(content) && !record.iconCls) {
            content.unshift({tag: 'img', cls: ['neo-menu-icon', 'go-menu-image'], src: image, alt: ''})
        } else if (icon && Array.isArray(content) && !record.iconCls) {
            const color = this.itemIconColors[index];
            content.unshift({tag: 'i', cls: ['neo-menu-icon', 'go-icon', ...color ? ['go-hue-' + color] : []], text: icon})
        }

        if (detail && Array.isArray(content)) {
            content.push({tag: 'span', cls: ['go-menu-detail'], text: detail})
        }

        if (badge && Array.isArray(content)) {
            const color = this.itemBadgeColors[index];

            content.push({tag: 'span', cls: ['go-menu-badge'], text: badge, ...color ? {style: {'--go-badge-color': color}} : {}})
        }

        const upload = !record.disabled && Array.isArray(content) && this.getItemUpload(index);

        // a click on the label opens the chooser of the hidden input in the body
        return upload ? [{tag: 'label', cls: ['go-menu-upload-label'], for: upload.getInputId(), cn: content}] : content
    }

    /**
     * Changes the badge of an item
     * @param {Number} index
     * @param {String|null} text null or '' removes it
     */
    setItemBadge(index, text) {
        let me = this;

        if ((me.itemBadges[index] || null) === (text || null)) {
            return
        }

        me.itemBadges[index] = text || null;
        me.store?.getCount() > 0 && me.createItems()
    }

    /**
     * neo creates submenus as Neo.menu.List: make them GO.menu.List (icons, badges, and so their
     * own submenus get this too), with the GO menu look and the window (without it their
     * align goes to the deprecated "main" destination)
     */
    getSubMenuData(record) {
        return {...super.getSubMenuData(record), module: List, cls: ['go-menu'], windowId: this.windowId}
    }

    /**
     * Set by showAt(): destroy the menu once it closes
     * @member {Boolean} destroyOnUnmount=false
     */
    destroyOnUnmount = false

    /**
     * How the menu was opened ('pointer' | 'keyboard'): the focus it hands back on close (Escape) shows a
     * focus ring only after a keyboard open. undefined: neo's default (the browser decides).
     * @member {String|undefined} returnFocusModality=undefined
     */
    returnFocusModality = undefined

    /**
     * @summary The root is focusable (tabIndex -1), so a menu opened with the pointer can hold the focus without an
     * active item.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.vdom.tabIndex = -1
    }

    /**
     * @summary Like classic menus: opened with the pointer, the menu itself takes the focus and no item is active;
     * ArrowDown activates the first one. Opened with the keyboard (or no modality known: the main-thread addon
     * InputModality is missing), the first item takes it, as in neo.
     * @returns {Promise<void>}
     * @protected
     */
    async focusOnArrival() {
        let me         = this,
            {windowId} = me,
            modality   = null;

        // shortcut: reads the last input once the menu mounted, so a key pressed while a menu loads its items (detail
        // "More") counts as a keyboard open; pass the modality from the opening event if that ever matters
        try {
            modality = await Neo.main.addon.InputModality?.getModality({windowId})
        } catch (e) {
            // a window without the addon: neo's default below
        }

        if (me.isDestroyed || !me.mounted) {
            return
        }

        modality === 'pointer' ? Neo.main.DomAccess.focus({id: me.id, modality, windowId}) : me.focus()
    }

    /**
     * @summary A focus on the menu goes to its first item, as in neo: the root is focusable itself and would keep it
     * (neo's submenu preview entered with ArrowRight calls focus(id)). A menu without an enabled item (StoreMenu's
     * "Loading...") keeps it on the root, so Escape still closes it.
     * @param {Object|String|Number} [data=this.id] neo's focus options ({id}) or the id
     */
    focus(data=this.id) {
        let me = this,
            id = (Neo.isObject(data) ? data.id : data) ?? me.id;

        if (id !== me.id) {
            super.focus(id)
        } else if (me.store?.items.some(record => !record.disabled && !record.separator)) {
            super.focus(0)
        } else {
            me.mounted && Neo.main.DomAccess.focus({id, windowId: me.windowId})
        }
    }

    /**
     * @summary The focus landed on the menu itself (a click on its padding): no item is active any more. neo's
     * Navigator keeps the last one after the blur and Enter would click it; subscribing again starts afresh.
     * @param {Object} data
     * @protected
     */
    onFocusMove(data) {
        let me = this;

        super.onFocusMove(data);
        data.path?.[0]?.id === me.id && me.mounted && me.hasNavigator && Neo.main.addon.Navigator.subscribe(me.navigator)
    }

    /**
     * @summary neo's hand-back with the modality of the open (Neo.main.DomAccess.focus() modality)
     */
    revertFocusOnDeparture() {
        let me = this;

        if (me.returnFocusModality === undefined) {
            super.revertFocusOnDeparture();
            return
        }

        me.containsFocus && me.getFocusReturnTarget()?.focus({modality: me.returnFocusModality, restoreFrom: me.id})
    }

    /**
     * Called once the menu closed (unmounted), e.g. for a toggle that must not reopen it on the click
     * that closed it
     * @member {Function|null} onClose=null
     */
    onClose = null

    /**
     * @summary Calls onClose and, for a showAt() menu, destroys it once it closed.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        !value && oldValue && this.onClose?.();

        (value || oldValue) && this.registerCopyValues(!!value);

        // a floating root menu closes by unmounting (item click, focus leaving, Escape)
        if (!value && oldValue && this.destroyOnUnmount) {
            setTimeout(() => this.isDestroyed || this.destroy(), 0)
        }
    }

    /**
     * @summary A root menu ignores the late leave of a move between its own items or into its submenus: neo's focus
     * manager reads a focusout as a leave when its focusin comes later than its gap (`maxFocusInOutGap`), which a busy
     * App worker (a modal dialog with a big form) makes happen. A mousedown on an item moves the focus from the checked
     * item to the clicked one, and the menu closed before the click ran the handler. The focusin follows and enters the
     * menu again.
     *
     * Such a leave comes from the focusout: `oldPath` is where the focus was (in the menu), `relatedTarget` where it
     * goes (in the menu too). A paired move out of the menu reports the focusin instead (`oldPath` the destination,
     * `relatedTarget` the item left) and still closes the menu, as does a move to the field that opened it.
     * @param {Object} data
     * @protected
     */
    onFocusLeave(data) {
        const me = this;

        if (me.isRoot && me.isOwnMenuNode(data.relatedTarget?.id) && me.isOwnMenuNode(data.oldPath?.[0]?.id)) {
            return
        }

        super.onFocusLeave(data)
    }

    /**
     * @summary Whether a DOM id is this menu, one of its open submenus or an item of either (not the trigger).
     * @param {String} [id]
     * @returns {Boolean}
     * @protected
     */
    isOwnMenuNode(id) {
        // an item's id is "<list id>__<record id>"
        const menu = id && (Neo.getComponent(id) || Neo.getComponent(id.split('__')[0]));

        return menu?.ntype === 'menu-list' && menu.mounted && this.isInteractionPath([{id: menu.id}])
    }

    /**
     * Body-level mousedown listener of an open floating root menu, see syncOutsidePointerListener()
     * @member {Object|null} bodyPointerListener=null
     */
    bodyPointerListener = null

    /**
     * @summary neo dismisses a floating menu on a mousedown in the app's main view only; dialogs lie outside it,
     * so a click on a non-focusable part of a dialog left the menu open. Listens at the body as well.
     * @param {Boolean} attach
     * @protected
     */
    syncOutsidePointerListener(attach) {
        super.syncOutsidePointerListener(attach);

        let me = this;

        if (attach && !me.bodyPointerListener) {
            me.bodyPointerListener = {mousedown: me.onAppMouseDown, scope: me, vnodeId: 'document.body'};
            me.addDomListeners(me.bodyPointerListener)
        } else if (!attach && me.bodyPointerListener) {
            me.removeDomListeners(me.bodyPointerListener);
            me.bodyPointerListener = null
        }
    }

    /**
     * @summary A mousedown in the main view reaches both listeners: only the first one unmounts.
     * @param {Object} data
     * @protected
     */
    onAppMouseDown(data) {
        this.mounted && super.onAppMouseDown(data)
    }

    /**
     * @summary The maxHeight of a drop-down that stays attached to its field: the larger of the space below and above
     * it. With `axisLock` the menu goes below when it fits, else above, else it shrinks to this height on the larger
     * side; neo would otherwise place a list that fits neither side beside the field, at the top of the page.
     * @param {DOMRect|Object} fieldRect the field, viewport coordinates
     * @param {DOMRect|Object} viewRect the box the menu is constrained to (document.body)
     * @param {Number} [margin=4] kept free at the edge
     * @returns {Number} px
     */
    static dropDownMaxHeight(fieldRect, viewRect, margin=4) {
        const below = viewRect.bottom - fieldRect.bottom - margin,
              above = fieldRect.top - viewRect.top - margin;

        return Math.max(0, Math.floor(Math.max(below, above)))
    }

    /**
     * Shows a floating menu below a DOM element, e.g. a row's "more" icon.
     * The menu destroys itself when it closes.
     * @param {Object} config appName, windowId, target (DOM id), items, optional align
     * @returns {GO.menu.List}
     */
    static showAt({target, align, ...config}) {
        const menu = Neo.create(this, {
            align   : {edgeAlign: 't100-b100', target, ...align},
            floating: true,
            hidden  : true,
            // neo menus default to z-index 100 (inline style): dialogs and their mask are 1000
            zIndex  : 1100,
            ...config
        });

        menu.destroyOnUnmount = true;
        menu.hidden = false;
        return menu
    }
}

export default Neo.setupClass(List);
