import ModuleRegistry from '../../../../views/neo/src/ModuleRegistry.mjs';
import {translator}  from '../../../../views/neo/src/Translate.mjs';
import client        from '../../../../views/neo/src/jmap/Client.mjs';

const t = translator('legacy', 'files');

/**
 * @summary The files right "Access main" (ExtJS userRights.mayAccessMainPanel), which the portlets need.
 * @returns {Boolean}
 */
const mayAccessMainPanel = () => ModuleRegistry.isAvailable('legacy', 'files', 'mayAccessMainPanel');

ModuleRegistry.register({
    package   : 'legacy',
    name      : 'files',
    title     : t('Files'),
    iconCls   : 'fa fa-folder',
    capability: 'go:legacy:files',
    // Material icon in the header's main menu
    icon      : 'folder',
    // header "+" menu: the main view's onQuickAdd() asks for a new folder
    quickAdd  : {text: t('Folder'), icon: 'create_new_folder'},
    // header search results ("#files/file/5", "#files/folder/3")
    routes    : {File: id => 'file/' + id, Folder: id => 'folder/' + id},
    // the fields of the file and folder detail (GO.detail.Panel field card, layout v2)
    detailFields: {File: () => import('./view/fileFields.mjs'), Folder: () => import('./view/fileFields.mjs')},
    // ExtJS FileBrowser.js GO.checker.registerRequest(): mails the folder change notifications of the user
    // (the NotifyFolderChanges cron is not scheduled on install)
    poll      : () => client.legacy('files/notification/unsent'),
    mainView  : () => import('./view/Main.mjs'),
    // start page portlets, ids as in ExtJS GO.summary.portlets; like ExtJS only with "Access main"
    portlets  : [{
        id       : 'portlet-files',
        title    : t('Files modified in the past 7 days'),
        icon     : 'folder',
        available: mayAccessMainPanel,
        view     : () => import('./view/RecentFilesPortlet.mjs')
    }, {
        id       : 'portlet-expired-files',
        title    : t('Expired files'),
        icon     : 'event_busy',
        available: mayAccessMainPanel,
        multiple : true,
        view     : () => import('./view/ExpiredFilesPortlet.mjs')
    }, {
        id           : 'portlet-folder-browser',
        title        : t('Show folder'),
        icon         : 'folder_open',
        available    : mayAccessMainPanel,
        multiple     : true,
        settings     : {folderId: 0, folderPath: ''},
        instanceTitle: settings => settings.folderPath ? t('Folder') + ': ' + settings.folderPath : t('Show folder'),
        // the gear: pick the folder (ExtJS SelectFolderDialog)
        editSettings : async ({appName, windowId}) => {
            const folder = await (await import('./view/SelectFolderDialog.mjs')).default.ask({appName, windowId});
            return folder && {folderId: folder.id, folderPath: folder.path}
        },
        view         : () => import('./view/FolderBrowserPortlet.mjs')
    }],
    // files in detail panels (GO.detail.FilesPanel) open with the user's file handler
    openFile  : (file, component) => import('./fileHandlers.mjs').then(m => m.openFile(file, component)),
    /**
     * File browser window rooted at an entity's folder (ExtJS GO.files.openFolder()) for GO.detail.FilesPanel and site:
     * ModuleRegistry.getConfigs('openFolder')[0]({appName, windowId, rootId, folderId?})
     */
    openFolder: config => import('./view/FileBrowserWindow.mjs').then(m => m.default.open(config)),
    // Properties of a file or folder for GO.detail.FilesPanel's file menu: resolves to the dialog (it fires `save`)
    openFileProperties: ({id, folder}, component) => import(folder ? './view/FolderPropertiesDialog.mjs' : './view/FilePropertiesDialog.mjs')
        .then(m => m.default.open({appName: component.appName, windowId: component.windowId, [folder ? 'folderId' : 'fileId']: id})),
    // "Open with" for other modules (ExtJS GO.files.openEmailAttachment(…, true)): all handlers of {id, name} at target
    openFileWith: (file, component, target) => import('./fileHandlers.mjs').then(m => m.openWith(file, component, target)),
    /**
     * Folder picker for other modules (ExtJS GO.files.SelectFolderDialog / SaveAsDialog):
     * ModuleRegistry.getConfigs('selectFolder')[0]({appName, windowId, title?, fileName?})
     * resolves to {id, path, fileName?} or null when cancelled
     */
    selectFolder: config => import('./view/SelectFolderDialog.mjs').then(m => m.default.ask(config)),
    /**
     * File picker for other modules (ExtJS GO.files.createSelectFileBrowser(), GO.files.SelectFile):
     * ModuleRegistry.getConfigs('selectFile')[0]({appName, windowId, folderId?, title?})
     * resolves to {id, name, path, size, extension} or null when cancelled
     */
    /**
     * Several files: ModuleRegistry.getConfigs('selectFiles')[0]({appName, windowId, folderId?, title?})
     * resolves to [{id, name, path, size, extension}] or null when cancelled (e-mail "Add from personal folder")
     */
    selectFiles: config => import('./view/SelectFilesDialog.mjs').then(m => m.default.ask(config)),
    selectFile: config => import('./view/SelectFilesDialog.mjs')
        .then(m => m.default.ask({title: t('Select file'), ...config, single: true}))
        .then(files => files?.[0] ?? null)
});
