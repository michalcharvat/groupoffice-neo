import OrganizationChips, {findOrCreateOrganization} from '../form/OrganizationChips.mjs';
import ModuleRegistry from '../../../../../../../views/neo/src/ModuleRegistry.mjs';
import Container  from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import {fieldset} from '../../../../../../../views/neo/src/form/fieldset.mjs';
import FormFieldSet from '../../../../../../../views/neo/src/customfields/FormFieldSet.mjs';
import customFields from '../../../../../../../views/neo/src/customfields/customFields.mjs';
import {topLevelFieldSets} from '../../../../../../../views/neo/src/customfields/form.mjs';
import {t}        from '../util.mjs';
import {LEVEL_READ} from '../../../../../../../views/neo/src/Acl.mjs';
import {NAME_PARTS, addressList, dateList, fullName, nameParts, phoneList, select, text, urlList} from './fields.mjs';

/**
 * @summary "Profile" card of My account (ExtJS SettingsProfilePanel): the user's own contact,
 * User.profile, saved with the User. The server copies a changed name to the account's display name
 * and back. Index.mjs loads the custom fields before the class, so the Contact field sets are built with it.
 */
class ProfilePanel extends Container {
    static config = {
        className: 'GO.community.addressbook.view.ProfilePanel',
        baseCls  : ['go-addressbook-profile', 'neo-container'],
        // the same fields (./fields.mjs) as the contact dialog, styled by its sheet: neo loads that
        // only with ContactDialog, and My account can open without one
        cls      : ['go-addressbook-contact-dialog'],
        additionalThemeFiles: ['GO.community.addressbook.view.ContactDialog'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        style    : {overflowY: 'auto'},
        items    : [
            fieldset('', [
                text('profile.name', t('Name'), {reference: 'nameField'}),
                // NameField's menu in ExtJS: the parts give the name
                nameParts('profile.', {reference: 'nameParts'}),
                text('profile.jobTitle', t('Job title')),
                text('profile.department', t('Department')),
                select('profile.gender', t('Gender'), [[null, t('Unknown')], ['M', t('Male')], ['F', t('Female')],
                    ['N', t('Non-binary')], ['P', t("Won't say")]]),
                {
                    module          : OrganizationChips,
                    name            : 'profile.organizationIds',
                    // ExtJS OrganizationCombo newAddressBookId: a typed organization goes to the user address book
                    textInputToValue(text) {
                        return findOrCreateOrganization(text,
                            async () => (await ModuleRegistry.getSettings('core', 'core'))?.userAddressBookId ?? null, this)
                    }
                }
            ]),
            fieldset(t('Communication'), [...phoneList('profile.'), ...addressList('profile.')]),
            fieldset(t('Other'), [...dateList('profile.'), ...urlList('profile.')])
        ].map(item => ({flex: 'none', ...item}))
    }

    /**
     * @summary Adds the Contact custom field sets the user may write (ExtJS addCustomFields and getCustomFieldSets
     * of ContactDialog skip read-only sets). onLoad() applies their filters.
     * shortcut: field conditions (relatedFieldCondition) are not applied, and a read-only set nested in a writable
     * one stays; apply them when a profile needs them.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [...me.items, ...topLevelFieldSets(customFields.getFieldSets('Contact'))
            .filter(fieldSet => (fieldSet.permissionLevel || 0) > LEVEL_READ).map(fieldSet => ({
            module    : FormFieldSet,
            fieldSet,
            namePrefix: 'profile.',
            flex      : 'none'
        }))]
    }

    /**
     * @summary After every load of the account (UserSettingsDialog): the field sets follow their filter for the
     * profile contact, so a required field of a set for another address book does not block the save, and
     * read-only fields (e.g. a function field) show their value.
     * @param {Object} user
     */
    onLoad(user) {
        const profile = user?.profile || {};

        this.items.filter(item => item instanceof FormFieldSet).forEach(fieldset => {
            fieldset.applyFilter(profile);
            fieldset.showReadOnlyValues(profile.customFields)
        })
    }

    /**
     * @summary The name parts give the name, like in the contact dialog.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        NAME_PARTS.forEach(name => me.down({name: 'profile.' + name})?.on('userChange', () => {
            const full = fullName(me.getReference('nameParts'), 'profile.');
            full && (me.getReference('nameField').value = full)
        }))
    }
}

export default Neo.setupClass(ProfilePanel);
