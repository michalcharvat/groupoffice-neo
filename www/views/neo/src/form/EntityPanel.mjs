import FormContainer from '../../node_modules/neo.mjs/src/form/Container.mjs';
import './nestedFields.mjs';
import client        from '../jmap/Client.mjs';
import {loadFormExtensions, saveFormExtensions} from './formExtensions.mjs';
import {t}           from '../Translate.mjs';

/**
 * @summary A form that loads and saves one JMAP entity (GOUI DataSourceForm).
 *
 * Named after ExtJS go.form.EntityPanel; like GOUI DataSourceForm it is a neo form container, not an Ext FormPanel.
 *
 *     form.create({noteBookId: 3});  // new entity, initial values
 *     await form.load(5);            // Note/get
 *     await form.submit();           // Note/set: create, or update with the modified fields only
 *
 * Fields bind by name (formGroup for nested properties, e.g. formGroup 'customFields').
 * Values without a field are kept and sent on create (defaults like noteBookId
 * a subclass does not show).
 *
 * Events:
 * - beforeload {data}         entity fetched (also the saved one after Apply), not set on the fields yet
 * - load       {data}         values set (also after create())
 * - loaderror  {error}
 * - beforesave {data, isNew, cancel}  data is mutable, set cancel = true to stop
 * - save       {data, isNew, created}  data: the full entity after saving; created: the
 *               properties the server returned for a new entity (only there, e.g. a new API key's token)
 * - saveerror  {error, validationErrors}  validationErrors are shown on the fields
 * - invalid    {}           client-side validation failed
 */
class EntityPanel extends FormContainer {
    static config = {
        className: 'GO.form.EntityPanel',
        /**
         * JMAP entity name, e.g. 'Note'
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Properties to fetch in load(), null for all
         * @member {String[]|null} properties=null
         */
        properties: null
    }

    /**
     * Id of the loaded entity, null while creating
     * @member {String|null} currentId=null
     */
    currentId = null

    /**
     * The store or component that shows the saved entity and needs no reload for an update made here: a
     * GO.data.JmapStore patches its records (client 'change'). Only when an update can't change which records
     * that store lists, or their order
     * @member {Object|null} origin=null
     */
    origin = null

    /**
     * Last loaded or saved entity / initial values
     * @member {Object} entityData={}
     */
    entityData = {}

    /**
     * Submit values right after load()/create(): path → value, for isModified()
     * @member {Object} originalValues={}
     */
    originalValues = {}

    /**
     * The entity as the server sent it at the last load() or save, as JSON: whether a push changed it
     * (GO.form.Dialog loadExternalChanges); its load hooks may change the object itself
     * @member {String|null} serverJson=null
     */
    serverJson = null

    /**
     * {load, save} of modules (formExtensions.mjs): load(data) is awaited before the values are set
     * (create, load and after a save), save(event) before `beforesave`
     * @member {Object[]} extensions=[]
     */
    extensions = []

    /**
     * Field → last state ({value} or {checked}) the user gave it before the first load() / create() reset the fields; create() puts these
     * back: GO.form.Dialog prepares a new entity after its custom fields, and a fast user types before that.
     * null once the form was filled
     * @member {Map|null} userChanged=null
     */
    userChanged = null

    /**
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.userChanged = new Map();
        // a checkbox submits `checked`, and a reset sets it
        me.on('fieldUserChange', ({component: f}) =>
            me.userChanged?.set(f, typeof f.checked === 'boolean' ? {checked: f.checked} : {value: f.value}))
    }

    /**
     * @returns {Boolean}
     */
    get isNew() {
        return !this.currentId
    }

    /**
     * Prepare the form for a new entity. What the user typed before the form was first filled is kept, also over a
     * value given here (classic go.form.Dialog set only the given fields, so typing survived), and stays modified.
     * @param {Object} [values] initial values
     */
    async create(values = {}) {
        let me = this;

        me.currentId = null;
        me.fire('beforeload', {data: values});
        await me.applyData(values, true);
        me.fire('load', {data: values})
    }

    /**
     * @summary Loads an entity into the form
     * @param {String|Number} id
     * @param {Object} [entity] the entity, already fetched with `properties` (GO.form.Dialog loadExternalChanges)
     * @returns {Promise<Object|null>} the entity, null on failure (loaderror fired)
     */
    async load(id, entity = null) {
        let me = this;

        me.isLoading = t('Loading...');

        try {
            entity ??= (await client.get(me.entity, [String(id)], me.properties || undefined))[0];

            if (!entity) {
                throw new Error(t('Not found'))
            }

            me.currentId  = entity.id;
            me.serverJson = JSON.stringify(entity);
            me.fire('beforeload', {data: entity});
            await me.applyData(entity);
            me.fire('load', {data: entity});

            return entity
        } catch (error) {
            me.isDestroyed || me.fire('loaderror', {error});
            return null
        } finally {
            if (!me.isDestroyed) {
                me.isLoading = false
            }
        }
    }

    /**
     * Sets the values and takes them as the unmodified state
     * @param {Object} data
     * @param {Boolean} [keepTyped=false] put back what the user typed before the first reset, as modified values
     * @protected
     */
    async applyData(data, keepTyped = false) {
        let me = this,
            typed;

        me.entityData = data;
        // fields the extensions add get the values and are part of the unmodified state
        await loadFormExtensions(me.extensions, data);
        await me.resetNamedFields(data);
        await me.clearServerErrors();
        me.originalValues = await me.collectValues();
        // until here: typing during these awaits is the latest value
        typed          = me.userChanged;
        me.userChanged = null;

        // shortcut: a FormGroup row added before the fill is rebuilt by the reset, its typing is lost; and a keystroke
        // during the awaits above lands in originalValues (saved, but no discard question). Rare, fix when reported
        keepTyped && typed?.forEach((state, field) => field.isDestroyed || Object.assign(field, state))
    }

    /**
     * @summary Load / Apply: sets the named fields to values. Unnamed fields keep their value (classic BasicForm.setValues()):
     * reset() would empty them too, e.g. the search box of a list in a card after Apply.
     * @param {Object} [values={}]
     * @protected
     */
    async resetNamedFields(values = {}) {
        (await this.getFields()).forEach(field => {
            field.name && field.reset(Neo.nsWithArrays(this.getFieldPath(field), false, values))
        })
    }

    /**
     * @summary Current submit values by field path
     * @returns {Promise<Object>} path → value
     * @protected
     */
    async collectValues() {
        const values = {};

        (await this.getFields()).forEach(field => {
            if (field.name) {
                values[this.getFieldPath(field)] = EntityPanel.fieldValue(field)
            }
        });

        return values
    }

    /**
     * Submit value of a field. An empty text field is '' like in GOUI: neo
     * returns null, which non-nullable string properties refuse.
     * @param {Neo.form.field.Base} field
     * @returns {*}
     */
    static fieldValue(field) {
        const value = field.getSubmitValue();

        return value == null && ['textfield', 'textarea', 'emailfield', 'passwordfield'].includes(field.ntype) ? '' : value
    }

    /**
     * @summary All values, nested like the entity
     * @returns {Promise<Object>}
     */
    async getEntityValues() {
        const values = {};

        Object.entries(await this.collectValues()).forEach(([path, value]) => {
            EntityPanel.setPath(values, path, value)
        });

        return values
    }

    /**
     * @summary Whether a field value is unchanged. Rows of an array (FormGroup) count as unchanged when
     * the keys of the current row match: a stored row may carry keys without a field.
     * @param {*} a current value
     * @param {*} b original value
     * @param {Boolean} [row=false] a is a row of an array
     * @returns {Boolean}
     */
    static isSameValue(a, b, row = false) {
        const empty = v => v === null || v === undefined || v === '',
              // a map entry set to null means "not set" (e.g. acl {groupId: null} removes the group)
              clean = v => Object.entries(v).filter(([, x]) => x !== null && x !== undefined),
              same  = EntityPanel.isSameValue;

        // JMAP ids come as numbers or strings: a combo that resolved its record returns "65" for 65
        const scalar = v => typeof v === 'number' || typeof v === 'string';

        if ((empty(a) && empty(b)) || (scalar(a) && scalar(b) && String(a) === String(b))) {
            return true
        }

        if (Array.isArray(a) && Array.isArray(b)) {
            // Array.from: a hole of a sparse array is undefined, every() would skip it
            return a.length === b.length && Array.from(a, (v, i) => same(v, b[i], true)).every(Boolean)
        }

        if (Neo.typeOf(a) === 'Object' && Neo.typeOf(b) === 'Object') {
            // shortcut: a row is compared on its own keys, so a row type whose value drops a key when
            // emptied would hide that change; all rows are ContainerFields with fixed keys now
            if (row) {
                return Object.entries(a).every(([k, v]) => same(v, b[k]))
            }

            const ea = clean(a),
                  eb = Object.fromEntries(clean(b));

            return ea.length === Object.keys(eb).length && ea.every(([k, v]) => Object.hasOwn(eb, k) && same(v, eb[k]))
        }

        return Neo.isEqual(a, b)
    }

    /**
     * @summary Whether a field's value is unchanged, for the update patch and the discard question alike. A field
     * with comparison rules of its own implements `isSameValue(value, original)` (e.g. a row whose `null` removes a
     * stored secret, where EntityPanel.isSameValue() takes null as "not set"); other fields use EntityPanel.isSameValue().
     * @param {Neo.form.field.Base|null} field
     * @param {*} value current submit value
     * @param {*} original value in originalValues
     * @returns {Boolean}
     */
    static isSameFieldValue(field, value, original) {
        return typeof field?.isSameValue === 'function' ? !!field.isSameValue(value, original) : EntityPanel.isSameValue(value, original)
    }

    /**
     * Takes a field value that a field set by itself after loading (e.g. a new
     * entity's default ACL) as unmodified
     * @param {String} path field name
     * @param {*} value
     */
    setOriginalValue(path, value) {
        this.originalValues = {...this.originalValues, [path]: value}
    }

    /**
     * @summary Modified values, nested like the entity ({customFields: {color: 'red'}})
     * @returns {Promise<Object>}
     */
    async getModified() {
        let me       = this,
            current  = {},
            modified = {};

        // field and value from one pass (as collectValues(): the last field of a path wins)
        (await me.getFields()).forEach(field => {
            field.name && (current[me.getFieldPath(field)] = {field, value: EntityPanel.fieldValue(field)})
        });

        Object.entries(current).forEach(([path, {field, value}]) => {
            if (!EntityPanel.isSameFieldValue(field, value, me.originalValues[path])) {
                EntityPanel.setPath(modified, path, value)
            }
        });

        return modified
    }

    /**
     * @returns {Promise<Boolean>}
     */
    async isModified() {
        return Object.keys(await this.getModified()).length > 0
    }

    /**
     * @param {Object} target
     * @param {String} path 'a.b.c'
     * @param {*} value
     */
    static setPath(target, path, value) {
        const keys = path.split('.'),
              last = keys.pop();

        keys.forEach(key => {
            target = target[key] ??= {}
        });

        target[last] = value
    }

    /**
     * @summary Validates and saves. Create sends all values, update only the modified ones.
     * @returns {Promise<Object|false>} the saved entity, false when invalid, cancelled or failed
     */
    async submit() {
        let me = this;

        await me.clearServerErrors();

        if (!await me.validate()) {
            me.fire('invalid', {});
            return false
        }

        const isNew = me.isNew;
        let data;

        if (isNew) {
            // values without a field (defaults) + the field values
            const fieldValues = await me.getEntityValues();
            data = {...me.entityData, ...fieldValues};
            delete data.id
        } else {
            data = await me.getModified()
        }

        const event = {data, isNew, cancel: false};

        try {
            await saveFormExtensions(me.extensions, event)
        } catch (error) {
            me.isDestroyed || me.fire('saveerror', {error, validationErrors: null});
            return false
        }

        me.fire('beforesave', event);

        if (event.cancel) {
            return false
        }

        try {
            let id      = me.currentId,
                created = null;

            // nothing changed: nothing to send
            if (isNew || Object.keys(event.data).length) {
                const response = await client.call(me.entity + '/set', isNew
                        ? {create: {new: event.data}}
                        : {update: {[id]: event.data}}, {origin: me.origin}),
                      error    = isNew ? response.notCreated?.new : response.notUpdated?.[id];

                if (error) {
                    throw Object.assign(new Error(EntityPanel.describeError(error)), {setError: error})
                }

                if (isNew) {
                    created = response.created.new;
                    id      = created.id
                }
            }

            const [entity] = await client.get(me.entity, [id], me.properties || undefined);

            if (me.isDestroyed) {
                return entity
            }

            me.currentId  = id;
            me.serverJson = entity ? JSON.stringify(entity) : null;
            // the saved entity is loaded like any other: the listeners prepare it before the fields take it (a
            // SharePanel's fixed rows after a save that changed them); the fallback is already prepared data
            entity && me.fire('beforeload', {data: entity});
            await me.applyData(entity || {...me.entityData, ...event.data, id});
            me.fire('save', {data: me.entityData, isNew, created});

            return me.entityData
        } catch (error) {
            if (!me.isDestroyed) {
                const validationErrors = error.setError?.validationErrors || null;

                validationErrors && await me.showServerErrors(validationErrors);
                me.fire('saveerror', {error, validationErrors})
            }
            return false
        }
    }

    /**
     * @param {Object} error JMAP SetError
     * @returns {String}
     */
    static describeError(error) {
        if (error.validationErrors) {
            return t('You have errors in your form. The invalid fields are marked.')
        }

        return error.description || error.type || t('Error')
    }

    /**
     * Marks the fields with the server's validation errors
     * A relation that failed to save ({code, validationErrors: {...}}) gives its own errors
     * under a dotted path, e.g. 'ntfySettings.topic' for a has-one property.
     * @param {Object} validationErrors {property: {code, description, validationErrors?}}
     * @returns {Promise<String[]>} errors without a field ("property: description")
     */
    async showServerErrors(validationErrors) {
        let me       = this,
            unmapped = [],
            fields   = await me.getFields(),
            flat     = [];

        me.serverErrorFields = [];

        const flatten = (errors, prefix) => Object.entries(errors).forEach(([key, error]) => {
            const nested = error?.validationErrors;

            nested && typeof nested === 'object' && Object.keys(nested).length
                ? flatten(nested, prefix + key + '.')
                : flat.push([prefix + key, error || {}])
        });

        flatten(validationErrors, '');

        flat.forEach(([property, error]) => {
            const field       = fields.find(f => f.name && me.getFieldPath(f) === property),
                  description = error.description || error.code || t('Error');

            if (field && 'validator' in field) {
                // every validate() recomputes the error, so the server error goes in as a
                // validator that holds until the value changes
                const {validator} = field,
                      value       = field.value;

                field.goServerError = {validator};
                field.validator     = f => Neo.isEqual(f.value, value) ? description : (typeof validator === 'function' ? validator.call(f, f) : true);

                // neo runs a validator only on a value: an empty field gets the error as neo's externalError, which
                // a new value clears
                if ((value === null || value === undefined || value === '') && 'externalError' in field) {
                    field.externalError          = description;
                    field.goServerError.external = true
                }

                field.validate(false);
                me.serverErrorFields.push(field)
            } else {
                unmapped.push(property + ': ' + description)
            }
        });

        me.unmappedErrors = unmapped;

        return unmapped
    }

    /**
     * @protected
     */
    async clearServerErrors() {
        (this.serverErrorFields || []).forEach(field => {
            if (!field.isDestroyed && field.goServerError) {
                field.goServerError.external && (field.externalError = null);
                field.validator = field.goServerError.validator;
                delete field.goServerError
            }
        });

        this.serverErrorFields = [];
        this.unmappedErrors    = []
    }

    /**
     * Client-side validation, GO's required text
     * @returns {Promise<Boolean>}
     */
    async validate() {
        (await this.getFields()).forEach(field => {
            if ('errorTextRequired' in field && field.errorTextRequired === 'Required') {
                field.errorTextRequired = t('Required field')
            }
        });

        return super.validate()
    }

    /**
     * First invalid field, e.g. to show its tab and focus it
     * @returns {Promise<Neo.form.field.Base|null>}
     */
    async findFirstInvalid() {
        // fields with a server error first
        const serverField = (this.serverErrorFields || []).find(field => !field.isDestroyed && !field.isValid());

        return serverField || (await this.getFields()).find(field => !field.isValid()) || null
    }
}

export default Neo.setupClass(EntityPanel);
