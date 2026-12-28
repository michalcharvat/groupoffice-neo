import Container         from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import EmailTemplateGrid from '../../emailtemplate/GridPanel.mjs';
import PdfTemplateGrid   from '../../pdftemplate/GridPanel.mjs';

// templates of this demo: administrators manage the Dev module's templates (the core module's nobody)
const MODULE = {package: 'community', name: 'dev'},
      KEY    = 'neo-dev-demo';

/**
 * @summary Dev demo: the e-mail and PDF template lists of a module (GO.emailtemplate.GridPanel,
 * GO.pdftemplate.GridPanel) over the Dev module with the key "neo-dev-demo".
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
