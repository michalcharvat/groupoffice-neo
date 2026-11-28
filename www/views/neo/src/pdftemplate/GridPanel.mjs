import EmailTemplateGrid from '../emailtemplate/GridPanel.mjs';

/**
 * @summary The PDF templates of a module (go.pdftemplate.GridPanel): like the e-mail template list.
 *
 *     {module: PdfTemplateGrid, templateModule: {package: 'business', name: 'finance'}, key: '3'}
 */
class GridPanel extends EmailTemplateGrid {
    static config = {
        className: 'GO.pdftemplate.GridPanel',
        entity   : 'PdfTemplate'
    }

    /**
     * @summary Loads the PDF template dialog.
     */
    loadDialog() {
        return import('./TemplateDialog.mjs')
    }
}

export default Neo.setupClass(GridPanel);
