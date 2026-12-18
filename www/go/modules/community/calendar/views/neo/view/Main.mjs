import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import CollapseButton from '../../../../../../../views/neo/src/button/CollapseButton.mjs';
import Splitter      from '../../../../../../../views/neo/src/component/Splitter.mjs';
import CardMenu      from '../../../../../../../views/neo/src/component/CardMenu.mjs';
import DateSelector  from '../../../../../../../views/neo/node_modules/neo.mjs/src/component/DateSelector.mjs';
import ComponentMenu from '../../../../../../../views/neo/src/menu/ComponentMenu.mjs';
import CheckBox      from '../../../../../../../views/neo/src/component/CheckBox.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList      from '../../../../../../../views/neo/src/menu/List.mjs';
import {escapeHtml, textToHtml} from '../../../../../../../views/neo/src/Format.mjs';
import {htmlTooltips} from '../../../../../../../views/neo/src/tooltip.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import FilterPanel   from '../../../../../../../views/neo/src/filter/FilterPanel.mjs';
import ModulePanel from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import {showComposer} from '../../../../../../../views/neo/src/Mail.mjs';
import CalendarAdapter from '../CalendarAdapter.mjs';
import CalendarItem  from '../CalendarItem.mjs';
import calendarData, {categoryInSidebar, selectedCalendarId} from '../data.mjs';
import {addDays, addMonths, dateSettings, diffDays, format, parseDate, startOfDay, weekStart, ymd, ymdhis} from '../util/date.mjs';
import CalendarView  from './CalendarView.mjs';
import AvailabilityDialog from './AvailabilityDialog.mjs';
import CalendarDialog from './CalendarDialog.mjs';
import CategoryDialog from './CategoryDialog.mjs';
import CheckList     from '../../../../../../../views/neo/src/list/CheckList.mjs';
import ImportDialog  from './ImportDialog.mjs';
import InvitationsDialog from './InvitationsDialog.mjs';
import ResourceDialog from './ResourceDialog.mjs';
import ResourcesDialog from './ResourcesDialog.mjs';
import SubscribeDialog from './SubscribeDialog.mjs';
import ViewDialog    from './ViewDialog.mjs';
import WebcalDialog  from './WebcalDialog.mjs';
import EventDetail   from './EventDetail.mjs';
import EventDetailDialog from './EventDetailDialog.mjs';
import EventDialog   from './EventDialog.mjs';
import ExceptionsDialog from './ExceptionsDialog.mjs';
import DatePicker    from '../../../../../../../views/neo/src/component/DatePicker.mjs';
import ChoiceDialog  from './ChoiceDialog.mjs';
import DayList       from './DayList.mjs';
import ListView      from './ListView.mjs';
import MonthView     from './MonthView.mjs';
import SplitView     from './SplitView.mjs';
import TimelineView  from './TimelineView.mjs';
import WeekView      from './WeekView.mjs';
import YearView      from './YearView.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {isPhone, watchPhone} from '../../../../../../../views/neo/src/util/device.mjs';

const t = translator('community', 'calendar');
/** localStorage / server state of the side bar's category list (GOUI stateId "calendar-categories") */
const CATEGORIES_STATE_ID = 'calendar-categories';

/** Pixels a finger has to move sideways before a swipe changes the period (GOUI: 10, which a tap can reach) */
const SWIPE_DISTANCE = 50;

/** timeSpan → card index (GOUI updateView()) */
const SPANS = {
    day  : 0,
    days : 0,
    week : 0,
    weeks: 1,
    month: 1,
    year : 2,
    split: 3,
    list : 4,
    timeline: 5
};

/** View buttons: [icon, text, route]; the route is the button's value in the view menu */
const VIEW_BUTTONS = () => [
    ['view_day', t('Day'), 'day'],
    ['view_week', t('5 Days'), 'days-5'],
    ['view_week', t('Week'), 'week'],
    ['view_module', t('Month'), 'month'],
    ['view_compact', t('Year'), 'year'],
    ['call_split', t('Split'), 'split-5'],
    // the week timeline: a week picked in the sidebar while the timeline shows (onPickerRange())
    ['view_timeline', t('Timeline'), 'timeline-1'],
    ['list', t('List'), 'list']
];

/**
 * @summary Calendar main panel (GOUI calendar Main.ts): the sidebar with the calendars, other
 * sources and categories, a toolbar with the period and the views, and the views as cards.
 *
 * Routes (below "#calendar/"): month|list|week|day|year/<Y-m-d>, days|weeks|split|timeline-<n>/<Y-m-d>,
 * event/<id>.
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.community.calendar.view.Main',
        /**
         * "#calendar/<span>/<date>" ("month/2026-12-16", "days-5/2026-12-16"); "event/<id>" is the ModuleRegistry route
         * @member {Object} pathRoutes
         */
        pathRoutes: {
            '^(month|list|week|day|year)/(\\d{4}-\\d{2}-\\d{2})$': 'routeSpan',
            '^(days|weeks|split|timeline)-(\\d+)/(\\d{4}-\\d{2}-\\d{2})$': 'routeSpan'
        },
        cls      : ['go-calendar'],
        stateName: 'calendar',
        // west | splitter | center, no east panel
        regions  : {west: {width: 274, minWidth: 274}, center: {width: 0}, east: false},
        /**
         * Route prefix, set by the shell (GO.view.MainView)
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /** @member {Set<GO.community.calendar.view.Main>} instances open calendar views (windows) */
    static instances = new Set()

    /** @member {Date} date the shown date */
    date = startOfDay(userNow())
    /** @member {String} timeSpan */
    timeSpan = 'month'
    /** @member {Number|undefined} spanAmount */
    spanAmount = undefined
    /** @member {Object} visible calendar id → shown */
    visible = {}
    /** @member {Object} visibleChanges calendar id → shown, saved buffered */
    visibleChanges = {}
    /** @member {Object} categoryFilter category id → true */
    categoryFilter = {}
    /** @member {Boolean} initialized */
    initialized = false
    /** @member {Promise} routeReady resolved by init(): a route waits for the calendars */
    routeReady = new Promise(resolve => this.resolveRouteReady = resolve)
    /** @member {Object|null} swipe distance {x, y} the finger moved since touchstart */
    swipe = null
    /** @member {Number|null} slideTimer removes the slide animation class */
    slideTimer = null
    /** @member {GO.menu.ComponentMenu|null} dateMenu the period title's open date picker */
    dateMenu = null
    /** @member {Boolean} titleDownOnMenu the pointer went down on the title while its date picker was open */
    titleDownOnMenu = false

    get adapter() {
        return this._adapter ??= new CalendarAdapter()
    }

    /**
     * @summary The side bar: views, calendars, other (providers), categories and saved filters.
     * @returns {Object}
     */
    createWest() {
        let me = this;

        return {
            ntype : 'container',
            cls   : ['go-scroll', 'go-cal-west'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module           : DatePicker,
                reference        : 'picker',
                enableRangeSelect: true,
                showWeekNbs      : false, // GOUI Main.ts: off in the side picker
                flex             : 'none',
                listeners: {
                    select     : ({date}) => me.onPickerSelect(date),
                    selectRange: ({start, end}) => me.onPickerRange(start, end)
                }
            }, {
                // an opened saved view (GOUI viewBar)
                module   : Toolbar,
                reference: 'viewBar',
                flex     : 'none',
                cls      : ['go-cal-dense', 'go-cal-view-bar'],
                hidden   : true,
                items    : [{
                    ntype    : 'component',
                    tag      : 'h4',
                    reference: 'viewBarTitle',
                    text     : ''
                }, '->', {
                    module : Button,
                    icon   : 'close',
                    cls    : ['small'],
                    text   : t('Close views'),
                    handler: () => me.leaveView()
                }]
            }, {
                module      : CheckList,
                reference   : 'viewList',
                flex        : 'none',
                leadIcon    : 'group',
                checkOnClick: false,
                store       : {keyProperty: 'id', data: []},
                rowMenu     : record => me.viewMenuItems(record.id),
                listeners   : {itemClick: ({record}) => record && me.selectView(record.id)}
            }, {
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-cal-dense'],
                items : [{
                    module   : CheckBox,
                    reference: 'selectAllCalendars',
                    ariaLabel: t('Select all'),
                    flex     : 'none',
                    listeners: {change: ({checked}) => me.selectCalendars(checked ? 'all' : 'none')}
                }, {
                    ntype: 'component',
                    tag  : 'h3',
                    text : t('Calendars')
                }, '->', {
                    module : Button,
                    icon   : 'home',
                    cls    : ['small'],
                    tooltip: t('Default calendar'),
                    handler: () => me.showDefaultCalendar()
                }, {
                    module   : Button,
                    icon     : 'more_vert',
                    cls      : ['small'],
                    reference: 'calendarMenuButton',
                    handler  : () => me.showCalendarsMenu()
                }, me.hideWestButton()]
            }, {
                module      : CheckList,
                reference   : 'calendarList',
                flex        : 'none',
                colorField  : 'color',
                iconField   : 'icon',
                groupField  : 'group',
                checkOnClick: false,
                // a model: a plain store config keeps only the fields the list itself reads (TextList.beforeSetStore())
                store       : {keyProperty: 'id', data: [], model: {fields: ['id', 'name', 'description', 'color', 'icon', 'group'].map(name => ({name}))}},
                // GOUI CalendarList: the description as a tooltip whose links can be clicked
                itemRenderer: record => record.description
                    ? `<span data-tooltip-html="${escapeHtml(textToHtml(record.description))}" data-tooltip-interactive>${escapeHtml(record.name)}</span>`
                    : escapeHtml(record.name),
                rowMenu     : record => me.calendarMenuItems(record.id),
                listeners   : {
                    check    : ({record, checked}) => me.setCalendarVisible(record.id, checked),
                    itemClick: ({record}) => record && me.selectCalendar(record.id)
                },
                // right click on a box: select all, none, only this one
                domListeners: {contextmenu: {fn: data => me.onCalendarCheckContextMenu(data), delegate: '.go-check'}}
            }, {
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-cal-dense'],
                items : [{
                    module   : CheckBox,
                    reference: 'selectAllProviders',
                    ariaLabel: t('Select all'),
                    flex     : 'none',
                    listeners: {change: ({checked}) => me.selectProviders(checked)}
                }, {ntype: 'component', tag: 'h3', text: t('Other')}]
            }, {
                module      : CheckList,
                reference   : 'providerList',
                flex        : 'none',
                colorField  : 'color',
                checkOnClick: false,
                store       : {keyProperty: 'id', data: []},
                listeners   : {check: ({record, checked}) => me.setProviderEnabled(record.id, checked)}
            }, {
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-cal-dense'],
                items : [{
                    module   : CheckBox,
                    reference: 'selectAllCategories',
                    ariaLabel: t('Select all'),
                    flex     : 'none',
                    listeners: {change: ({checked}) => me.selectCategories(checked)}
                }, {ntype: 'component', tag: 'h3', text: t('Categories')}, '->', {
                    module   : Button,
                    icon     : 'add',
                    cls      : ['small'],
                    reference: 'addCategoryButton',
                    hidden   : true,
                    tooltip  : t('Create category'),
                    handler  : () => me.openCategoryDialog(null)
                }, {
                    // GOUI Main.ts collapsebtn (#38482)
                    module   : CollapseButton,
                    reference: 'categoriesCollapseButton',
                    ariaLabel: t('Categories'),
                    target   : () => me.getReference('categoryList'),
                    stateId  : CATEGORIES_STATE_ID
                }]
            }, {
                module      : CheckList,
                reference   : 'categoryList',
                flex        : 'none',
                colorField  : 'color',
                checkOnClick: false,
                store       : {keyProperty: 'id', data: []},
                rowMenu     : record => me.categoryMenuItems(record.id),
                listeners   : {check: ({record, checked}) => me.setCategoryFilter(record.id, checked)}
            }, {
                module   : FilterPanel,
                reference: 'filterPanel',
                flex     : 'none',
                entity   : 'CalendarEvent',
                filters  : [
                    {name: 'text', type: 'string', multiple: false, title: t('Query')},
                    {name: 'title', type: 'string', multiple: true, title: t('Title')},
                    {name: 'description', type: 'string', multiple: true, title: t('Description')},
                    {name: 'location', type: 'string', multiple: true, title: t('Location')},
                    // 26.x: the calendars the user may write to
                    {name: 'calendarId', type: 'entity', entity: 'Calendar', multiple: true, title: t('Calendars'),
                        jmapFilter: {permissionLevel: LEVEL_WRITE}}
                ],
                listeners: {filterChange: ({filter}) => me.onSavedFilterChange(filter)}
            }]
        }
    }

    createCenter() {
        let me = this;

        return {
            ntype : 'container',
            cls   : ['go-cal-center'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-cal-toolbar'],
                items : [me.showWestButton(), {
                    module : Button,
                    icon   : 'add',
                    cls    : ['go-cal-not-phone'],
                    tooltip: t('New event'),
                    handler: () => me.onNew()
                }, {
                    module   : Button,
                    icon     : 'inbox',
                    reference: 'inboxButton',
                    cls      : ['go-cal-inbox'],
                    hidden   : true,
                    tooltip  : t('Invitations'),
                    handler  : () => me.showInvitations()
                }, {
                    ntype    : 'component',
                    tag      : 'h3',
                    reference: 'periodTitle',
                    cls      : ['go-cal-period-title'],
                    role     : 'button',
                    flex     : 'none',
                    text     : t('Today'),
                    // a tap opens a date picker to jump to a day
                    domListeners: [{
                        // the menu closes itself on this mousedown (outside it): the click must not open it again
                        mousedown: () => {me.titleDownOnMenu = !!me.dateMenu && !me.dateMenu.isDestroyed && !me.dateMenu.hidden},
                        click    : () => {me.titleDownOnMenu ? me.titleDownOnMenu = false : me.showDateMenu()},
                        keydown  : ({key}) => ['Enter', ' '].includes(key) && me.showDateMenu()
                    }]
                }, {
                    module   : CardMenu,
                    reference: 'viewButtons',
                    cls      : ['go-group', 'go-cal-not-phone'],
                    flex     : 'none',
                    cards    : 'cards',
                    // the 5-day week, the split view and the timelines are buttons of their span
                    cardMap  : {...SPANS, 'days-5': SPANS.days, 'split-5': SPANS.split, 'timeline-1': SPANS.timeline},
                    items    : VIEW_BUTTONS().map(([icon, text, route]) => ({
                        module : Button,
                        icon,
                        text,
                        value  : route,
                        handler: () => me.routeTo(route, me.date)
                    }))
                }, {
                    module : Button,
                    icon   : 'view_agenda',
                    cls    : ['go-cal-for-phone'],
                    menu   : VIEW_BUTTONS().map(([icon, text, route]) => ({text, icon, handler: () => me.routeTo(route, me.date)}))
                }, '->', {
                    ntype : 'container',
                    cls   : ['go-group'],
                    flex  : 'none',
                    layout: {ntype: 'hbox'},
                    items : [{
                        module : Button,
                        icon   : 'keyboard_arrow_left',
                        tooltip: t('Previous'),
                        // clicking fast steps on (GOUI allowFastClick)
                        allowFastClick: true,
                        handler: () => me.forward(-1)
                    }, {
                        module : Button,
                        icon   : 'today',
                        tooltip: t('Today'),
                        handler: () => me.routeTo(me.currentRouteSpan(), userNow())
                    }, {
                        module : Button,
                        icon   : 'keyboard_arrow_right',
                        tooltip: t('Next'),
                        // clicking fast steps on (GOUI allowFastClick)
                        allowFastClick: true,
                        handler: () => me.forward(1)
                    }]
                }, {
                    module   : Button,
                    icon     : 'more_vert',
                    reference: 'moreButton',
                    handler  : () => me.showMoreMenu()
                }]
            }, {
                ntype    : 'container',
                reference: 'cards',
                cls      : ['go-cal-cards'],
                flex     : 1,
                // swipe to the previous / next period (GOUI applySwipeEvents())
                domListeners: [
                    {touchstart: me.onSwipeStart, scope: me},
                    {touchmove : me.onSwipeMove,  scope: me},
                    {touchend  : me.onSwipeEnd,   scope: me},
                    // the browser took the touch (e.g. a scroll): no swipe
                    {touchcancel: () => {me.swipe = null}, scope: me}
                ],
                layout   : {ntype: 'card', activeIndex: 1},
                items    : [
                    {module: WeekView,  reference: 'weekView',  adapter: me.adapter, listeners: me.viewListeners()},
                    {
                        // on phones a compact month with the selected day's agenda below (MonthView.compact)
                        ntype : 'container',
                        cls   : ['go-cal-month-container'],
                        layout: {ntype: 'vbox', align: 'stretch'},
                        items : [{module: MonthView, reference: 'monthView', flex: 1, adapter: me.adapter, listeners: {
                            ...me.viewListeners(),
                            selectDay: ({day}) => {me.date = day}
                        }}, {
                            module   : DayList,
                            reference: 'monthAgenda',
                            cls      : ['go-cal-month-agenda'],
                            flex     : 1,
                            hidden   : true,
                            listeners: {selectItem: ({item}) => me.onListSelect(item)}
                        }]
                    },
                    {module: YearView,  reference: 'yearView',  adapter: me.adapter, listeners: me.viewListeners()},
                    {module: SplitView, reference: 'splitView', adapter: me.adapter, listeners: me.viewListeners()},
                    {
                        ntype    : 'container',
                        reference: 'listCard',
                        cls      : ['go-cal-list-container', 'go-phone-pull-host'],
                        layout   : {ntype: 'hbox', align: 'stretch'},
                        items    : [{module: ListView, reference: 'listView', flex: 1, adapter: me.adapter, listeners: {
                            selectItem: ({item}) => me.onListSelect(item)
                        }}, {
                            // the list's pull to refresh ring (GO.list.PhoneList pullIndicator)
                            ntype    : 'component',
                            reference: 'listPull',
                            cls      : ['go-phone-pull'],
                            hidden   : true
                        }, {
                            module      : Splitter,
                            resizeTarget: 'next',
                            stateId     : 'calendar-list-splitter'
                        }, {
                            module   : EventDetail,
                            reference: 'listDetail',
                            flex     : 'none',
                            width    : '44rem',
                            listeners: {edit: ({item}) => item.open(null, true)}
                        }]
                    },
                    {module: TimelineView, reference: 'timelineView', adapter: me.adapter, listeners: me.viewListeners()}
                ]
            }, {
                // the toolbar's "New event" is hidden on phones (go-cal-not-phone)
                module : Button,
                icon   : 'add',
                cls      : ['go-cal-fab', 'go-cal-for-phone'],
                ariaLabel: t('New event'),
                tooltip  : t('New event'),
                handler: () => me.onNew(me.date)
            }]
        }
    }

    viewListeners() {
        return {
            dayClick  : ({day}) => this.routeTo('day', day),
            weekClick : ({day}) => this.routeTo('week', day),
            monthClick: ({day}) => this.routeTo('month', day),
            // a long press picked an item up: the finger moves the item, not the period
            touchDrag : () => this.swipe && (this.swipe.cancelled = true)
        }
    }

    /**
     * The active view
     * @returns {GO.community.calendar.CalendarView}
     */
    get view() {
        const index = SPANS[this.timeSpan] ?? 1;
        return [this.getReference('weekView'), this.getReference('monthView'), this.getReference('yearView'),
                this.getReference('splitView'), this.getReference('listView'), this.getReference('timelineView')][index]
    }

    onConstructed() {
        super.onConstructed();

        let me      = this,
            adapter = me.adapter;

        // one calendar view per window: the last opened one shows the item dialogs
        me.itemUi = CalendarItem.ui = me.createUi();
        htmlTooltips(me.getReference('calendarList'));
        Main.instances.add(me);

        // the period title is a button for the keyboard too
        const title = me.getReference('periodTitle');
        title.vdom.tabIndex = 0;
        title.update();

        me.getReference('listView').pullIndicator = me.getReference('listPull');

        const monthView = me.getReference('monthView'),
              agenda    = me.getReference('monthAgenda');

        monthView.agenda  = agenda;
        me.stopWatchPhone = watchPhone(me, phone => {
            monthView.setPhone(phone)
        });

        adapter.windowId = me.windowId;
        adapter.onLoad   = () => me.isDestroyed || me.view?.refresh();
        adapter.onError  = e => me.showError(e);

        me.removeDataListener = calendarData.on('change', ({type}) => me.onDataChange(type));

        me.initialLoad = me.init()
    }

    destroy(...args) {
        let me = this;

        me.removeDataListener?.();
        me.removeInviteListener?.();
        me.stopWatchPhone?.();
        // the item dialogs must not open through a destroyed view: another open one takes over
        Main.instances.delete(me);
        CalendarItem.ui === me.itemUi && (CalendarItem.ui = [...Main.instances].pop()?.itemUi || null);
        me._adapter?.destroy();
        clearTimeout(me.saveVisibleTimer);
        clearTimeout(me.slideTimer);
        me.dateMenu?.isDestroyed || me.dateMenu?.destroy();
        super.destroy(...args)
    }

    trackDialog(dialog) {
        return dialog.registerOwner(this)
    }

    /**
     * @summary Loads the calendars and builds the views, then lets the routes run (`routeReady`).
     */
    async init() {
        let me = this;

        try {
            await calendarData.init()
        } catch (e) {
            me.showError(e);
            return
        }

        if (me.isDestroyed) {
            return
        }

        const prefs = calendarData.prefs;

        CalendarView.selectedCalendarId = prefs.defaultCalendarId ? String(prefs.defaultCalendarId) : null;

        me.getReference('cards').toggleCls('multiline', !!prefs.multiLine);
        // GOUI: only with the module right (the server refuses categories otherwise)
        me.getReference('addCategoryButton').hidden = !calendarData.rights.mayChangeCategories;

        // GOUI Main.ts: no birthday calendar when the system setting turns it off
        calendarData.settings?.enableBirthdayCalendar === false && delete me.adapter.providers.birthday;

        Object.entries(me.adapter.providers).forEach(([type, p]) => {
            p.checkbox && (p.enabled = !!prefs[type + 'sAreVisible'])
        });

        me.renderProviders();
        me.renderCategories();
        me.renderViews();
        me.onCalendarsLoaded();

        me.initialized = true;

        me.loadInvitations();
        me.removeInviteListener = client.on('stateChange', ({changed}) => changed.includes('CalendarEvent') && me.loadInvitations());

        me.resolveRouteReady();
        // no route asked for yet: the start view (a waiting route of the shell shows its own)
        me.routeSeq || me.route('')
    }

    onDataChange(type) {
        let me = this;

        if (me.isDestroyed || !me.initialized) {
            return
        }

        switch (type) {
            case 'calendars':
                me.onCalendarsLoaded();
                break;
            case 'views':
                me.renderViews();
                break;
            case 'categories':
                // a selected category deleted elsewhere: the events were loaded with it as filter
                me.renderCategories() ? me.updateView() : me.view?.refresh();
                break;
            case 'user':
                me.getReference('cards').toggleCls('multiline', !!calendarData.prefs.multiLine);
                me.view?.refresh();
                break
        }
    }

    /**
     * Calendars (re)loaded: the list, the visible ones and the event filter
     */
    onCalendarsLoaded() {
        let me      = this,
            visible = {};

        calendarData.calendars.forEach(c => {
            visible[c.id] = c.id in me.visibleChanges ? me.visibleChanges[c.id] : !!c.isVisible
        });

        const before = me.visibleIds().join(',');
        me.visible = visible;

        me.updateSelectedCalendarId();
        me.renderCalendars();

        // a selected view filters by its own calendars
        if (!me.activeViewId && me.visibleIds().join(',') !== before) {
            me.applyCalendarFilter(me.visibleIds());
            me.initialized && me.updateView()
        } else if (me.initialized) {
            // names and colours
            me.view?.refresh()
        }
    }

    /**
     * @summary Keeps the target of new events, paste and drag-create among the visible calendars.
     */
    updateSelectedCalendarId() {
        CalendarView.selectedCalendarId = selectedCalendarId(CalendarView.selectedCalendarId,
            calendarData.calendars.filter(c => this.visible[c.id]), calendarData.prefs.defaultCalendarId)
    }

    visibleIds() {
        return Object.keys(this.visible).filter(id => this.visible[id])
    }

    /**
     * @summary Lists the subscribed calendars, the visible ones checked, the selected one highlighted.
     */
    renderCalendars() {
        let me     = this,
            groups = Object.fromEntries(calendarData.resourceGroups.map(g => [g.id, g.name])),
            ids    = me.visibleIds();

        me.setListRows('calendarList', calendarData.calendars.map(c => ({
            id         : String(c.id),
            name       : c.name,
            description: c.description,
            color      : c.color,
            icon : c.webcalUri ? 'web' : null,
            group: c.groupId ? groups[c.groupId] || t('Resources') : null
        })), ids, CalendarView.selectedCalendarId);

        me.setSelectAll('selectAllCalendars', ids.length, calendarData.calendars.length)
    }

    /**
     * @summary A list's select-all box: checked when all rows are, half checked when some are.
     * @param {String} reference the CheckBox
     * @param {Number} checked the checked rows
     * @param {Number} total all rows
     */
    setSelectAll(reference, checked, total) {
        this.getReference(reference).set({
            checked      : checked > 0 && checked === total,
            indeterminate: checked > 0 && checked < total
        })
    }

    /**
     * @summary Lists the providers with a check box (tasks, birthdays, holidays), the enabled ones checked.
     */
    renderProviders() {
        const providers = Object.entries(this.adapter.providers).filter(([, p]) => p.checkbox),
              enabled   = providers.filter(([, p]) => p.enabled).map(([type]) => type);

        this.setListRows('providerList', providers.map(([type, p]) => ({id: type, name: p.checkbox.label, color: p.checkbox.color})),
            enabled);
        this.setSelectAll('selectAllProviders', enabled.length, providers.length)
    }

    /**
     * @summary Lists the global and personal categories and those of the shown calendars.
     * @returns {Boolean} a selected category was dropped, the events need loading again
     */
    renderCategories() {
        let me        = this,
            mayChange = !!calendarData.rights.mayChangeCategories,
            shownIds  = me.shownCalendarIds || me.visibleIds(),
            shown     = calendarData.categories.filter(c => categoryInSidebar(c, shownIds));

        // GOUI CategoryList: a selected category that is no longer listed (its calendar hidden) stops filtering
        const dropped = Object.keys(me.categoryFilter).filter(id => !shown.some(c => String(c.id) === id));

        dropped.forEach(id => delete me.categoryFilter[id]);
        me.applyCategoryFilter();

        const checked = shown.filter(c => me.categoryFilter[c.id]).map(c => c.id);

        me.setListRows('categoryList', shown.map(c => ({id: String(c.id), name: c.name, color: c.color})), checked);
        me.setSelectAll('selectAllCategories', checked.length, shown.length);
        // the row menu only for those who may change categories
        me.getReference('categoryList').rowMenu = mayChange ? record => me.categoryMenuItems(record.id) : null;

        return dropped.length > 0
    }

    /**
     * @summary Shows the events and the categories of these calendars.
     * @param {String[]} ids
     */
    applyCalendarFilter(ids) {
        // GOUI: "show event in category color" only with one calendar
        CalendarItem.visibleCalendarCount = ids.length;
        this.adapter.byType('event').filter.inCalendars = ids;
        this.shownCalendarIds = ids;
        calendarData.showCalendars(ids);
        this.renderCategories()
    }

    setCalendarVisible(id, visible) {
        let me = this;

        me.visible[id]        = visible;
        me.visibleChanges[id] = visible;
        me.closeViewMode();

        me.updateSelectedCalendarId();
        me.renderCalendars();
        me.renderViews();
        me.applyCalendarFilter(me.visibleIds());
        me.updateView();
        me.saveVisibleChanges()
    }

    /**
     * @param {'all'|'none'|String} which 'all', 'none' or the only calendar to show
     */
    selectCalendars(which) {
        let me = this;

        calendarData.calendars.forEach(c => {
            const on = which === 'all' || c.id === which;
            me.visible[c.id] = on;
            me.visibleChanges[c.id] = on
        });

        me.closeViewMode();
        me.updateSelectedCalendarId();
        me.renderCalendars();
        me.renderViews();
        me.applyCalendarFilter(me.visibleIds());
        me.updateView();
        me.saveVisibleChanges()
    }

    /**
     * Calendar.isVisible is per user: saved 2 s after the last change (GOUI)
     */
    saveVisibleChanges() {
        let me = this;

        clearTimeout(me.saveVisibleTimer);

        me.saveVisibleTimer = setTimeout(() => {
            const update = {};

            Object.entries(me.visibleChanges).forEach(([id, isVisible]) => update[id] = {isVisible});
            me.visibleChanges = {};

            Object.keys(update).length && client.set('Calendar', {update}).catch(e => me.showError(e))
        }, 2000)
    }

    selectCalendar(id) {
        const calendar = calendarData.getCalendar(id);

        // new events go into the selected calendar when the user may write all its events
        if (calendar?.myRights?.mayWriteAll) {
            CalendarView.selectedCalendarId = id;
            this.renderCalendars()
        }
    }

    showDefaultCalendar() {
        const id = calendarData.prefs.defaultCalendarId;

        if (id && calendarData.getCalendar(id)) {
            CalendarView.selectedCalendarId = String(id);
            this.selectCalendars(String(id))
        }
    }

    setProviderEnabled(type, enabled) {
        let me = this;

        me.adapter.byType(type).enabled = enabled;
        calendarData.savePrefs({[type + 'sAreVisible']: enabled}).catch(e => me.showError(e));
        me.renderProviders();
        me.updateView()
    }

    /**
     * @summary The select-all box of "Other" (GOUI Main.ts): enables or disables every provider.
     * @param {Boolean} enabled
     */
    selectProviders(enabled) {
        let me    = this,
            prefs = {};

        Object.entries(me.adapter.providers).filter(([, p]) => p.checkbox).forEach(([type, p]) => {
            p.enabled = enabled;
            prefs[type + 'sAreVisible'] = enabled
        });

        calendarData.savePrefs(prefs).catch(e => me.showError(e));
        me.renderProviders();
        me.updateView()
    }

    setCategoryFilter(id, checked) {
        let me = this;

        checked ? (me.categoryFilter[id] = true) : delete me.categoryFilter[id];
        me.applyCategoryFilter();
        me.renderCategories();
        me.updateView()
    }

    /**
     * @summary The select-all box of the categories (GOUI Main.ts): filters on every listed category, or on none.
     * @param {Boolean} checked
     */
    selectCategories(checked) {
        let me = this;

        me.categoryFilter = {};
        checked && me.getReference('categoryList').store.items.forEach(c => me.categoryFilter[c.id] = true);
        me.renderCategories();
        me.updateView()
    }

    applyCategoryFilter() {
        const ids = Object.keys(this.categoryFilter);
        this.adapter.byType('event').filter.inCategories = ids.length ? ids : undefined
    }

    showMenu(items, target, align) {
        MenuList.showAt({appName: this.appName, windowId: this.windowId, target, align, items})
    }

    /**
     * @summary Right click on a calendar's check box: select all, none or only this calendar.
     * @param {Object} data the DOM contextmenu event
     */
    onCalendarCheckContextMenu(data) {
        const list = this.getReference('calendarList'),
              item = data.path.find(node => node.cls?.includes(list.itemCls)),
              id   = item && list.getItemRecordId(item.id);

        id != null && this.showCalendarCheckMenu(String(id), {x: data.clientX, y: data.clientY, width: 1, height: 1})
    }

    showCalendarCheckMenu(id, target) {
        this.showMenu([
            {text: t('Select all'), handler: () => this.selectCalendars('all')},
            {text: t('Select none'), handler: () => this.selectCalendars('none')},
            {text: t('Deselect others'), handler: () => this.selectCalendars(id)}
        ], target, {edgeAlign: 't0-t0'})
    }

    /**
     * @summary Row menu of a calendar (GOUI CalendarList checkboxRenderer).
     * @param {String} id
     * @returns {Object[]} menu items
     */
    calendarMenuItems(id) {
        let me       = this,
            c        = calendarData.getCalendar(id),
            rights   = calendarData.rights;

        if (!c) {
            return []
        }

        const items = [];

        c.davaccountId && items.push({text: t('Synchronize'), icon: 'sync', handler: () => me.syncCalendar(c)});
        c.webcalUri && items.push({text: t('Reload'), icon: 'sync', handler: () => me.reloadWebcal(c)});

        // GOUI CalendarList: also DAV calendars; a resource for those who manage resources or administer it
        if (!(c.groupId && !rights.mayChangeResources && !c.myRights?.mayAdmin)) {
            items.push({text: t('Edit') + '…', icon: 'edit', disabled: !c.myRights?.mayReadItems, handler: () => me.openCalendarDialog(c)})
        }

        if (!c.davaccountId && rights.mayChangeCalendars) {
            items.push({text: t('Delete') + '…', icon: 'delete', disabled: !c.myRights?.mayAdmin, handler: () => me.deleteCalendar(c)})
        }

        String(id) !== String(calendarData.prefs.personalCalendarId) && items.push(
            {separator: true},
            {text: t('Unsubscribe'), icon: 'remove_circle', handler: () => client.set('Calendar', {update: {[id]: {isSubscribed: false}}}).then(() => calendarData.loadCalendars()).catch(e => me.showError(e))}
        );

        // resources can be exported but not imported: resource bookings need GroupOffice's handling
        items.push({separator: true}, {text: t('Export'), icon: 'file_save', disabled: !c.myRights?.mayAdmin, handler: () => me.download('community/calendar/calendar/' + c.id)});
        c.groupId || items.push({text: t('Import') + '…', icon: 'upload_file', handler: () => me.importIcs(c)});

        return items
    }

    showCalendarsMenu() {
        let me     = this,
            rights = calendarData.rights,
            items  = [];

        rights.mayChangeCalendars && items.push({text: t('Create calendar') + '…', icon: 'add', handler: () => me.openCalendarDialog(null)});
        items.push({text: t('Subscribe to calendar') + '…', icon: 'bookmark_added', handler: () => me.openSubscribeDialog()});
        rights.mayChangeCalendars && items.push({text: t('Add calendar from link') + '…', icon: 'travel_explore', handler: () => me.openWebcalDialog()});

        rights.mayChangeViews && items.push(
            {separator: true},
            {text: t('Compose new view') + '…', icon: 'calendar_view_month', handler: () => me.openViewDialog(null)}
        );

        me.showMenu(items, me.getReference('calendarMenuButton').id)
    }

    /**
     * @summary Edit / Delete of a category, enabled with the category's own admin right (GOUI CategoryList).
     * @param {String} id
     * @returns {Object[]} menu items
     */
    categoryMenuItems(id) {
        let me  = this,
            cat = calendarData.getCategory(id),
            may = !!cat?.myRights?.mayAdmin;

        return cat ? [
            {text: t('Edit'), icon: 'edit', disabled: !may, handler: () => me.openCategoryDialog(cat)},
            {text: t('Delete'), icon: 'delete', disabled: !may, handler: () => me.confirmDestroy('CalendarCategory', cat.id, cat.name)}
        ] : []
    }

    showMoreMenu() {
        let me     = this,
            prefs  = calendarData.prefs,
            rights = calendarData.rights;

        const items = [{
            text : t('Print'),
            icon : 'print',
            items: [
                {text: t('Current view'), icon: 'print', handler: () => me.openPdf(me.timeSpan === 'timeline' ? (me.spanAmount === 7 ? 'week' : 'day') : me.timeSpan)},
                {text: t('List'), icon: 'view_list', handler: () => me.openPdf('list')},
                {text: t('Day'), icon: 'view_day', handler: () => me.openPdf('day')},
                {text: t('Workweek'), icon: 'view_week', handler: () => me.openPdf('days', 5)},
                {text: t('Week'), icon: 'view_week', handler: () => me.openPdf('week')},
                {text: t('Month'), icon: 'view_module', handler: () => me.openPdf('month')}
            ]
        }];

        // GOUI Main.ts: for everyone, the dialog lists what the user manages
        items.push({text: t('Resources') + '…', icon: 'meeting_room', handler: () => me.openResourcesDialog()});

        items.push({
            text   : t('Show declined events'),
            icon   : prefs.showDeclined ? 'check_box' : 'check_box_outline_blank',
            handler: async () => {
                try {
                    await calendarData.savePrefs({showDeclined: !prefs.showDeclined});
                    me.view?.refresh()
                } catch (e) {
                    me.showError(e)
                }
            }
        });

        me.showMenu(items, me.getReference('moreButton').id)
    }

    /**
     * @summary Opens a print page of the calendar module (Module.php pagePrint, pagePrintRange, pagePrintList).
     * @param {String} type
     * @param {Number} [amount] days of a 'days' print, default the view's span (GOUI openPDF())
     */
    openPdf(type, amount) {
        let me    = this,
            start = new Date(me.viewStart || me.date),
            path;

        amount = amount ?? me.spanAmount ?? 7;

        if (type === 'list') {
            let end = new Date(start);

            switch (me.timeSpan) {
                case 'days':
                case 'weeks':
                case 'split':
                case 'timeline': end = addDays(start, me.spanAmount); break;
                case 'week' : end = addDays(start, 7); break;
                case 'year' :
                    start = new Date(start.getFullYear(), 0, 1);
                    end   = new Date(start.getFullYear(), 11, 31);
                    break;
                default:
                    start = new Date(me.date.getFullYear(), me.date.getMonth(), 1);
                    end   = new Date(me.date.getFullYear(), me.date.getMonth() + 1, 0)
            }

            path = `community/calendar/printList/${ymd(start)}/${ymd(end)}`
        } else if (['day', 'month', 'list'].includes(type)) {
            path = `community/calendar/print/${type}/${ymd(me.date)}`
        } else if (['week', 'days'].includes(type) && calendarData.prefs.printWeekInGrid) {
            // preference "Print week and workweek in a grid with hours"
            path = `community/calendar/print/${type}/${ymd(weekStart(start))}`
        } else if (type === 'week') {
            path = `community/calendar/printRange/week/7/${ymd(weekStart(start))}`
        } else {
            // the workweek starts on the first day of the week
            type === 'days' && amount === 5 && (start = weekStart(start));
            path = `community/calendar/printRange/${type}/${amount}/${ymd(start)}`
        }

        me.openUrl((client.session?.pageUrl || client.baseUrl + 'api/page.php') + '/' + path)
    }

    openUrl(url) {
        Neo.Main.windowOpen({url, windowName: '_blank', windowId: this.windowId})
    }

    /**
     * @param {String} blobId blob id or a module download path ("community/calendar/ics/5")
     * @param {String} [name]
     */
    download(blobId) {
        const url = (client.session?.downloadUrl || client.baseUrl + 'api/download.php?blob={blobId}').replace('{blobId}', blobId);
        this.openUrl(url)
    }

    /**
     * @summary "#calendar/<span>/<date>" and "#calendar/<span>-<amount>/<date>", see `pathRoutes`.
     * @param {String[]} match the span, the amount (days, weeks and split only) and the date
     */
    routeSpan(match) {
        const [, span, amount, date] = match.length === 4 ? match : [...match.slice(0, 2), 0, match[2]];

        // a start view still asking whether this is a phone must not override it (startView())
        this.routeCount = (this.routeCount || 0) + 1;
        this.date = parseDate(date);
        this.setSpan(span, Math.min(parseInt(amount), 373));
        this.started = true
    }

    /**
     * @summary "#calendar/event/<id>": opens the event, on the start view when no period shows yet.
     * @param {String} id
     */
    showRecord(id) {
        this.openEventById(id);
        this.timeSpan || this.startView();
        this.started = true
    }

    /**
     * @summary "#calendar": the start view, unless a route showed a period already.
     */
    onUnknownRoute() {
        this.started || this.startView();
        this.started = true
    }

    /**
     * @summary The preferred start view; on a phone the month with its agenda.
     */
    async startView() {
        const routeCount     = this.routeCount,
              phone          = await isPhone(this.windowId).catch(() => false),
              [span, amount] = (phone ? 'month' : calendarData.prefs.startView || 'month').split('-');

        this.isDestroyed || routeCount !== this.routeCount || this.setSpan(span, parseInt(amount || 0))
    }

    /**
     * @param {String} view e.g. 'month', 'days-5'
     * @param {Date} date
     */
    routeTo(view, date) {
        let me    = this,
            value = `${me.moduleName || 'calendar'}/${view}/${ymd(date)}`;

        me.date = startOfDay(date);
        Neo.Main.setRoute({value, windowId: me.windowId});

        // same hash: no hash change, show it anyway
        const [span, amount] = view.split('-');
        me.setSpan(span, parseInt(amount || 0))
    }

    currentRouteSpan() {
        return ['days', 'weeks', 'split', 'timeline'].includes(this.timeSpan) ? `${this.timeSpan}-${this.spanAmount}` : this.timeSpan
    }

    onSwipeStart(data) {
        const me     = this,
              agenda = me.getReference('monthAgenda');

        // the month agenda's rows swipe for their actions
        if (data?.path?.some(node => node.id === agenda.id)) {
            me.swipe = {x: 0, y: 0, at: 0, cancelled: true};
            return
        }

        // a second finger (pinch) cancels the gesture until all fingers are lifted; an older gesture whose touchend
        // never came (the view redrew the node under the finger, its events no longer bubble) does not
        me.swipe = me.swipe && Date.now() - me.swipe.at < 1000 ? {...me.swipe, cancelled: true} : {x: 0, y: 0, at: Date.now()}
    }

    /**
     * Neo sends the touch coordinates only with touchmove, as the distance to the previous move
     * @param {Object} data touchmove
     */
    onSwipeMove(data) {
        const swipe = this.swipe;

        if (swipe) {
            swipe.x += data.deltaX || 0;
            swipe.y += data.deltaY || 0
        }
    }

    /**
     * A mostly horizontal swipe of at least SWIPE_DISTANCE pixels goes to the next period
     * (to the left) or the previous one (to the right)
     */
    onSwipeEnd() {
        let me    = this,
            swipe = me.swipe;

        // the other fingers of a pinch lift later: their touchend finds no swipe
        me.swipe = null;

        // the schedule list scrolls endlessly, its rows swipe for their actions; the timeline scrolls sideways
        if (!swipe || swipe.cancelled || ['list', 'timeline'].includes(me.timeSpan) || Math.abs(swipe.y) > Math.abs(swipe.x) || Math.abs(swipe.x) < SWIPE_DISTANCE) {
            return
        }

        me.forward(swipe.x < 0 ? 1 : -1);
        me.slide(swipe.x < 0 ? 'next' : 'prev')
    }

    /**
     * Slides the views in from the side the swipe came from (go-cal-slide-next / -prev, a CSS animation)
     * @param {String} direction 'next' or 'prev'
     */
    slide(direction) {
        let me    = this,
            cards = me.getReference('cards'),
            cls   = 'go-cal-slide-' + direction;

        clearTimeout(me.slideTimer);
        cards.removeCls(direction === 'next' ? 'go-cal-slide-prev' : 'go-cal-slide-next');
        cards.addCls(cls);
        // the animation takes 250ms; the class goes so the next swipe can play it again
        me.slideTimer = setTimeout(() => cards.isDestroyed || cards.removeCls(cls), 300)
    }

    /**
     * The period title's date picker (neo DateSelector): a picked day is shown in the current view
     */
    showDateMenu() {
        let me = this;

        if (me.dateMenu && !me.dateMenu.isDestroyed) {
            return me.dateMenu.close()
        }

        me.dateMenu = ComponentMenu.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('periodTitle').id,
            align   : {edgeAlign: 't0-b0'},
            cls     : ['go-component-menu', 'go-cal-date-menu'],
            items   : [{
                module      : DateSelector,
                value       : ymd(me.date),
                weekStartDay: dateSettings.firstWeekday,
                // a picked day (click, Enter) comes with oldValue null; browsing months and arrow keys change the
                // value too, with the previous one
                listeners   : {change: ({value, oldValue}) => {
                    if (oldValue !== null) {
                        return
                    }

                    me.dateMenu?.close();
                    value !== ymd(me.date) && me.routeTo(me.currentRouteSpan(), parseDate(value))
                }}
            }]
        })
    }

    /**
     * Next / previous period (GOUI forward())
     * @param {Number} value 1 or -1
     */
    forward(value) {
        let me   = this,
            date = new Date(me.date);

        switch (me.timeSpan) {
            case 'day':
                date = addDays(date, value);
                break;
            case 'days':
            case 'weeks':
                date = addDays(date, value * (me.spanAmount === 5 ? 7 : me.spanAmount));
                break;
            case 'split':
            case 'week':
                date = addDays(date, value * 7);
                break;
            case 'timeline':
                date = addDays(date, value * (me.spanAmount === 7 ? 7 : 1));
                break;
            case 'month':
            case 'list':
                date = addMonths(new Date(date.getFullYear(), date.getMonth(), 1), value);
                break;
            case 'year':
                date = new Date(date.getFullYear() + value, 0, 1);
                break
        }

        me.routeTo(me.currentRouteSpan(), date)
    }

    /**
     * @param {String} span
     * @param {Number} amount
     */
    setSpan(span, amount) {
        let me = this;

        if (!Object.hasOwn(SPANS, span)) {
            span = 'month'
        }

        const changed = me.timeSpan !== span || me.spanAmount !== amount || me.shownDate !== ymd(me.date);

        me.timeSpan   = span;
        me.spanAmount = amount || undefined;

        (changed || !me.shown) && me.updateView()
    }

    /**
     * Shows the period in the active view (GOUI updateView())
     */
    updateView() {
        let me    = this,
            start = new Date(me.date),
            title = me.getReference('periodTitle'),
            end;

        if (!me.initialized) {
            return
        }

        me.shown     = true;
        me.shownDate = ymd(me.date);

        // shows the span's card and presses its button (none for the days and weeks spans other than 5 days)
        me.getReference('viewButtons').value = me.timeSpan === 'days' && me.spanAmount === 5 ? 'days-5'
            : me.timeSpan === 'split' ? 'split-5'
            : me.timeSpan === 'timeline' ? 'timeline-1' : me.timeSpan;

        const monthTitle = d => `${escapeHtml(format(d, 'F'))} <em>${d.getFullYear()}</em>`;

        switch (me.timeSpan) {
            case 'year':
                me.spanAmount = undefined;
                title.html = escapeHtml(String(start.getFullYear()));
                break;
            case 'month':
            case 'list':
                me.spanAmount = undefined;
                title.html = monthTitle(start);
                break;
            case 'week':
                me.spanAmount = 7;
                start = weekStart(start);
                title.html = monthTitle(start);
                break;
            case 'split':
                start = weekStart(start);
                title.html = monthTitle(start);
                break;
            case 'weeks':
                start = weekStart(start);
                me.spanAmount = Math.ceil((me.spanAmount || 14) / 7) * 7;
                end = addDays(start, me.spanAmount - 1);
                title.html = escapeHtml('W' + format(start, 'W') + ' - W' + format(end, 'W'));
                break;
            case 'days':
                me.spanAmount ||= 5;
                // the work week starts on the first weekday
                me.spanAmount === 5 && (start = weekStart(start));
                end = addDays(start, me.spanAmount - 1);
                title.html = escapeHtml(format(start, 'j M') + ' - ' + format(end, 'j M'));
                break;
            case 'day':
                me.spanAmount = 1;
                title.html = escapeHtml(format(start, 'j F'));
                break;
            case 'timeline':
                if (me.spanAmount === 7) {
                    start = weekStart(start);
                    end = addDays(start, 6);
                    title.html = escapeHtml(format(start, 'j M') + ' - ' + format(end, 'j M'))
                } else {
                    me.spanAmount = 1;
                    title.html = escapeHtml(format(start, 'j F'))
                }
                break
        }

        me.viewStart = start;
        me.viewEnd   = end || null;
        me.getReference('picker').setValue(start, end || (['week', 'split'].includes(me.timeSpan) ? addDays(start, (me.spanAmount || 7) - 1) : null));
        me.fire('periodChange', {start, end: end || start});

        me.view.goto(start, me.spanAmount)
    }

    /**
     * A new event at the current hour
     * @param {Date} [day] on this day instead of today
     */
    onNew(day) {
        const start = userNow();
        day && start.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
        start.setMinutes(0, 0, 0);
        return CalendarView.newItem(start).save()
    }

    /**
     * Header "+" menu (GO.view.MainView)
     */
    async onQuickAdd() {
        await this.initialLoad;
        // the event editor: MainView says "Success" once it is saved
        return this.isDestroyed ? null : this.onNew()
    }

    async openEventById(id) {
        let me = this;

        try {
            await me.initialLoad;
            const [event] = await client.get('CalendarEvent', [id]);
            event && new CalendarItem({key: String(event.id), data: event}).open()
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Sidebar picker: a day in the current view type (GOUI datepicker 'select')
     * @param {Date} date
     */
    onPickerSelect(date) {
        this.routeTo(this.currentRouteSpan(), date)
    }

    /**
     * Sidebar picker range: up to 7 days as days (or split; in the timeline more than a day is its week), else weeks
     */
    onPickerRange(start, end) {
        const days = diffDays(start, end) + 1;

        if (days < 8) {
            this.routeTo(this.timeSpan === 'timeline' ? 'timeline-' + (days > 1 ? 7 : 1) : (this.timeSpan === 'split' ? 'split' : 'days') + '-' + days, start)
        } else {
            this.routeTo('weeks-' + days, start)
        }
    }

    /**
     * @summary Lists the saved views, the open one highlighted.
     */
    renderViews() {
        let me = this;

        me.setListRows('viewList', calendarData.views.map(v => ({id: String(v.id), name: v.name})), [], me.activeViewId)
    }

    /**
     * @summary A saved view: shows its calendars in its view type, the calendar list is locked and
     * isVisible stays as it is (GOUI enterView())
     * @param {String} id
     */
    selectView(id) {
        let me   = this,
            view = calendarData.views.find(v => String(v.id) === String(id));

        if (!view) {
            return
        }

        // a JSON array (GOUI ViewWindow), old views may have an id map
        const ids = Array.isArray(view.calendarIds) ? view.calendarIds.map(String) : Object.keys(view.calendarIds || {});

        // from one view to another: "Close views" returns to the route before the first
        me.activeViewId || (me.routeBeforeView = me.currentRouteSpan());
        me.activeViewId = id;
        me.renderViews();
        me.setViewMode(view.name);

        // may contain calendars that are not in the list
        me.applyCalendarFilter(ids);

        // the same route doesn't update the view (setSpan()), the new calendars need it
        if (view.defaultView && view.defaultView !== me.currentRouteSpan()) {
            me.routeTo(view.defaultView, me.date)
        } else {
            me.updateView()
        }
    }

    /**
     * "Close views": the visible calendars and the route from before the view (GOUI leaveView())
     */
    leaveView() {
        let me    = this,
            route = me.routeBeforeView;

        if (!me.activeViewId) {
            return
        }

        me.activeViewId    = null;
        me.routeBeforeView = null;
        me.renderViews();
        me.setViewMode(null);
        me.applyCalendarFilter(me.visibleIds());

        if (route && route !== me.currentRouteSpan()) {
            me.routeTo(route, me.date)
        } else {
            me.updateView()
        }
    }

    /**
     * The calendar list changes the shown calendars: out of an open view, on this route
     */
    closeViewMode() {
        let me = this;

        if (me.activeViewId) {
            me.activeViewId    = null;
            me.routeBeforeView = null;
            me.setViewMode(null)
        }
    }

    /**
     * @param {String|null} name the open view, null: none
     */
    setViewMode(name) {
        let me = this;

        me.getReference('viewBar').hidden = !name;
        me.getReference('viewBarTitle').text = name || '';
        me.getReference('calendarList').disabled = !!name;
        me.getReference('selectAllCalendars').disabled = !!name
    }

    /**
     * @summary Edit / Delete of a saved view.
     * @param {String} id
     * @returns {Object[]} menu items
     */
    viewMenuItems(id) {
        let me   = this,
            view = calendarData.views.find(v => String(v.id) === String(id)),
            may  = !!view?.myRights?.mayAdmin || view?.permissionLevel >= 50;

        return view ? [
            {text: t('Edit'), icon: 'edit', disabled: !may, handler: () => me.openViewDialog(view)},
            {text: t('Delete'), icon: 'delete', disabled: !may, handler: () => me.confirmDestroy('CalendarView', view.id, view.name)}
        ] : []
    }

    /**
     * @summary Fills a side list: its rows, the checked ones and the highlighted one.
     * @param {String} reference
     * @param {Object[]} rows {id, name, …}
     * @param {String[]} checkedIds
     * @param {String|null} [activeId]
     */
    setListRows(reference, rows, checkedIds, activeId = null) {
        const list = this.getReference(reference);

        list.store.data = rows;
        list.setCheckedIds(checkedIds);
        list.activeId = activeId == null ? null : String(activeId)
    }

    onSavedFilterChange(filter) {
        this.adapter.byType('event').filter.savedFilter = filter || undefined;
        this.updateView()
    }

    /**
     * @summary Shows the clicked event of the list view in its detail, except a busy only one (nothing but the time).
     * @param {Object} item
     */
    /**
     * @summary An item tapped in the schedule list: in the detail next to the list, in a dialog while the calendar
     * is too narrow for it (CSS hides the detail)
     * @param {CalendarItem|null} item
     */
    async onListSelect(item) {
        const detail = this.getReference('listDetail');

        if (!item || item.isBusyOnly) {
            return
        }

        const rect = await detail.getDomRect().catch(() => null);

        // tasks and birthdays open in their module
        rect?.width ? detail.setItem(item) : ['task', 'birthday'].includes(item.provider) ? item.open() : this.openDetail(item)
    }

    /**
     * Open invitations: the inbox button shows while there are any (GOUI showBadge())
     */
    async loadInvitations() {
        let me = this;

        try {
            const {list} = await client.queryGet('CalendarEvent', {filter: {inbox: true}, sort: [{property: 'start'}]});

            me.invitations = list;
            me.isDestroyed || (me.getReference('inboxButton').hidden = !list.length)
        } catch (e) {
            console.error(e)
        }
    }

    showInvitations() {
        let me = this;

        if (!me.invitations?.length) {
            return
        }

        const dialog = me.trackDialog(Neo.create(InvitationsDialog, {appName: me.appName, windowId: me.windowId, events: me.invitations}));
        dialog.on('answered', () => me.loadInvitations())
    }

    dialogConfig(config = {}) {
        return {appName: this.appName, windowId: this.windowId, ...config}
    }

    /**
     * Opens an entity dialog; after saving the module data reloads (per-user calendar
     * properties like the colour don't always come with a push)
     * @param {Object} Dialog class
     * @param {Object} config
     * @param {Function} reload
     */
    openEntityDialog(Dialog, config, reload) {
        const dialog = this.trackDialog(Neo.create(Dialog, this.dialogConfig(config)));
        dialog.on('save', () => reload().catch(e => this.showError(e)));
        return dialog
    }

    async openCalendarDialog(calendar) {
        // a resource that is not subscribed (Subscribe dialog): its group combo needs the groups (GOUI resourceGroupStore)
        if (calendar?.groupId && !calendarData.resourceGroups.length) {
            await calendarData.loadResourceGroups().catch(e => this.showError(e))
        }

        this.isDestroyed || this.openEntityDialog(calendar?.groupId ? ResourceDialog : CalendarDialog,
            {entityId: calendar?.id || null, values: calendar ? {} : {color: '356772'}}, () => calendarData.loadCalendars())
    }

    openCategoryDialog(category) {
        this.openEntityDialog(CategoryDialog, {entityId: category?.id || null, values: category ? {} : {color: '356772'}}, () => calendarData.loadCategories())
    }

    openViewDialog(view) {
        this.openEntityDialog(ViewDialog, {entityId: view?.id || null, values: view ? {} : {calendarIds: this.visibleIds()}}, () => calendarData.loadViews())
    }

    /**
     * @summary The calendars to subscribe to; closing it reloads the user's calendars.
     */
    openSubscribeDialog() {
        let me     = this,
            dialog = me.trackDialog(Neo.create(SubscribeDialog, me.dialogConfig()));

        // subscribing changes the user's calendar list
        dialog.on('close', () => calendarData.loadCalendars().catch(e => me.showError(e)));

        dialog.on({
            edit  : ({calendar}) => me.openCalendarDialog(calendar),
            delete: ({calendar}) => me.deleteCalendar(calendar).then(() => dialog.isDestroyed || dialog.getReference('grid').store.load()),
            export: ({calendar}) => me.download('community/calendar/calendar/' + calendar.id)
        })
    }

    openWebcalDialog() {
        this.openEntityDialog(WebcalDialog, {}, () => calendarData.loadCalendars())
    }

    openResourcesDialog() {
        this.trackDialog(Neo.create(ResourcesDialog, this.dialogConfig()))
    }

    importIcs(calendar) {
        const dialog = this.trackDialog(Neo.create(ImportDialog, this.dialogConfig({calendar})));
        dialog.on('imported', () => this.adapter.reload(['event']))
    }

    /**
     * Free/busy of the event dialog's participants; "Apply" sets its start and end
     * @param {GO.community.calendar.EventDialog} eventDialog
     */
    openAvailability(eventDialog) {
        let me    = this,
            start = eventDialog.getReference('startField').getValueAsDate(),
            end   = eventDialog.getReference('endField').getValueAsDate(),
            ids   = Object.keys(eventDialog.getReference('participantField').participants);

        const dialog = me.trackDialog(Neo.create(AvailabilityDialog, me.dialogConfig({principalIds: ids, start, end})));

        dialog.on('changeTime', ({start, end}) => {
            if (eventDialog.isDestroyed || !start) {
                return
            }

            eventDialog.getReference('startField').value = ymdhis(start);
            eventDialog.getReference('endField').value   = ymdhis(end);
            eventDialog.checkAvailability()
        })
    }

    /**
     * DAV account calendar: synchronise now (GOUI "Synchronize")
     */
    async syncCalendar(calendar) {
        let me = this;

        me.isLoading = t('Synchronize') + '…';

        try {
            await client.call('DavAccount/sync', {accountId: calendar.davaccountId, collectionId: calendar.id});
            me.adapter.reload(['event'])
        } catch (e) {
            me.showError(e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    /**
     * Webcal calendar: fetch the ICS again (GOUI "Reload")
     */
    async reloadWebcal(calendar) {
        let me = this;

        me.isLoading = t('Reload') + '…';

        try {
            await client.call('Calendar/reload', {calendarId: calendar.id})
        } catch (e) {
            me.showError(e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    async confirmDestroy(entity, id, name) {
        let me = this;

        const ok = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : fmt(t("Are you sure you want to delete '{item}'?"), {item: name})
        });

        if (ok) {
            try {
                await client.set(entity, {destroy: [id]});
                await ({Calendar: () => calendarData.loadCalendars(), CalendarCategory: () => calendarData.loadCategories(),
                        CalendarView: () => calendarData.loadViews()})[entity]?.()
            } catch (e) {
                me.showError(e)
            }
        }
    }

    async deleteCalendar(calendar) {
        await this.confirmDestroy('Calendar', calendar.id, calendar.name)
    }

    /**
     * Dialogs and messages for CalendarItem
     * @returns {Object}
     */
    createUi() {
        let me    = this,
            masks = 0;

        const base = () => ({appName: me.appName, windowId: me.windowId});

        return {
            openEditor: async (item, opts) => me.openEditor(item, opts),
            openDetail: async item => me.openDetail(item),
            choose    : config => ChoiceDialog.ask({...base(), ...config}),
            confirm   : message => ConfirmDialog.ask({...base(), message}),
            error     : e => me.showError(e),
            mask      : () => {masks++ === 0 && (me.isLoading = t('Saving...'))},
            unmask    : () => {--masks <= 0 && (masks = 0, me.isLoading = false)},
            download  : blobId => me.download(blobId),
            // the e-mail composer, mailto: without the e-mail module (GOUI go.showComposer)
            mailTo    : to => showComposer({...base(), to}),
            openExceptions: (item, overrides) => me.openExceptions(item, overrides),
            openAvailability: eventDialog => me.openAvailability(eventDialog),
            noWritableCalendar: () => me.noWritableCalendar()
        }
    }

    /**
     * @param {CalendarItem} item
     * @param {Object} [opts] {onCancel}
     * @returns {GO.community.calendar.EventDialog}
     */
    openEditor(item, opts = {}) {
        let me = this;

        const dialog = me.trackDialog(Neo.create(EventDialog, {appName: me.appName, windowId: me.windowId, item}));

        dialog.on('cancel', () => {
            opts.onCancel?.();
            me.clearCreation(item)
        });
        dialog.on('saved', () => me.clearCreation(item));

        return dialog
    }

    /**
     * The item drawn with the mouse goes away with its dialog, also when the user switched
     * to another view meanwhile (a popped out editor): a view with a pending new event
     * starts no other
     * @param {CalendarItem} item
     */
    clearCreation(item) {
        ['weekView', 'monthView', 'yearView', 'splitView', 'listView', 'timelineView'].forEach(ref => {
            const view = this.getReference(ref);

            if (view && view.currentCreation === item) {
                view.currentCreation = null;
                view.refresh()
            }
        })
    }

    openDetail(item) {
        return this.trackDialog(Neo.create(EventDetailDialog, {appName: this.appName, windowId: this.windowId, item}))
    }

    openExceptions(item, overrides) {
        return this.trackDialog(Neo.create(ExceptionsDialog, {appName: this.appName, windowId: this.windowId, item, overrides}))
    }

    /**
     * No calendar to write in: subscribe to one or create the personal calendar
     * @returns {Promise<Object|null>} the new personal calendar
     */
    async noWritableCalendar() {
        let me = this;

        const choice = await ChoiceDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            title   : t('No writeable calendars'),
            text    : t('There are no calendars to add an appointment.') + '<br>' + t('Subscribe to an existing calendar or create a personal calendar.'),
            buttons : [
                {text: t('Show calendars') + '...', value: 'subscribe'},
                {text: t('Create personal calendar'), value: 'create', primary: true}
            ]
        });

        if (choice === 'subscribe') {
            me.openSubscribeDialog();
            return null
        }

        if (choice === 'create') {
            try {
                const r = await client.call('Calendar/first', {});
                await calendarData.loadCalendars();
                return calendarData.getCalendar(r.calendarId) || r.calendar || null
            } catch (e) {
                me.showError(e)
            }
        }

        return null
    }

    showError(error) {
        notifyError(this, error)
    }
}

export default Neo.setupClass(Main);
