import Toolbar         from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../../button/Button.mjs';
import MultiselectField from './Field.mjs';
import {t} from '../../Translate.mjs';
import Window, {headerTools} from '../../Window.mjs';

/**
 * @summary Picks entities from a checkbox list (ExtJS go.form.multiselect.Field in a dialog), e.g.
 * the task lists of the start page's tasks portlet.
 *
 * Named after ExtJS go.form.multiselect.Window; ask() resolves with the checked ids in the type
 * they came in, or [{<idField>: id}] with `idField` (see GO.form.multiselect.Field).
 *
 *     const ids = await EntitySelectDialog.ask({appName, windowId, title: t('Visible lists'),
 *         entity: 'TaskList', jmapFilter: {role: 'list'}, value: ['1', '5']})   // null: cancelled
 *
 * `hint` shows a line of secondary text above the list (`hint: t('Leave empty to show all assets.')`).
 * `queryArgs` adds Entity/query arguments (`{viewType: 'combo'}`, ExtJS storeBaseParams). Enter on a row of the list
 * saves (ExtJS GO.dialog.SelectGroups); Enter in the search searches, on a check box it toggles.
 */
class EntitySelectDialog extends Window {
    static config = {
        className: 'GO.form.multiselect.Window',
        cls      : ['go-multiselect-window'],
        modal    : true,
        headerConfig: headerTools('close'),
        keys     : {Enter: 'onEnterKey'},
        resizable: true,
        title    : '',
        wrapperStyle: {
            height   : '500px',
            maxHeight: '90vh',
            maxWidth : '100vw',
            width    : '500px'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * @member {Object} jmapFilter={}
         */
        jmapFilter: {},
        /**
         * Extra Entity/query arguments (GO.form.multiselect.Field queryArgs)
         * @member {Object|null} queryArgs=null
         */
        queryArgs: null,
        /**
         * Entity/get properties of the list, null: its default (id, name). `Principal` lists users with their avatar.
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Property of a value item that holds the id (GO.form.multiselect.Field idField)
         * @member {String|null} idField=null
         */
        idField: null,
        /**
         * Secondary text above the list, null for none
         * @member {String|null} hint=null
         */
        hint: null,
        /**
         * Checked ids, or idField records
         * @member {Array} value=[]
         */
        value: []
    }

    /**
     * Checked ids, null when cancelled
     * @member {Array|null} answer=null
     */
    answer = null

    /**
     * @summary Builds the checkbox list with the checked value and the Cancel / Save buttons.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [...me.hint ? [{
            ntype: 'component',
            cls  : ['go-hint', 'go-multiselect-window-hint'],
            flex : 'none',
            text : me.hint
        }] : [], {
            module    : MultiselectField,
            reference : 'list',
            flex      : 1,
            entity    : me.entity,
            jmapFilter: me.jmapFilter,
            queryArgs : me.queryArgs,
            ...me.properties ? {properties: me.properties} : {},
            idField   : me.idField,
            value     : me.value || []
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Save'),
                handler: () => me.onSave()
            }]
        }]
    }

    /**
     * @summary Enter saves, unless it is meant for the field or button it was pressed in: the search (searches now)
     * or a check box (toggles it).
     * @param {Object} data keydown event data
     */
    onEnterKey(data) {
        const {altKey, ctrlKey, keyCode, metaKey, shiftKey, target} = data;

        // keyCode 229: the Enter confirms an IME composition
        if (altKey || ctrlKey || metaKey || shiftKey || keyCode === 229 || target?.isContentEditable ||
            ['input', 'textarea', 'select', 'button'].includes(target?.tagName)) {
            return
        }

        this.onSave()
    }

    /**
     * @summary Closes with the checked ids as the answer.
     */
    onSave() {
        this.answer = this.getReference('list').getSubmitValue();
        this.close()
    }

    /**
     * @summary Opens the dialog and resolves when it closes
     * @param {Object} config appName, windowId, title, entity, jmapFilter, queryArgs, properties, value, hint
     * @returns {Promise<Array|null>}
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(EntitySelectDialog, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }
}

export default Neo.setupClass(EntitySelectDialog);
