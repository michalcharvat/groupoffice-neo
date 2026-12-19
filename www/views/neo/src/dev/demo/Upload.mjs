import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Component    from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Button       from '../../button/Button.mjs';
import MenuList     from '../../menu/List.mjs';
import UploadButton from '../../component/UploadButton.mjs';
import {fileSize}   from '../../Format.mjs';
import {notifyError} from '../../Notify.mjs';
import uploader, {Uploader} from '../../jmap/Uploader.mjs';
import {enableDragDrop} from '../../component/dragDrop.mjs';
import OverwriteDialog from '../../view/OverwriteDialog.mjs';

/**
 * @summary Dev demo: GO.jmap.Uploader — several files at once, the progress panel bottom right
 * (abort one or all), the server's size limit. Generated files make the progress visible
 * on a fast local server. Folder upload: the directory chooser and folders dropped on the
 * drop zone list each blob with its subfolder; GO.view.OverwriteDialog with files not stored;
 * GO.menu.List `upload` items.
 */
class UploadDemo extends Container {
    static config = {
        className: 'GO.dev.demo.Upload',
        layout   : {ntype: 'vbox', align: 'start'},
        cls      : ['go-gap-lg'],
        style    : {padding: '16px', overflow: 'auto'},
        items    : [{
            module   : Component,
            reference: 'intro'
        }, {
            module: Container,
            layout: {ntype: 'hbox', wrap: 'wrap'},
            cls   : ['go-gap-sm'],
            items : [{
                module    : UploadButton,
                reference : 'choose',
                autoUpload: true,
                buttonText: 'Choose files'
            }, {
                module    : UploadButton,
                reference : 'chooseFolder',
                autoUpload: true,
                directory : true,
                buttonText: 'Choose a folder'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'newMenu',
                text     : 'Menu with upload items'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'showAtMenu',
                text     : 'Floating menu (showAt)'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'overwrite',
                text     : 'Overwrite question'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'one',
                text     : 'One generated 200 MB file'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'six',
                text     : 'Six generated 40 MB files (queue)'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'tooLarge',
                text     : 'A file over the size limit'
            }]
        }, {
            module   : Component,
            reference: 'dropZone',
            text     : 'Drop files or folders here',
            style    : {border: '2px dashed var(--fg-line)', padding: '24px', alignSelf: 'stretch', textAlign: 'center'}
        }, {
            module   : Component,
            reference: 'results',
            vdom     : {tag: 'ul', cn: []}
        }]
    }

    /**
     * @summary Wires the buttons, the drop zone and the intro text.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        // autoUpload: the button uploads, the demo only lists the blobs
        me.getReference('choose').on('upload', ({blobs}) => me.addResults(blobs.map(UploadDemo.blobText)));
        me.getReference('one').handler      = () => me.uploadFiles([UploadDemo.generate('generated-200mb.bin', 200)]);
        me.getReference('six').handler      = () => me.uploadFiles([1, 2, 3, 4, 5, 6].map(n => UploadDemo.generate(`generated-${n}.bin`, 40)));
        me.getReference('tooLarge').handler = () => me.uploadTooLarge();
        me.getReference('chooseFolder').on('upload', ({blobs}) => me.addResults(blobs.map(UploadDemo.blobText)));
        // GO.menu.List upload items: File objects, or with autoUpload the blobs
        me.getReference('newMenu').menu = [{
            text   : 'Upload files',
            icon   : 'upload_file',
            upload : {autoUpload: true},
            handler: ({blobs}) => me.addResults(blobs.map(UploadDemo.blobText))
        }, {
            text   : 'Upload a folder',
            icon   : 'drive_folder_upload',
            upload : {directory: true, autoUpload: true},
            handler: ({blobs}) => me.addResults(blobs.map(UploadDemo.blobText))
        }, {
            text   : 'Choose one .txt (not uploaded)',
            icon   : 'description',
            upload : {accept: '.txt', multiple: false},
            handler: ({files}) => me.addResults(files.map(f => `File: ${f.name} (${fileSize(f.size)})`))
        }, {separator: true}, {
            text   : 'Plain item',
            handler: () => me.addResults(['Plain item'])
        }];
        // a showAt() menu is destroyed once it closes: the chooser it opened still delivers
        me.getReference('showAtMenu').handler = () => MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('showAtMenu').id,
            items   : [{
                text   : 'Upload files',
                icon   : 'upload_file',
                upload : {autoUpload: true},
                handler: ({blobs}) => me.addResults(blobs.map(b => 'showAt: ' + UploadDemo.blobText(b)))
            }]
        });
        me.getReference('overwrite').handler = async () => {
            const answer = await OverwriteDialog.ask({appName: me.appName, windowId: me.windowId, file: 'report.pdf', failed: ['<b>not bold</b>.txt', 'locked.docx']});
            me.addResults(['Overwrite answer: ' + answer])
        };

        enableDragDrop(me.getReference('dropZone'), {
            drop  : '',
            files : true,
            onDrop: ({files}) => me.uploadFiles(files)
        }).catch(e => console.error('Upload demo drag and drop', e));

        me.getReference('intro').html = `<p>maxSizeUpload: <b>${fileSize(uploader.maxSizeUpload) || 'none'}</b>,
            maxConcurrentUpload: <b>${uploader.maxConcurrentUpload}</b>. The panel shows after
            ${uploader.showDelay} ms; abort a file with its × or all with "Abort all".</p>`
    }

    /**
     * @param {String} name
     * @param {Number} mb
     * @returns {File}
     */
    static generate(name, mb) {
        // other content per file: equal files get the same blob id
        const data = new Uint8Array(mb * 1024 * 1024);
        crypto.getRandomValues(data.subarray(0, 1024));
        return new File([data], name, {type: 'application/octet-stream'})
    }

    async uploadFiles(files) {
        const blobs = await uploader.uploadMany(files, {component: this});
        this.addResults(blobs.map(UploadDemo.blobText))
    }

    /**
     * @summary A result line: subfolder path, name, size and blob id.
     * @param {Object} blob
     * @returns {String}
     */
    static blobText(blob) {
        return `${blob.subfolder ? blob.subfolder.join('/') + '/' : ''}${blob.name} (${fileSize(blob.size)}): ${blob.blobId}`
    }

    async uploadTooLarge() {
        // the size is checked before anything is sent: no need for a real file
        const max = uploader.maxSizeUpload || 100 * 1024 * 1024;

        try {
            await uploader.upload({name: 'too-large.bin', size: max + 1}, {component: this})
        } catch (e) {
            Uploader.isAbort(e) || notifyError(this, e)
        }
    }

    addResults(lines) {
        const results = this.getReference('results');

        results.vdom.cn.push(...lines.map(text => ({tag: 'li', text})));
        results.update()
    }
}

export default Neo.setupClass(UploadDemo);
