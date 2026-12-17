import {classicEntityRoute} from '../classicApps.mjs';
import client from '../jmap/Client.mjs';
import ModuleRegistry, {folderOf} from '../ModuleRegistry.mjs';
import {t} from '../Translate.mjs';

/**
 * Title and Material icon per linkable entity, the neo counterpart of the link
 * configs ExtJS modules register (go.Entities.getLinkConfigs(), "links" in
 * Module.js). Unknown entities show their name and a generic icon.
 *
 * Contacts are split by the Search `filter` (isContact / isOrganization) like GO.
 * `capability`: the module of a type the "Has links to..." filter offers.
 * Modules add theirs (or replace one) with `linkTypes` in their ModuleRegistry entry, see types().
 */
const TYPES = {
    Note           : {title: 'Note',         icon: 'sticky_note_2', capability: 'go:community:notes'},
    Contact        : {title: 'Contact',      icon: 'person', capability: 'go:community:addressbook'},
    'Contact,isOrganization': {title: 'Organization', icon: 'business'},
    Task           : {title: 'Task',         icon: 'check_circle', capability: 'go:community:tasks'},
    CalendarEvent  : {title: 'Event',        icon: 'event', capability: 'go:community:calendar'},
    Event          : {title: 'Event',        icon: 'event'},
    File           : {title: 'File',         icon: 'description', capability: 'go:legacy:files'},
    Folder         : {title: 'Folder',       icon: 'folder', capability: 'go:legacy:files'},
    Comment        : {title: 'Comment',      icon: 'chat', capability: 'go:community:comments'},
    LinkedEmail    : {title: 'E-mail',       icon: 'email', capability: 'go:legacy:savemailas'},
    Project        : {title: 'Project',      icon: 'folder_special'},
    Project3       : {title: 'Project',      icon: 'folder_special'},
    Ticket         : {title: 'Ticket',       icon: 'confirmation_number'},
    Order          : {title: 'Order',        icon: 'receipt_long'}
};

/**
 * The core types with the modules' `linkTypes` over them. A module type is offered (`offered`)
 * when the user has the module; one keyed "Entity,filter" only names a Search filter of it.
 * @param {Boolean} [accessible=false] only the types of modules the user has
 * @returns {Object} key → {title, icon, capability, pkg, module, offered}
 */
function types(accessible = false) {
    const all = {...TYPES};

    ModuleRegistry.getModules('linkTypes', accessible).forEach(m => Object.entries(m.linkTypes).forEach(([key, type]) => {
        all[key] = {...type, pkg: m.package, module: folderOf(m), offered: !key.includes(',')}
    }));

    return all
}

/**
 * @param {Object} type
 * @returns {String} the title in the language of its module
 */
function title(type) {
    return type.module ? t(type.title, type.pkg, type.module) : t(type.title)
}

/**
 * @param {Object} type
 * @returns {Boolean} the "Has links to..." filter and the type checks offer it
 */
function isOffered(type) {
    return type.module ? type.offered : !!type.capability && client.hasCapability(type.capability)
}

/**
 * @param {String} entity e.g. "Contact"
 * @param {String|null} [filter] Search filter, e.g. "isOrganization"
 * @returns {{title: String, icon: String}} title translated
 */
export function linkType(entity, filter=null) {
    const all  = types(),
          type = all[entity + ',' + filter] || all[entity];

    return type
        ? {title: title(type), icon: type.icon || 'link'}
        : {title: t(entity), icon: 'link'}
}

/**
 * Group key of a link target: entity plus the filters that change the type
 * @param {String} entity
 * @param {String|null} filter
 * @returns {String}
 */
export function linkGroup(entity, filter=null) {
    return types()[entity + ',' + filter] ? entity + ',' + filter : entity
}

/**
 * Hash of an entity: the neo module that shows it (ModuleRegistry `routes`, entity name
 * matched case-insensitively, so Entity::url()'s "contact/5" finds `Contact`), else
 * "classic/<hash>" when only the classic client has its module (src/classicApps.mjs;
 * MainView opens it there). Used by the header search, links, alerts, reminders and hashes.
 * @param {String} entity
 * @param {String|Number} entityId
 * @returns {String|null} e.g. "notes/note/5", "classic/sftourstour/5", null when no client shows it
 */
export function resolveRoute(entity, entityId) {
    const lower = String(entity || '').toLowerCase();
    let key;
    const module = lower && ModuleRegistry.getAvailable().find(m =>
        (key = Object.keys(m.routes || {}).find(k => k.toLowerCase() === lower)));

    if (module) {
        return `${module.name}/${module.routes[key](entityId)}`
    }

    const classic = classicEntityRoute(entity, entityId);
    return classic ? 'classic/' + classic : null
}

/**
 * Entities the "Has links to..." filter offers (ExtJS go.links.EntityCombo): the link
 * types of the modules the user has, sorted by title
 * @returns {Object[]} [{entity, title}] title translated
 */
export function linkFilterEntities() {
    return Object.entries(types(true))
        .filter(([, type]) => isOffered(type))
        .map(([entity, type]) => ({entity, title: title(type)}))
        .sort((a, b) => a.title.localeCompare(b.title))
}

/**
 * @summary Entities the System settings "Search" card offers (ExtJS go.Entities.getLinkConfigs()):
 * the link types of the modules the user has, a type without a capability when a module the
 * user has opens it (ModuleRegistry `routes`), sorted by title
 * @returns {Object[]} [{entity, title}] title translated
 */
export function searchEntities() {
    const routed = new Set(ModuleRegistry.getAvailable().flatMap(m => Object.keys(m.routes || {})));

    return Object.entries(TYPES)
        .filter(([entity, type]) => !entity.includes(',') &&
            (type.capability ? client.hasCapability(type.capability) : routed.has(entity)))
        .map(([entity, type]) => ({entity, title: t(type.title)}))
        .sort((a, b) => a.title.localeCompare(b.title))
}

/**
 * @summary The link types of the modules the user has, for a type filter of Search results (ExtJS
 * go.Entities.getSearchLinkConfigs(), GO.links.EntityGrid); contacts and organizations apart.
 * @returns {Object[]} [{id, entity, filter, title, icon}] sorted by title; {name: entity, filter} is a Search `entities` filter item
 */
export function linkTypeOptions() {
    // shortcut: types excluded from search (System settings > Search) are still offered and find nothing;
    // upgrade when the core settings reach the neo session
    const options = [];

    const all = types(true);

    Object.entries(all).forEach(([entity, type]) => {
        if (!isOffered(type)) {
            return
        }

        if (entity === 'Contact') {
            ['isContact', 'isOrganization'].forEach(filter => {
                const variant = all['Contact,' + filter] || type;
                options.push({id: 'Contact,' + filter, entity, filter, title: title(variant), icon: variant.icon || 'link'})
            });
            return
        }

        options.push({id: entity, entity, filter: null, title: title(type), icon: type.icon || 'link'})
    });

    return options.sort((a, b) => a.title.localeCompare(b.title))
}

/**
 * @summary The link types of linkTypeOptions() whose items have a files folder (the server's
 * EntityType `supportsFiles`), plus File and Folder (ExtJS go.links.EntityGrid `supportsFiles`)
 * @returns {Promise<Object[]>} [{id, entity, filter, title, icon}]
 */
export async function fileLinkTypeOptions() {
    // the server needs package and name to compute entities ("Typed property Module::$package")
    const {list} = await client.queryGet('Module', {properties: ['id', 'package', 'name', 'entities']}),
          withFiles = new Set(['File', 'Folder']);

    list.forEach(module => Object.entries(module.entities || {}).forEach(([name, info]) => info?.supportsFiles && withFiles.add(name)));

    return linkTypeOptions().filter(o => withFiles.has(o.entity))
}
