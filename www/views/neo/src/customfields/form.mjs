import {LEVEL_READ}     from '../Acl.mjs';
import {conditionValue} from './conditions.mjs';
import customFields from './customFields.mjs';
import FormFieldSet from './FormFieldSet.mjs';

/**
 * Field sets that are not added by a parent (parentFieldSetId): those without a
 * readable parent, and in a parent cycle the first set of the cycle, so no set is lost
 * (FormFieldSet stops nesting at a set it already contains)
 * @param {Object[]} fieldSets sorted
 * @returns {Object[]}
 */
export function topLevelFieldSets(fieldSets) {
    const byId = new Map(fieldSets.map(fs => [String(fs.id), fs]));

    return fieldSets.filter(fs => {
        const chain = [fs];
        let current = fs;

        while (current.parentFieldSetId && byId.has(String(current.parentFieldSetId))) {
            current = byId.get(String(current.parentFieldSetId));

            if (chain.includes(current)) {
                // a cycle: its first set in sort order is the root
                const cycle = chain.slice(chain.indexOf(current));
                return fieldSets.find(f => cycle.includes(f)) === fs
            }

            chain.push(current)
        }

        return current === fs
    })
}

/**
 * @summary Adds the custom field sets of formWindow.entityName to a GO.form.Dialog
 * (GOUI FormWindow.addCustomFields()): fieldsets with isTab get a card of their own,
 * the others go below the general fields. Loads `customFields` with the entity.
 *
 * Fieldsets follow their filter: shown only while the entity values match (e.g.
 * noteBookId), checked on load and when a filtered property changes. Fields with a
 * condition (relatedFieldCondition) become required or hidden while it matches,
 * checked on load and when a field the condition reads changes.
 *
 * Sets the user may only read (permissionLevel <= LEVEL_READ) are left out, so their
 * fields are neither shown nor submitted.
 *
 * With `fieldSetId` only that set is shown, in the general tab without its legend
 * (GO.customfields.EditFieldSetDialog edits one set from the detail).
 *
 * @param {GO.form.Dialog} win
 * @param {Object} [options]
 * @param {String|Number|null} [options.fieldSetId=null] only this set
 * @returns {Promise<void>} resolves once the fields exist (before the form loads)
 */
export async function addCustomFieldsTo(win, {fieldSetId = null} = {}) {
    const entity = win.entityName;

    if (!entity) {
        return
    }

    try {
        await customFields.load()
    } catch (e) {
        console.warn('Custom fields not loaded', e);
        return
    }

    const fieldSets = customFields.getFieldSets(entity)
        // sets the user may only read stay out of the dialog (ExtJS form/Dialog.js getCustomFieldSets())
        .filter(fs => (fs.permissionLevel || 0) > LEVEL_READ)
        .filter(fs => fieldSetId == null || String(fs.id) === String(fieldSetId));

    if (!fieldSets.length || win.isDestroyed) {
        return
    }

    const {form}      = win,
          filterProps = customFields.getFilterProperties(entity);

    // the entity's values and the properties the filters read
    if (form.properties) {
        form.properties = [...new Set([...form.properties, 'customFields', ...filterProps])]
    }

    // a new entity starts with the field defaults
    if (!win.entityId) {
        const defaults = {};

        fieldSets.forEach(fs => customFields.getFields(fs).forEach(f => {
            if (f.default !== null && f.default !== undefined && f.default !== '') {
                defaults[f.databaseName] = f.default
            }
        }));

        Object.keys(defaults).length && (win.values = {
            ...win.values,
            customFields: {...defaults, ...(win.values?.customFields || {})}
        })
    }

    const topLevel = fieldSetId == null ? topLevelFieldSets(fieldSets) : fieldSets;

    const fieldsets = topLevel.map(fieldSet => {
        if (fieldSetId != null) {
            return {fieldset: win.generalTab.add({module: FormFieldSet, fieldSet, isCard: true, flex: 'none'}), card: null}
        }

        if (fieldSet.isTab) {
            const card = win.addCard({
                header: {text: fieldSet.name},
                items : [{module: FormFieldSet, fieldSet, isCard: true, flex: 'none'}]
            });

            return {fieldset: card.items[0], card}
        }

        return {fieldset: win.generalTab.add({module: FormFieldSet, fieldSet, flex: 'none'}), card: null}
    });

    const refresh = async () => {
        if (win.isDestroyed) {
            return
        }

        const values      = {...form.entityData, ...await form.getEntityValues()},
              cardItems   = win.cards.getCardContainer().items,
              tabButtons  = win.cards.getTabBar().items;

        fieldsets.forEach(({fieldset, card}) => {
            const visible = fieldset.applyFilter(values);

            if (card) {
                const index  = cardItems.indexOf(card),
                      button = tabButtons[index];

                button && (button.hidden = !visible);
                !visible && win.cards.activeIndex === index && (win.cards.activeIndex = 0)
            }

            fieldset.showReadOnlyValues(form.entityData?.customFields)
        })
    };

    // conditions (relatedFieldCondition) read form fields by name or custom field databaseName
    const conditionNames = new Set(fieldsets.flatMap(({fieldset}) => fieldset.getConditionFieldNames()));

    const applyConditions = async () => {
        if (win.isDestroyed || !conditionNames.size) {
            return
        }

        const byName = new Map((await form.getFields()).filter(f => f.name).map(f => [f.name, f])),
              data   = form.entityData || {},
              get    = name => conditionValue(
                  byName.get(name) || byName.get('customFields.' + name) || null,
                  name.split('.').reduce((v, key) => v?.[key], data) ?? data.customFields?.[name]
              );

        win.isDestroyed || fieldsets.forEach(({fieldset}) => fieldset.applyConditions(get))
    };

    const isConditionField = f => conditionNames.has(f.name) ||
        (f.name?.startsWith('customFields.') && conditionNames.has(f.name.slice(13)));

    let listening = false;

    form.on('load', async () => {
        await refresh();
        await applyConditions();

        if (!listening && !win.isDestroyed) {
            listening = true;

            const fields = await form.getFields();

            // filtered properties (e.g. the note book combo) switch fieldsets live
            fields.filter(f => filterProps.includes(f.name) && !f.goCustomField)
                .forEach(f => f.on('change', refresh));

            // fields a condition reads make other fields required or hidden live
            fields.filter(isConditionField).forEach(f => f.on('change', applyConditions))
        }
    })
}
