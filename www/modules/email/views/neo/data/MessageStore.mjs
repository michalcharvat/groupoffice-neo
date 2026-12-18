import Model from '../../../../../views/neo/node_modules/neo.mjs/src/data/Model.mjs';
import JsonStore from '../../../../../views/neo/src/data/JsonStore.mjs';
import {EMAIL} from '../../../../../views/neo/src/form/RecipientCombo.mjs';
import {unescapeHtml} from '../util.mjs';

/**
 * A message row of email/message/store, see MessageStore.toRecord()
 */
class Message extends Model {
    static config = {
        className  : 'GO.legacy.email.data.Message',
        keyProperty: 'id',
        fields     : [
            {name: 'id',              type: 'String'},
            {name: 'uid',             type: 'Int'},
            {name: 'account_id',      type: 'Int'},
            {name: 'mailbox',         type: 'String'},
            {name: 'mailboxname',     type: 'String'},
            {name: 'subject',         type: 'String'},
            {name: 'from',            type: 'String'},
            {name: 'to',              type: 'String'},
            {name: 'sender',          type: 'String'},
            {name: 'size',            type: 'Int'},
            {name: 'udate',           type: 'Int'},
            {name: 'internal_udate',  type: 'Int'},
            {name: 'x_priority',      type: 'Int'},
            {name: 'seen',            type: 'Boolean'},
            {name: 'flagged',         type: 'Boolean'},
            {name: 'answered',        type: 'Boolean'},
            {name: 'forwarded',       type: 'Boolean'},
            {name: 'deleted',         type: 'Boolean'},
            {name: 'has_attachments', type: 'Boolean'},
            // the shown name is another e-mail address than the real sender
            {name: 'spoofed',         type: 'Boolean'},
            // [{name, color, flag}]
            {name: 'labels'}
        ]
    }
}

Neo.setupClass(Message);

/**
 * @summary Store of one mailbox, loaded from the legacy email/message/store (ExtJS EmailClient
 * messagesStore) as a GO.data.JsonStore: load() fetches the first page, loadMore() appends the
 * next one (the grid calls it when scrolled to the end).
 *
 * Record ids: the uid, or "<n>_<uid>" when a search over several folders returns messages
 * of more mailboxes (uids are unique per mailbox only).
 *
 * `baseParams`: account_id, mailbox, query, unread, flagged, searchIn. After every load `meta`
 * holds the last answer without its results (permission_level, sent, drafts, trash,
 * deleteConfirm, unseen, allUids, …); the `meta` event passes it.
 */
class MessageStore extends JsonStore {
    static config = {
        className  : 'GO.legacy.email.data.MessageStore',
        model      : Message,
        url        : 'email/message/store',
        defaultSort: {property: 'internal_udate', direction: 'DESC'},
        sortMap    : {internal_udate: 'arrival', udate: 'date', from: 'from', subject: 'subject', size: 'size'}
    }

    /**
     * Mailbox name → number, for record ids of searches over more folders
     * @member {Map<String, Number>} mailboxIndex
     */
    mailboxIndex = new Map()

    /**
     * @summary Whether an account and mailbox are set
     * @returns {Boolean}
     */
    canLoad() {
        return !!this.baseParams.account_id && typeof this.baseParams.mailbox === 'string'
    }

    /**
     * @summary The messages of an answer; a first page numbers the mailboxes of a search again.
     * @param {Object} response
     * @param {Boolean} first
     * @returns {Object[]}
     */
    readRecords(response, first) {
        // only for an accepted answer: after a failed reload the loaded rows keep their numbers
        first && this.mailboxIndex.clear();
        return super.readRecords(response, first)
    }

    /**
     * @summary A message row with its numbers and flags typed and its text decoded.
     * @param {Object} row a result of email/message/store
     * @param {Object} response
     * @returns {Object}
     */
    toRecord(row, response) {
        let me       = this,
            multiple = !!response.multipleFolders,
            mailbox  = row.mailbox ?? me.baseParams.mailbox,
            uid      = Number(row.uid),
            from     = unescapeHtml(row.from),
            sender   = row.sender || '';

        if (multiple && !me.mailboxIndex.has(mailbox)) {
            me.mailboxIndex.set(mailbox, me.mailboxIndex.size)
        }

        return {
            id             : multiple ? `${me.mailboxIndex.get(mailbox)}_${uid}` : String(uid),
            uid,
            account_id     : Number(row.account_id ?? me.baseParams.account_id),
            mailbox,
            mailboxname    : row.mailboxname || mailbox,
            subject        : unescapeHtml(row.subject),
            from,
            to             : unescapeHtml(row.to),
            sender,
            size           : Number(row.size) || 0,
            udate          : Number(row.udate) || 0,
            internal_udate : Number(row.internal_udate) || 0,
            x_priority     : Number(row.x_priority) || 3,
            seen           : !!Number(row.seen ?? 0) || row.seen === true,
            flagged        : !!Number(row.flagged || 0),
            answered       : !!Number(row.answered || 0),
            forwarded      : !!Number(row.forwarded || 0),
            deleted        : !!Number(row.deleted || 0),
            has_attachments: !!Number(row.has_attachments || 0),
            labels         : Array.isArray(row.labels) ? row.labels : [],
            // ExtJS MessagesGrid.isSpoofed(): Sent and Drafts list the recipients, not the sender
            spoofed        : !response.sent && !response.drafts && EMAIL.test(from) && from.toLowerCase() !== sender.toLowerCase()
        }
    }
}

export default Neo.setupClass(MessageStore);
