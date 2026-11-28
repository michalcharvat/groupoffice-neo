import Container         from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import EmailTemplateGrid from '../../emailtemplate/GridPanel.mjs';
import PdfTemplateGrid   from '../../pdftemplate/GridPanel.mjs';

// templates of this demo: the core module with an own key, nothing a module uses
const MODULE = {package: 'core', name: 'core'},
      KEY    = 'neo-dev-demo';

/**
 * @summary Dev demo: the e-mail and PDF template lists of a module (GO.emailtemplate.GridPanel,
 * GO.pdftemplate.GridPanel) over the core module with the key "neo-dev-demo".
 */
class TemplatesDemo extends Container {
    static config = {
        className: 'GO.dev.demo.Templates',
        cls      : ['go-dev-templates'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : [{
            module        : EmailTemplateGrid,
            title         : 'E-mail templates',
            templateModule: MODULE,
            key           : KEY,
            flex          : 'none'
        }, {
            module        : PdfTemplateGrid,
            title         : 'PDF templates',
            templateModule: MODULE,
            key           : KEY,
            flex          : 'none'
        }]
    }
}

export default Neo.setupClass(TemplatesDemo);
