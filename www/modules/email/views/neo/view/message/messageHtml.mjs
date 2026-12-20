import client from '../../../../../../views/neo/src/jmap/Client.mjs';
import {avatarHtml, blobUrl, escapeHtml, formatUserDateTime, sanitizeHtml} from '../../../../../../views/neo/src/Format.mjs';
import {linkType, resolveRoute} from '../../../../../../views/neo/src/links/linkTypes.mjs';
import {fmt, t as coreT} from '../../../../../../views/neo/src/Translate.mjs';
import {unescapeHtml, t} from '../../util.mjs';

/**
 * HTML of the message view (ExtJS MessagePanel.js template). Everything from the message is
 * escaped; the body goes through Format.sanitizeHtml() on top of the server's sanitizeHtml()
 * and XSS check. Clickable parts carry classes and data-* attributes, MessagePanel handles
 * the clicks (neo sends the DOM path with classes and data, not hrefs):
 * - .go-email-address[data-address]  an address (index in the `addresses` list)
 * - .go-email-attachment[data-attachment], .go-email-attachment-more, .go-email-attachments-more
 * - .go-email-unblock, .go-email-filterxss, .go-email-fullbody, .go-email-spam, .go-email-notspam
 * - .go-email-contact (avatar of a known contact), .go-email-msglink[data-link]
 * - .go-email-addressitem[data-item] a plugin's checkbox after an address (index in `options.items`)
 */

/**
 * Header, warnings, attachments and links above the body
 * @param {Object} data email/message/view (or messageAttachment) response
 * @param {Object[]} addresses filled with {email, name} of the shown addresses
 * @param {Object} [options]
 * @param {Boolean} [options.actions=true] spam bar (not for an attached message)
 * @param {String} [options.prefix] DOM id prefix: menus align to `<prefix>-address-<n>`,
 *                 `<prefix>-attachment-<n>`, `<prefix>-more-<n>` and `<prefix>-allmore`
 * @param {Object[]} [options.items] plugins' address items {email (lower case), checked, text}:
 *                 a checkbox after each matching From / To / CC / BCC address
 * @param {Number} [options.render] render number on the checkboxes, so a re-render always replaces them
 * @returns {String}
 */
export function headerHtml(data, addresses, {actions=true, prefix='go-email', items=[], render=0}={}) {
    items = items.map(item => ({...item, render}));


    const subject = unescapeHtml(data.subject) || t('No subject'),
          date    = data.udate ? data.udate * 1000 : null;

    // classic layout: caption/value rows, the avatar top right, attachments inside the header
    return `<div class="go-email-message-header">
        <table class="go-email-message-header-table">
            ${row(t('From'), address({email: data.sender, personal: data.from}, addresses, prefix, items) + priority(data.priority))}
            ${row(t('Subject'), escapeHtml(subject))}
            ${date ? row(coreT('Date'), escapeHtml(formatUserDateTime(date))) : ''}
            ${recipients(t('To'), data.to, addresses, prefix, items)}
            ${recipients(t('CC'), data.cc, addresses, prefix, items)}
            ${recipients(t('BCC'), data.bcc, addresses, prefix, items)}
        </table>
        ${avatar(data, addresses, prefix)}
        ${attachmentsHtml(data.attachments, prefix)}
        ${labels(data.labels)}
        ${links(data.links)}
    </div>
    ${warnings(data, actions)}`
}

/**
 * A caption/value row of the header table
 * @param {String} label
 * @param {String} html the value, escaped
 * @returns {String}
 */
function row(label, html) {
    return `<tr><th>${escapeHtml(label)}</th><td>: ${html}</td></tr>`
}

/**
 * The message body
 * @param {Object} data
 * @param {String} [prefix] DOM id prefix of the mailto: links (`<prefix>-mailto-<n>`)
 * @returns {String}
 */
export function bodyHtml(data, prefix='go-email') {
    let mailto = 0,
        inline = 0;

    let body = data.htmlbody !== undefined && data.htmlbody !== null
        ? sanitizeHtml(data.htmlbody)
        : `<div class="go-email-plain">${escapeHtml(data.plainbody || '')}</div>`;

    // sanitizeHtml() writes links as <a href="…" target="_blank" rel="noopener noreferrer">: a
    // mailto: link opens the address menu instead of the desktop mail program (ExtJS)
    body = body.replace(/<a href="mailto:([^"]*)" target="_blank" rel="noopener noreferrer">/g,
        (match, href) => `<a class="go-email-mailto" id="${prefix}-mailto-${mailto++}" data-mailto="${href}" tabindex="0">`)
        // inline images (cid:) point to "index.php?r=email/message/attachment…", relative to the
        // web root; the neo page's base is views/neo/apps/go/. Their token names the inline
        // attachment for its menu (ExtJS MessagePanel onImageContextMenu)
        .replace(/<img src="index\.php\?([^"]*)"/g, (match, query) => {
            const token = query.match(/(?:^|[?&;])token=([0-9a-f]+)/)?.[1];

            return `<img${token ? ` class="go-email-inline-image" id="${prefix}-inline-${inline++}" data-token="${token}"` : ''} src="${client.baseUrl}index.php?${query}"`
        });

    return `<div class="go-email-message-content go-html-formatted go-image-zoom">${body}</div>
        ${data.body_truncated ? `<p class="go-email-message-truncated"><a class="go-email-fullbody" tabindex="0">${escapeHtml(t('The actual message is larger than can be shown here. Click here to see the entire message.'))}</a></p>` : ''}`
}

/**
 * Name and address of an `email/message/view` recipient: `Name <address>`, the address opens
 * the address menu (ExtJS)
 * @param {Object} recipient {email, personal}
 * @param {Object[]} addresses
 * @param {String} prefix
 * @param {Object[]} items plugins' address items
 * @returns {String}
 */
function address({email, personal}, addresses, prefix, items) {
    const name = unescapeHtml(personal || ''),
          mail = String(email || '');

    if (!mail) {
        return name ? `<span class="go-email-noaddress">${escapeHtml(name)}</span>` : ''
    }

    const index = addresses.push({email: mail, name}) - 1;

    return (name ? escapeHtml(name) + ' ' : '')
        + `&lt;<a class="go-email-address" id="${prefix}-address-${index}" data-address="${index}" tabindex="0">${escapeHtml(mail)}</a>&gt;`
        + addressItems(mail, items)
}

/**
 * Checkboxes of the plugins' items for an address. The class is on the input only: a click on
 * the label text reaches the input as one more click, so only that one is handled
 * @param {String} mail
 * @param {Object[]} items {email (lower case), checked, text}
 * @returns {String}
 */
function addressItems(mail, items) {
    mail = mail.toLowerCase();

    return items.map((item, index) => item.email !== mail ? '' :
        ` <label class="go-email-addressitem-label"><input type="checkbox" class="go-check go-email-addressitem" data-item="${index}" data-render="${item.render}"${item.checked ? ' checked' : ''}>${escapeHtml(item.text || '')}</label>`).join('')
}

/**
 * A header row with the recipients, each followed by `;` (ExtJS)
 * @param {String} label
 * @param {Object[]} list
 * @param {Object[]} addresses
 * @param {String} prefix
 * @param {Object[]} items
 * @returns {String}
 */
function recipients(label, list, addresses, prefix, items) {
    if (!Array.isArray(list) || !list.length) {
        return ''
    }

    const html = list.map(r => address(r, addresses, prefix, items)).filter(Boolean);

    return html.length ? row(label, html.map(item => item + ';').join(' ')) : ''
}

/**
 * Photo of the matched contact (a link to it), else the default avatar (the sender's address menu)
 * @param {Object} data
 * @param {Object[]} addresses
 * @param {String} prefix
 * @returns {String}
 */
function avatar(data, addresses, prefix) {
    const contact = data.contact,
          name    = unescapeHtml(data.from || data.sender || '');

    if (contact?.id) {
        const inner = contact.photoBlobId
            ? `<img src="${escapeHtml(blobUrl(contact.photoBlobId))}" alt="">`
            : contact.isOrganization ? '<i class="go-icon">business</i>' : avatarHtml(contact.name || name);

        return `<a class="go-email-avatar go-email-contact" tabindex="0" title="${escapeHtml(contact.name || name)}">${inner}</a>`
    }

    if (!data.sender) {
        return ''
    }

    const index = addresses.push({email: String(data.sender), name}) - 1;

    // an unknown sender gets the classic default avatar
    return `<a class="go-email-avatar go-email-address" id="${prefix}-address-${index}" data-address="${index}" tabindex="0" title="${escapeHtml(name || data.sender)}"><span class="go-avatar go-email-avatar-unknown"></span></a>`
}

/**
 * X-Priority: 1-2 high, 4-5 low (3 / 0 normal)
 * @param {Number} value
 * @returns {String}
 */
function priority(value) {
    value = Number(value) || 3;

    if (value < 3) {
        return `<i class="go-icon go-email-priority-high" title="${escapeHtml(t('Priority') + ': ' + t('High'))}">priority_high</i>`
    }

    return value > 3 ? `<i class="go-icon go-email-priority-low" title="${escapeHtml(t('Priority') + ': ' + t('Low'))}">low_priority</i>` : ''
}

/**
 * @param {Object[]} list [{name, color}]
 * @returns {String}
 */
function labels(list) {
    if (!Array.isArray(list) || !list.length) {
        return ''
    }

    // without the label colour, like the message grid: no inline styles
    return `<div class="go-email-message-labels">${list.map(label =>
        `<span class="go-email-label"><i class="go-icon">label</i>${escapeHtml(unescapeHtml(label.name))}</span>`).join('')}</div>`
}

/**
 * Items the message is linked to (savemailas `links`)
 * @param {Object[]} list
 * @returns {String}
 */
function links(list) {
    if (!Array.isArray(list) || !list.length) {
        return ''
    }

    return `<div class="go-email-message-links">${list.map((link, index) => {
        const type  = linkType(link.entity, link.filter),
              route = resolveRoute(link.entity, link.entityId ?? link.model_id),
              // a link of a draft is made when the message is sent (ExtJS MessagePanel getLabel)
              label = link.pending ? t('Linked when the message is sent') : unescapeHtml(link.description || '');

        return `<a class="go-email-msglink${route ? '' : ' go-email-msglink-static'}${link.pending ? ' go-email-msglink-pending' : ''}" data-link="${index}" tabindex="0" title="${escapeHtml(type.title)}">`
            + `<i class="go-icon">${escapeHtml(type.icon)}</i>${escapeHtml(unescapeHtml(link.name || ''))}`
            + (label ? `<span class="go-email-msglink-label">${escapeHtml(label)}</span>` : '') + '</a>'
    }).join('')}</div>`
}

/**
 * Blocked images, XSS, spam
 * @param {Object} data
 * @param {Boolean} actions
 * @returns {String}
 */
function warnings(data, actions) {
    let html = '';

    if (data.blocked_images > 0) {
        html += `<div class="go-email-warning go-email-blocked"><i class="go-icon">image_not_supported</i><span>`
            + escapeHtml(fmt(t('{blocked_images} external images were blocked for your security.'), {blocked_images: data.blocked_images}))
            + ` <a class="go-email-unblock" tabindex="0">${escapeHtml(t('Click here to unblock them'))}</a></span></div>`
    }

    if (data.xssDetected) {
        html += `<div class="go-email-warning go-email-xss"><i class="go-icon">gpp_maybe</i><span>`
            + `<a class="go-email-filterxss" tabindex="0">${escapeHtml(t('This message may contain malicious content. Click here to view the filtered message anyway.'))}</a></span></div>`
    }

    // classic grey line under the header: "Click here if you think this message is (NOT) spam."
    if (actions && data.account_id && data.mailbox) {
        html += data.isInSpamFolder
            ? `<div class="go-email-spambar">${escapeHtml(t('This message has been identified as spam. Click'))} <a class="go-email-notspam" tabindex="0">${escapeHtml(t('here'))}</a> ${escapeHtml(t('if you think this message is NOT spam.'))}</div>`
            : `<div class="go-email-spambar">${escapeHtml(t('Click'))} <a class="go-email-spam" tabindex="0">${escapeHtml(t('here'))}</a> ${escapeHtml(t('if you think this message is spam.'))}</div>`
    }

    return html
}

/**
 * Attachments with their icon and size; "more" opens the attachment menu
 * @param {Object[]} list
 * @param {String} [prefix] DOM id prefix
 * @returns {String}
 */
export function attachmentsHtml(list, prefix='go-email') {
    if (!Array.isArray(list) || !list.length) {
        return ''
    }

    return `<div class="go-email-attachments">
        <div class="go-email-attachments-header">
            <h3>${escapeHtml(t('Attachments'))}</h3>
            <a class="go-icon go-email-attachments-more" id="${prefix}-allmore" tabindex="0" title="${escapeHtml(coreT('More options'))}">more_horiz</a>
        </div>
        <div class="go-email-attachment-list">${list.map((a, index) => `
            <div class="go-email-attachment" id="${prefix}-attachment-${index}" data-attachment="${index}" tabindex="0" title="${escapeHtml(a.name)}">
                <span class="go-filetype go-filetype-${String(a.extension || '').toLowerCase().replace(/[^a-z0-9]/g, '')}"></span>
                <span class="go-email-attachment-name">${escapeHtml(a.name)}${a.human_size ? ` (${escapeHtml(a.human_size)})` : ''}</span>
                <a class="go-icon go-email-attachment-more" id="${prefix}-more-${index}" tabindex="0" title="${escapeHtml(coreT('More options'))}">more_vert</a>
            </div>`).join('')}
        </div>
    </div>`
}
