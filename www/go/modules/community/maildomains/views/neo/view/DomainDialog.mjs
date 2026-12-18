import NumberField    from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Number.mjs';
import TextField      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox   from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import PrincipalCombo from '../../../../../../../views/neo/src/PrincipalCombo.mjs';
import {fieldset}     from '../../../../../../../views/neo/src/form/fieldset.mjs';
import Dialog     from '../../../../../../../views/neo/src/form/Dialog.mjs';
import AutoExpungeField from '../form/AutoExpungeField.mjs';
import {MB, t} from './util.mjs';

/** quotas: bytes on the server, MB in the form */
const QUOTA_FIELDS = ['defaultQuota', 'totalQuota'];

/**
 * @summary Create or edit a mail domain (GOUI DomainDialog): owner, domain, limits, quotas,
 * and who it is shared with (acl) on a second tab.
 */
class DomainDialog extends Dialog {
    static config = {
        className : 'GO.community.maildomains.view.DomainDialog',
        cls       : ['go-md-domain-dialog'],
        entityName: 'MailDomain',
        properties: ['id', 'userId', 'domain', 'description', 'transport', 'maxAliases', 'maxMailboxes',
                     'defaultQuota', 'totalQuota', 'active', 'backupMx', 'defaultFts', 'defaultAutoExpunge', 'acl'],
        title     : t('Domain'),
        wrapperStyle: {height: '80vh', width: '500px'}
    }

    onConstructed() {
        // the cards exist from here on; 'formReady' fires later, after the load
        const result = super.onConstructed();

        this.form.on({
            beforeload: ({data}) => this.toForm(data),
            beforesave: ({data}) => this.toEntity(data)
        });

        this.addSharePanel();
        return result
    }

    /**
     * @summary Entity → form values: quotas in MB.
     * @param {Object} data
     */
    toForm(data) {
        QUOTA_FIELDS.forEach(name => {
            name in data && (data[name] = Math.round((data[name] || 0) / MB))
        })
    }

    /**
     * @summary Form values → entity: quotas in bytes (create: all values, update: the modified ones).
     * @param {Object} data
     */
    toEntity(data) {
        QUOTA_FIELDS.forEach(name => {
            name in data && (data[name] = (Number(data[name]) || 0) * MB)
        })
    }

    /**
     * @summary GOUI: an existing domain's name is read only.
     */
    onReady() {
        super.onReady();
        // GOUI: the domain name can't be changed (mailbox and alias addresses contain it)
        this.form.currentId && (this.getReference('domain').disabled = true)
    }

    /**
     * @summary Owner, domain, limits, quotas and the mailbox defaults.
     * @returns {Object[]}
     */
    createFormItems() {
        const field = config => ({labelPosition: 'inline', flex: 'none', ...config}),
              // neo's NumberField defaults to maxValue 100 (null would clamp to 0)
              number = config => field({module: NumberField, minValue: 0, maxValue: Number.MAX_SAFE_INTEGER, stepSize: 1, ...config});

        return [{
            ntype : 'container',
            cls   : ['go-md-form-scroll'],
            // its content height: the card scrolls (a flexed vbox child would be cut off)
            flex  : 'none',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [
                field({module: PrincipalCombo, principalEntity: 'User', name: 'userId', labelText: t('User'), required: true}),
                field({module: TextField, name: 'domain', reference: 'domain', labelText: t('Domain'), required: true}),
                field({module: TextField, name: 'description', labelText: t('Description')}),
                number({name: 'maxAliases', labelText: t('Max aliases')}),
                number({name: 'maxMailboxes', labelText: t('Max mailboxes')}),
                number({name: 'totalQuota', labelText: t('Max quota (MB)')}),
                {module: BoolCheckBox, name: 'active', valueLabel: t('Active')},
                {module: BoolCheckBox, name: 'backupMx', valueLabel: t('Backup MX')},
                // GOUI DomainDialog: what new mailboxes get
                fieldset(t('Mailbox defaults'), [
                    number({name: 'defaultQuota', labelText: t('Default quota (MB)')}),
                    {module: BoolCheckBox, name: 'defaultFts', valueLabel: t('Enable Full Text Search')},
                    {module: AutoExpungeField, name: 'defaultAutoExpunge'}
                ])
            ]
        }]
    }
}

export default Neo.setupClass(DomainDialog);
