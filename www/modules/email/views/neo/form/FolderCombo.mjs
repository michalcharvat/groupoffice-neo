import LocalCombo from '../../../../../views/neo/src/form/LocalCombo.mjs';
import {t}        from '../util.mjs';

/**
 * @summary Pick a folder (mailbox) of an e-mail account by name, the value is the name (ExtJS: a combo in
 * FilterDialog and the sieve ActionCreatorDialog over GO.email.subscribedFoldersStore, in MoveOldMailDialog over
 * email/folder/store).
 * The caller loads the names once (`accountApi.folderNames()`) and passes them in `folders`; `current`, the saved
 * folder, stays selectable when it is gone or not subscribed.
 *
 *     {module: FolderCombo, name: 'folder', folders, current: values.folder, required: true}
 *
 * @class GO.email.form.FolderCombo
 * @extends GO.form.LocalCombo
 */
class FolderCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.email.form.FolderCombo'
         * @protected
         */
        className    : 'GO.email.form.FolderCombo',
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
     * @param {Object} config
     * @param {String[]} [config.folders] the folder names to offer
     * @param {String|null} [config.current] the saved folder, offered also when it is not in `folders`
     */
    construct({folders = [], current = null, ...config}) {
        const names = [...folders];

        current && !names.includes(current) && names.push(current);

        super.construct({store: {keyProperty: 'id', data: names.map(name => ({id: name, name}))}, ...config})
    }
}

export default Neo.setupClass(FolderCombo);
