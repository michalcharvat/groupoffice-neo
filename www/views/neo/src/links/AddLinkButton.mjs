import {LEVEL_WRITE} from '../Acl.mjs';
import Button from '../button/Button.mjs';
import client from '../jmap/Client.mjs';
import {escapeHtml} from '../Format.mjs';
import {showComposer} from '../Mail.mjs';
import MenuList from '../menu/List.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {notifyError} from '../Notify.mjs';
import {t} from '../Translate.mjs';
import {createLinks} from './links.mjs';
import SelectSearchDialog from './CreateLinkWindow.mjs';

/**
 * Detail toolbar button "Add link" (GOUI links/AddButton, ExtJS detail/AddButton): links
 * existing items, picked in a SelectSearchDialog, to the entity set with setEntity().
 *
 * With new item types the button opens a menu: "Existing item", then a new item linked
 * to the entity (ExtJS detail/AddButton with the modules' `linkWindow`s):
 * - "E-mail", with the e-mail composer and the savemailas module (its LinkedEmail entity
 *   stores the link of a sent e-mail, ExtJS SaveEmailAs.js linkWindow). A contact's
 *   e-mail goes to its first address.
 * - "E-mail files", after "E-mail" when the record has a files folder property and the files
 *   module offers its picker (ExtJS GO.email.openFolderTree): files below the entity's folder
 *   are attached to a new e-mail linked to the entity.
 * - the `linkWindows` modules register in ModuleRegistry (note, task, contact, event…):
 *   their open() shows the module's dialog and links the new item on save.
 *
 * Fires `linked` {count} after the links were created.
 */
class AddLinkButton extends Button {
    static config = {
        className: 'GO.links.AddLinkButton',
        icon     : 'add_link',
        tooltip  : t('Add link'),
        disabled : true,
        /**
         * Extra menu items below the new item types ({text, icon, handler}), asked for on each click;
         * GO.detail.Panel passes the `addMenuItems` of its cards (GO.detail.Panel#getAddMenuItems())
         * @member {Function|null} getMenuItems=null
         */
        getMenuItems: null
    }

    /**
     * @member {Object|null} target=null {entity, entityId, record}
     */
    target = null

    construct(config) {
        super.construct(config);
        this.handler = () => this.onClick()
    }

    /**
     * @param {String|null} entity
     * @param {String|Number|null} entityId
     * @param {Object|null} [record] the entity's data (a contact's e-mail addresses); its permissionLevel below write
     *     disables the button (ExtJS detail/AddButton on detail load); without a level the button stays enabled
     */
    setEntity(entity, entityId, record=null) {
        let me    = this,
            // as ExtJS Ext.isDefined(): a null level disables
            level = record?.permissionLevel !== undefined ? record.permissionLevel : record?.permission_level;

        me.target   = entity && entityId ? {entity, entityId, record} : null;
        me.disabled = !me.target || level < LEVEL_WRITE
    }

    /**
     * @returns {Boolean} a sent e-mail can be linked to the entity
     */
    static mayEmail() {
        return ModuleRegistry.getConfigs('showComposer').length > 0 && client.hasCapability('go:legacy:savemailas')
    }

    /**
     * @param {Object|null} record the entity's data
     * @returns {Boolean} the record has a files folder (or may get one), the composer and the files picker are
     *     there; no savemailas needed: the composer links the sent message through its autolink tags
     */
    static mayEmailFiles(record) {
        return ModuleRegistry.getConfigs('showComposer').length > 0 && !!record && ('filesFolderId' in record || 'files_folder_id' in record)
            && ModuleRegistry.getConfigs('selectFiles').length > 0
    }

    /**
     * New item types of the modules the user has access to (ModuleRegistry `linkWindows`)
     * @returns {Object[]} {title, icon, open}, sorted by title
     */
    static getLinkWindows() {
        return ModuleRegistry.getConfigs('linkWindows').flat()
            .filter(l => typeof l.open === 'function')
            .sort((a, b) => String(a.title).localeCompare(String(b.title)))
    }

    /**
     * @summary Opens the menu of "Existing item" and the new items, or the search dialog when there are none.
     */
    onClick(data) {
        let me = this;

        // a double click opens one dialog or menu
        if (!me.target || me.isRepeatClick(data)) {
            return
        }

        const items = [
            ...AddLinkButton.mayEmail() ? [{text: t('E-mail'), icon: 'email', handler: () => me.composeEmail()}] : [],
            ...AddLinkButton.mayEmailFiles(me.target.record) ? [{text: t('E-mail files'), icon: 'attach_email', handler: () => me.emailFiles()}] : [],
            ...AddLinkButton.getLinkWindows().map(l => ({text: l.title, icon: l.icon || 'add', handler: () => me.openLinkWindow(l)})),
            ...me.getMenuItems?.() || []
        ];

        if (!items.length) {
            me.openDialog();
            return
        }

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.id,
            items   : [
                {text: t('Existing item'), icon: 'search', handler: () => me.openDialog()},
                {separator: true},
                ...items
            ]
        })
    }

    /**
     * A new item of a module, linked to the entity once it is saved
     * @param {Object} linkWindow ModuleRegistry `linkWindows` entry
     */
    async openLinkWindow(linkWindow) {
        let me     = this,
            target = me.target;

        if (!target) {
            return
        }

        try {
            // the item's data: its name becomes the title, a contact's address book is used…
            const record = target.record || (await client.get(target.entity, [target.entityId]).catch(() => []))[0] || null;

            await linkWindow.open({
                appName : me.appName,
                windowId: me.windowId,
                entity  : target.entity,
                entityId: String(target.entityId),
                record
            })
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * A new e-mail linked to the entity (ExtJS savemailas linkWindow with the detail's
     * getEmailComposerConfig())
     */
    composeEmail() {
        let me     = this,
            target = me.target,
            first  = target?.record?.emailAddresses?.[0]?.email;

        target && showComposer({
            appName : me.appName,
            windowId: me.windowId,
            ...first ? {to: first, name: target.record.name || ''} : {},
            ...AddLinkButton.composerLinks(target)
        })
    }

    /**
     * @param {Object} target {entity, entityId}
     * @returns {Object} compose() config: the entity as link; a contact fills the template's contact tags
     */
    static composerLinks(target) {
        return {
            links: [{entity: target.entity, entityId: target.entityId}],
            ...target.entity === 'Contact' ? {entity: 'Contact', entityId: target.entityId} : {}
        }
    }

    /**
     * Picks files below the entity's folder and opens the composer with them attached and the
     * entity linked (ExtJS GO.email.openFolderTree(), files Main.emailFiles()). A missing folder
     * is created first by files/folder/checkModelFolder, as GO.detail.FilesPanel#openFolder() does.
     * @returns {Promise<void>}
     */
    async emailFiles() {
        let me     = this,
            target = me.target,
            owner  = {appName: me.appName, windowId: me.windowId},
            open   = ModuleRegistry.getConfigs('showComposer')[0],
            pick   = ModuleRegistry.getConfigs('selectFiles')[0];

        if (!target || !open || !pick) {
            return
        }

        try {
            let folderId = target.record?.filesFolderId || target.record?.files_folder_id;

            if (!folderId) {
                ({files_folder_id: folderId} = await client.legacy('files/folder/checkModelFolder', {
                    mustExist: 1,
                    model    : target.entity,
                    id       : target.entityId
                }));
                target.record && (target.record.filesFolderId = folderId)
            }

            // the detail may have closed while the folder was looked up
            if (me.isDestroyed) {
                return
            }

            const files = await pick({...owner, folderId}),
                  first = target.record?.emailAddresses?.[0]?.email;

            if (!files?.length || me.isDestroyed) {
                return
            }

            // the composer itself, not showComposer(): the desktop mail program gets no attachments
            await open({
                ...owner,
                ...first ? {values: {to: [{name: target.record.name || '', email: first}], subject: '', body: ''}} : {},
                ...AddLinkButton.composerLinks(target),
                afterLoad: composer => {
                    const field = composer.getReference('attachmentsField');

                    // raw tree paths: email/message/send decodes tmp_file (html_entity_decode)
                    field.value = [...field.value || [], ...files.map(f => ({
                        name             : f.name,
                        tmp_file         : escapeHtml(f.path),
                        size             : f.size,
                        from_file_storage: true,
                        attachment       : true
                    }))]
                }
            })
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Opens GO.links.CreateLinkWindow with a description field and links the picked items.
     */
    openDialog() {
        let me     = this,
            target = me.target;

        if (!target) {
            return
        }

        const dialog = Neo.create(SelectSearchDialog, {
            appName : me.appName,
            exclude : {entity: target.entity, entityId: target.entityId},
            windowId: me.windowId,
            showDescription: true
        });

        dialog.on('select', async ({records, description}) => {
            try {
                await createLinks(target.entity, target.entityId, records, description);
                me.isDestroyed || me.fire('linked', {count: records.length})
            } catch (e) {
                notifyError(me, e)
            }
        })
    }
}

export default Neo.setupClass(AddLinkButton);
