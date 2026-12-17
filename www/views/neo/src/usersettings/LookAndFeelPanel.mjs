import Container      from '../../node_modules/neo.mjs/src/container/Base.mjs';
import HiddenField    from '../../node_modules/neo.mjs/src/form/field/Hidden.mjs';
import TextField      from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Button         from '../button/Button.mjs';
import client         from '../jmap/Client.mjs';
import BoolCheckBox   from '../form/BoolCheckBox.mjs';
import LocalCombo     from '../form/LocalCombo.mjs';
import LanguageCombo  from '../form/LanguageCombo.mjs';
import {fieldset}     from '../form/fieldset.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {MAX_PHONE_NAV, cleanPhoneNav, getPhoneNav, setPhoneNav} from '../navigation/phoneNav.mjs';
import {getMainMenuMode, setMainMenuMode} from '../view/AppLauncher.mjs';
import ConfirmDialog  from '../view/ConfirmDialog.mjs';
import {applyTheme, clearState} from '../Preferences.mjs';
import {decodeEntities} from '../Format.mjs';
import {resetServerState}       from '../State.mjs';
import {hint}       from '../systemsettings/fields.mjs';
import {fmt, t} from '../Translate.mjs';

/**
 * Combo over fixed options
 * @param {String} name
 * @param {String} labelText
 * @param {Array[]} options [[value, text]]
 * @param {Object} [config]
 * @returns {Object}
 */
function select(name, labelText, options, config = {}) {
    return {
        module      : LocalCombo,
        name,
        labelText,
        labelPosition: 'inline',
        // neo's default combo width
        width       : null,
        displayField: 'name',
        valueField  : 'id',
        editable    : false,
        store       : {keyProperty: 'id', data: options.map(([id, name]) => ({id, name}))},
        ...config
    }
}

/**
 * @param {String} name
 * @param {String} text
 * @returns {Object}
 */
function check(name, text) {
    return {module: BoolCheckBox, name, valueLabel: text}
}

/** GO time zones: the browser's IANA list */
export function timeZones() {
    try {
        return Intl.supportedValuesOf('timeZone')
    } catch (e) {
        return ['UTC']
    }
}

/** go.util.Format.dateFormats */
export const DATE_FORMATS = () => [
    ['d-m-Y', t('Day-Month-Year')],
    ['m/d/Y', t('Month/Day/Year')],
    ['d/m/Y', t('Day/Month/Year')],
    ['d.m.Y', t('Day.Month.Year')],
    ['Y-m-d', t('Year-Month-Day')],
    ['Y.m.d', t('Year.Month.Day')]
];

/** colour schemes: value, Material icon, label */
const SCHEMES = () => [
    ['light',  'light_mode',      t('Light')],
    ['dark',   'dark_mode',       t('Dark')],
    ['system', 'brightness_auto', t('System default')]
];

/**
 * "Look & feel" card of My account (go.usersettings.LookAndFeelPanel): theme and
 * colour scheme (previewed right away), start module, list settings, regional
 * settings and number formatting.
 */
class LookAndFeelPanel extends Container {
    static config = {
        className: 'GO.usersettings.LookAndFeelPanel',
        baseCls  : ['go-usersettings-lookandfeel', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Show a chosen theme right away: only for the logged-in user's own account
         * @member {Boolean} livePreview=true
         */
        livePreview: true
    }

    /**
     * Main menu picked in this dialog ('launcher' or 'list'), stored by onSave()
     * @member {String|null} pendingMainMenu=null
     */
    pendingMainMenu = null

    /**
     * The bottom bar modules onLoad() showed: onSave() stores the pickers when they differ
     * @member {String[]|null} loadedPhoneNav=null
     */
    loadedPhoneNav = null

    /**
     * @summary Builds the theme, regional and list settings.
     */
    construct(config) {
        super.construct(config);

        let me    = this,
            zones = timeZones();

        me.items = [{
            ntype : 'container',
            cls   : ['go-usersettings-columns'],
            flex  : 'none',
            layout: 'base',
            items : [{
                ntype : 'container',
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [
                    fieldset(t('Theme'), [
                        select('theme', t('Theme'), [['Paper', t('Paper')], ['Compact', t('Compact')]], {
                            listeners: {change: ({value}) => value && me.preview()}
                        }), {
                            module   : HiddenField,
                            name     : 'themeColorScheme',
                            reference: 'colorScheme'
                        }, {
                            ntype : 'container',
                            cls   : ['go-usersettings-schemes'],
                            flex  : 'none',
                            layout: {ntype: 'hbox'},
                            role  : 'group',
                            items : SCHEMES().map(([value, icon, text]) => ({
                                module   : Button,
                                reference: 'scheme-' + value,
                                cls      : ['go-usersettings-scheme'],
                                icon,
                                text,
                                handler  : () => me.setColorScheme(value)
                            }))
                        }]),

                    fieldset(t('Global'), [
                        select('start_module', t('Start in module'), ModuleRegistry.getShown().map(m => [m.name, m.title])),
                        // not a User property: this browser's choice for the logged-in user, stored
                        // when the dialog saves (onSave()), not on cancel
                        select(null, t('Main menu'), [['launcher', t('Launcher')], ['list', t('List')]], {
                            reference: 'mainMenu',
                            hidden   : !me.livePreview,
                            // select: picked from the list, not set by onLoad()
                            listeners: {select: ({value}) => value && (me.pendingMainMenu = value.id ?? value)}
                        }),
                        select('max_rows_list', t('Maximum number of rows in lists'), [10, 15, 20, 25, 30, 50].map(n => [n, String(n)])),
                        select('sort_name', t('Sort names by'), [['first_name', t('First name')], ['last_name', t('Last name')]]),
                        check('enableSendShortcut', t('Use shortcut to send forms') + ' (Ctrl / ⌘ + Enter)'),
                        check('show_smilies', t('Show smilies')),
                        check('auto_punctuation', t('Capital after punctuation')),
                        check('confirmOnMove', t('Show confirmation dialog on move')),
                        hint(t('When this is on and items are moved by dragging, confirmation is requested')), {
                            module : Button,
                            flex   : 'none',
                            cls    : ['go-usersettings-reset'],
                            icon   : 'restart_alt',
                            text   : t('Reset windows and grids'),
                            handler: () => me.resetState()
                        }]),

                    // not a User property: the logged-in user's phone bottom bar (MainView), "Menu" stays last
                    fieldset(t('Phone bottom bar'), Array.from({length: MAX_PHONE_NAV}, (_, i) =>
                        select(null, fmt(t('Item {number}'), {number: i + 1}),
                            [['', t('None')], ...ModuleRegistry.getShown().map(m => [m.name, decodeEntities(String(m.title).replace(/<[^>]*>/g, ''))])], {
                                reference: 'phoneNav-' + i
                            })), {hidden: !me.livePreview})
                ]
            }, {
                ntype : 'container',
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [
                    fieldset(t('Regional'), [
                        {module: LanguageCombo},
                        select('timezone', t('Timezone'), zones.map(zone => [zone, zone]), {editable: true, selectOnFocus: true}),
                        select('dateFormat', t('Date format'), DATE_FORMATS()),
                        select('timeFormat', t('Time format'), [['G:i', t('24 hour format')], ['g:i a', t('12 hour format')]]),
                        check('shortDateInList', t('Use short format for date and time in lists')),
                        select('firstWeekday', t('First day of week'), [[0, t('Sunday')], [1, t('Monday')]]),
                        select('holidayset', t('Holidays'), (Neo.config.goHolidaySets || []).map(s => [s.iso, s.label]))
                    ]),

                    fieldset(t('Formatting'), [
                        {module: TextField, labelPosition: 'inline', name: 'listSeparator',      labelText: t('List separator')},
                        {module: TextField, labelPosition: 'inline', name: 'textSeparator',      labelText: t('Text separator')},
                        {module: TextField, labelPosition: 'inline', name: 'thousandsSeparator', labelText: t('Thousand Separator')},
                        {module: TextField, labelPosition: 'inline', name: 'decimalSeparator',   labelText: t('Decimal Separator')},
                        {module: TextField, labelPosition: 'inline', name: 'currency',           labelText: t('Currency')}
                    ])
                ]
            }]
        }]
    }

    /**
     * Called by the dialog after loading the user
     * @param {Object} user
     */
    async onLoad(user) {
        let me = this;

        me.syncSchemeButtons(user.themeColorScheme);

        if (me.livePreview) {
            const mode = await getMainMenuMode(me.windowId);

            me.isDestroyed || (me.getReference('mainMenu').value = mode);

            const names = await getPhoneNav(me.windowId);

            if (!me.isDestroyed) {
                me.phoneNavFields().forEach((field, i) => field.value = names[i] || '');
                me.loadedPhoneNav = me.phoneNavValue()
            }
        }
    }

    /**
     * Called by the dialog after a save of the own account: stores the picked main menu
     * @returns {Promise<void>}
     */
    async onSave() {
        let me   = this,
            mode = me.pendingMainMenu;

        if (mode) {
            me.pendingMainMenu = null;
            await setMainMenuMode(mode, me.windowId)
        }

        const phoneNav = me.loadedPhoneNav && me.phoneNavValue();

        if (phoneNav && phoneNav.join() !== me.loadedPhoneNav.join()) {
            me.loadedPhoneNav = phoneNav;
            await setPhoneNav(phoneNav, me.windowId)
        }
    }

    /**
     * @returns {String[]} the picked bottom bar modules, in order (cleanPhoneNav())
     * @protected
     */
    phoneNavValue() {
        return cleanPhoneNav(this.phoneNavFields().map(field => field.value?.id))
    }

    /**
     * @returns {Neo.form.field.ComboBox[]} the bottom bar's module pickers, in order
     * @protected
     */
    phoneNavFields() {
        return Array.from({length: MAX_PHONE_NAV}, (_, i) => this.getReference('phoneNav-' + i))
    }

    /**
     * @param {String} value 'light', 'dark' or 'system'
     */
    setColorScheme(value) {
        this.getReference('colorScheme').value = value;
        this.syncSchemeButtons(value);
        this.preview()
    }

    /**
     * @param {String} value
     * @protected
     */
    syncSchemeButtons(value) {
        SCHEMES().forEach(([scheme]) => {
            this.getReference('scheme-' + scheme).pressed = scheme === value
        })
    }

    /**
     * Shows the chosen theme in this window; the dialog puts the saved one back on cancel
     * @protected
     */
    preview() {
        let me = this;

        me.livePreview && applyTheme({theme: me.down({name: 'theme'})?.getSubmitValue(), colorScheme: me.getReference('colorScheme').value}, [me.windowId])
    }

    /**
     * @summary "Reset windows and grids": GO's per-user grid columns, panel sizes etc.
     * in this browser's localStorage and on the server (src/State.mjs)
     * @protected
     */
    async resetState() {
        let me = this;

        const ok = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t('Are you sure you want to reset all grid columns, windows, panel sizes etc. to the factory defaults?')
        });

        // the user who confirmed, even when another tab switches accounts meanwhile
        const userId = client.user?.id;

        if (ok && !me.isDestroyed && userId === client.session?.userId) {
            // ExtJS: "Loading..." until the page reloads
            me.isLoading = t('Loading...');
            // the copy that follows the user to other browsers too (first: before anything else is awaited)
            try {
                await resetServerState().catch(e => console.warn('Server state not reset', e));
                await clearState(me.windowId, userId);
                await Neo.Main.reloadWindow({windowId: me.windowId})
            } catch (e) {
                me.isDestroyed || (me.isLoading = false);
                throw e
            }
        }
    }
}

export default Neo.setupClass(LookAndFeelPanel);
