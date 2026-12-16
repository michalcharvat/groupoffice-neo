import Field       from '../../node_modules/neo.mjs/src/form/field/Base.mjs';
import Toolbar     from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button      from '../button/Button.mjs';
import {t}         from '../Translate.mjs';
import TreePanel   from '../tree/TreePanel.mjs';
import OptionDialog from './type/OptionDialog.mjs';

let keySeed = 0;

/**
 * @summary The options of a Select or MultiSelect custom field as one form field
 * (`dataType.options`; go.customfields.type.SelectOptionsTree, MultiSelectDialog's FormGroup).
 *
 * Select (default): a GO.tree.TreePanel. Each option has a checkbox (enabled: unchecked options stay
 * on the records but can't be chosen); drag and drop moves an option before, after or into another
 * (classic enableDD). The toolbar below adds an option or a child of the selected one, and edits
 * (text, colours, render mode, also by a double click), moves up / down or deletes the selected one.
 * MultiSelect (`flat: true`): a list of texts, no children and no checkboxes.
 *
 * The value is the API's: [{id, text, enabled, foregroundColor, backgroundColor,
 * renderMode, children}] or flat [{id, text, sortOrder}]. A new option has id null.
 * The tree and the toolbar are child components of this field, not form fields.
 */
class SelectOptionsField extends Field {
    static config = {
        className: 'GO.customfields.SelectOptionsField',
        ntype    : 'go-cf-selectoptions',
        baseCls  : ['go-cf-selectoptions'],
        /**
         * A flat list of texts (MultiSelect)
         * @member {Boolean} flat=false
         */
        flat: false,
        /**
         * @member {Object[]|null} value=null
         */
        value: null,
        // the tree and the toolbar (construct())
        _vdom: {cn: [{}, {}]}
    }

    /**
     * The options, a child component
     * @member {GO.tree.TreePanel|null} tree=null
     */
    tree = null

    /**
     * Add, edit, move and delete, a child component
     * @member {Neo.toolbar.Base|null} toolbar=null
     */
    toolbar = null

    /**
     * Keys of the options the user collapsed: they stay collapsed when the value changes
     * @member {Set<String>} collapsedKeys
     */
    collapsedKeys = new Set()

    /**
     * @summary Builds the child components and listens to their events.
     */
    construct(config) {
        super.construct(config);

        let me = this,
            {appName, windowId} = me,
            button = (action, icon, text, config) => ({
                module : Button,
                id     : me.id + '__' + action,
                icon,
                tooltip: text,
                vdom   : {'aria-label': text},
                handler: () => me.runAction(action),
                ...config
            });

        me.tree = Neo.create(TreePanel, {
            appName,
            windowId,
            parentId    : me.id,
            cls         : ['go-cf-selectoptions-list'],
            autoLoad    : false,
            dragNodes   : true,
            dropBetween : true,
            dropOn      : !me.flat,
            nodeProvider: node => node ? [] : me.toNodes(me.value || []),
            listeners   : {
                checkChange    : ({node, checked}) => me.onCheckChange(node, checked),
                drop           : data => me.onDrop(data),
                selectionChange: () => me.syncButtons(),
                collapse       : ({node}) => me.collapsedKeys.add(node.id),
                expand         : ({node}) => me.collapsedKeys.delete(node.id),
                load           : () => me.syncButtons()
            }
        });
        me.tree.addDomListeners({dblclick: me.onDoubleClick, scope: me});

        me.toolbar = Neo.create(Toolbar, {
            appName,
            windowId,
            parentId: me.id,
            cls     : ['go-cf-selectoptions-tbar'],
            items   : [
                button('add', 'add', t('Add option'), {text: t('Add option'), tooltip: null, vdom: {}}),
                '->',
                ...me.flat ? [] : [button('child', 'subdirectory_arrow_right', t('Add child option'))],
                button('edit',   'edit',           t('Edit')),
                button('up',     'arrow_upward',   t('Move up')),
                button('down',   'arrow_downward', t('Move down')),
                button('delete', 'delete',         t('Delete'))
            ]
        });

        me.vdom.cn = [me.tree.createVdomReference(), me.toolbar.createVdomReference()];
        me.update();
        me.renderList()
    }

    /**
     * @summary Moves the child components to the new window.
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        if (value) {
            this.tree    && (this.tree.windowId = value);
            this.toolbar && (this.toolbar.windowId = value)
        }
    }

    /**
     * @summary Disables the child components with the field.
     */
    afterSetDisabled(value, oldValue) {
        super.afterSetDisabled(value, oldValue);
        this.toolbar && this.syncButtons()
    }

    /**
     * @summary Destroys the child components with the field.
     */
    destroy(...args) {
        this.tree?.destroy();
        this.toolbar?.destroy();
        super.destroy(...args)
    }

    /**
     * Copies the options and gives each a client key (kept when it has one)
     * @param {Object[]|null} value
     * @returns {Object[]}
     */
    beforeSetValue(value) {
        const copy = options => (Array.isArray(options) ? options : []).map(o => ({
            ...o,
            key     : o.key ?? ++keySeed,
            children: this.flat ? [] : copy(o.children)
        }));

        return copy(value)
    }

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        oldValue !== undefined && this.renderList()
    }

    /**
     * Options as the API takes them, sortOrder by position
     * @returns {Object[]}
     */
    getSubmitValue() {
        let me = this;

        const out = options => (options || []).map((o, index) => me.flat ? {
            id       : o.id ?? null,
            text     : o.text,
            sortOrder: index
        } : {
            id             : o.id ?? null,
            text           : o.text,
            sortOrder      : index,
            enabled        : o.enabled !== false,
            foregroundColor: o.foregroundColor || null,
            backgroundColor: o.backgroundColor || null,
            renderMode     : o.renderMode || null,
            children       : out(o.children)
        });

        return out(me.value)
    }

    get isDirty() {
        const strip = options => (options || []).map(({key, children, ...o}) => ({...o, children: strip(children)}));
        return !Neo.isEqual(strip(this.value), strip(this.beforeSetValue(this.originalConfig.value)))
    }

    /**
     * @param {Number} key
     * @returns {Object|null} {option, siblings, index}
     */
    find(key) {
        return SelectOptionsField.findIn(this.value || [], key)
    }

    /**
     * @param {Object[]} list options
     * @param {Number} key
     * @returns {Object|null} {option, siblings, index}
     */
    static findIn(list, key) {
        const walk = siblings => {
            for (const [index, option] of siblings.entries()) {
                if (option.key === key) {
                    return {option, siblings, index}
                }

                const found = walk(option.children || []);

                if (found) {
                    return found
                }
            }
            return null
        };

        return walk(list)
    }

    /**
     * @summary Shows the value in the tree (expanded nodes and the selection stay).
     * @protected
     */
    renderList() {
        this.tree?.reload()
    }

    /**
     * @summary The options as tree nodes.
     * @param {Object[]} options
     * @returns {Object[]} tree nodes, all levels: id = the option's key
     * @protected
     */
    toNodes(options) {
        return options.map(option => {
            const style = {};

            option.foregroundColor && (style.color = '#' + option.foregroundColor);
            option.backgroundColor && (style.backgroundColor = '#' + option.backgroundColor);

            return {
                id        : String(option.key),
                text      : option.text || '',
                labelStyle: style,
                expanded  : !this.collapsedKeys.has(String(option.key)),
                children  : this.flat ? [] : this.toNodes(option.children || []),
                // a disabled option: greyed
                ...this.flat ? {} : {check: option.enabled !== false, muted: option.enabled === false}
            }
        })
    }

    /**
     * @summary The option of the selected node
     * @returns {Object|null} find() result
     * @protected
     */
    selected() {
        const node = this.tree?.getSelectedNodes()[0];
        return node ? this.find(Number(node.id)) : null
    }

    /**
     * @summary Enables the toolbar buttons that apply: those of the selected option need one.
     * @protected
     */
    syncButtons() {
        let me    = this,
            found = me.selected(),
            set   = (action, disabled) => {const button = Neo.getComponent(me.id + '__' + action); button && (button.disabled = disabled)};

        set('add', !!me.disabled);
        ['child', 'edit', 'delete'].forEach(action => set(action, !!me.disabled || !found));
        set('up',   !!me.disabled || !found || found.index === 0);
        set('down', !!me.disabled || !found || found.index === found.siblings.length - 1)
    }

    /**
     * @summary A checkbox: the option is enabled or not.
     * @param {Object} node
     * @param {Boolean} checked
     * @protected
     */
    onCheckChange(node, checked) {
        const found = this.find(Number(node.id));
        found && !this.disabled && this.changeOption(found, o => o.enabled = checked)
    }

    /**
     * @summary A dragged option goes before, after or into another, or to the end of the top level.
     * @param {Object} data drop event: {dragNode, node, position}
     * @protected
     */
    onDrop({dragNode, node, position}) {
        let me = this;

        if (!dragNode || me.disabled) {
            return
        }

        me.change(list => {
            const dragged = SelectOptionsField.findIn(list, Number(dragNode.id));

            if (!dragged) {
                return
            }

            dragged.siblings.splice(dragged.index, 1);

            const target = node && SelectOptionsField.findIn(list, Number(node.id));

            if (!target) {
                list.push(dragged.option)
            } else if (position === 'on') {
                (target.option.children ||= []).push(dragged.option)
            } else {
                target.siblings.splice(target.index + (position === 'after' ? 1 : 0), 0, dragged.option)
            }
        })
    }

    /**
     * Replaces the value with a changed copy and tells the form
     * @param {Function} change (options) => void, alters the copy
     * @protected
     */
    change(change) {
        let me       = this,
            oldValue = me.value,
            copy     = structuredClone(oldValue || []);

        change(copy);
        me.value = copy;
        me.fireUserChangeEvent(me.value, oldValue)
    }

    /**
     * @summary Runs a toolbar action: add, or child, edit, up, down, delete on the selected option.
     * @param {String} action
     * @param {Object} [found] the option, default: the selected one
     * @returns {Promise<void>}
     */
    async runAction(action, found = this.selected()) {
        let me = this;

        if (me.disabled) {
            return
        }

        if (action === 'add') {
            const option = await me.editOption({});
            option && me.change(list => list.push(me.newOption(option)));
            return
        }

        if (!found) {
            return
        }

        switch (action) {
            case 'edit': {
                const option = await me.editOption(found.option);
                option && me.changeOption(found, o => Object.assign(o, option, {enabled: true}));
                break
            }
            case 'child': {
                const option = await me.editOption({});
                option && me.changeOption(found, o => (o.children ||= []).push(me.newOption(option)));
                break
            }
            case 'up':
            case 'down': {
                const to = found.index + (action === 'up' ? -1 : 1);
                to >= 0 && to < found.siblings.length && me.changeSiblings(found, siblings => {
                    const [moved] = siblings.splice(found.index, 1);
                    siblings.splice(to, 0, moved)
                });
                break
            }
            case 'delete':
                me.changeSiblings(found, siblings => siblings.splice(found.index, 1));
                break
        }
    }

    /**
     * @summary A double click on an option edits it.
     * @param {Object} data dblclick event
     */
    onDoubleClick(data) {
        const node  = this.tree.nodeFromPath(data.path || []),
              found = node && this.find(Number(node.id));

        found && this.runAction('edit', found)
    }

    /**
     * @param {Object} attributes from the option dialog
     * @returns {Object}
     */
    newOption(attributes) {
        return {id: null, enabled: true, children: [], ...attributes, key: ++keySeed}
    }

    /**
     * Changes the option (in a copy of the value)
     * @param {Object} found find() result
     * @param {Function} fn (option) => void
     */
    changeOption(found, fn) {
        this.change(list => {
            const copy = SelectOptionsField.findIn(list, found.option.key);
            copy && fn(copy.option)
        })
    }

    /**
     * Changes the option's sibling list (in a copy of the value)
     * @param {Object} found find() result
     * @param {Function} fn (siblings) => void
     */
    changeSiblings(found, fn) {
        this.change(list => {
            const copy = SelectOptionsField.findIn(list, found.option.key);
            copy && fn(copy.siblings)
        })
    }

    /**
     * @param {Object} option
     * @returns {Promise<Object|null>}
     */
    editOption(option) {
        return OptionDialog.ask({appName: this.appName, windowId: this.windowId, option, colors: !this.flat})
    }
}

export default Neo.setupClass(SelectOptionsField);
