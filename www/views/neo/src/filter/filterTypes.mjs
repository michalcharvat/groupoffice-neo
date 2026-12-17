import Container      from '../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField      from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import customFields   from '../customfields/customFields.mjs';
import {decimalsOf, flattenOptions, getType} from '../customfields/types.mjs';
import Chips from '../form/Chips.mjs';
import ChipsField     from '../form/ChipsField.mjs';
import GroupChips     from '../groups/GroupChips.mjs';
import UserChips      from '../users/UserChips.mjs';
import GroupCombo     from '../groups/GroupCombo.mjs';
import ComboBox   from '../form/ComboBox.mjs';
import DateField      from '../form/DateField.mjs';
import DateRangeField from '../form/DateRangeField.mjs';
import NumberField    from '../form/NumberField.mjs';
import OptionsChips   from '../form/OptionsChips.mjs';
import PrincipalCombo from '../PrincipalCombo.mjs';
import SelectField    from '../form/SelectField.mjs';
import {linkFilterEntities} from '../links/linkTypes.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {t} from '../Translate.mjs';

/**
 * Value editors of the saved filter conditions (GO.filter.FilterDialog), the neo version of
 * go.filter.types and the combos ExtJS filter definitions name as `type`.
 *
 * A filter definition: {name, title, type, multiple, ...}
 *
 * - `string`: an operator (contains, equals, starts with, ends with) and text, saved with GO's
 *   wildcards (go.filter.types.string); `multiple` takes a comma separated list. The "text"
 *   filter has no wildcards (go.util.Filters.normalize): plain text; neither has one with `wildcards: false`.
 * - `number`: an operator (=, >, >=, <, <=) and a number (go.filter.types.number)
 * - `date`: before / after today plus N days, months or years, before / after / on a date,
 *   or empty (go.filter.types.date)
 *   A saved value these editors can't show (a range "10..20", "<-1 week") stays as it is.
 * - `select`: `options: [{value, title}]` (ExtJS go.filter.types.select)
 * - `user`: a user id (ExtJS go.users.UserCombo)
 * - `group`: a group id (ExtJS go.groups.GroupCombo)
 * - `entity`: an id of `entity`, offered with `jmapFilter` and `displayField` (default "name"),
 *   e.g. {type: 'entity', entity: 'AddressBook'} (ExtJS module combos like AddresBookCombo).
 *   Optional: `queryArgs` (extra Entity/query arguments, e.g. {viewType: 'combo'}),
 *   `displayRenderer(entity)` (plain text instead of displayField; its `properties` listed),
 *   `picker(def, {multiple, jmapFilter})` (field config used instead of the built-in combo /
 *   chips; `multiple` false: its value is one id, true: an array of ids; `jmapFilter` includes
 *   the scope of an input field; an input field adds its own `userChange` listener), e.g. a tree
 *   picker of nested groups.
 * - `link`: {entity} of the items it has links to (ExtJS go.links.FilterLinkEntityCombo)
 *
 * Combo values are saved as one value, like the ExtJS filter dialog does.
 */

/**
 * @summary Whether a string filter matches with %…% (GO's wildcard filters): every string filter but "text", unless the
 * definition says `wildcards: false` (exact match, classic go.filter) or `true`.
 * @param {Object} def
 * @returns {Boolean}
 */
export function usesWildcards(def) {
    return def?.type === 'string' && (def.wildcards ?? def.name.toLowerCase() !== 'text')
}

const isEmpty = v => v === null || v === undefined || v === '';

/** Value of a combo field: the id, null when none is chosen */
const comboValue = comp => {
    const v = comp.getSubmitValue?.() ?? comp.value;
    return isEmpty(v) ? undefined : v
};

/** One saved value: a combo shows one, an array of more cannot be edited here */
const single = v => Array.isArray(v) ? (v.length === 1 ? v[0] : undefined) : v;

const isScalar = v => typeof v === 'string' || typeof v === 'number';

/**
 * The saved value when the field still shows what it showed when it was opened: an edit
 * of another condition must not change this one (e.g. an exact "Acme" would become "%Acme%")
 * @param {Object} comp value field with goShown / goSaved
 * @param {*} current what the field shows now
 * @returns {*} the saved value, undefined when changed or new
 */
const unchanged = (comp, current) => comp.goSaved !== undefined && current === comp.goShown ? comp.goSaved : undefined;

const text = {
    // null ("is empty") and objects can't be typed: such conditions are kept as they are
    accepts: value => isScalar(value) || (Array.isArray(value) && value.length > 0 && value.every(isScalar)),

    field(def, value) {
        let v = Array.isArray(value) ? value.join(', ') : String(value ?? '');

        // "contains" (%x%) shows as x; other patterns (x%, exact) keep their % so saving keeps them
        if (usesWildcards(def)) {
            v = v.split(', ').map(s => /^%.*%$/.test(s) ? s.slice(1, -1) : s).join(', ')
        }

        return {module: TextField, value: v, goShown: v.trim(), goSaved: value}
    },

    read(def, comp) {
        const input = String(comp.value ?? '').trim(),
              saved = unchanged(comp, input);

        if (saved !== undefined) {
            return saved
        }

        if (!input) {
            return undefined
        }

        let values = def.multiple ? input.split(',').map(s => s.trim()).filter(Boolean) : [input];

        // GO's wildcard filters: plain text means "contains", a value with % is a pattern
        if (usesWildcards(def)) {
            values = values.map(v => v.includes('%') ? v : `%${v}%`)
        }

        return def.multiple ? values : values[0]
    }
};

/**
 * Field state of an operator editor: what unchanged() compares
 * @param {Neo.container.Base} comp
 * @returns {String}
 */
// a TextField turns '' into null: both count as empty
const partsState = comp => JSON.stringify(comp.items.map(i => i.hidden || i.value === '' ? null : i.value ?? null));

/**
 * An operator select and the fields of its value, the fields shown per operator
 * (go.filter.types.string / number / date)
 * @param {Object[]} operators [{value, text}], values not empty (SelectField)
 * @param {String} op shown operator
 * @param {Object[]} parts field configs; `goOps` lists the operators that show the field
 * @param {*} saved saved value, undefined for a new condition
 * @returns {Object} container config, read with part()
 */
function operatorField(operators, op, parts, saved) {
    const show = (container, value) => container.items.forEach(item => {
        item.goOps && (item.hidden = !item.goOps.includes(value))
    });

    const items = [{
        module   : SelectField,
        goPart   : 'op',
        labelText: t('Operator'),
        labelPosition: 'inline',
        width    : 170,
        flex     : 'none',
        options  : operators,
        value    : op,
        listeners: {change: ({component, value}) => show(component.up(), value)}
    }, ...parts.map(p => ({labelPosition: 'inline', flex: 1, ...p, hidden: !!p.goOps && !p.goOps.includes(op)}))];

    return {
        module : Container,
        cls    : ['go-filter-value'],
        layout : {ntype: 'hbox', align: 'center'},
        style  : {gap: '8px'},
        goSaved: saved,
        // what the fields show now, see unchangedParts()
        goShown: partsState({items}),
        items
    }
}

/**
 * @param {Neo.container.Base} comp an operatorField()
 * @param {String} name goPart
 * @returns {*} the part's value
 */
const part = (comp, name) => comp.items.find(i => i.goPart === name)?.value ?? null;

/**
 * The saved value while the editor shows what it showed when it was opened (see unchanged()):
 * an edit of another condition must not rewrite this one ("10" → 10, "a, b" split)
 * @param {Neo.container.Base} comp
 * @returns {*}
 */
const unchangedParts = comp => comp.goSaved !== undefined && partsState(comp) === comp.goShown ? comp.goSaved : undefined;

const STRING_OPS = () => [
    {value: 'contains',   text: t('contains')},
    {value: 'equals',     text: t('equals')},
    {value: 'startswith', text: t('starts with')},
    {value: 'endswith',   text: t('ends with')}
];

/**
 * @param {String} value saved string with GO wildcards
 * @returns {{op: String, text: String}}
 */
export function parseStringValue(value) {
    const v      = String(value),
          prefix = v.startsWith('%'),
          suffix = v.length > (prefix ? 1 : 0) && v.endsWith('%'),
          op     = prefix && suffix ? 'contains' : prefix ? 'endswith' : suffix ? 'startswith' : 'equals';

    return {op, text: v.slice(prefix ? 1 : 0, suffix ? -1 : undefined)}
}

/**
 * @param {String} op
 * @param {String} text
 * @returns {String} the value with GO wildcards
 */
export function buildStringValue(op, text) {
    return {contains: `%${text}%`, startswith: `${text}%`, endswith: `%${text}`}[op] ?? text
}

const wildcardString = {
    // one operator for all values; a list item with a comma would split on save
    accepts: value => {
        const values = [value].flat(),
              ops    = new Set(values.map(v => parseStringValue(v).op));

        return text.accepts(value) && ops.size === 1 && (values.length === 1 || !values.some(v => String(v).includes(',')))
    },

    field(def, value) {
        const values = value === undefined ? [] : [value].flat(),
              parsed = values.map(parseStringValue);

        return operatorField(STRING_OPS(), parsed[0]?.op || 'contains', [{
            module   : TextField,
            goPart   : 'value',
            labelText: t('Value'),
            value    : parsed.map(p => p.text).join(', ')
        }], value)
    },

    read(def, comp) {
        const saved = unchangedParts(comp);

        if (saved !== undefined) {
            return saved
        }

        const input = String(part(comp, 'value') ?? '').trim(),
              op    = part(comp, 'op');

        if (!input) {
            return undefined
        }

        const values = (def.multiple ? input.split(',').map(s => s.trim()).filter(Boolean) : [input]).map(v => buildStringValue(op, v));

        return def.multiple ? values : values[0]
    }
};

const NUMBER_OPS = () => [
    {value: '=',  text: t('equals')},
    {value: '>',  text: t('is greater than')},
    {value: '>=', text: t('is greater than or equal')},
    {value: '<',  text: t('is less than')},
    {value: '<=', text: t('is less than or equal')}
];

/**
 * @param {*} value saved number filter value: 10, "10", "> 10", ">=1.5"
 * @returns {{op: String, number: Number}|null} null for what the editor can't show (ranges, lists)
 */
export function parseNumberValue(value) {
    const m = isScalar(value) ? String(value).match(/^\s*(>=|<=|>|<)?\s*(-?\d+(?:\.\d+)?)\s*$/) : null;
    return m ? {op: m[1] || '=', number: parseFloat(m[2])} : null
}

const number = {
    accepts: value => !!parseNumberValue(single(value)),

    field(def, value) {
        const parsed = value === undefined ? null : parseNumberValue(single(value));

        return operatorField(NUMBER_OPS(), parsed?.op || '=', [{
            module   : NumberField,
            goPart   : 'value',
            labelText: t('Value'),
            // 2 like the ExtJS number filter, more when the saved value has them
            decimals : Math.max(2, String(parsed?.number ?? '').split('.')[1]?.length || 0),
            value    : parsed?.number ?? null
        }], value)
    },

    read(def, comp) {
        const saved = unchangedParts(comp),
              n     = part(comp, 'value'),
              op    = part(comp, 'op');

        if (saved !== undefined) {
            return saved
        }

        return n === null ? undefined : op === '=' ? n : `${op} ${n}`
    }
};

const DATE_OPS = () => [
    {value: 'before',     text: t('is before, today plus')},
    {value: 'after',      text: t('is after, today plus')},
    {value: 'beforedate', text: t('is before')},
    {value: 'afterdate',  text: t('is after')},
    {value: 'equals',     text: t('equals')},
    {value: 'empty',      text: t('Is empty')}
];

/**
 * @param {*} value saved date filter value: "< 5 days", "> -1 months", "< 2026-01-01", "2026-01-01", null
 * @returns {{op: String, number: (Number|undefined), period: (String|undefined), date: (String|undefined)}|null}
 *     null for what the editor can't show ("2026-01-01..2026-02-01", "<-1 week")
 */
export function parseDateValue(value) {
    if (value === null) {
        return {op: 'empty'}
    }

    if (typeof value !== 'string') {
        return null
    }

    let m = value.match(/^\s*([<>])?\s*(\d{4}-\d{2}-\d{2})\s*$/);

    if (m) {
        return {op: {'<': 'beforedate', '>': 'afterdate'}[m[1]] || 'equals', date: m[2]}
    }

    m = value.match(/^\s*([<>])\s*(-?\d+)\s+(days|months|years)\s*$/);

    return m ? {op: m[1] === '<' ? 'before' : 'after', number: parseInt(m[2], 10), period: m[3]} : null
}

/**
 * @param {String} op
 * @param {{number: (Number|null), period: String, date: (String|null)}} parts
 * @returns {String|null|undefined} undefined when a part is missing
 */
export function buildDateValue(op, {number, period, date}) {
    switch (op) {
        case 'before':
        case 'after':
            return number === null || number === undefined ? undefined : `${op === 'before' ? '<' : '>'} ${number} ${period}`;
        case 'beforedate':
        case 'afterdate':
        case 'equals':
            return date ? ({beforedate: '< ', afterdate: '> '}[op] || '') + date : undefined;
        case 'empty':
            return null
    }
}

const date = {
    accepts: value => !!parseDateValue(single(value)),

    field(def, value) {
        const parsed = value === undefined ? {op: 'before'} : parseDateValue(single(value));

        return operatorField(DATE_OPS(), parsed.op, [{
            module   : NumberField,
            goPart   : 'number',
            goOps    : ['before', 'after'],
            labelText: t('Value'),
            decimals : 0,
            value    : parsed.number ?? null
        }, {
            module   : SelectField,
            goPart   : 'period',
            goOps    : ['before', 'after'],
            labelText: t('Period'),
            options  : [{value: 'days', text: t('days')}, {value: 'months', text: t('months')}, {value: 'years', text: t('years')}],
            value    : parsed.period || 'days'
        }, {
            module   : DateField,
            goPart   : 'date',
            goOps    : ['beforedate', 'afterdate', 'equals'],
            labelText: t('Date'),
            value    : parsed.date || null
        }], value)
    },

    read(def, comp) {
        const saved = unchangedParts(comp);

        if (saved !== undefined) {
            return saved
        }

        return buildDateValue(part(comp, 'op'), {number: part(comp, 'number'), period: part(comp, 'period'), date: part(comp, 'date')})
    }
};

/**
 * @param {Function} config def → field config without the value
 * @returns {Object}
 */
const combo = config => ({
    accepts: value => isScalar(single(value)),
    field  : (def, value) => ({...config(def), value: single(value) ?? null, goShown: single(value), goSaved: value}),
    // eslint-disable-next-line eqeqeq
    read   : (def, comp) => {const v = comboValue(comp); return comp.goSaved !== undefined && v == comp.goShown ? comp.goSaved : v}
});

/**
 * The option of a value, compared loosely like GO does ("1" == 1 == true)
 * @param {Object} def
 * @param {*} value
 * @returns {Object|undefined}
 */
function findOption(def, value) {
    const options = def.options || [];

    return options.find(o => (o.value ?? null) === (value ?? null))
        // eslint-disable-next-line eqeqeq
        || (value === null || value === undefined ? undefined : options.find(o => o.value != null && (o.value == value || String(o.value) === String(value))))
}

const TYPES = {
    string: wildcardString,
    number,
    date,

    select: {
        accepts: (value, def) => {
            const v = single(value);
            return v !== undefined && !!findOption(def, v)
        },
        field: (def, value) => {
            const options = (def.options || []).map(o => ({value: o.value ?? null, text: o.title}));

            if (value === undefined) {
                // a new condition starts at the first option: null may be an option ("Unknown")
                return {module: SelectField, options, value: options[0]?.value ?? null}
            }

            // the option's own value: SelectField compares strings, a saved 1 must show "true"
            const shown = findOption(def, single(value))?.value ?? null;

            return {module: SelectField, options, value: shown, goShown: shown, goSaved: value}
        },
        // every option is a value, also null
        read: (def, comp) => {
            const v     = comp.value ?? null,
                  saved = unchanged(comp, v);

            return saved !== undefined ? saved : v
        }
    },

    user  : combo(() => ({module: PrincipalCombo, principalEntity: 'User'})),
    group : combo(() => ({module: GroupCombo})),
    entity: combo(def => def.picker ? def.picker(def, {multiple: false, jmapFilter: {...def.jmapFilter}}) : {
        module         : ComboBox,
        entity         : def.entity,
        jmapFilter     : def.jmapFilter || {},
        queryArgs      : def.queryArgs || null,
        displayField   : def.displayField || 'name',
        displayRenderer: def.displayRenderer || null,
        // only for the renderer: without one the combo keeps fetching whole entities
        properties     : def.displayRenderer ? def.properties || null : null,
        jmapSort       : [{property: def.displayField || 'name', isAscending: true}]
    }),

    link: {
        accepts: value => typeof value?.entity === 'string' && Object.keys(value).length === 1,
        field  : (def, value) => {
            const options = linkFilterEntities().map(e => ({value: e.entity, text: e.title}));

            // an entity of a module this user doesn't have stays in the list
            if (value?.entity && !options.some(o => o.value === value.entity)) {
                options.push({value: value.entity, text: value.entity})
            }

            return {module: SelectField, options, value: value?.entity ?? options[0]?.value ?? null}
        },
        read: (def, comp) => comp.value ? {entity: comp.value} : undefined
    }
};

/**
 * @param {Object} def filter definition
 * @returns {Object} {accepts(value, def), field(def, value), read(def, component)}
 */
export function filterType(def) {
    // the "text" filter has no wildcards: no operator to choose
    return def?.type === 'string' && !usesWildcards(def) ? text : TYPES[def?.type] || text
}

/**
 * The jmapFilter of an entity filter with its scope condition, see variableField()
 * @param {Object} def
 * @param {Object} scope
 * @returns {Object}
 */
export function scopedFilter(def, scope) {
    const value = def.scopeFilter ? scope?.[def.scopeFilter] : undefined;

    if (isEmpty(value)) {
        return {...def.jmapFilter}
    }

    // a group's own keys are only operator and conditions: AND the scope with it
    return def.jmapFilter?.operator
        ? {operator: 'AND', conditions: [def.jmapFilter, {[def.scopeFilter]: value}]}
        : {...def.jmapFilter, [def.scopeFilter]: value}
}

/**
 * Editor of an "Input field" (EntityFilter type "variable", go.filter.VariableFilterPanel):
 * the values to search for as chips. Typed text for string and number filters, the options
 * of a select or link filter, the entities of a user, group or entity filter. A date filter
 * takes one range (GO.form.DateRangeField, ExtJS go.filter.variabletypes.date), `goSingle`:
 * its value is one string, not an array. A number filter takes an operator and a number
 * (ExtJS go.filter.variabletypes.number): `goEditor(value, onChange)` returns its container.
 *
 * Dependent input fields: an `entity` filter with `scopeFilter` (ExtJS pms stateFilter.filterParam)
 * offers only the entities that match `{[scopeFilter]: scope[scopeFilter]}`, e.g. amd pms components
 * of the selected vessel: {type: 'entity', entity: 'AmdPmsComponent', scopeFilter: 'vesselId'}.
 * GO.filter.FilterPanel.setScope() sets the scope.
 * @param {Object} def filter definition
 * @param {Object} [scope] values of the scope filters, see GO.filter.FilterPanel.setScope()
 * @returns {Object} field config, its value an array
 */
export function variableField(def, scope={}) {
    switch (def?.type) {
        case 'date':
            return {module: DateRangeField, goSingle: true};
        case 'number':
            return {goSingle: true, goEditor: (value, onChange) => numberVariableEditor(def, value, onChange)};
        case 'select':
            return {module: OptionsChips, options: (def.options || []).map(o => ({value: o.value ?? null, text: o.title}))};
        case 'link':
            return {module: OptionsChips, options: linkFilterEntities().map(e => ({value: e.entity, text: e.title}))};
        case 'user':
            // principal ids (strings) as before: saved filter values keep their type
            return {module: UserChips, pickerRecordToValue: null};
        case 'group':
            return {module: GroupChips};
        case 'entity':
            if (def.picker) {
                return def.picker(def, {multiple: true, jmapFilter: scopedFilter(def, scope)})
            }

            return {
                module         : Chips,
                entity         : def.entity,
                jmapFilter     : scopedFilter(def, scope),
                queryArgs      : def.queryArgs || null,
                displayField   : def.displayField || 'name',
                displayRenderer: def.displayRenderer || null,
                // a Contact's permissions come from its address book
                properties     : def.properties || null,
                jmapSort       : [{property: def.displayField || 'name', isAscending: true}]
            };
        default:
            return {module: ChipsField}
    }
}

/**
 * Operator and number of a number "Input field" (ExtJS go.filter.variabletypes.number): the
 * FilterDialog's number editor with the operators as symbols, the filter title as label and
 * at least the filter's `decimals` (a Number custom field's).
 * The value is like ExtJS getValue(): the number for "=", else "> 5"; null when empty.
 * @param {Object} def filter definition
 * @param {Number|String|null} value
 * @param {Function} onChange called with the new value
 * @returns {Object} container config
 */
function numberVariableEditor(def, value, onChange) {
    const config     = number.field(def, value ?? undefined),
          [op, num]  = config.items,
          userChange = ({component}) => onChange(number.read(def, component.up()) ?? null);

    Object.assign(op, {labelText: '', width: 80, options: NUMBER_OPS().map(o => ({value: o.value, text: o.value})), listeners: {...op.listeners, userChange}});
    // the field's own decimals: 1.2345 typed in a 4-decimal field must not filter on 1.23
    Object.assign(num, {labelText: def.title || def.name, decimals: Math.max(num.decimals, def.decimals ?? 0), listeners: {userChange}});

    return config
}

/**
 * JMAP filter of the values of an "Input field": any of them matches, like
 * go.filter.VariableFilterPanel.load(). A `multiple` filter gets them as one array (GO
 * matches any; some server filters can't be repeated in an OR, e.g. Contact userGroupId),
 * one value is the condition itself, more are an OR. Typed text of a wildcard filter means "contains".
 * @param {Object} def filter definition
 * @param {Array} values the field's value
 * @returns {Object|undefined} undefined without values
 */
export function variableCondition(def, values) {
    if (!values?.length) {
        return undefined
    }

    const wildcards = usesWildcards(def),
          converted = values.map(v => {
              if (def.type === 'link') {
                  return {entity: v}
              }

              return wildcards && typeof v === 'string' && !v.includes('%') ? `%${v}%` : v
          });

    if (def.multiple && def.type !== 'link') {
        return {[def.name]: converted}
    }

    return converted.length === 1
        ? {[def.name]: converted[0]}
        : {operator: 'OR', conditions: converted.map(v => ({[def.name]: v}))}
}

/**
 * Filter definition of a custom field (ExtJS go.customfields.type.*.getFilter()), null
 * for types that can't be filtered on
 * @param {Object} field GO Field entity
 * @returns {Object|null}
 */
export function customFieldFilter(field) {
    const base = {name: field.databaseName, title: field.name, multiple: false},
          // the search matches the option texts / names ("region: North, South"), the dialog saves an id
          byName = {...base, multiple: true, wildcards: true};

    switch (field.type) {
        case 'Text':
        case 'TextArea':
        case 'Html':
            return {...base, type: 'string', multiple: true};
        case 'Number':
            return {...base, type: 'number', decimals: decimalsOf(field)};
        case 'Date':
        case 'DateTime':
            return {...base, type: 'date'};
        case 'Checkbox':
            return {...base, type: 'select', options: [{value: true, title: t('Yes')}, {value: false, title: t('No')}]};
        case 'YesNo':
            return {...base, type: 'select', options: [{value: 1, title: t('Yes')}, {value: -1, title: t('No')}]};
        case 'Select':
        case 'MultiSelect':
            return {...byName, type: 'select', options: flattenOptions(field.dataType?.options).map(o => ({value: o.id, title: o.text}))};
        case 'User':
            return {...byName, type: 'user'};
        case 'Group':
            return {...byName, type: 'group'};
        case 'Contact':
        case 'MultiContact': {
            // the contacts the field can hold (types.mjs Contact.formField)
            const jmapFilter = {};

            field.options?.isOrganization !== undefined && (jmapFilter.isOrganization = !!field.options.isOrganization);
            field.options?.addressBookId?.length && (jmapFilter.addressBookId = field.options.addressBookId);

            return {...byName, type: 'entity', entity: 'Contact', jmapFilter, properties: ['id', 'name', 'addressBookId']}
        }
        default:
            // a module's type (customfields/types.mjs registerType())
            return getType(field).filter?.(field) || null
    }
}

/**
 * Filter definitions of the custom fields of an entity the user can read
 * @param {String} entity e.g. "Contact"
 * @returns {Promise<Object[]>}
 */
export async function customFieldFilters(entity) {
    await customFields.load();

    return customFields.getFieldSets(entity)
        .flatMap(fs => customFields.getFields(fs))
        .map(customFieldFilter)
        .filter(Boolean)
}

/**
 * Filter definitions other modules add to an entity: the `entityFilters` of the modules the user has access
 * to (ModuleRegistry, classic: a module pushing to go.Modules.getConfig(...).entities[].filters), e.g. sf/invoices
 * `entityFilters: {Contact: () => [{name: 'isCustomer', type: 'select', ...}]}`. A failing module adds nothing.
 * @param {String} entity e.g. "Contact"
 * @returns {Promise<Object[]>}
 */
export async function moduleFilters(entity) {
    const lists = await Promise.all(ModuleRegistry.getConfigs('entityFilters').filter(c => c[entity]).map(async c => {
        try {
            return [].concat(await c[entity]() || [])
        } catch (e) {
            console.error(`entityFilters ${entity}`, e);
            return []
        }
    }));

    // a definition without a name would break extraFilters() and the name:value search
    return lists.flat().filter(f => f?.name)
}

/**
 * The filter definitions of an entity beyond `known` (those of its own module): other modules' (moduleFilters()),
 * then its custom fields' (customFieldFilters()). A name already there is skipped (case insensitive): the host's own
 * and the first module's definition win. Failing custom fields leave the module filters and return their error.
 * @param {String} entity e.g. "Contact"
 * @param {Object[]} [known] definitions the caller already has
 * @returns {Promise<{filters: Object[], error: (Error|undefined)}>}
 */
export async function extraFilters(entity, known = []) {
    const names   = new Set(known.map(f => f.name.toLowerCase())),
          filters = [],
          add     = defs => defs.forEach(f => {
              const name = f.name.toLowerCase();

              names.has(name) || (names.add(name), filters.push(f))
          });

    add(await moduleFilters(entity));

    try {
        add(await customFieldFilters(entity))
    } catch (error) {
        return {filters, error}
    }

    return {filters, error: undefined}
}

/**
 * Splits at a separator outside double quotes (GO String.splitCSV())
 * @param {String} string
 * @param {String} separator
 * @returns {String[]}
 */
function splitOutsideQuotes(string, separator) {
    return string.split(new RegExp(separator + '(?=(?:(?:[^"]*"){2})*[^"]*$)'))
}

/** Strips surrounding quotes and backslash escapes */
function unquote(value) {
    return value.replace(/^"|"$|^'|'$/g, '').replace(/\\(.?)/g, (s, c) => c === '0' ? '\u0000' : c)
}

/**
 * A typed search value as the filter takes it: "link: Contact" → {entity: 'Contact'}, a select
 * without wildcards gets the option's value ("isTrial: yes" / "true" → the true option)
 * @param {Object} def
 * @param {String} value
 * @param {Boolean} wildcards
 * @returns {*}
 */
function searchValue(def, value, wildcards) {
    if (def.type === 'link') {
        return {entity: value}
    }

    if (def.type === 'select' && !wildcards) {
        const lower  = value.toLowerCase(),
              option = (def.options || []).find(o => String(o.value).toLowerCase() === lower || String(o.title).toLowerCase() === lower);

        return option ? option.value ?? null : value
    }

    return value
}

/**
 * The toolbar search with GO's "name:value" syntax (go.util.Filters.parseQueryString(),
 * used by the ExtJS search button of every entity grid):
 *
 *     "Piet"                       → {text: 'Piet'}
 *     "email: piet name: Jansen"   → AND of email %piet% and name %Jansen%
 *     "name: Piet, Jan -city: Ede" → name %Piet% or %Jan%, NOT city %Ede%
 *     'name: "Piet"'               → quoted: exact, without wildcards
 *
 * Text before the first "name:" is the free text search. Names are the filter definitions'
 * (case insensitive); `multiple` filters take a comma separated list. When a word before a
 * colon is not a filter (e.g. "12:30") the whole input is the free text search.
 *
 * @param {String} input
 * @param {Object[]} filters filter definitions, see the top of this file
 * @returns {Object|undefined} JMAP filter, undefined for an empty input
 */
export function parseQuery(input, filters) {
    const query = String(input ?? '').trim();

    if (!query) {
        return undefined
    }

    const defs   = new Map(filters.map(f => [f.name.toLowerCase(), f])),
          tokens = splitOutsideQuotes(query, ':'),
          and    = [],
          not    = [];

    if (tokens.length === 1 || !defs.has('text')) {
        // like GO: a quoted search is the text without its quotes
        return {text: tokens.length === 1 ? unquote(query) : query}
    }

    let current = 'text',
        target  = and;

    for (let i = 0; i < tokens.length; i++) {
        const words = tokens[i].split(' ');
        // the last word of all but the last token is the name of the next filter
        let next = i < tokens.length - 1 ? words.pop().toLowerCase() : null;

        const str = words.join(' ').trim(),
              def = defs.get(current);

        if (str) {
            const wildcards = def.wildcards ?? usesWildcards(def),
                  convert   = v => {
                      const value = unquote(v);
                      // a quoted value is exact
                      return wildcards && value === v ? `%${value}%` : value
                  };

            const values = def.multiple ? splitOutsideQuotes(str, ',').map(v => searchValue(def, convert(v.trim()), wildcards)) : searchValue(def, convert(str), wildcards);

            target.push({[def.name]: values})
        }

        if (next !== null) {
            const negate = next.startsWith('-');

            next = negate ? next.slice(1) : next;

            if (!defs.has(next)) {
                return {text: query}
            }

            current = next;
            target  = negate ? not : and
        }
    }

    not.length && and.push({operator: 'NOT', conditions: not});

    return and.length ? {operator: 'AND', conditions: and} : undefined
}

/**
 * parseQuery() as values for JmapStore.setFilter(): `text` for a plain search, `search`
 * for a "name:value" query, the other one cleared. With an entity its custom fields and
 * the filters other modules add to it can be searched too (loaded only for a query with a colon).
 *
 *     store.setFilter(await searchFilter(text, FILTERS, 'Note'))
 *
 * @param {String} input
 * @param {Object[]} filters filter definitions
 * @param {String|null} [entity] e.g. "Note"
 * @returns {Promise<{text: (String|undefined), search: (Object|undefined)}>}
 */
export async function searchFilter(input, filters, entity=null) {
    let defs = filters;

    if (entity && String(input ?? '').includes(':')) {
        const {filters: extra, error} = await extraFilters(entity, filters);

        // without the custom fields the module's own and the other modules' filters still work
        error && console.error(error);
        defs = [...filters, ...extra]
    }

    const filter = parseQuery(input, defs);

    return filter?.operator ? {text: undefined, search: filter} : {text: filter?.text, search: undefined}
}

/**
 * @summary The filter names the toolbar search suggests (SearchButton `filters`): the list's own definitions, then
 * those of the entity's other modules and custom fields (ExtJS lists all filters of the entity).
 *
 *     {module: SearchButton, filters: () => suggestedFilters(FILTERS, 'Note')}
 *
 * @param {Object[]} filters the list's filter definitions
 * @param {String|null} [entity] e.g. "Note"
 * @returns {Promise<Object[]>}
 */
export async function suggestedFilters(filters, entity=null) {
    return [...filters, ...entity ? (await extraFilters(entity, filters)).filters : []]
}
