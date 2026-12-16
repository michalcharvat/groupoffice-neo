import {escapeHtml} from '../Format.mjs';
import {t} from '../Translate.mjs';
import DetailPanel from './DetailPanel.mjs';
import {linkGroup, linkType} from './linkTypes.mjs';

/**
 * @summary Links of the shown entity in a detail view (ExtJS go.links.getDetailPanels()): the GO.links.DetailPanel
 * grid of all links with a header per type (icon and title) instead of ExtJS's card per type. Hidden while the entity
 * has no links.
 *
 * Links to the `excludeEntities` are left out (a NOT filter, so paging counts the rest): a module card shows them
 * (LinkCards, ModuleRegistry `linkDetailCards`, like ExtJS linkDetailCards replacing the type's panel).
 * @class GO.links.LinkDetail
 * @extends GO.links.DetailPanel
 */
class LinkDetail extends DetailPanel {
    static config = {
        /**
         * @member {String} className='GO.links.LinkDetail'
         * @protected
         */
        className: 'GO.links.LinkDetail',
        title    : t('Links'),
        stateId  : 'links-detail',
        /**
         * Entities whose links are not listed, e.g. ['Task']
         * @member {String[]} excludeEntities=[]
         */
        excludeEntities: []
    }

    /**
     * @summary A header per type: the store sorts by toEntity first.
     * @returns {Object}
     */
    gridConfig() {
        return {
            ...super.gridConfig(),
            groupBy      : 'toEntity',
            groupRenderer: ({value, records = []}) => {
                // contacts and organizations share the group: their own type only when all rows are one
                const filters = new Set(records.map(r => linkGroup(value, r.to?.filter))),
                      type    = linkType(value, filters.size === 1 ? records[0].to?.filter : null);

                return `<i class="go-icon">${escapeHtml(type.icon)}</i> ${escapeHtml(type.title)}`
            }
        }
    }

/**
     * @summary Links of the shown entity without those to `excludeEntities`.
     */
    linkFilter(current) {
        const filter   = super.linkFilter(current),
              excluded = this.excludeEntities;

        return excluded.length ? {
            operator  : 'AND',
            conditions: [filter, {operator: 'NOT', conditions: [{entities: excluded.map(name => ({name}))}]}]
        } : filter
    }
}

export default Neo.setupClass(LinkDetail);
