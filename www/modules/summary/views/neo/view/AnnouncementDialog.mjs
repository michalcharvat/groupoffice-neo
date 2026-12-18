import TextField        from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import {userDateToYmd, parseYmd} from '../../../../../views/neo/src/DateUtil.mjs';
import TabbedFormDialog from '../../../../../views/neo/src/dialog/TabbedFormDialog.mjs';
import DateField        from '../../../../../views/neo/src/form/DateField.mjs';
import HtmlEditor       from '../../../../../views/neo/src/form/HtmlEditor.mjs';
import {formatDate, userFormat} from '../../../../../views/neo/src/Format.mjs';
import {t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'summary');

/**
 * @summary One announcement (GO.legacy.summary.AnnouncementDialog, summary/announcement/load|submit): "Show until",
 * title and content, and a Permissions tab with who may read it (the announcement's ACL, once saved).
 *
 *     AnnouncementDialog.open({appName, windowId, remoteModelId: 5}) // → the dialog, after loading
 *
 * Fires `save` after a save.
 */
class AnnouncementDialog extends TabbedFormDialog {
    static config = {
        className        : 'GO.legacy.summary.AnnouncementDialog',
        formControllerUrl: 'summary/announcement',
        title            : t('Announcement'),
        generalHeader    : {text: t('Announcement')},
        wrapperStyle     : {height: 'min(600px, 90vh)', width: 'min(700px, 100vw)'}
    }

    /**
     * The legacy controller sends and takes dates in the user's date format
     * @param {Object} data
     * @returns {Object}
     */
    static loadValues(data) {
        return {
            title   : data.title || '',
            content : data.content || '',
            due_time: userDateToYmd(data.due_time, userFormat.dateFormat) || null
        }
    }

    addCustomFields() {
        // legacy announcements have no custom fields
    }

    createFormItems() {
        return [{
            module       : DateField,
            name         : 'due_time',
            labelText    : t('Show until'),
            labelPosition: 'inline',
            flex         : 'none'
        }, {
            module       : TextField,
            name         : 'title',
            labelText    : t('Title'),
            labelPosition: 'inline',
            required     : true,
            flex         : 'none'
        }, {
            module   : HtmlEditor,
            name     : 'content',
            labelText: coreT('Content'),
            flex     : 1
        }]
    }

    onConstructed() {
        const result = super.onConstructed();
        this.addPermissionsPanel();
        return result
    }

    async save(modified, values) {
        const userDate = o => {
            if (!('due_time' in o)) {
                return o
            }

            const due = o.due_time ? parseYmd(o.due_time) : null;
            return {...o, due_time: due ? formatDate(due, userFormat.dateFormat) : ''}
        };

        return super.save(userDate(modified), userDate(values))
    }
}

export default Neo.setupClass(AnnouncementDialog);
