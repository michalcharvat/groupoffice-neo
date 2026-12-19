import Button         from '../button/Button.mjs';
import ConfirmDialog  from '../view/ConfirmDialog.mjs';
import CreateLinkButton from '../links/CreateLinkButton.mjs';
import LinkBrowseButton from '../links/LinkBrowserButton.mjs';
import Container      from '../../node_modules/neo.mjs/src/container/Base.mjs';
import EntityPanel from './EntityPanel.mjs';
import Fieldset       from './fieldset.mjs';
import SharePanel     from '../permissions/SharePanel.mjs';
import Window         from '../Window.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import TabContainer   from '../../node_modules/neo.mjs/src/tab/Container.mjs';
import Toolbar        from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {addCustomFieldsTo} from '../customfields/form.mjs';
import {createFormExtensions} from './formExtensions.mjs';
import {notifyError}  from '../Notify.mjs';
import {submitOnEnter} from './submitOnEnter.mjs';
import {createLinks}  from '../links/links.mjs';
import {t}            from '../Translate.mjs';
import {LEVEL_MANAGE} from '../Acl.mjs';
import client         from '../jmap/Client.mjs';
import {resolveRoute} from '../links/linkTypes.mjs';

/**
 * @summary Dialog that creates or edits one JMAP entity (GOUI FormWindow).
 *
 * Named after ExtJS go.form.Dialog; it works like GOUI FormWindow: cards via addCard(), the form is a GO.form.EntityPanel.
 * As classic: `redirectOnSave` routes to a created entity (off by default here: only the module's own "new" turns
 * it on, not link or combo creation), `loadExternalChanges` follows changes others make to the open entity.
 *
 *     class NoteDialog extends Dialog {
 *         static config = {className: 'GO.community.notes.view.NoteDialog', entityName: 'Note', title: t('Note')}
 *
 *         createFormItems() {               // fields of the "General" tab
 *             return [{module: TextField, name: 'name', labelText: t('Name'), required: true}]
 *         }
 *     }
 *
 *     Neo.create(NoteDialog, {appName, windowId, entityId: 5});            // edit
 *     Neo.create(NoteDialog, {appName, windowId, values: {noteBookId: 3}}); // new
 *
 * Layout: form → cards (tab container, tab bar only with 2+ cards) → generalTab,
 * then a button bar: [link slot] [error text] Cancel [Apply] Save.
 *
 * Extension points for later core parts:
 * - addCustomFields(): custom field fieldsets (general tab or own cards)
 * - addSharePanel():   permissions card for ACL entities
 * - hasLinks: CreateLinkButton for new entities (links created after the first
 *   save), LinkBrowseButton for existing ones; both live in linkSlot.
 *   addLinkOnSave() links a new entity to the item it is created from.
 * - addCard(config):   any extra card
 * - other modules: ModuleRegistry `onFormWindow` (src/form/formExtensions.mjs)
 *
 * Events:
 * - formReady {currentId}   loaded, or prepared for a new entity
 * - save  {data, isNew, created}  saved (the window closes when closeOnSave, not on Apply)
 * - saveerror {error, validationErrors}
 */
class Dialog extends Window {
    /**
     * Found by HtmlEditor (up({isFormDialog: true})): Ctrl/Cmd+Enter in the editor saves (GOUI Form)
     * @returns {Boolean}
     */
    get isFormDialog() {return true}

    static config = {
        className: 'GO.form.Dialog',
        /**
         * Kept when a subclass or caller sets its own cls (beforeSetCls() unites cls with baseCls)
         * @member {String[]} baseCls=['go-form-window','neo-dialog','neo-panel','neo-container']
         */
        baseCls  : ['go-form-window', 'neo-dialog', 'neo-panel', 'neo-container'],
        // Enter in a field saves (ExtJS go.form.Dialog: hidden submit button), Escape as in Dialog
        keys     : {Enter: submitOnEnter('submit')},
        modal    : true,
        resizable: true,
        wrapperStyle: {
            height: '600px',
            maxHeight: '90vh',
            width : '460px'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * JMAP entity, e.g. 'Note'
         * @member {String|null} entityName=null
         */
        entityName: null,
        /**
         * Entity to edit, null to create one
         * @member {String|Number|null} entityId=null
         */
        entityId: null,
        /**
         * Initial values of a new entity (fields and defaults without a field)
         * @member {Object} values={}
         */
        values: {},
        /**
         * Properties to load, null for all
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * @member {Boolean} closeOnSave=true
         */
        closeOnSave: true,
        /**
         * Apply button before Save: saves without closing (go.form.Dialog Apply)
         * @member {Boolean} applyButton=false
         */
        applyButton: false,
        /**
         * Linkable entity: "create links" for a new, "browse links" for an existing entity
         * @member {Boolean} hasLinks=false
         */
        hasLinks: false,
        /**
         * Tab of the first card (createFormItems()), null: "General"
         * @member {Object|null} generalHeader=null
         */
        generalHeader: null,
        /**
         * Extra config of the cards' tab container, e.g. {tabBarPosition: 'left'}
         * @member {Object} cardsConfig={}
         */
        cardsConfig: {},
        /**
         * Defaults of the General card's items (createFormItems()). The card is a vbox with align 'stretch', where an
         * item without `flex` fills the card's height; `{flex: 'none'}` keeps every item at its own height (an item's
         * own `flex` still wins), e.g. a settings dialog of short fields.
         * @member {Object|null} generalItemDefaults=null
         */
        generalItemDefaults: null,
        /**
         * Field whose value follows the title of a saved entity, "<title>: <value>"
         * (go.form.Dialog titleField). null: the title stays as it is.
         * @member {String|null} titleField=null
         */
        titleField: null,
        /**
         * After creating: route to the new entity when a neo module shows it (classic go.form.Dialog redirectOnSave).
         * Off by default: the module's own "new" button turns it on, link and combo creation leave it off.
         * @member {Boolean} redirectOnSave=false
         */
        redirectOnSave: false,
        /**
         * A change by someone else (push) of the open entity asks whether to load it again (classic
         * go.form.EntityPanel loadExternalChanges)
         * @member {Boolean} loadExternalChanges=true
         */
        loadExternalChanges: true
    }

    /**
     * Resolves once the form is loaded or prepared (see `ready` event)
     * @member {Promise|null} readyPromise=null
     */
    readyPromise = null

    /**
     * Passed to the form (GO.form.EntityPanel origin): the store that patches an update saved here instead of reloading
     * @member {Object|null} origin=null
     */
    origin = null

    /**
     * The entity is loaded (or prepared): saving is allowed
     * @member {Boolean} formReady=false
     */
    formReady = false

    /**
     * Link creation of the last save (onFormSave()), awaited by submit()
     * @member {Promise|null} afterSavePromise=null
     */
    afterSavePromise = null

    /**
     * addLinkOnSave() targets without a create link button
     * @member {Object[]} pendingLinkTargets=[]
     */
    pendingLinkTargets = []

    /**
     * apply() is saving
     * @member {Boolean} applying=false
     */
    applying = false

    /**
     * The configured title, before titleField added the value (updateTitle())
     * @member {String|null} plainTitle=null
     */
    plainTitle = null

    /**
     * @summary Builds the form, its cards and the button bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module    : EntityPanel,
            reference : 'form',
            entity    : me.entityName,
            properties: me.properties,
            origin    : me.origin,
            flex      : 1,
            layout    : {ntype: 'vbox', align: 'stretch'},
            listeners : {
                loaderror: ({error}) => me.showError(error.message || String(error)),
                saveerror: data      => me.onSaveError(data),
                // Apply keeps the window open: a created entity now shows its titleField
                save     : data      => (me.updateTitle(), me.onFormSave(data)),
                invalid  : ()        => me.onInvalid(),
                load       : ()          => me.updateTitle(),
                // a nested field of the same name only triggers a re-read of the form's own field
                fieldChange: ({component}) => me.titleField && component.name === me.titleField && me.updateTitle()
            },
            items: [{
                module             : TabContainer,
                reference          : 'cards',
                cls                : ['go-form-cards'],
                flex               : 1,
                removeInactiveCards: false,
                ...me.cardsConfig,
                items              : [{
                    module   : Container,
                    reference: 'generalTab',
                    cls      : ['go-form-card', 'go-form-general'],
                    header   : me.generalHeader || {text: t('General')},
                    layout   : {ntype: 'vbox', align: 'stretch'},
                    ...me.generalItemDefaults ? {itemDefaults: me.generalItemDefaults} : {},
                    items    : me.createFormItems()
                }]
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons', 'go-form-window-buttons'],
            flex  : 'none',
            items : [{
                module   : Container,
                reference: 'linkSlot',
                cls      : ['go-form-link-slot'],
                flex     : 'none',
                hidden   : true,
                layout   : {ntype: 'hbox', align: 'center'},
                items    : me.hasLinks ? [{
                    module   : CreateLinkButton,
                    reference: 'createLinkButton',
                    // classic dialog: a "Links" text button
                    label    : t('Links'),
                    hidden   : true,
                    listeners: {
                        openChange: ({open}) => me.onCreateLinkOpen(open)
                    }
                }, {
                    module   : LinkBrowseButton,
                    reference: 'browseLinksButton',
                    label    : t('Links'),
                    hidden   : true
                }] : []
            }, {
                ntype    : 'component',
                cls      : ['go-form-error'],
                reference: 'error',
                flex     : 1
            }, {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.requestClose()
            }, ...me.applyButton ? [{
                module   : Button,
                reference: 'applyButton',
                disabled : true,
                text     : t('Apply'),
                handler  : () => me.apply()
            }] : [], {
                // GOUI form window: a filled primary submit button
                module   : Button,
                ui       : 'primary',
                reference: 'saveButton',
                // enabled once the entity is loaded (or prepared): an early save
                // would create instead of update
                disabled : true,
                text     : t('Save'),
                handler  : () => me.submit()
            }]
        }]
    }

    /**
     * @summary The form of the dialog.
     * @returns {GO.form.EntityPanel}
     */
    get form() {
        return this.getReference('form')
    }

    /**
     * @returns {Neo.tab.Container}
     */
    get cards() {
        return this.getReference('cards')
    }

    /**
     * @returns {Neo.container.Base} the "General" card
     */
    get generalTab() {
        return this.getReference('generalTab')
    }

    /**
     * @returns {Neo.container.Base} container for link buttons, hidden until used
     */
    get linkSlot() {
        return this.getReference('linkSlot')
    }

    /**
     * @summary The button with the pending links of a new entity, or null.
     * @returns {GO.links.CreateLinkButton|null} pending links of a new entity (hasLinks)
     */
    get createLinkButton() {
        return this.getReference('createLinkButton') || null
    }

    /**
     * Links the new entity to an item once it is saved (GOUI addLinkOnSave()),
     * e.g. a task created from a contact. Shown in the create link button.
     * Without hasLinks the link is created on save all the same.
     * @param {String} entity
     * @param {String|Number} entityId
     */
    addLinkOnSave(entity, entityId) {
        let me = this;

        if (me.createLinkButton) {
            me.createLinkButton.addLink(entity, entityId)
        } else {
            me.pendingLinkTargets.push({entity, entityId: String(entityId)})
        }

        me.fire('addlink', {entity, entityId})
    }

    /**
     * Fields of the "General" tab. Override in subclasses.
     * @returns {Object[]} item configs
     */
    createFormItems() {
        return []
    }

    /**
     * Custom field fieldsets of entityName, into generalTab or as own cards via
     * addCard() (src/customfields/form.mjs). Called from onConstructed(); the form
     * loads once they exist.
     * @returns {Promise<void>}
     */
    addCustomFields() {
        return addCustomFieldsTo(this)
    }

    /**
     * @summary Adds the "Permissions" card (GOUI FormWindow.addSharePanel()): a GO.permissions.SharePanel
     * (reference 'sharePanel') that is the form field `acl`, bound to the entity on `formReady`. A new entity gets
     * the default ACL, which counts as unmodified, so an untouched new form does not ask to discard changes.
     *
     * Subclasses of ACL entities call it from onConstructed():
     *
     *     this.addSharePanel()                                   // entityName; a saved entity needs manage permission
     *     this.addSharePanel({readOnly: false})                  // always editable
     *     this.addSharePanel({levels: [{value: '', name: ''}, {value: LEVEL_READ, name: t('Read')}]})
     *     this.addSharePanel({readOnly: ({currentId, entityData}) => …})   // module's own policy
     *
     * @param {Object} [options]
     * @param {String} [options.entity=this.entityName] entity whose ACL is shown
     * @param {Object[]|null} [options.levels=null] level options [{value, name}] (SharePanel.levels)
     * @param {Boolean|String|Function} [options.readOnly='manage'] 'manage': read-only for a saved entity
     * without manage permission (the server refuses an ACL change below manage, classic disabled the panel);
     * true, false, or a function ({currentId, entityData, dialog}) => Boolean. With a policy the
     * panel stays read-only until the ACL has loaded.
     * @param {String} [options.title] card title, default "Permissions"
     * @param {Object|Function|null} [options.fixedGroups=null] groups whose level the server fixes ({groupId: level},
     * shown locked and never sent: SharePanel.fixedGroups), or a function ({currentId, entityData, dialog}) => map
     * evaluated on every form load (also a reload after an external change, and the saved entity after Apply), before the
     * form takes its unmodified state
     * @param {String} [options.fixedReason=''] tooltip of a fixed row
     * @returns {Neo.component.Base} the card
     */
    addSharePanel({entity = this.entityName, levels = null, readOnly = 'manage', title = t('Permissions'), fixedGroups = null, fixedReason = ''} = {}) {
        let me = this;

        // the 'manage' policy reads it: a dialog that lists its properties would load none
        const properties = me.form.properties;
        readOnly === 'manage' && properties && !properties.includes('permissionLevel') && (me.form.properties = [...properties, 'permissionLevel']);

        const card = me.addCard({
            header: {text: title},
            items : [{module: SharePanel, reference: 'sharePanel', levels, readOnly: readOnly !== false, flex: 1, fixedReason,
                fixedGroups: typeof fixedGroups === 'function' ? null : fixedGroups}]
        });

        // before applyData(): the rows are locked from the start and the unmodified state is taken without them
        typeof fixedGroups === 'function' && me.form.on('beforeload', ({data}) => {
            const panel = me.getReference('sharePanel');

            panel && (panel.fixedGroups = fixedGroups({currentId: me.form.currentId ?? null, entityData: data, dialog: me}) || null)
        });

        me.on('formReady', async ({currentId}) => {
            const panel = me.getReference('sharePanel');

            if (!panel) {
                return
            }

            await panel.setEntity(entity, currentId || null).catch(e => console.error('SharePanel', e));

            if (me.isDestroyed) {
                return
            }

            // a new entity's default ACL arrives after the form took its unmodified state
            !currentId && me.form.setOriginalValue('acl', panel.getSubmitValue());

            panel.readOnly = Dialog.isShareReadOnly(readOnly, {currentId, entityData: me.form.entityData, dialog: me})
        });

        return card
    }

    /**
     * @summary Evaluates an addSharePanel() readOnly policy once the entity has loaded.
     * @param {Boolean|String|Function} policy see addSharePanel()
     * @param {Object} context {currentId, entityData, dialog}
     * @returns {Boolean}
     */
    static isShareReadOnly(policy, context) {
        if (typeof policy === 'function') {
            return !!policy(context)
        }

        if (policy === 'manage') {
            // a new entity is the creator's: they may set its permissions
            return !!context.currentId && (context.entityData?.permissionLevel || 0) < LEVEL_MANAGE
        }

        return !!policy
    }

    /**
     * Adds a card; the tab bar shows from two cards on. The Permissions card (the one holding a
     * GO.permissions.SharePanel) stays last, as classic movePermissionsPanelToEnd(): later cards, e.g. of a module's
     * onFormWindow, go before it.
     * @param {Object} config item config, header: {text}
     * @returns {Neo.component.Base}
     */
    addCard(config) {
        const {cards} = this,
              items   = cards.getCardContainer().items,
              count   = items.length,
              share   = items.findIndex(Dialog.isPermissionsCard),
              item    = {
                  module: Container,
                  cls   : ['go-form-card'],
                  layout: {ntype: 'vbox', align: 'stretch'},
                  ...config
              },
              active  = cards.activeIndex,
              card    = share > -1 ? cards.insert(share, item) : cards.add(item);

        // neo's insert keeps the index, not the card: the open Permissions card stays open (not for a card it already
        // had). With activateInsertedTabs the index must change first, an unchanged one does not update the layout.
        if (share > -1 && active >= share && items.length > count) {
            cards.activeIndex = active + 1;
            cards.activateInsertedTabs && (cards.activeIndex = share)
        }

        this.updateCardMenu();
        return card
    }

    /**
     * @summary Whether a card is the Permissions card: a plain card (addCard()'s Container) with a SharePanel (or
     * subclass) as one of its own items. A panel class of its own that holds one is not (My Account's "Visible to",
     * as classic, which looked for the SharePanel tab itself). Takes a card or a lazy card's config.
     * @param {Neo.component.Base|Object} card
     * @returns {Boolean}
     */
    static isPermissionsCard(card) {
        const plain = card?.module ? card.module === Container : card?.constructor === Container;

        return plain && Array.isArray(card.items) && card.items.some(item => item instanceof SharePanel ||
            item?.module === SharePanel || item?.module?.prototype instanceof SharePanel)
    }

    /**
     * @summary Turns a card's tab off or on (e.g. off until the entity is saved). The first available card
     * takes over when the card was the active one.
     * @param {Neo.component.Base|String} card the card addCard() returned, or its reference
     * @param {Boolean} disabled
     */
    setCardDisabled(card, disabled) {
        this.updateCardTab(card, tab => tab.disabled = disabled, disabled)
    }

    /**
     * @summary Hides or shows a card's tab. The first available card takes over when the card was the active one.
     * @param {Neo.component.Base|String} card the card addCard() returned, or its reference
     * @param {Boolean} hidden
     */
    setCardHidden(card, hidden) {
        this.updateCardTab(card, tab => tab.hidden = hidden, hidden)
    }

    /**
     * @summary Applies fn to the tab of a card.
     * @param {Neo.component.Base|String} card
     * @param {Function} fn (tab) => void
     * @param {Boolean} leave activate the first card when this one is active
     * @protected
     */
    updateCardTab(card, fn, leave) {
        const {cards} = this,
              cmp     = typeof card === 'string' ? this.getReference(card) : card,
              index   = cmp ? cards.getCardContainer().items.indexOf(cmp) : -1,
              tab     = index > -1 ? cards.getTabAtIndex(index) : null;

        if (tab) {
            fn(tab);
            if (leave && cards.activeIndex === index) {
                const items = cards.getCardContainer().items,
                      next  = items.findIndex((item, i) => {
                          const t = cards.getTabAtIndex(i);
                          return i !== index && t && !t.hidden && !t.disabled
                      });

                next > -1 && (cards.activeIndex = next)
            }
        }
    }

    /**
     * Tab bar only with more than one card (GOUI cardMenu)
     * @protected
     */
    updateCardMenu() {
        const {cards} = this,
              single  = cards.getCardContainer().items.length < 2;

        cards.getTabBar().hidden   = single;
        cards.getTabStrip().hidden = single
    }

    /**
     * @summary Loads the entity (or prepares a new one), then enables Save and Apply.
     */
    async onConstructed() {
        super.onConstructed();

        let me = this;

        me.form.extensions = createFormExtensions(ModuleRegistry.getConfigs('onFormWindow'), me);

        if (me.loadExternalChanges && me.entityName) {
            client.watch([me.entityName]);
            me.removeStateListener = client.on('stateChange', ({changed, origin}) => changed?.includes(me.entityName) && me.onExternalChange(origin))
        }

        const customFieldsPromise = me.addCustomFields();
        me.updateCardMenu();

        me.readyPromise = (async () => {
            await me.timeout(1);
            // a broken custom field set must not keep the form from loading
            await Promise.resolve(customFieldsPromise).catch(e => console.error('Custom fields', e));

            if (me.isDestroyed) {
                return
            }

            if (me.entityId) {
                const entity = await me.form.load(me.entityId);

                // form.load() reported the failure (loaderror)
                if (!entity || me.isDestroyed) {
                    return
                }
            } else {
                await me.form.create(me.values)
            }

            if (!me.isDestroyed) {
                me.formReady = true;
                me.setSaveDisabled(false);
                me.onReady();
                me.fire('formReady', {currentId: me.form.currentId});
                // a push while the form was filled
                me.checkPendingExternalChange()
            }
        })();
    }

    /**
     * Form loaded or prepared. Shows the link buttons of linkable entities.
     * @protected
     */
    onReady() {
        this.updateLinkButtons()
    }

    /**
     * Title "<title>: <value of titleField>" for a saved entity, the plain title for a new one
     * or an empty value. Text, not HTML: the header renders it as text.
     * @returns {Promise<void>}
     * @protected
     */
    async updateTitle() {
        let me = this;

        if (!me.titleField) {
            return
        }

        me.plainTitle ??= me.title || '';

        const value = (await me.form.getField(me.titleField))?.value;

        if (me.isDestroyed) {
            return
        }

        // shortcut: assumes a text field, a combo's object value would need its display text
        me.title = me.form.currentId && value ? [me.plainTitle, value].filter(Boolean).join(': ') : me.plainTitle
    }

    /**
     * New entity: create links, saved one: browse its links
     * @protected
     */
    updateLinkButtons() {
        let me = this;

        if (!me.hasLinks) {
            return
        }

        const id     = me.form.currentId,
              create = me.createLinkButton,
              browse = me.getReference('browseLinksButton');

        // failed links of a saved entity stay until they are created
        create.hidden = !!id && !create.links.length;
        browse.hidden = !id;
        id && browse.setEntity(me.entityName, id);
        me.linkSlot.hidden = false
    }

    /**
     * Like GOUI's OverlayToolbarButton: the open link field takes the whole button bar
     * @param {Boolean} open
     * @protected
     */
    onCreateLinkOpen(open) {
        let me = this;

        // neo's flex layout reads `flex` once, when it adds the item
        me.linkSlot.style = {...me.linkSlot.style, flex: open ? '1 1 0%' : '0 0 auto'};
        me.linkSlot.parent.toggleCls('go-create-link-active', open)
    }

    /**
     * Creates the links collected for a new entity
     * @param {String|Number} id of the saved entity
     * @returns {Promise<Boolean>} false when a link failed (the error is shown)
     * @protected
     */
    async createPendingLinks(id) {
        let me      = this,
            targets = me.pendingLinkTargets || [];

        try {
            await me.createLinkButton?.createLinksFor(me.entityName, id);

            if (targets.length) {
                await createLinks(me.entityName, id, targets).catch(e => {
                    // keep the targets that failed for another save
                    const done = new Set((e.created || []).map(to => to.entity + ':' + to.entityId));
                    me.pendingLinkTargets = targets.filter(to => !done.has(to.entity + ':' + to.entityId));
                    throw e
                });
                me.pendingLinkTargets = []
            }

            return true
        } catch (e) {
            if (!me.isDestroyed) {
                notifyError(me, e);
                me.showError(e.message || String(e))
            }

            return false
        }
    }

    /**
     * Links still to create: kept when a link failed, created by the next save
     * @returns {Boolean}
     * @protected
     */
    hasPendingLinks() {
        return !!(this.createLinkButton?.links.length || this.pendingLinkTargets?.length)
    }

    /**
     * Waits for the fields that finish their value late: rich text editors sync their HTML
     * debounced, file fields upload (a failed upload leaves its field invalid)
     * @returns {Promise<void>}
     * @protected
     */
    async flushFields() {
        const fields = await this.form.getFields();
        await Promise.all(fields.filter(field => typeof field.flush === 'function').map(field => field.flush()))
    }

    /**
     * @summary Validates and saves the form; refused while a save runs.
     * @returns {Promise<Object|false>}
     */
    async submit() {
        let me     = this,
            button = me.getReference('saveButton');

        if (!me.formReady || button.disabled) {
            return false
        }

        me.setSaveDisabled(true);
        me.showError('');
        // ExtJS EntityPanel submit: the dialog under a "Saving..." mask
        me.isLoading = t('Saving...');

        try {
            await me.flushFields();

            me.afterSavePromise = null;

            const result = await me.form.submit();
            // links of a new entity (onFormSave())
            await me.afterSavePromise;
            return result
        } finally {
            if (!me.isDestroyed) {
                me.isLoading = false;
                me.setSaveDisabled(false);
                me.checkPendingExternalChange()
            }
        }
    }

    /**
     * @summary Saves without closing (Apply button). A second click while it saves does nothing;
     * a new entity becomes the saved one, so the next save updates it.
     * @returns {Promise<Object|false>}
     */
    async apply() {
        let me = this;

        // a call during a save would change or restore closeOnSave before that save ends
        if (me.applying || !me.formReady || me.getReference('saveButton').disabled) {
            return false
        }

        const closeOnSave = me.closeOnSave;

        me.applying    = true;
        me.closeOnSave = false;

        try {
            return await me.submit()
        } finally {
            me.applying    = false;
            me.closeOnSave = closeOnSave
        }
    }

    /**
     * @summary Disables or enables Save and Apply together.
     * @param {Boolean} disabled
     * @protected
     */
    setSaveDisabled(disabled) {
        let me = this;

        me.getReference('saveButton').disabled = disabled;

        const apply = me.getReference('applyButton');
        apply && (apply.disabled = disabled)
    }

    /**
     * @param {Object} data {data, isNew}
     * @protected
     */
    onFormSave(data) {
        // submit() waits for it: no second save while the links are created
        return this.afterSavePromise = this.afterSave(data)
    }

    /**
     * @summary Saved: creates the collected links, fires `save`, closes. A failed link keeps
     * the window open with the failed targets; the next save creates them.
     * @param {Object} data {data, isNew}
     * @returns {Promise<void>}
     * @protected
     */
    async afterSave(data) {
        let me = this,
            id = data.data?.id,
            linked = true;

        if (id && (data.isNew || me.hasPendingLinks())) {
            linked = await me.createPendingLinks(id);

            if (me.isDestroyed) {
                return
            }

            me.updateLinkButtons()
        }

        me.fire('save', data);
        data.isNew && me.redirectOnSave && id && me.redirectTo(id);
        me.closeOnSave && linked && me.close()
    }

    /**
     * @summary Routes to a created entity (redirectOnSave), only to a neo module: no switch to the classic client
     * @param {String|Number} id
     * @protected
     */
    redirectTo(id) {
        const route = resolveRoute(this.entityName, id);

        route && !route.startsWith('classic/') && Neo.Main.setRoute({value: route, windowId: this.windowId})
    }

    /**
     * @summary Push of the entity type: when the open entity changed (not by our own save, whose result the form
     * already holds) it asks whether to load it again, changed form or not (classic go.form.EntityPanel onChanges);
     * No keeps the user's values. A full form.load(): the load hooks of the dialog (decryption, alert rows, end
     * of an event) run as on opening. A change made from inside the dialog (the `origin` of an own set, a field that
     * saves at once) asks nothing: the server's values become the form's baseline, the user's edits stay.
     * @param {Object|null} [origin] the origin of the own set the stateChange came from
     * @returns {Promise<void>}
     * @protected
     */
    async onExternalChange(origin = null) {
        let me   = this,
            form = me.form,
            id   = form?.currentId,
            // an own set made from inside this dialog (a field that saves at once, as the calendar's publish switch)
            inner = !!origin?.id && (origin === me || Neo.manager.Component.hasParent(origin.id, me.id));

        if (me.isDestroyed || !id) {
            return
        }

        // one check at a time, none while the form is filled or saved: a push meanwhile checks again after it
        if (me.externalCheck || me.isLoading || !me.formReady) {
            // the later check asks nothing only when every change it covers came from inside, the running check's too
            me.externalPendingInner = (me.externalPending || me.externalCheck ? me.externalPendingInner : true) && inner;
            me.externalPending = true;
            return
        }

        me.externalCheck = true;
        // a check this one leaves pending (a save started meanwhile) covers this change only
        me.externalPendingInner = inner;

        try {
            const [entity] = await client.get(me.entityName, [String(id)], form.properties || undefined);

            // a save started meanwhile: its end checks again
            me.isLoading && (me.externalPending = true);

            if (!entity || me.isDestroyed || form.currentId !== id || me.isLoading || JSON.stringify(entity) === form.serverJson) {
                return
            }

            // no one else changed it: the server's new values are the baseline, the user's edits stay; its push asks nothing
            if (inner) {
                form.serverJson = JSON.stringify(entity);
                return
            }

            // rich text editors report typing debounced, an upload in progress ends first
            await me.flushFields();

            if (me.isDestroyed || form.currentId !== id || me.isLoading) {
                me.isLoading && (me.externalPending = true);
                return
            }

            // asked whether or not the form was changed, as classic go.form.EntityPanel onChanges
            const load = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Warning'),
                message : t('The entity has been modified by someone else. Do you want to discard your changes and load the changes in this form?')
            });

            if (me.isDestroyed || form.currentId !== id) {
                return
            }

            if (!load || me.isLoading) {
                // declined: the user's values stay and this revision asks no more (the user's save overwrites it)
                !load && (form.serverJson = JSON.stringify(entity));
                me.isLoading && (me.externalPending = true);
                return
            }

            // the fetched entity: no second request in which typing would be lost without the question
            await form.load(id, entity)
        } catch (e) {
            console.warn('loadExternalChanges', e)
        } finally {
            me.externalCheck = false;
            me.checkPendingExternalChange()
        }
    }

    /**
     * @summary Runs the check of a push that came during another check or a save
     * @protected
     */
    checkPendingExternalChange() {
        let me = this;

        if (me.externalPending && !me.isDestroyed && !me.isLoading && !me.externalCheck) {
            me.externalPending = false;
            me.onExternalChange(me.externalPendingInner ? me : null)
        }
    }

    /**
     * @summary Stops following pushes (loadExternalChanges)
     * @param {...*} args
     */
    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * @param {Object} data {error, validationErrors}
     * @protected
     */
    onSaveError({error, validationErrors}) {
        let me       = this,
            unmapped = me.form.unmappedErrors || [];

        me.showError([error.message, ...unmapped].join(' '));
        me.fire('saveerror', {error, validationErrors});
        validationErrors && me.focusFirstInvalid()
    }

    /**
     * Client-side validation refused the save: says why (go.form.Dialog's text) and reveals the field
     * @protected
     */
    onInvalid() {
        this.showError(t('You have errors in your form. The invalid fields are marked.'));
        return this.focusFirstInvalid()
    }

    /**
     * Text in the button bar, '' to clear
     * @param {String} text
     */
    showError(text) {
        const error = this.getReference('error');
        error && (error.text = text)
    }

    /**
     * Shows the card of the first invalid field and focuses it
     */
    async focusFirstInvalid() {
        let me    = this,
            field = await me.form.findFirstInvalid();

        if (!field || me.isDestroyed) {
            return
        }

        const cardContainer = me.cards.getCardContainer(),
              unfolded      = [];
        let cmp = field;

        while (cmp && cmp.parentId !== cardContainer.id) {
            cmp = Neo.getComponent(cmp.parentId);

            // a field inside a folded fieldset is hidden and cannot take focus
            if (cmp instanceof Fieldset && cmp.collapsed) {
                cmp.collapsed = false;
                unfolded.push(cmp)
            }
        }

        const index = cmp ? cardContainer.items.indexOf(cmp) : -1;

        // settings cards (My account): every card with an invalid field is marked in the list, a phone shows the page
        // of the first
        if (index > -1 && me.cards.markInvalid) {
            const fields = (await me.form.getFields()).filter(item => !item.isValid());

            if (me.isDestroyed) {
                return
            }

            me.cards.markInvalid([...new Set([index, ...fields.map(item => me.cardIndexOf(item))])].filter(i => i > -1));
            me.cards.cardShown = true
        }
        if (index > -1 && me.cards.activeIndex !== index) {
            me.cards.activeIndex = index;
            // a field in a still hidden card cannot take focus; rejects when the window closes meanwhile
            await cardContainer.promiseUpdate().catch(() => {})
        }

        // after the card switch: a removed inactive card mounts only then; rejects when the window closes
        await Promise.all(unfolded.map(set => set.promiseUpdate().catch(() => {})));

        if (me.isDestroyed) {
            return
        }

        field.focus?.(field.getInputElId?.() || field.id)
    }

    /**
     * @summary The index of the card that holds a component.
     * @param {Neo.component.Base} cmp
     * @returns {Number} -1 when it is in none
     * @protected
     */
    cardIndexOf(cmp) {
        const cardContainer = this.cards.getCardContainer();

        while (cmp && cmp.parentId !== cardContainer.id) {
            cmp = Neo.getComponent(cmp.parentId)
        }

        return cmp ? cardContainer.items.indexOf(cmp) : -1
    }

    /**
     * Unsaved changes, asked before closing. Subclasses add state that is no form value.
     * @returns {Promise<Boolean>}
     */
    async isModified() {
        return !!this.createLinkButton?.isModified || await this.form.isModified()
    }

    /**
     * Close by the user (Cancel, X, Escape): asks before discarding changes
     */
    async requestClose() {
        let me = this;

        if (me.isClosing || me.isDestroyed) {
            return
        }

        if (await me.isModified()) {
            const discard = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                message : t('Are you sure you want to close this window and discard your changes?')
            });

            if (me.isDestroyed) {
                return
            }

            if (!discard) {
                return
            }
        }

        me.close()
    }

    closeOrHideAction() {
        this.requestClose()
    }

    onKeyDownEscape() {
        this.requestClose()
    }
}

export default Neo.setupClass(Dialog);
