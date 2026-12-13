import Container from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar   from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import EmptyState from '../../../../../../../views/neo/src/component/EmptyState.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button      from '../../../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml, formatDate, textToHtml, userFormat} from '../../../../../../../views/neo/src/Format.mjs';
import {parseYmd}  from '../../../../../../../views/neo/src/DateUtil.mjs';
import CommentsPanel from '../../../../../../../views/neo/src/detail/CommentsPanel.mjs';
import FilesPanel    from '../../../../../../../views/neo/src/detail/FilesPanel.mjs';
import ReadMore      from '../../../../../../../views/neo/src/detail/ReadMore.mjs';
import ModuleCards   from '../../../../../../../views/neo/src/detail/ModuleCards.mjs';
import DetailPanel   from '../../../../../../../views/neo/src/detail/Panel.mjs';
import DateField     from '../../../../../../../views/neo/src/form/DateField.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import AddLinkButton    from '../../../../../../../views/neo/src/links/AddLinkButton.mjs';
import LinkBrowseButton from '../../../../../../../views/neo/src/links/LinkBrowserButton.mjs';
import LinkCards        from '../../../../../../../views/neo/src/links/LinkCards.mjs';
import DetailFieldsets  from '../../../../../../../views/neo/src/customfields/DetailFieldsets.mjs';
import {showComposer} from '../../../../../../../views/neo/src/Mail.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {print} from '../../../../../../../views/neo/src/print.mjs';
import {phoneClick} from '../../../../../../../views/neo/src/phoneMenu.mjs';
import {streetAddress} from '../../../../../../../views/neo/src/util.mjs';
import {contactAvatarHtml, downloadUrl, t, transformUrl, typeName} from '../util.mjs';

const GENDERS = {M: 'Male', F: 'Female', N: 'Non-binary', P: "Won't say"};

/**
 * @param {String|null} ymd
 * @returns {String} the date in the user's format
 */
const formatYmd = ymd => {
    const date = parseYmd(ymd);
    return date ? formatDate(date, userFormat.dateFormat) : ''
};

/**
 * Right pane: the selected contact (ExtJS ContactDetail): name with avatar, e-mail
 * addresses, phone numbers, addresses, dates, address book, company details, notes,
 * then the action date, custom fields, comments, files, links and history.
 *
 * Events: edit {contact}, more {contact, target} (the more button), star {contact}
 */
class ContactDetail extends Container {
    static config = {
        className: 'GO.addressbook.view.ContactDetail',
        baseCls  : ['go-addressbook-detail', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : [{
            module   : Toolbar,
            cls      : ['go-border-bottom'],
            flex     : 'none',
            reference: 'toolbar',
            items    : ['->', {
                module   : Button,
                icon     : 'star_border',
                reference: 'starButton',
                tooltip  : t('Star'),
                disabled : true,
                handler  : 'up.onStar'
            }, {
                module   : Button,
                icon     : 'edit',
                reference: 'editButton',
                tooltip  : t('Edit'),
                disabled : true,
                handler  : 'up.onEdit'
            }, {
                module   : AddLinkButton,
                reference: 'addLinkButton'
            }, {
                module   : LinkBrowseButton,
                reference: 'linkBrowseButton'
            }, {
                module   : Button,
                icon     : 'more_vert',
                reference: 'moreButton',
                tooltip  : t('More'),
                disabled : true,
                handler  : 'up.onMore'
            }]
        }, {
            module    : EmptyState,
            cls       : ['go-selection-empty'],
            flex      : 1,
            moduleName: 'addressbook'
        }, {
            ntype    : 'container',
            cls      : ['go-detail-scroller'],
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            reference: 'scroller',
            items    : [{
                ntype    : 'component',
                reference: 'body',
                flex     : 'none',
                html     : ''
            }, {
                // ExtJS Notes panel: links clickable, long text cut off with "More"
                ntype    : 'container',
                reference: 'notesCard',
                cls      : ['go-card', 'go-pad', 'go-addressbook-notes'],
                flex     : 'none',
                hidden   : true,
                layout   : null,
                items    : [{ntype: 'component', tag: 'h3', text: t('Notes')}, {module: ReadMore, reference: 'notes'}]
            }, {
                // ExtJS addActionDate(): saved right away
                ntype    : 'container',
                reference: 'actionDateCard',
                // an input, left out of print
                cls      : ['go-card', 'go-pad', 'go-addressbook-action-date', 'go-print-hide'],
                flex     : 'none',
                hidden   : true,
                layout   : {ntype: 'vbox', align: 'stretch'},
                items    : [{
                    ntype: 'component',
                    tag  : 'h3',
                    text : t('Action date')
                }, {
                    module       : DateField,
                    reference    : 'actionDate',
                    labelText    : t('Action date'),
                    labelPosition: 'inline',
                    hideLabel    : true,
                    width        : 200
                }]
            }, {
                module   : DetailFieldsets,
                reference: 'customFields',
                flex     : 'none'
            }, {
                // other modules' cards (ModuleRegistry `detailCards`, e.g. sf/ares)
                module    : ModuleCards,
                entityName: 'Contact',
                reference : 'moduleCards',
                flex      : 'none'
            }, {
                module   : CommentsPanel,
                reference: 'comments',
                flex     : 'none',
                hidden   : true
            }, {
                module   : FilesPanel,
                reference: 'files',
                flex     : 'none',
                hidden   : true
            }, {
                module   : LinkCards,
                reference: 'links',
                flex     : 'none'
            }, {
                // history, or created / modified without the history module (ExtJS addHistory());
                // read on import, which happens after login
                module   : DetailPanel.prototype.getCard('history').module,
                reference: 'history',
                flex     : 'none',
                hidden   : true
            }]
        }]
    }

    /**
     * @member {Object|null} contact=null
     */
    contact = null

    /**
     * Address book names by id (the detail shows the contact's address book)
     * @member {Map} addressBookNames
     */
    addressBookNames = new Map()

    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('actionDate').on('change', ({value}) => me.onActionDateChange(value));
        me.getReference('body').addDomListeners({click: me.onBodyClick, keydown: me.onBodyKeyDown, scope: me})
    }

    /**
     * @summary Enter and Space on a link of the body work like a click.
     * @param {Object} data
     */
    onBodyKeyDown(data) {
        // the address links are role=button: Enter and Space activate them
        (data.key === 'Enter' || data.key === ' ') && this.onBodyClick(data)
    }

    /**
     * @summary An e-mail address opens the composer (ExtJS ContactDetail: go.showComposer), which
     * falls back to mailto: without the e-mail module; a phone number calls it or shows the phone menu (src/phoneMenu.mjs), an address shows a map.
     * @param {Object} data
     */
    onBodyClick(data) {
        let me      = this,
            contact = me.contact,
            path    = data.path || [],
            phone   = path.find(n => n.cls?.includes('go-addressbook-phone')),
            street  = path.find(n => n.cls?.includes('go-addressbook-address')),
            node    = path.find(n => n.cls?.includes('go-addressbook-email')),
            address = node && contact?.emailAddresses?.[Number(node.data?.email)];

        if (phone) {
            const number = contact?.phoneNumbers?.[Number(phone.data?.phone)]?.number;
            number && phoneClick(me, {target: phone.id, entity: 'Contact', id: contact.id, number, name: contact.name});
            return
        }

        if (street) {
            const adr = contact?.addresses?.[Number(street.data?.address)];
            adr && streetAddress(me, adr);
            return
        }

        address?.email && showComposer({
            appName : me.appName,
            windowId: me.windowId,
            to      : address.email,
            name    : contact.name,
            // the composer fills the template's contact tags
            entity  : 'Contact',
            entityId: contact.id
        })
    }

    /**
     * @summary Shows the contact, or empties the detail; points the toolbar and the cards to it.
     * @param {Object|null} contact
     */
    async setContact(contact) {
        let me    = this,
            level = contact?.permissionLevel || 0,
            id    = contact?.id || null;

        me.contact = contact;
        me.toggleCls('go-has-selection', !!contact);

        me.getReference('editButton').disabled = !contact || level < LEVEL_WRITE;
        me.getReference('moreButton').disabled = !contact;
        me.getReference('starButton').disabled = !contact;
        me.showStarred(!!contact?.starred);

        me.getReference('addLinkButton').setEntity(contact ? 'Contact' : null, id, contact);

        if (me.getReference('linkBrowseButton').target?.entityId !== id) {
            me.getReference('linkBrowseButton').setEntity(contact ? 'Contact' : null, id)
        }

        if (me.getReference('links').current?.entityId !== id) {
            me.getReference('links').setEntity(contact ? 'Contact' : null, id, contact)
        }

        me.getReference('customFields').editable = level >= LEVEL_WRITE;
        me.getReference('customFields').setEntity(contact ? 'Contact' : null, id);
        me.getReference('moduleCards').setEntity(contact ? 'Contact' : null, id, contact);

        ['comments', 'files', 'history'].forEach(ref => {
            const card = me.getReference(ref);

            card.hidden = !contact;

            if (card.current?.entityId !== id) {
                card.setEntity(contact ? 'Contact' : null, id, contact)
            } else if (contact) {
                card.current.record = contact
            }
        });

        const actionCard = me.getReference('actionDateCard');
        actionCard.hidden = !contact;

        if (contact) {
            // no change event: setting the loaded value is not an edit
            me.settingActionDate = true;
            me.getReference('actionDate').set({value: contact.actionAt || null, readOnly: level < LEVEL_WRITE});
            me.settingActionDate = false
        }

        // a later setContact() wins over this one's address book lookup
        const generation = me.renderGeneration = (me.renderGeneration || 0) + 1;

        me.getReference('notesCard').hidden = !contact?.notes;
        me.getReference('notes').setHtml(textToHtml(contact?.notes));

        if (!contact) {
            me.getReference('body').html = '';
            return
        }

        const addressBookName = await me.getAddressBookName(contact.addressBookId);

        if (!me.isDestroyed && generation === me.renderGeneration) {
            me.getReference('body').html = me.renderContact(contact, addressBookName)
        }
    }

    async getAddressBookName(id) {
        let me = this;

        if (!id) {
            return ''
        }

        if (!me.addressBookNames.has(String(id))) {
            try {
                const [ab] = await client.get('AddressBook', [id], ['id', 'name']);
                me.addressBookNames.set(String(id), ab?.name || '')
            } catch (e) {
                return ''
            }
        }

        return me.addressBookNames.get(String(id))
    }

    /**
     * @summary The contact's body: header, e-mail, phones, addresses, dates and the other values.
     * @param {Object} c contact
     * @param {String} addressBookName
     * @returns {String} HTML, user data escaped
     */
    renderContact(c, addressBookName) {
        const e     = escapeHtml,
              color = c.color ? ` style="color:#${e(String(c.color).replace(/[^0-9a-f]/gi, ''))}"` : '',
              list  = (icon, rows) => rows.length ? `<div class="go-addressbook-icons">${rows.map((row, i) => `
                    <div class="go-addressbook-icon-row">
                        <i class="go-icon">${i === 0 ? icon : ''}</i>
                        <div>${row}</div>
                    </div>`).join('')}</div>` : '',
              item  = (html, label) => `<span class="go-addressbook-value">${html}</span><label>${e(label)}</label>`;

        const avatar = contactAvatarHtml(c, ['go-addressbook-avatar']),
              title  = [c.prefixes, c.name, c.suffixes].filter(Boolean).join(' '),
              sub    = [c.jobTitle, c.department].filter(Boolean).join(' - '),
              urls   = (c.urls || []).map(u => `<a class="go-addressbook-url" href="${e(transformUrl(u.url, u.type))}" target="_blank" rel="noopener" title="${e(typeName('urlTypes', u.type))}: ${e(u.url)}"><i class="go-icon">${u.type === 'homepage' ? 'home' : 'link'}</i></a>`).join('');

        // no href: a mailto: link would leave the composer out (onBodyClick())
        const emails = (c.emailAddresses || []).map((m, i) => item(`<a class="go-addressbook-email" data-email="${i}" role="button" tabindex="0">${e(m.email)}</a>`, typeName('emailTypes', m.type))),
              // no href either: phoneClick() / streetAddress() open them in a new window target (onBodyClick())
              phones = (c.phoneNumbers || []).map((p, i) => item(`<a id="${this.id}__phone-${i}" class="go-addressbook-phone" data-phone="${i}" role="button" tabindex="0">${e(p.number)}</a>`, typeName('phoneTypes', p.type))),
              addresses = (c.addresses || []).map((a, i) => {
                  const text = a.formatted || [a.address, [a.zipCode, a.city].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join('\n');
                  return item(`<a class="go-addressbook-address" data-address="${i}" role="button" tabindex="0">${e(text)}</a>`, typeName('addressTypes', a.type))
              }),
              dates  = (c.dates || []).map(d => item(e(formatYmd(d.date)), typeName('dateTypes', d.type))),
              other  = [];

        addressBookName && other.push(item(e(addressBookName), t('Address book')));
        GENDERS[c.gender] && !c.isOrganization && other.push(item(e(t(GENDERS[c.gender])), t('Gender')));

        const company = [
            c.IBAN && ['IBAN', c.IBAN],
            c.BIC && ['BIC', c.BIC],
            c.vatNo && [t('VAT number'), c.vatNo],
            (c.IBAN || c.vatNo || c.registrationNumber || c.debtorNumber || c.buyerReference || c.vatReverseCharge) && [t('Reverse charge VAT'), c.vatReverseCharge ? t('Yes') : t('No')],
            c.registrationNumber && [t('Registration number'), c.registrationNumber],
            c.debtorNumber && [t('Customer number'), c.debtorNumber],
            c.buyerReference && [t('Buyer reference'), c.buyerReference]
        ].filter(Boolean);

        return `
            <div class="go-card go-pad go-addressbook-contact">
                <div class="go-addressbook-name-panel">
                    ${c.photoBlobId ? `<a href="${e(downloadUrl(c.photoBlobId, true))}" target="_blank" rel="noopener">${avatar}</a>` : avatar}
                    <div class="go-addressbook-name">
                        <h3${color}>${e(title)}</h3>
                        ${sub ? `<h4>${e(sub)}</h4>` : ''}
                    </div>
                    ${urls ? `<div class="go-addressbook-urls">${urls}</div>` : ''}
                </div>
                ${list('email', emails)}
                ${list('phone', phones)}
                ${list('location_on', addresses)}
                ${list('cake', dates)}
                ${list('import_contacts', other)}
            </div>
            ${company.length ? `
            <div class="go-card go-pad go-addressbook-company">
                <h3>${e(t('Company'))}</h3>
                <dl class="go-dl">${company.map(([term, value]) => `<dt>${e(term)}</dt><dd>${e(value)}</dd>`).join('')}</dl>
            </div>` : ''}`
    }

    async onActionDateChange(value) {
        let me      = this,
            contact = me.contact;

        if (me.settingActionDate || !contact || (contact.actionAt || null) === (value || null)) {
            return
        }

        try {
            await client.set('Contact', {update: {[contact.id]: {actionAt: value || null}}});
            notify(me, t('Saved successfully'), {title: t('Success')})
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @param {Boolean} starred
     */
    showStarred(starred) {
        const button = this.getReference('starButton');

        button.set({
            icon   : starred ? 'star' : 'star_border',
            tooltip: starred ? t('Unstar') : t('Star')
        });
        // Material Symbols draw "star" outlined too: go-starred fills it
        starred ? button.addCls('go-starred') : button.removeCls('go-starred')
    }

    onEdit() {
        this.contact && this.fire('edit', {contact: this.contact})
    }

    onStar() {
        // the record's starred lags behind until the push reload: the button knows
        this.contact && this.fire('star', {contact: this.contact, starred: this.getReference('starButton').icon !== 'star'})
    }

    /**
     * @summary Asks the host for the contact's "more" menu at the button.
     */
    onMore() {
        this.contact && this.fire('more', {contact: this.contact, target: this.getReference('moreButton').id})
    }

    /**
     * Ctrl/Cmd + P prints it (MainView.printActiveModule())
     * @member {Boolean} isDetailPanel=true
     */
    isDetailPanel = true

    /**
     * @summary Prints the shown item (Ctrl/Cmd + P).
     * @returns {Boolean} false when nothing is shown
     */
    printDetail() {
        return !!this.contact && (this.print(), true)
    }

    /**
     * Prints the shown contact with its cards (ExtJS ContactContextMenu "Print")
     */
    print() {
        this.contact && print(this.getReference('scroller'), {title: this.contact.name})
    }
}

export default Neo.setupClass(ContactDetail);
