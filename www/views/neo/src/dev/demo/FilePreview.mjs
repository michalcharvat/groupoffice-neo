import Button       from '../../button/Button.mjs';
import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import UploadButton from '../../component/UploadButton.mjs';
import Preview      from '../../preview/FilePreview.mjs';
import FilePreviewWindow from '../../preview/FilePreviewWindow.mjs';
import client       from '../../jmap/Client.mjs';
import Page, {code, p} from './Page.mjs';

// files the neo client serves anyway, one per kind
const SAMPLES = [
    {text: 'PDF',      file: {src: 'go/modules/community/pdfeditor/views/pdf.js/web/compressed.tracemonkey-pldi-09.pdf', name: 'tracemonkey.pdf'}},
    {text: 'Image',    file: {src: 'views/neo/resources/images/reminder.png', name: 'reminder.png'}},
    {text: 'Text',     file: {src: 'views/neo/package.json', name: 'package.json'}},
    {text: 'Markdown', file: {src: 'views/neo/README.md', name: 'README.md'}},
    {text: 'Docx',     file: {src: 'modules/files/demo/Demo%20letter.docx', name: 'Demo letter.docx'}},
    {text: 'Audio',    file: {src: 'views/neo/resources/sounds/dialog-question.mp3', name: 'dialog-question.mp3'}},
    {text: 'No preview', file: {src: 'views/neo/package.json', name: 'archive.zip'}}
];

/**
 * @summary Dev demo of GO.preview.FilePreview: a sample file per kind or an uploaded file.
 * @class GO.dev.demo.FilePreview
 * @extends GO.dev.demo.Page
 */
class FilePreviewDemo extends Page {
    static config = {
        className: 'GO.dev.demo.FilePreview',
        heading  : 'File preview'
    }

    /**
     * @summary The preview with a button per sample and an upload button.
     * @returns {Object[]}
     */
    pageItems() {
        return [
            p('GO.preview.FilePreview picks the preview by extension (or the name\'s, or the MIME type): PDF and image in GO.pdf.PdfViewer, text, Markdown, audio, video, sheets (xls, xlsx: the first 1,000 rows of the first sheet; an xlsx up to 5 MB with its formatting and a tab per sheet when the sf/exceljs module is available; upload one) and docx, kinds added with registerPreview(), otherwise a Download button.'),
            {
                module: Container,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : [...SAMPLES.map(({text, file}) => ({
                    module : Button,
                    ui     : 'secondary',
                    text,
                    handler: () => this.getReference('preview').setFile(file)
                })), {
                    module    : UploadButton,
                    reference : 'upload',
                    autoUpload: true,
                    multiple  : false,
                    buttonText: 'Upload a file'
                }, {
                    module : Button,
                    ui     : 'secondary',
                    text   : 'Open all in a window',
                    // the samples as an ordered list: previous / next, ← →, Escape, Download
                    handler: () => FilePreviewWindow.show({
                        appName : this.appName,
                        windowId: this.windowId,
                        index   : 1,
                        files   : SAMPLES.map(({file}) => file)
                    })
                }, {
                    module : Button,
                    ui     : 'secondary',
                    text   : 'Clear',
                    handler: () => this.getReference('preview').setFile(null)
                }]
            },
            {
                module   : Preview,
                reference: 'preview',
                style    : {height: '600px', border: '1px solid var(--fg-border)'}
            },
            code(`{module: FilePreview, reference: 'preview', flex: 1}

preview.setFile({src: client.apiUrl + 'download.php?blob=' + blobId, name: 'Report.pdf'}); // or extension, type
preview.setFile({src, extension: 'md', htmlUrl});   // Markdown the host renders and trusts, in a frame
preview.setFile(null);

// src/preview/FilePreviewWindow.mjs: an ordered list of files, previous / next, ← → Escape, Download
FilePreviewWindow.show({appName, windowId, index: 0, files: [{src, name, contentType}, ...]});

// src/preview/previewKinds.mjs: another kind (sheet and docx come from officePreviews.mjs)
registerPreview('odt', {extensions: ['odt'], render: async ({src, windowId, signal}) => sanitizedHtml});

// src/preview/officePreviews.mjs: sanitised HTML of a docx, e.g. to import it
const html = await docxToHtml(downloadUrl, windowId);`)
        ]
    }

    /**
     * @summary Shows an uploaded file.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('upload').on('upload', ({blobs}) => {
            const blob = blobs[0];

            blob && me.getReference('preview').setFile({
                src : client.apiUrl + 'download.php?blob=' + encodeURIComponent(blob.id),
                name: blob.name,
                type: blob.type
            })
        })
    }
}

export default Neo.setupClass(FilePreviewDemo);
