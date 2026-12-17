// Run from www/views/neo: ../../node_modules/.bin/mocha tests/moduleLoadMasks.test.mjs
// Load masks of the core-repo modules as in the classic client (docs/neo-load-masks-inventory.md "Module follow-ups"):
// every operation masks with its classic text while the request runs and takes the mask away on success and on error.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const M = '../../../modules/',
      C = '../../../go/modules/community/';

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: ConfirmDialog}  = await import('../src/view/ConfirmDialog.mjs'),
      {default: FilesPanel}     = await import('../src/detail/FilesPanel.mjs'),
      {withMask}                = await import('../src/util/withMask.mjs'),
      {default: BookmarkDialog} = await import(C + 'bookmarks/views/neo/view/BookmarkDialog.mjs'),
      {default: DavAccountDialog} = await import(C + 'davclient/views/neo/view/AccountDialog.mjs'),
      {default: DnsSettingsPanel} = await import(C + 'maildomains/views/neo/view/DnsSettingsPanel.mjs'),
      {default: LoginWindow}    = await import(C + 'marketplace/views/neo/view/LoginWindow.mjs'),
      {default: RegisterWindow} = await import(C + 'marketplace/views/neo/view/RegisterWindow.mjs'),
      {default: RepositoryDialog} = await import(C + 'marketplace/views/neo/view/RepositoryDialog.mjs'),
      {default: EditorWindow}   = await import(C + 'syncfusion/views/neo/view/EditorWindow.mjs'),
      {default: AddressbookMain} = await import(C + 'addressbook/views/neo/view/Main.mjs'),
      {default: LabelsDialog}   = await import(C + 'addressbook/views/neo/view/LabelsDialog.mjs'),
      {default: TaskGrid}       = await import(C + 'tasks/views/neo/view/TaskGrid.mjs'),
      {default: TasksMain}      = await import(C + 'tasks/views/neo/view/Main.mjs'),
      {default: TaskDetail}     = await import(C + 'tasks/views/neo/view/TaskDetail.mjs'),
      {default: InstancesMain}  = await import(C + 'multi_instance/views/neo/view/Main.mjs'),
      otp                       = await import(C + 'otp/views/neo/otp.mjs'),
      {default: LegacyFormWindow} = await import(M + 'email/views/neo/view/account/LegacyFormWindow.mjs'),
      {default: EmailMain}      = await import(M + 'email/views/neo/view/Main.mjs'),
      {default: PromptDialog}   = await import(M + 'email/views/neo/view/PromptDialog.mjs'),
      {default: FoldersDialog}  = await import(M + 'email/views/neo/view/account/FoldersDialog.mjs'),
      {default: FolderPickerDialog} = await import(M + 'email/views/neo/view/FolderPickerDialog.mjs'),
      accountActions            = await import(M + 'email/views/neo/view/account/accountActions.mjs'),
      attachments               = await import(M + 'email/views/neo/view/message/attachments.mjs'),
      {default: PortletFoldersDialog} = await import(M + 'email/views/neo/view/portlet/PortletFoldersDialog.mjs'),
      {default: RecordsPanel}   = await import(M + 'email/views/neo/view/account/RecordsPanel.mjs'),
      {default: ImapAclDialog}  = await import(M + 'email/views/neo/view/account/ImapAclDialog.mjs'),
      {default: AccountsDialog} = await import(M + 'email/views/neo/view/account/AccountsDialog.mjs'),
      {default: TemplateGroupsDialog} = await import(M + 'email/views/neo/view/template/TemplateGroupsDialog.mjs'),
      {default: FilesMain}      = await import(M + 'files/views/neo/view/Main.mjs'),
      {default: FilesTree}      = await import(M + 'files/views/neo/view/TreePanel.mjs'),
      fileHandlers              = await import(M + 'files/views/neo/fileHandlers.mjs'),
      {default: SieveRulesPanel} = await import(M + 'sieve/views/neo/view/SieveRulesPanel.mjs'),
      {default: SiteContentPanel} = await import(M + 'site/views/neo/view/ContentPanel.mjs'),
      {default: SiteTree}       = await import(M + 'site/views/neo/view/SiteTree.mjs'),
      {default: PublicCertsDialog} = await import(M + 'smime/views/neo/view/PublicCertsDialog.mjs'),
      {default: smimePlugin}    = await import(M + 'smime/views/neo/view/messagePlugin.mjs'),
      {default: AnnouncementsDialog} = await import(M + 'summary/views/neo/view/AnnouncementsDialog.mjs'),
      {default: FeedsDialog}    = await import(M + 'summary/views/neo/view/FeedsDialog.mjs'),
      {default: RssFeedGrid}    = await import(M + 'summary/views/neo/view/RssFeedGrid.mjs'),
      {default: DeviceDetail}   = await import(M + 'zpushadmin/views/neo/view/DeviceDetail.mjs');

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * A stand-in component: every isLoading it gets is recorded in `masks`, `mask` is the current one. Its references are
 * stand-ins as well (trees, tables and grids get masked too).
 */
function owner(props = {}) {
    const refs = {},
          obj  = {
              appName     : 'test',
              windowId    : 1,
              masks       : [],
              mask        : false,
              isDestroyed : false,
              records     : [],
              nodes       : new Map(),
              store       : {load: async () => {}, data: null, items: [], meta: {}},
              view        : {selectionModel: {clear() {}}},
              getReference: name => refs[name] ??= owner(),
              getSelectedRecords: () => [],
              getFolderNodes: () => [],
              validate    : async () => true,
              getSubmitValues: async () => ({}),
              setValues   : async () => {},
              expand      : async () => {},
              reload      : async () => {},
              reset       : () => {},
              showError   : () => {},
              fire        : () => {},
              on          : () => {},
              close       : () => {},
              refs,
              ...props
          };

    Object.defineProperty(obj, 'isLoading', {
        get: () => obj.mask,
        set: value => {obj.mask = value; obj.masks.push(value)}
    });

    return obj
}

const STUBBED = ['call', 'set', 'get', 'legacy', 'legacyText', 'queryGet', 'upload'];

/**
 * Runs `fn` while every client request answers with `answer(method, args)` (a function: may throw) and records in
 * `seen` what `target()` showed as its mask when the first request came; no toasts or console errors
 */
async function withClient(answer, target, fn) {
    const saved = Object.fromEntries(STUBBED.map(name => [name, client[name]])),
          toast = Neo.toast, error = console.error, warn = console.warn,
          seen  = {mask: undefined};

    STUBBED.forEach(name => client[name] = async (...args) => {
        seen.mask === undefined && (seen.mask = target().isLoading);
        await tick(1);
        return answer(...args)
    });
    Neo.toast     = () => {};
    console.error = () => {};
    console.warn  = () => {};

    try {
        await fn();
        return seen
    } finally {
        Object.assign(client, saved);
        Neo.toast     = toast;
        console.error = error;
        console.warn  = warn
    }
}

/** replaces a static or instance method for the duration of the tests of a describe() */
function stub(obj, name, fn) {
    let saved;
    before(() => {saved = obj[name]; obj[name] = fn});
    after(() => obj[name] = saved);
}

const fail = () => {throw new Error('down')};

/**
 * One operation, on success and on error: `text` while its request runs, no mask afterwards
 * @param {String} title
 * @param {Object} opts
 * @param {String} opts.text the classic text
 * @param {Function} opts.make () => {target, run}: target is the masked stand-in, run() starts the operation
 * @param {Function} [opts.answer] success answer of the requests
 */
function operation(title, {text, make, answer = () => ({})}) {
    for (const [outcome, reply] of [['success', answer], ['error', fail]]) {
        it(`${title}: "${text}" while it runs, removed on ${outcome}`, async () => {
            const {target, run} = make(),
                  seen = await withClient(reply, () => target, () => run().catch(() => {}));

            assert.equal(seen.mask, text, 'the mask while the request runs');
            assert.equal(target.isLoading, false, 'no mask afterwards');
            assert.equal(target.masks[0], text)
        });
    }
}

describe('withMask() (classic text mask around a request)', () => {
    it('masks while the request runs and removes it on success and on error', async () => {
        const cmp = owner();
        let during;

        assert.equal(await withMask(cmp, 'Saving...', async () => {during = cmp.isLoading; return 5}), 5);
        await assert.rejects(withMask(cmp, 'Saving...', async () => {throw new Error('x')}));
        assert.equal(during, 'Saving...');
        assert.deepEqual(cmp.masks, ['Saving...', false, 'Saving...', false]);
    });

    it('keeps the mask until the last of overlapping calls ends, in any order', async () => {
        const cmp = owner();
        let first, second;

        const a = withMask(cmp, 'Loading...', () => new Promise(r => first = r)),
              b = withMask(cmp, 'Saving...', () => new Promise(r => second = r));

        second();
        await b;
        assert.equal(cmp.isLoading, 'Saving...', 'one call still runs');
        first();
        await a;
        assert.equal(cmp.isLoading, false);
    });

    it('leaves a mask another code path put up meanwhile', async () => {
        const cmp = owner();

        await withMask(cmp, 'Saving...', async () => {cmp.isLoading = 'Loading...'});
        assert.equal(cmp.isLoading, 'Loading...');
    });

    it('does not touch a destroyed component', async () => {
        const cmp = owner();

        await withMask(cmp, 'Saving...', async () => {cmp.isDestroyed = true});
        assert.equal(cmp.isLoading, 'Saving...');
    });
});

describe('Module load masks with the classic text', () => {
    stub(ConfirmDialog, 'ask', async () => true);
    stub(ConfirmDialog, 'alert', async () => {});
    stub(PromptDialog, 'ask', async () => 'New');

    describe('bookmarks, davclient, maildomains, marketplace, syncfusion (were isLoading = true)', () => {
        operation('bookmarks BookmarkDialog fetchPageInfo()', {
            text: 'Loading...',
            make: () => {const me = owner(); return {target: me, run: () => BookmarkDialog.prototype.fetchPageInfo.call(me, 'https://x.test')}}
        });

        operation('davclient AccountDialog syncCollection()', {
            text: 'Sync…',
            make: () => {const me = owner({form: {currentId: 1, load: async () => {}}}); return {target: me, run: () => DavAccountDialog.prototype.syncCollection.call(me, {id: 2})}}
        });

        operation('maildomains DnsSettingsPanel save() of the DKIM map', {
            text  : 'Saving...',
            answer: () => ({list: [], created: {}, updated: {}}),
            make  : () => {const me = owner({domain: {id: 1}, setDomain() {}}); return {target: me, run: () => DnsSettingsPanel.prototype.save.call(me, {})}}
        });

        operation('marketplace LoginWindow onOk()', {
            text: 'Please wait...',
            make: () => {const me = owner(); return {target: me, run: () => LoginWindow.prototype.onOk.call(me)}}
        });

        operation('marketplace LoginWindow onResend()', {
            text: 'Please wait...',
            make: () => {
                const me = owner();
                me.getReference('email').value = 'a@b.c';
                return {target: me, run: () => LoginWindow.prototype.onResend.call(me)}
            }
        });

        operation('marketplace RegisterWindow onOk()', {
            text: 'Please wait...',
            make: () => {const me = owner(); return {target: me, run: () => RegisterWindow.prototype.onOk.call(me)}}
        });

        operation('marketplace RepositoryDialog submit() validates the repository', {
            text  : 'Please wait...',
            answer: () => ({name: 'Repo', writable: true}),
            make  : () => {
                const me = owner({formReady: true, form: {isNew: true, validate: async () => true}, onInvalid() {}});
                me.setSaveDisabled = disabled => me.getReference('saveButton').disabled = disabled;
                me.releaseSubmit   = RepositoryDialog.prototype.releaseSubmit;
                me.getReference('url').value = 'https://repo.test';
                // the save after the validation is GO.form.Dialog's (it masks "Saving..." itself)
                const base = Object.getPrototypeOf(RepositoryDialog.prototype),
                      save = base.submit;
                return {target: me, run: async () => {
                    base.submit = async () => true;
                    try {
                        await RepositoryDialog.prototype.submit.call(me)
                    } finally {
                        base.submit = save
                    }
                }}
            }
        });

        operation('syncfusion EditorWindow save()', {
            text: 'Saving...',
            make: () => {
                const me = owner({canEdit: true, editorType: 'document', addon: {setDirty: async () => {}},
                    saveDocument: () => client.call('x')});
                return {target: me, run: () => EditorWindow.prototype.save.call(me)}
            }
        });

        it('syncfusion EditorWindow start(): "Loading..." until the editor is open', async () => {
            const me   = owner({fileId: 1, editorType: 'document', updateTitle() {}, addon: {openEditor: async () => true}}),
                  main = Neo.Main;

            me.fileParams = EditorWindow.prototype.fileParams;
            me.request    = EditorWindow.prototype.request;
            Neo.Main = {importAddon: async () => {}};

            try {
                const seen = await withClient(() => ({success: true, client: {}}), () => me, () => EditorWindow.prototype.start.call(me));
                assert.equal(seen.mask, 'Loading...');
                assert.equal(me.isLoading, false);
            } finally {
                Neo.Main = main
            }
        });

        operation('email LegacyFormWindow submit()', {
            text: 'Saving...',
            make: () => {
                const me = owner({formReady: true, save: () => client.call('x'), flushFields: async () => {},
                    form: {validate: async () => true, getFields: async () => [], getModified: async () => ({}), getEntityValues: async () => ({})}});
                return {target: me, run: () => LegacyFormWindow.prototype.submit.call(me)}
            }
        });
    });

    describe('addressbook', () => {
        operation('Main deleteAddressBook() (classic "Loading...")', {
            text: 'Loading...',
            make: () => {const me = owner({confirm: async () => true}); return {target: me, run: () => AddressbookMain.prototype.deleteAddressBook.call(me, {id: 1, name: 'A'})}}
        });

        it('Main sendVCard(): "Exporting..." during the export only, not while the composer opens', async () => {
            const me = owner(), {getConfigs} = ModuleRegistry;
            let composerMask;

            ModuleRegistry.getConfigs = key => key === 'showComposer' ? [async () => {composerMask = me.isLoading}] : [];

            try {
                const seen = await withClient(() => ({blob: {id: 'b'}}), () => me, () => AddressbookMain.prototype.sendVCard.call(me, [{id: 1}]));
                assert.equal(seen.mask, 'Exporting...');
                assert.equal(composerMask, false, 'the composer opened, without the mask');
                assert.equal(me.isLoading, false);
            } finally {
                ModuleRegistry.getConfigs = getConfigs
            }
        });

        operation('Main sendVCard() fails', {
            text: 'Exporting...',
            make: () => {const me = owner(); return {target: me, run: () => AddressbookMain.prototype.sendVCard.call(me, [{id: 1}])}}
        });

        operation('Main mergeSelected()', {
            text  : 'Saving...',
            answer: () => ({id: 3}),
            make  : () => {
                const me = owner({confirm: async () => true, openDialog() {}});
                me.getReference('grid').getSelectedRecords = () => [{id: 1}, {id: 2}];
                return {target: me, run: () => AddressbookMain.prototype.mergeSelected.call(me)}
            }
        });

        operation('LabelsDialog download()', {
            text  : 'Exporting...',
            answer: () => ({ids: [], blobId: null}),
            make  : () => {const me = owner(); return {target: me, run: () => LabelsDialog.prototype.download.call(me)}}
        });

        operation('vCard attachment import (email openAttachment())', {
            text  : 'Importing...',
            answer: () => ({contactId: null}),
            make  : () => {
                const panel = owner({message: {accountId: 1, mailbox: 'INBOX', uid: 5}, messagePlugins: () => []}),
                      {getAvailable} = ModuleRegistry;
                return {target: panel, run: async () => {
                    ModuleRegistry.getAvailable = () => [{name: 'addressbook'}];
                    try {await attachments.openAttachment(panel, {extension: 'vcf', number: '2'})} finally {ModuleRegistry.getAvailable = getAvailable}
                }}
            }
        });
    });

    describe('tasks', () => {
        operation('TaskGrid toggleComplete()', {
            text: 'Saving...',
            make: () => {const me = owner(); return {target: me, run: () => TaskGrid.prototype.toggleComplete.call(me, {id: 1, permissionLevel: 50})}}
        });

        operation('Main toggleComplete() masks the grid', {
            text: 'Saving...',
            make: () => {const me = owner(); return {target: me.getReference('grid'), run: () => TasksMain.prototype.toggleComplete.call(me, {id: 1, permissionLevel: 50})}}
        });

        operation('Main onMergeSelected()', {
            text  : 'Saving...',
            answer: () => ({id: 3}),
            make  : () => {
                const me = owner({openDialog() {}});
                me.getReference('grid').getSelectedRecords = () => [{id: 1}, {id: 2}];
                return {target: me, run: () => TasksMain.prototype.onMergeSelected.call(me)}
            }
        });

        operation('TaskDetail saveTask() (progress, "Assign me")', {
            text: 'Saving...',
            make: () => {const me = owner({record: {id: 1}}); return {target: me, run: () => TaskDetail.prototype.saveTask.call(me, {progress: 'completed'})}}
        });

        it('TaskDetail saveTask() leaves the detail\'s own load mask', async () => {
            const me = owner({record: {id: 1}});

            await withClient(() => {me.isLoading = 'Loading...'; return {}}, () => me, () => TaskDetail.prototype.saveTask.call(me, {}));
            assert.equal(me.isLoading, 'Loading...');
        });
    });

    describe('multi_instance, otp', () => {
        const withHost = make => () => {
            const me = make();
            me.getSelected = () => [{id: 1, hostname: 'localhost', enabled: true}];
            me.onSelectionChange = () => {};
            return {target: me, run: () => me.run()}
        };

        operation('multi_instance Main loginAsAdmin()', {
            text  : 'Loading...',
            answer: () => ({accessToken: 't'}),
            make  : withHost(() => {
                const me = owner();
                me.run = async () => {
                    const {baseUrl} = client,
                          hadSelf   = 'self' in globalThis;
                    // the instance is on this server: the address is built from the client's and the page's
                    client.baseUrl = 'http://localhost/api/';
                    hadSelf || (globalThis.self = {location: {href: 'http://localhost/'}});
                    try {
                        await InstancesMain.prototype.loginAsAdmin.call(me)
                    } finally {
                        client.baseUrl = baseUrl;
                        hadSelf || delete globalThis.self
                    }
                };
                return me
            })
        });

        operation('multi_instance Main toggleEnabled()', {
            text: 'Loading...',
            make: withHost(() => {const me = owner(); me.run = () => InstancesMain.prototype.toggleEnabled.call(me); return me})
        });

        operation('otp saveWithPassword() with a mask (request secret)', {
            text  : 'Loading...',
            answer: () => ({updated: {1: {otp: {secret: 'S'}}}}),
            make  : () => {const me = owner(); return {target: me, run: () => otp.saveWithPassword({appName: 'test', windowId: 1, userId: 1, data: {}, mask: me})}}
        });
    });

    describe('email', () => {
        const node = {id: 'f:1:Work', accountId: 1, mailbox: 'Work', text: 'Work', data: {name: 'Work'}},
              main = () => owner({accountId: 2, mailbox: 'INBOX', reloadTree: async () => {}, isOpenFolderIn: () => false,
                  openDefaultFolder() {}, setUnseen() {}, isBelow: () => false,
                  groupByMailbox: EmailMain.prototype.groupByMailbox});

        operation('Main copyTo() (a drop on a folder: classic "Loading...")', {
            text: 'Loading...',
            make: () => {const me = main(); return {target: me, run: () => EmailMain.prototype.copyTo.call(me, [{account_id: 1, mailbox: 'INBOX', uid: 3}], 1, 'Work')}}
        });

        for (const [method, args] of [['createFolder', [1, '', node]], ['renameFolder', [node]], ['moveFolderTo', [node, 'Archive']],
            ['markFolderRead', [node]], ['emptyFolder', [node]], ['deleteFolder', [node]]]) {
            operation(`Main ${method}() masks the module`, {
                text: 'Loading...',
                make: () => {const me = main(); return {target: me, run: () => EmailMain.prototype[method].call(me, ...args)}}
            });
        }

        operation('Main changeFlag() (mark read, flag, label)', {
            text  : 'Loading...',
            answer: () => ({}),
            make  : () => {const me = main(); return {target: me, run: () => EmailMain.prototype.changeFlag.call(me, [{account_id: 1, mailbox: 'INBOX', uid: 3}], 'Flagged', false, () => {})}}
        });

        it('Main setSeen() on opening a message (silent) does not mask', async () => {
            const me = main();
            me.permissionLevel = 50;
            me.changeFlag = EmailMain.prototype.changeFlag;

            const record = {account_id: 1, mailbox: 'INBOX', uid: 3, seen: false},
                  seen   = await withClient(() => ({}), () => me, () => EmailMain.prototype.setSeen.call(me, [record], true, {silent: true}));

            assert.equal(seen.mask, false, 'the flag request ran, without a mask');
            assert.equal(record.seen, true);
            assert.deepEqual(me.masks, []);
        });

        operation('FoldersDialog loadNodes()', {
            text  : 'Loading...',
            answer: () => [],
            make  : () => {const me = owner({accountId: 1}); return {target: me, run: () => FoldersDialog.prototype.loadNodes.call(me, null)}}
        });

        operation('FoldersDialog onCheck() (subscribe)', {
            text: 'Loading...',
            make: () => {const me = owner({accountId: 1}); return {target: me, run: () => FoldersDialog.prototype.onCheck.call(me, {mailbox: 'Work'}, true)}}
        });

        operation('FoldersDialog setAll()', {
            text: 'Loading...',
            make: () => {
                const me = owner({accountId: 1});
                me.tree = me.getReference('tree');
                me.tree.nodes.set('f:Work', {mailbox: 'Work', check: false});
                return {target: me, run: () => FoldersDialog.prototype.setAll.call(me, true)}
            }
        });

        operation('FoldersDialog addFolder()', {
            text: 'Loading...',
            make: () => {const me = owner({accountId: 1, selected: null}); me.tree = me.getReference('tree'); return {target: me, run: () => FoldersDialog.prototype.addFolder.call(me)}}
        });

        operation('FolderPickerDialog loadNodes() (copy mail to)', {
            text  : 'Loading...',
            answer: () => [],
            make  : () => {const me = owner(); return {target: me, run: () => FolderPickerDialog.prototype.loadNodes.call(me, null)}}
        });

        describe('openCopyMailToDialog()', () => {
            stub(FolderPickerDialog, 'ask', async () => ({accountId: 1, mailbox: 'Work'}));

            operation('copies under "Processing..."', {
                text: 'Processing...',
                make: () => {const me = owner(); return {target: me, run: () => accountActions.openCopyMailToDialog(me, [{accountId: 1, mailbox: 'INBOX', uid: 3}])}}
            });
        });

        describe('attachments: save to a folder or an item, open with', () => {
            const registry = {
                selectFolder: async () => ({id: 7, fileName: 'a.txt'}),
                openFileWith: async () => {}
            };

            stub(ModuleRegistry, 'getConfigs', key => registry[key] ? [registry[key]] : []);
            stub(ModuleRegistry, 'getAvailable', () => [{name: 'files'}]);

            const panel = () => owner({message: {accountId: 1, mailbox: 'INBOX', uid: 5}, messageData: {}, pluginItems: () => []});

            operation('saveToFolder()', {
                text: 'Loading...',
                make: () => {const me = panel(); return {target: me, run: () => attachments.saveToFolder(me, {number: '2', name: 'a.txt'})}}
            });

            operation('saveToItem() (classic LinkAttachmentDialog)', {
                text: 'Loading...',
                make: () => {
                    const me = panel(), create = Neo.create;
                    let select;

                    Neo.create = () => ({on: (name, fn) => select = fn});
                    try {attachments.saveToItem(me, {number: '2'})} finally {Neo.create = create}

                    return {target: me, run: () => select({records: [{entity: 'Folder', entityId: 9}]})}
                }
            });

            operation('"Open with" of an attachment (classic GO.files.openEmailAttachment())', {
                text  : 'Loading...',
                answer: () => ({data: {id: 1, name: 'a.txt'}}),
                make  : () => {
                    const me   = panel(),
                          item = attachments.attachmentMenuItems(me, {number: '2', name: 'a.txt'}, 'el').find(i => i.icon === 'apps');
                    return {target: me, run: () => item.handler()}
                }
            });
        });

        operation('PortletFoldersDialog onCheckChange()', {
            text: 'Loading...',
            make: () => {const me = owner(); return {target: me, run: () => PortletFoldersDialog.prototype.onCheckChange.call(me, {accountId: 1, mailbox: 'INBOX'}, true)}}
        });

        operation('RecordsPanel load() (aliases, filters)', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({accountId: 1, legacyController: 'email/alias'}); me.table = me.getReference('table'); return {target: me.table, run: () => RecordsPanel.prototype.load.call(me)}}
        });

        operation('ImapAclDialog load()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({accountId: 1, mailbox: 'INBOX'}); return {target: me.getReference('table'), run: () => ImapAclDialog.prototype.load.call(me)}}
        });

        operation('AccountsDialog load()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({sort: {field: 'username', dir: 'ASC'}}); return {target: me.getReference('table'), run: () => AccountsDialog.prototype.load.call(me)}}
        });

        operation('TemplateGroupsDialog load()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({onSelectionChange() {}}); return {target: me.getReference('grid'), run: () => TemplateGroupsDialog.prototype.load.call(me)}}
        });
    });

    describe('files', () => {
        operation('Main runPaste() ("Saving..." while the server pastes)', {
            text  : 'Saving...',
            answer: () => ({}),
            make  : () => {const me = owner({folderId: 1, refresh() {}}); return {target: me, run: () => FilesMain.prototype.runPaste.call(me, '2', ['f:3'], 'copy')}}
        });

        operation('TreePanel loadNodes()', {
            text  : 'Loading...',
            answer: () => [],
            make  : () => {const me = owner(); return {target: me, run: () => FilesTree.prototype.loadNodes.call(me, null)}}
        });

        operation('"Open with" openWith() while the handlers load', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner(); return {target: me, run: () => fileHandlers.openWith({id: 1, name: 'a.txt'}, me, 'el')}}
        });

        operation('core detail FilesPanel openFolder() (classic FilesDetailPanel)', {
            text  : 'Loading...',
            answer: () => ({files_folder_id: 4}),
            make  : () => {
                const me = owner({current: {entity: 'Note', entityId: 1}, mayBrowse: () => true, updateAccess() {}, browse() {}});
                return {target: me, run: () => FilesPanel.prototype.openFolder.call(me)}
            }
        });
    });

    describe('sieve, site, smime, summary, zpushadmin', () => {
        operation('sieve SieveRulesPanel loadRules()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({accountId: 1, scriptName: 'default', rulesGeneration: 0}); me.table = me.getReference('table'); return {target: me.table, run: () => SieveRulesPanel.prototype.loadRules.call(me)}}
        });

        operation('site ContentPanel siteFolderId() (files button, insert file)', {
            text  : 'Loading...',
            answer: () => ({files_folder_id: 4}),
            make  : () => {const me = owner({current: {siteId: 1}}); return {target: me, run: () => SiteContentPanel.prototype.siteFolderId.call(me)}}
        });

        operation('site SiteTree loadNodes()', {
            text  : 'Loading...',
            answer: () => [],
            make  : () => {const me = owner(); me.toNode = n => n; return {target: me, run: () => SiteTree.prototype.loadNodes.call(me, null)}}
        });

        operation('smime PublicCertsDialog showDetails() (verify)', {
            text  : 'Loading...',
            answer: () => ({data: {}}),
            make  : () => {
                const me = owner(), create = Neo.create;
                return {target: me, run: async () => {
                    Neo.create = () => ({});
                    try {await PublicCertsDialog.prototype.showDetails.call(me, {id: 1, email: 'a@b.c'})} finally {Neo.create = create}
                }}
            }
        });

        operation('smime message "Verify"', {
            text  : 'Loading...',
            answer: () => ({data: {}}),
            make  : () => {
                const panel = owner({message: {accountId: 1, mailbox: 'INBOX', uid: 5}}),
                      bar   = owner({setState() {}}),
                      {parts} = smimePlugin.onLoad({smime_signed: true, sender: 'a@b.c'}, panel),
                      create  = Neo.create;
                return {target: panel, run: async () => {
                    Neo.create = () => ({});
                    try {await parts[0].onButton(bar)} finally {Neo.create = create}
                }}
            }
        });

        operation('summary AnnouncementsDialog load()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner(); return {target: me.getReference('table'), run: () => AnnouncementsDialog.prototype.load.call(me)}}
        });

        operation('summary FeedsDialog load()', {
            text  : 'Loading...',
            answer: () => ({results: []}),
            make  : () => {const me = owner({showFeeds() {}}); return {target: me.getReference('table'), run: () => FeedsDialog.prototype.load.call(me)}}
        });

        operation('summary RssFeedGrid refresh()', {
            text  : 'Loading...',
            answer: () => '<rss><channel></channel></rss>',
            make  : () => {const me = owner({feed: {url: 'https://x.test/feed'}}); return {target: me, run: () => RssFeedGrid.prototype.refresh.call(me)}}
        });

        operation('zpushadmin DeviceDetail resync()', {
            text: 'Loading...',
            make: () => {const me = owner({record: {device_id: 'D', username: 'u'}}); return {target: me, run: () => DeviceDetail.prototype.resync.call(me)}}
        });
    });
});
