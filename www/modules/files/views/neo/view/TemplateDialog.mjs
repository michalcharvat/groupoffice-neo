import TextField    from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Button       from '../../../../../views/neo/src/button/Button.mjs';
import UploadButton from '../../../../../views/neo/src/component/UploadButton.mjs';
import TabbedFormDialog from '../../../../../views/neo/src/dialog/TabbedFormDialog.mjs';
import {download}   from '../../../../../views/neo/src/download.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import SharePanel   from '../../../../../views/neo/src/permissions/SharePanel.mjs';
import {loadAcl, saveAcl} from '../../../../../views/neo/src/permissions/legacyAcl.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary One file template (ExtJS TemplatesWindow's template dialog, files/template/load|submit): name, the file
 * (multipart `attachments[]`, required for a new template), "Download template", and the read permissions of a saved
 * template on their own tab.
 *
 *     TemplateDialog.open({appName, windowId, templateId}) // → the dialog, after loading; templateId 0 = new
 *
 * @class GO.legacy.files.view.TemplateDialog
 * @extends GO.dialog.TabbedFormDialog
 */
class TemplateDialog extends TabbedFormDialog {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.TemplateDialog'
         * @protected
         */
        className    : 'GO.legacy.files.view.TemplateDialog',
        cls          : ['go-files-template-dialog'],
        title        : t('Template'),
        wrapperStyle : {height: 'min(560px, 90vh)', width: 'min(600px, 100vw)'},
        generalHeader: {text: t('Properties')},
        /**
         * files/template/load data: id, name, extension, acl_id; {} for a new template
         * @member {Object} template={}
         */
        template: {}
    }

    /**
     * {groupId: level} of the ACL as loaded
     * @member {Object|null} aclValue=null
     */
    aclValue = null
    /**
     * Whether the user manages the ACL
     * @member {Boolean} aclManage=false
     */
    aclManage = false
    /**
     * The file chosen to upload
     * @member {File|null} file=null
     */
    file = null

    /**
     * @summary Loads the template and its ACL, then creates the dialog.
     * @param {Object} config appName, windowId, templateId (0 or none: a new template)
     * @returns {Promise<TemplateDialog>}
     */
    static async open({templateId, ...config}) {
        let template = {}, acl = null;

        if (templateId) {
            template = (await client.legacy('files/template/load', {id: templateId})).data || {};
            acl      = template.acl_id ? await loadAcl(template.acl_id) : null
        }

        return Neo.create(TemplateDialog, {...config, template, acl, values: {name: decodeEntities(template.name || '')}})
    }

    /**
     * @summary Takes the loaded ACL out of the config.
     * @param {Object} config
     */
    construct(config) {
        const {acl} = config;
        delete config.acl;
        super.construct(config);
        this.aclValue  = acl?.value || null;
        this.aclManage = !!acl?.manage
    }

    /**
     * @summary Name, file chooser with the chosen file's name, "Download template" of a saved template.
     * @returns {Object[]}
     */
    createFormItems() {
        let me = this;

        return [{
            module       : TextField,
            name         : 'name',
            flex         : 'none',
            labelText    : t('Name'),
            labelPosition: 'inline',
            required     : true
        }, {
            ntype : 'container',
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center'},
            items : [{
                module    : UploadButton,
                multiple  : false,
                buttonText: t('Upload'),
                icon      : 'upload_file',
                listeners : {files: ({files}) => me.setFile(files[0] || null)}
            }, {
                ntype    : 'component',
                reference: 'fileName',
                cls      : ['go-files-template-file'],
                flex     : 1,
                html     : ''
            }, {
                module  : Button,
                text    : t('Download template'),
                icon    : 'download',
                hidden  : !me.template.id,
                handler : () => download(me.windowId, client.legacyUrl('files/template/download', {id: me.template.id})).catch(e => me.showError(e.message))
            }]
        }]
    }

    /**
     * @summary Remembers the file to upload and shows its name.
     * @param {File|null} file
     */
    setFile(file) {
        this.file = file;
        this.getReference('fileName').html = file ? escapeHtml(file.name) : ''
    }

    /**
     * @summary Adds the Permissions tab of a saved template.
     * @returns {*}
     */
    onConstructed() {
        const result = super.onConstructed();
        this.addPermissionsCard();
        return result
    }

    /**
     * @summary "Permissions" tab (ExtJS PermissionsPanel on the template's acl_id); a new template has no ACL yet.
     */
    addPermissionsCard() {
        let me = this;

        if (!me.template.acl_id) {
            return
        }

        me.addCard({
            header: {text: t('Permissions')},
            items : [{module: SharePanel, reference: 'sharePanel', flex: 1, name: 'aclLevels', readOnly: !me.aclManage}]
        });

        me.on('formReady', async () => {
            const panel = me.getReference('sharePanel');

            if (panel) {
                await panel.setAclId(me.template.acl_id, me.aclValue).catch(e => console.error('SharePanel', e));
                me.isDestroyed || me.form.setOriginalValue('aclLevels', panel.getSubmitValue())
            }
        })
    }

    /**
     * @summary Posts name and file as multipart to files/template/submit, then the ACL changes.
     * @param {Object} modified changed values
     * @param {Object} values all values
     * @returns {Promise<Object>} {id}
     */
    async save(modified, values) {
        let me       = this,
            template = me.template;

        if (!template.id && !me.file) {
            throw new Error(t('Choose a file to upload'))
        }

        if ('name' in modified || me.file || !template.id) {
            const form = new FormData();

            form.append('id', template.id || 0);
            form.append('name', values.name);
            me.file && form.append('attachments[]', me.file, me.file.name);

            const result = await client.legacy('files/template/submit', form);

            template.id ||= result.id
        }

        if (modified.aclLevels && template.acl_id) {
            await saveAcl(template.acl_id, me.aclValue || {}, values.aclLevels || {})
        }

        return {id: template.id}
    }
}

export default Neo.setupClass(TemplateDialog);
