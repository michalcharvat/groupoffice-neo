import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import {LEVEL_READ} from '../Acl.mjs';
import Button    from '../button/Button.mjs';
import {copyOnClick} from '../clipboard.mjs';
import Card      from '../detail/Card.mjs';
import client    from '../jmap/Client.mjs';
import {escapeHtml} from '../Format.mjs';
import {notifyError} from '../Notify.mjs';
import {t} from '../Translate.mjs';
import CustomFieldRelationGrid from './CustomFieldRelationGrid.mjs';
import customFields, {matchesFilter} from './customFields.mjs';
import {getType} from './types.mjs';

/**
 * @summary One custom field set in a detail view (GOUI customfields/DetailFieldset.ts): a
 * collapsible card listing label and value of the fields that have a value.
 *
 * Its edit tool opens GO.customfields.EditFieldSetDialog with just this set, for users who may edit
 * the entity and write the set (setEditTarget()).
 *
 * Named after ExtJS go.customfields.DetailPanel; GO.customfields.DetailFieldsets below adds one per set.
 */
class DetailPanel extends Card {
    static config = {
        className: 'GO.customfields.DetailPanel',
        cls      : ['go-cf-detail'],
        hidden   : true,
        /**
         * GO FieldSet entity
         * @member {Object|null} fieldSet=null
         */
        fieldSet: null
    }

    /**
     * @summary Takes title and state id from the field set.
     * @param {Object} config
     */
    construct(config) {
        config.title   ??= config.fieldSet?.name || '';
        config.stateId ??= 'cf-detail-' + config.fieldSet?.id;

        super.construct(config)
    }

    /**
     * Id of the entity the edit tool edits, null: no edit tool
     * @member {String|null} editEntityId=null
     */
    editEntityId = null

    /**
     * @summary The edit tool, hidden until setEditTarget() gives an entity.
     * @returns {Object[]}
     */
    createTools() {
        return [{
            module   : Button,
            icon     : 'edit',
            reference: 'editTool',
            tooltip  : t('Edit'),
            hidden   : true,
            handler  : () => this.openEditDialog()
        }]
    }

    /**
     * @summary Shows the edit tool for an entity the user may edit, when the user may write the set.
     * @param {String|null} entityId null: hides it
     */
    setEditTarget(entityId) {
        let me = this;

        me.editEntityId = entityId && (me.fieldSet.permissionLevel || 0) > LEVEL_READ ? String(entityId) : null;
        me.getReference('editTool').hidden = !me.editEntityId
    }

    /**
     * @summary Opens the dialog with the fields of this set; the card reloads on the server's change push.
     * @returns {Promise<void>}
     */
    async openEditDialog() {
        let me = this;

        if (!me.editEntityId) {
            return
        }

        try {
            // loaded on use: the form dialog is not needed to show a detail
            const {default: EditFieldSetDialog} = await import('./EditFieldSetDialog.mjs');

            me.isDestroyed || Neo.create(EditFieldSetDialog, {
                appName   : me.appName,
                windowId  : me.windowId,
                entityName: me.fieldSet.entity,
                fieldSetId: me.fieldSet.id,
                entityId  : me.editEntityId
            })
        } catch (e) {
            notifyError(me, e)
        }
    }

    createBody() {
        return [{
            ntype    : 'component',
            reference: 'list',
            cls      : ['go-cf-detail-list'],
            html     : ''
        }]
    }

    /**
     * @param {Object} values the entity's customFields
     * @returns {Promise<String>} HTML, '' when no field has a value
     */
    async render(values = {}) {
        const rows = [],
              {fieldSet} = this;
        let valueRows = 0;

        for (const field of customFields.getFields(fieldSet)) {
            const type = getType(field),
                  html = await type.detailHtml(field, values?.[field.databaseName]);

            if (html) {
                type.noValue || valueRows++;
                rows.push(type.noValue
                    ? `<div class="go-cf-detail-notes">${html}</div>`
                    : `<div class="go-cf-detail-row"><label>${escapeHtml(field.name)}</label><div>${html}</div></div>`)
            }
        }

        // a set with nothing but admin notes shows nothing
        return valueRows ? columnsHtml(rows, fieldSet.columns) : ''
    }

    /**
     * @param {String} html
     */
    showHtml(html) {
        this.getReference('list').html = html;
        this.hidden = !html
    }
}

const DetailPanelClass = Neo.setupClass(DetailPanel);

/**
 * @summary The rows in `columns` columns (the field set's "columns" setting), the first column takes the remainder,
 * like GOUI DetailFieldset.addInColumns(); one column: the rows as they are.
 * @param {String[]} rows
 * @param {Number} [columns=1]
 * @returns {String}
 */
export function columnsHtml(rows, columns = 1) {
    columns = Math.min(parseInt(columns) || 1, rows.length);

    if (columns < 2) {
        return rows.join('')
    }

    const perColumn = Math.floor(rows.length / columns),
          html      = [];
    let start = 0;

    for (let i = 0; i < columns; i++) {
        const end = start + perColumn + (i === 0 ? rows.length % columns : 0);
        html.push(`<div class="go-cf-detail-column">${rows.slice(start, end).join('')}</div>`);
        start = end
    }

    return `<div class="go-cf-detail-columns">${html.join('')}</div>`
}

/**
 * @summary The custom field sets of an entity in a detail view, one card per set, hidden
 * when the set has no values or its filter does not match the entity.
 *
 *     {module: DetailFieldsets, reference: 'customFields'}
 *     detailFieldsets.setEntity('Note', 5);
 *
 * Below the sets come the custom field relation grids (GO.customfields.CustomFieldRelationGrid): one
 * per custom field of this entity's type with "Show information panel" (e.g. the contacts whose
 * "Mentor" field is the shown contact).
 *
 * Set `editable` before setEntity() to give the cards an edit tool (GO.detail.Panel does, by canEdit()).
 *
 * Reloads when the server reports a change of the entity type. An entity without a
 * JMAP get (a legacy ActiveRecord such as files `File`) passes its values, e.g. from a
 * legacy display response: `setEntity('File', 5, {customFields: {…}})`; its caller
 * passes them again after a change.
 * @class GO.customfields.DetailFieldsets
 * @extends Neo.container.Base
 */
class DetailFieldsets extends Container {
    static config = {
        className: 'GO.customfields.DetailFieldsets',
        cls      : ['go-cf-detail-sets'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : []
    }

    /** {entity, entityId, values} */
    current = null
    /**
     * The user may edit the entity: the set cards get their edit tool
     * @member {Boolean} editable=false
     */
    editable = false
    /**
     * The relation grids, after the set cards
     * @member {GO.customfields.CustomFieldRelationGrid[]} relationGrids=[]
     */
    relationGrids = []
    /** entity type the cards were built for */
    builtFor = null
    generation = 0

    /**
     * @summary Follows server changes of the entity and copies encrypted values on click.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.removeStateListener = client.on('stateChange', ({changed}) => {
            me.current && !me.current.values && changed?.includes(me.current.entity) && me.reload()
        });

        // encrypted values copy on click
        copyOnClick(me)
    }

    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * @param {String|null} entity e.g. 'Note'
     * @param {String|null} entityId
     * @param {Object|null} values=null the entity's properties with customFields, instead of
     *     a JMAP get
     */
    setEntity(entity, entityId, values=null) {
        this.current = entity && entityId ? {entity, entityId, values} : null;
        this.reload()
    }

    /**
     * @summary Shows the field sets of the current entity, one card per set that has values.
     */
    async reload() {
        let me         = this,
            generation = ++me.generation,
            {current}  = me;

        // the previous entity's edit tool must not stay clickable while this one loads
        me.items.forEach(card => card.setEditTarget?.(null));

        if (!current) {
            me.items.forEach(card => card.hidden = true);
            me.relationGrids.forEach(grid => grid.setEntity(null, null));
            return
        }

        try {
            await customFields.load();

            if (me.isDestroyed || generation !== me.generation) {
                return
            }

            const fieldSets = customFields.getFieldSets(current.entity);

            if (me.builtFor !== current.entity) {
                me.removeAll(true);
                me.builtFor = current.entity;
                fieldSets.length && me.add(fieldSets.map(fieldSet => ({module: DetailPanelClass, fieldSet, flex: 'none'})));

                const relations = current.values ? [] : customFields.getRelationFields(current.entity);
                me.relationGrids = relations.length ? me.add(relations.map(({field, fieldSet}) => ({
                    module         : CustomFieldRelationGrid,
                    entity         : fieldSet.entity,
                    field,
                    title          : field.options?.informationPanelTitle || field.name,
                    expandByDefault: !!field.options?.expandByDefault,
                    flex           : 'none'
                }))) : []
            }

            me.relationGrids.forEach(grid => grid.setEntity(current.entity, current.entityId));

            if (!fieldSets.length) {
                return
            }

            const [entity] = current.values ? [current.values] : await client.get(current.entity, [current.entityId],
                ['id', 'customFields', ...customFields.getFilterProperties(current.entity)]);

            if (me.isDestroyed || generation !== me.generation) {
                return
            }

            for (const card of me.items.filter(item => item instanceof DetailPanelClass)) {
                // an admin may have changed the set (e.g. its permission) since the cards were built
                card.fieldSet = fieldSets.find(fs => String(fs.id) === String(card.fieldSet.id)) || card.fieldSet;

                const html = entity && matchesFilter(card.fieldSet, entity) ? await card.render(entity.customFields) : '';

                if (me.isDestroyed || generation !== me.generation) {
                    return
                }

                if (!card.isDestroyed) {
                    card.showHtml(html);
                    card.setEditTarget(me.editable && !current.values ? current.entityId : null)
                }
            }
        } catch (e) {
            console.warn('Custom fields detail', e)
        }
    }
}

export default Neo.setupClass(DetailFieldsets);
