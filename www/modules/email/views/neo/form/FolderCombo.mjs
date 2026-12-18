import LocalCombo from '../../../../../views/neo/src/form/LocalCombo.mjs';
import {t}        from '../util.mjs';

/**
 * @summary Pick a folder (mailbox) of an e-mail account by name, the value is the name (ExtJS: a combo in
 * FilterDialog and the sieve ActionCreatorDialog over GO.email.subscribedFoldersStore, in MoveOldMailDialog over
 * email/folder/store).
 * The caller loads the names once (`accountApi.folderNames()`) and passes them in `folders`; `current`, the saved
 * folder, stays selectable when it is gone or not subscribed. setFolders() replaces them, e.g. after an account change.
 *
 *     {module: FolderCombo, name: 'folder', folders, current: values.folder, required: true}
 *
 * @class GO.legacy.email.form.FolderCombo
 * @extends GO.form.LocalCombo
 */
class FolderCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.legacy.email.form.FolderCombo'
         * @protected
         */
        className    : 'GO.legacy.email.form.FolderCombo',
        name         : 'folder',
        labelText    : t('Folder'),
        labelPosition: 'inline',
        flex         : 'none',
        width        : null,
        displayField : 'name',
        valueField   : 'id',
        editable     : false
    }

    /**
     * @summary The folder names as the store's records.
     * @param {Object} config
     * @param {String[]} [config.folders] the folder names to offer
     * @param {String|null} [config.current] the saved folder, offered also when it is not in `folders`
     */
    construct({folders = [], current = null, ...config}) {
        super.construct({store: {keyProperty: 'id', data: folderRecords(folders, current)}, ...config})
    }

    /**
     * @summary Offers other folders, e.g. those of another account (ExtJS: the folder store reloaded with another
     * account_id); `current` stays selectable as at construction. A picked folder the new list lacks is cleared.
     * @param {String[]} folders
     * @param {String|null} [current=null]
     */
    setFolders(folders, current = null) {
        let me      = this,
            records = folderRecords(folders, current);

        // a folder typed over is held in valueBeforeInput: a blur would restore it
        const picked = me.value || me.valueBeforeInput;

        me.store.data = records;
        picked && !records.some(r => r.id === picked.id) && me.clear()
    }
}

/**
 * @summary The store records of folder names, `current` appended when the names lack it.
 * @param {String[]} folders
 * @param {String|null} current
 * @returns {Object[]} [{id, name}]
 */
function folderRecords(folders, current) {
    const names = [...folders];

    current && !names.includes(current) && names.push(current);
    return names.map(name => ({id: name, name}))
}

export default Neo.setupClass(FolderCombo);
