import {escapeHtml, formatUserDateTime, smartDateTime} from '../Format.mjs';
import {t} from '../Translate.mjs';
import EditLinkDialog from './EditLinkDialog.mjs';
import LinkDetailWindow, {detailViewLoader} from './LinkDetailWindow.mjs';
import LinkGridCard from './LinkGridCard.mjs';
import {confirmUnlink, openLink} from './links.mjs';
import {resolveRoute} from './linkTypes.mjs';

/**
 * @summary Card with the links of the shown entity selected by more Link filters, like ExtJS go.links.DetailPanel
 * with a `link.entity` and a store filter (e.g. the calendar's "Upcoming appointments":
 * {entities: [{name: 'CalendarEvent'}], eventsAfter: true}). A module registers it as one of its ModuleRegistry
 * `linkDetailCards` (see LinkCards); GO.links.LinkDetail is the generic "Links" card.
 *
 * A GO.links.LinkGridCard over the core Link entity: per row the target's name (its Search record) over the link's
 * or the target's description and the target's modification date; 5 rows, then "Show more...". A row click opens the
 * target in its neo module, the ⋮ edits the link's description, unlinks or opens the target in a window
 * (ExtJS showLinkMoreMenu()).
 * @class GO.links.DetailPanel
 * @extends GO.links.LinkGridCard
 */
class DetailPanel extends LinkGridCard {
    static config = {
        /**
         * @member {String} className='GO.links.DetailPanel'
         * @protected
         */
        className: 'GO.links.DetailPanel',
        cls      : ['go-link-detail', 'go-link-grid-card', 'go-links-detail-panel'],
        watch    : ['Link'],
        /**
         * Link filters next to the shown entity
         * @member {Object} filter={}
         */
        filter: {}
    }

    /**
     * @summary Link rows with their target (`to`, the Search record) as name and date columns.
     * @returns {Object}
     */
    gridConfig() {
        return {
            rowLines        : 2,
            autoExpandColumn: 'name',
            store           : {
                entity    : 'Link',
                relations : ['to'],
                properties: ['id', 'fromEntity', 'fromId', 'toEntity', 'toId', 'toSearchId', 'description', 'createdAt'],
                // GO sorts modifiedAt by the target's Search row
                sorters   : [{property: 'toEntity', direction: 'ASC'}, {property: 'modifiedAt', direction: 'DESC'}],
                model     : {fields: [{name: 'id', type: 'String'}, 'fromEntity', 'fromId', 'toEntity', 'toId', 'toSearchId', 'description', 'createdAt', 'to']
                    .map(name => typeof name === 'string' ? {name} : name)}
            },
            columns: [{
                dataField: 'name',
                text     : t('Name'),
                sortable : false,
                renderer : ({record}) => DetailPanel.nameHtml(record)
            }, {
                dataField: 'modifiedAt',
                text     : t('Modified at'),
                width    : 110,
                cellAlign: 'right',
                sortable : false,
                renderer : ({record}) => {
                    const date = record.to?.modifiedAt || record.createdAt;
                    return date ? `<span title="${escapeHtml(formatUserDateTime(date))}">${escapeHtml(smartDateTime(date))}</span>` : ''
                }
            }]
        }
    }

    /**
     * @summary The target's name over the link's description (else the target's), as the ExtJS link template.
     * @param {Object} record Link with `to`
     * @returns {String} HTML
     */
    static nameHtml(record) {
        const name = record.to?.name || `${record.toEntity} #${record.toId}`,
              desc = record.description || record.to?.description || '';

        // the classic UI opens what no neo module shows
        const title = DetailPanel.canOpen(record) ? '' : ` title="${escapeHtml(t('Open it in the classic UI'))}"`;

        return `<div class="go-avatar-cell-text"${title}><div>${escapeHtml(name)}</div>${desc ? `<small>${escapeHtml(desc)}</small>` : ''}</div>`
    }

    /**
     * @summary Whether a neo module or detail view shows the target.
     * @param {Object} record Link
     * @returns {Boolean} whether a neo module or detail view shows the target
     */
    static canOpen(record) {
        return !!(resolveRoute(record.toEntity, record.toId) || detailViewLoader(record.toEntity))
    }

    /**
     * @summary Links of the shown entity and `filter`.
     * @param {Object} current
     * @returns {Object}
     */
    linkFilter({entity, entityId}) {
        return {...this.filter, entity, entityId}
    }

    /**
     * @summary The {link, to} item of links.mjs for a row.
     * @param {Object} record
     * @returns {Object}
     */
    static item(record) {
        return {link: record, to: record.to || null}
    }

/**
     * @summary Edits the link's description (GO.links.EditLinkDialog), then reloads the card.
     */
    async editRecord(record) {
        // also without a push (SSE down) the row shows the new description
        await EditLinkDialog.edit(this, record) && !this.isDestroyed && this.reload()
    }

/**
     * @summary Asks, then deletes the link.
     */
    async unlinkRecord(record) {
        // also without a push (SSE down) the row goes
        await confirmUnlink(this, DetailPanel.item(record)) && !this.isDestroyed && this.reload()
    }

/**
     * @summary Opens the target in its neo module.
     */
    openRecord(record) {
        openLink(this, DetailPanel.item(record))
    }

    /**
     * @summary "Open": the target's detail view in a window (ExtJS LinkDetailWindow), else its module.
     */
    menuItems(record) {
        let me    = this,
            items = super.menuItems(record),
            open  = items[2];

        open.disabled = !DetailPanel.canOpen(record);

        if (detailViewLoader(record.toEntity)) {
            open.handler = () => LinkDetailWindow.open({appName: me.appName, windowId: me.windowId, entity: record.toEntity, entityId: record.toId})
                .catch(e => console.error('LinkDetailWindow', e))
        }

        return items
    }
}

export default Neo.setupClass(DetailPanel);
