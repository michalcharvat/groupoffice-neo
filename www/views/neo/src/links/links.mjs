import client from '../jmap/Client.mjs';
import {escapeHtml, formatUserDateTime, smartDateTime} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';
import ConfirmDialog from '../view/ConfirmDialog.mjs';
import {notify} from '../Notify.mjs';
import EditLinkDialog from './EditLinkDialog.mjs';
import {linkGroup, linkType, resolveRoute} from './linkTypes.mjs';
import LinkDetailWindow, {detailViewLoader} from './LinkDetailWindow.mjs';

/**
 * Data access and HTML of GO links (core `Link` entity), shared by LinkDetail,
 * LinkBrowser and AddLinkButton.
 *
 * A Link points from one entity to another: fromEntity/fromId → toEntity/toId.
 * GO stores links in both directions. Name, description and date of the target
 * come from its core `Search` row (`toSearchId`), like GOUI's relation
 * `to: {path: "toSearchId", dataSource: searchDS}`.
 */

/** go\core\validate\ErrorCode::UNIQUE */
const ERROR_UNIQUE = 11;

const SEARCH_PROPERTIES = ['id', 'name', 'description', 'entity', 'entityId', 'filter', 'modifiedAt'];

/**
 * Links of an entity with their targets, grouped by type, newest first
 * @param {String} entity e.g. "Note"
 * @param {String|Number} entityId
 * @param {Object} [filter] more Link filters, e.g. {entities: [{name: 'CalendarEvent'}], eventsAfter: true}
 * @returns {Promise<Object[]>} [{link, to}], `to` = Search record (may be null)
 */
export async function loadLinks(entity, entityId, filter={}) {
    const {list} = await client.queryGet('Link', {
        filter    : {...filter, entity, entityId},
        sort      : [{property: 'toEntity', isAscending: true}, {property: 'modifiedAt', isAscending: false}],
        properties: ['id', 'fromEntity', 'fromId', 'toEntity', 'toId', 'toSearchId', 'description', 'createdAt']
    });

    const searchIds = [...new Set(list.map(l => l.toSearchId).filter(Boolean))],
          targets   = {};

    if (searchIds.length) {
        (await client.get('Search', searchIds, SEARCH_PROPERTIES)).forEach(s => targets[s.id] = s)
    }

    return list.map(link => ({link, to: targets[link.toSearchId] || null}))
}

/**
 * Number of links of an entity (GOUI LinkBrowseButton text)
 * @returns {Promise<Number>}
 */
export async function countLinks(entity, entityId) {
    const {total} = await client.call('Link/query', {filter: {entity, entityId}, limit: 1, calculateTotal: true});
    return total || 0
}

/**
 * Links an entity to Search results
 * @param {String} fromEntity
 * @param {String|Number} fromId
 * @param {Object[]} targets Search records ({entity, entityId})
 * @param {String} [description=''] description of the new links (ExtJS CreateLinkWindow)
 * @returns {Promise<Object[]>} the targets linked (also those that were linked already)
 * @throws {Error} when a link failed; `error.created` holds the targets that were linked
 */
export async function createLinks(fromEntity, fromId, targets, description='') {
    if (!targets.length) {
        return []
    }

    const create = {};

    targets.forEach((to, i) => {
        create['link' + i] = {fromEntity, fromId, toEntity: to.entity, toId: to.entityId, ...description ? {description} : {}}
    });

    const response   = await client.call('Link/set', {create}),
          notCreated = response.notCreated || {},
          // the unique key (from, to) refused it: the items are linked already
          exists     = error => error?.validationErrors?.toId?.code === ERROR_UNIQUE,
          created    = targets.filter((to, i) => response.created?.['link' + i] || exists(notCreated['link' + i])),
          failed     = Object.values(notCreated).find(error => !exists(error));

    if (failed) {
        const error = new Error(client.constructor.describeSetError(failed));
        error.created = created;
        throw error
    }

    return created
}

/**
 * Asks, then deletes a link (GOUI linkDS.confirmDestroy())
 * @param {Neo.component.Base} owner for appName / windowId of the dialog
 * @param {Object} item {link, to}
 * @returns {Promise<Boolean>} true when deleted
 */
export async function confirmUnlink(owner, {link, to}) {
    const confirmed = await ConfirmDialog.ask({
        appName : owner.appName,
        windowId: owner.windowId,
        message : to?.name
            ? fmt(t("Are you sure you want to delete '{item}'?"), {item: t('Link') + ': ' + to.name})
            : t('Are you sure you want to delete the selected item?')
    });

    if (!confirmed) {
        return false
    }

    await client.set('Link', {destroy: [link.id]});
    return true
}

/**
 * @summary Opens the target in its neo module, or, for an entity without a module tab (a Comment), the detail view
 * its module registers in a GO.links.LinkDetailWindow (classic links[].linkDetail).
 * @param {Neo.component.Base} owner
 * @param {Object} item {link, to}
 * @returns {Boolean} false when no neo module shows the entity
 */
export function openLink(owner, {link}) {
    return openEntity(owner, link.toEntity, link.toId)
}

/**
 * @summary Opens an entity by its route, else in a GO.links.LinkDetailWindow when its module registers a detail view
 * (ModuleRegistry `detailViews`).
 * @param {Neo.component.Base} owner
 * @param {String} entity
 * @param {String|Number} entityId
 * @returns {Boolean} false when neither exists
 */
export function openEntity(owner, entity, entityId) {
    const route = resolveRoute(entity, entityId);

    if (route) {
        Neo.Main.setRoute({value: route, windowId: owner.windowId});
        return true
    }

    if (!detailViewLoader(entity)) {
        return false
    }

    LinkDetailWindow.open({appName: owner.appName, windowId: owner.windowId, entity, entityId}).catch(e => console.error('LinkDetailWindow', e));
    return true
}

/**
 * Opens the address book contact of a principal (ExtJS go.lookupPrincipal()): "Contact:5" is that
 * contact, a user id the contact of that user (addressbook lookUpUserContact())
 * @param {Neo.component.Base} owner
 * @param {String|Number} id Principal id
 * @returns {Promise<Boolean>} false when there is none to open
 */
export async function lookupPrincipal(owner, id) {
    const [prefix, contactId] = String(id).split(':');
    let route = null;

    if (contactId !== undefined) {
        route = prefix === 'Contact' ? resolveRoute('Contact', contactId) : null
    } else if (client.hasCapability('go:community:addressbook')) {
        const {ids} = await client.queryGet('Contact', {filter: {isUser: id}, limit: 1, properties: ['id']});

        route = ids.length ? resolveRoute('Contact', ids[0]) : null
    }

    if (!route) {
        notify(owner, t('Could not find this user in the address book for you.', 'community', 'addressbook'));
        return false
    }

    Neo.Main.setRoute({value: route, windowId: owner.windowId});
    return true
}

/**
 * Grouped list, one row per link: icon group header, name, description, date, an
 * optional edit button and an unlink button. Rows carry data-index (index in `items`).
 * @param {Object[]} items [{link, to}]
 * @param {Object} [options]
 * @param {Boolean} [options.unlink=true] show the unlink button
 * @param {Boolean} [options.groups=true] a header per type (false: a card of one type)
 * @param {Boolean} [options.edit=false] show the button that edits the link's description (GO.links.EditLinkDialog)
 * @returns {String} HTML
 */
export function renderLinks(items, {unlink=true, groups=true, edit=false}={}) {
    let html  = '',
        group = null;

    items.forEach(({link, to}, index) => {
        const key = groups ? linkGroup(link.toEntity, to?.filter) : '';

        if (key !== group) {
            const type = linkType(link.toEntity, to?.filter);

            group !== null && (html += '</div>');
            group = key;
            html += !groups ? '<div class="go-link-group">' : `<div class="go-link-group"><h4 class="go-link-group-title"><i class="go-icon">${escapeHtml(type.icon)}</i>${escapeHtml(type.title)}</h4>`
        }

        // an entity without a module tab opens its detail view (openEntity())
        const route = resolveRoute(link.toEntity, link.toId) || !!detailViewLoader(link.toEntity),
              name  = to?.name || `${link.toEntity} #${link.toId}`,
              desc  = link.description || to?.description || '';

        html += `<div class="go-link${route ? '' : ' go-link-static'}" data-index="${index}"${route ? '' : ` title="${escapeHtml(t('Open it in the classic UI'))}"`}>
            <div class="go-link-text"><b>${escapeHtml(name)}</b>${desc ? `<small>${escapeHtml(desc)}</small>` : ''}</div>
            <span class="go-link-date" title="${escapeHtml(formatUserDateTime(to?.modifiedAt || link.createdAt))}">${escapeHtml(smartDateTime(to?.modifiedAt || link.createdAt))}</span>
            ${edit ? `<i class="go-icon go-link-edit" title="${escapeHtml(t('Edit link'))}">edit</i>` : ''}
            ${unlink ? `<i class="go-icon go-link-unlink" title="${escapeHtml(t('Unlink'))}">link_off</i>` : ''}
        </div>`
    });

    group !== null && (html += '</div>');

    return html
}

/**
 * Delegated click on a renderLinks() list: edit or unlink button, or open the row
 * @param {Neo.component.Base} owner
 * @param {Object[]} items the rendered items
 * @param {Object[]} path neo DOM event path
 * @returns {Promise<Boolean>} true when a link was changed or deleted
 */
export async function onLinkListClick(owner, items, path) {
    const row  = path.find(node => node.cls?.includes('go-link')),
          item = row && items[Number(row.data?.index)];

    if (!item) {
        return false
    }

    if (path.some(node => node.cls?.includes('go-link-edit'))) {
        return EditLinkDialog.edit(owner, item.link)
    }

    if (path.some(node => node.cls?.includes('go-link-unlink'))) {
        return confirmUnlink(owner, item)
    }

    openLink(owner, item);
    return false
}
