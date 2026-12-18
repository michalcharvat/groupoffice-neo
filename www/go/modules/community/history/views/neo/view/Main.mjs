import Toolbar        from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import SearchButton   from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import TableTitle     from '../../../../../../../views/neo/src/component/TableTitle.mjs';
import LogEntryGrid   from '../../../../../../../views/neo/src/detail/LogEntryGrid.mjs';
import DateRangeField from '../../../../../../../views/neo/src/form/DateRangeField.mjs';
import PrincipalCombo from '../../../../../../../views/neo/src/PrincipalCombo.mjs';
import {fieldset}     from '../../../../../../../views/neo/src/form/fieldset.mjs';
import client         from '../../../../../../../views/neo/src/jmap/Client.mjs';
import CheckList      from '../../../../../../../views/neo/src/list/CheckList.mjs';
import {notifyError}  from '../../../../../../../views/neo/src/Notify.mjs';
import ModulePanel from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import {addDays, toYmd, weekStart, userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'history');

// LogEntry `actions` filter values (LogEntry::$actionMap)
const ACTIONS = [
    ['create', 'Create'], ['update', 'Update'], ['delete', 'Delete'], ['login', 'Login'],
    ['logout', 'Logout'], ['badlogin', 'Bad login'], ['download', 'Download'], ['email', 'E-mail']
];

/**
 * @summary History module (GOUI history Main): the log of all entities. West: date range, user,
 * actions and entity types; center: LogEntry grid, a click on "Changes" shows them.
 * Two columns, no detail panel.
 */
class Main extends ModulePanel {
    static config = {
        className : 'GO.community.history.view.Main',
        cls       : ['go-history'],
        stateName : 'history',
        // two columns: west | center, no detail panel
        regions   : {west: {width: 340}, center: {width: 0}, east: false},
        /**
         * Route prefix, set by the shell
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    createWest() {
        let me    = this,
            today = userNow();

        return {
            ntype : 'container',
            cls   : ['go-scroll'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [me.westTitleBar(t('History')), fieldset(t('Filter'), [{
                // GOUI: this week at first
                module   : DateRangeField,
                reference: 'dateRange',
                labelText: coreT('Date'),
                value    : toYmd(weekStart(today)) + '..' + toYmd(addDays(weekStart(today), 6)),
                listeners: {change: ({value}) => me.setFilter({createdAt: value || undefined})}
            }, {
                module         : PrincipalCombo,
                principalEntity: 'User',
                name           : 'user',
                labelText      : coreT('Users'),
                labelPosition  : 'inline',
                placeholderText: t('All users'),
                listeners      : {change: ({component}) => me.setFilter({createdBy: component.getSubmitValue() ?? undefined})}
            }]), {
                module: Toolbar,
                flex  : 'none',
                items : [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-heading'], text: coreT('Actions')}]
            }, {
                module      : CheckList,
                reference   : 'actionList',
                flex        : 'none',
                // GOUI: a checkbox per row, its label toggles it
                clickToAdd  : true,
                displayField: 'name',
                store       : {keyProperty: 'id', data: ACTIONS.map(([id, text]) => ({id, name: coreT(text)}))}
            }, {
                module: Toolbar,
                flex  : 'none',
                items : [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-heading'], text: coreT('Types')}]
            }, {
                module      : CheckList,
                reference   : 'typeList',
                flex        : 'none',
                // GOUI: a checkbox per row, its label toggles it
                clickToAdd  : true,
                displayField: 'name',
                store       : {keyProperty: 'id', data: []}
            }]
        }
    }

    /**
     * @summary The center of the module: toolbar and the grid of history entries.
     */
    createCenter() {
        let me = this;

        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-bg-mid', 'go-border-bottom'],
                items : [me.showWestButton(), {
                    module: TableTitle,
                    title : t('History')
                }, '->', {
                    module   : SearchButton,
                    listeners: {search: ({text}) => me.setFilter({text: text || undefined})}
                }]
            }, {
                module   : LogEntryGrid,
                reference: 'grid',
                flex     : 1,
                stateId  : 'history-logentry-grid',
                notifyLoadError: true,
                phoneList: {tile: LogEntryGrid.phoneTile}
            }]
        }
    }

    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('actionList').selectionModel.on('selectionChange', () => {
            const ids = me.getReference('actionList').getCheckedIds();
            me.setFilter({actions: ids.length ? ids : undefined})
        });

        me.getReference('typeList').selectionModel.on('selectionChange', () => {
            const ids = me.getReference('typeList').getCheckedIds();
            me.setFilter({entities: ids.length ? ids : undefined})
        });

        client.watch(['LogEntry']);
        me.loadTypes();
        me.setFilter({createdAt: me.getReference('dateRange').value || undefined})
    }

    /**
     * Merges LogEntry filter conditions and reloads
     * @param {Object} filter
     */
    setFilter(filter) {
        this.getReference('grid')?.store.setFilter(filter).catch(() => {}) // loadError shows it
    }

    /**
     * Entity types of the installed modules (GOUI entities.getAll()), by title
     */
    async loadTypes() {
        let me = this;

        try {
            const {list} = await client.call('Module/get', {properties: ['id', 'package', 'name', 'enabled', 'entities']}),
                  types  = [];

            list.filter(module => module.enabled).forEach(module => {
                const mt = translator(module.package || 'core', module.name);

                Object.keys(module.entities || {}).forEach(name => {
                    types.some(type => type.id === name) || types.push({id: name, name: mt(name)})
                })
            });

            types.sort((a, b) => a.name.localeCompare(b.name));

            me.isDestroyed || (me.getReference('typeList').store.data = types)
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }
}

export default Neo.setupClass(Main);
