import Splitter from './Splitter.mjs';

/**
 * @summary Two panels side by side with a splitter that remembers the side panel's width (a form with the
 * document next to it, a list with its preview), stacked when the split is narrower than 720px (classic: a
 * Preview tab on mobile). A container config; the side panel keeps `sideWidth` (or the saved splitter width)
 * between 24rem and all but 33rem of the split, the main panel takes the rest.
 *
 *     splitView({...form}, {module: PdfViewer, reference: 'preview'}, {stateId: 'crew-verification-preview'})
 *     splitView({module: FilePreview, reference: 'preview'}, {module: GridPanel, reference: 'list'},
 *         {sideFirst: true, sideWidth: 400, stateId: 'pms-dms-browser'})   // list left (above when stacked)
 *
 * Stacked, the panels follow in item order and the split scrolls: the main panel is at least
 * `stackedMainHeight` high, the side panel `stackedSideHeight` (CSS lengths, default 50vh and 40vh).
 * @param {Object} main item config: takes the free width
 * @param {Object} side item config: the splitter sizes it
 * @param {Object} [options]
 * @param {Boolean} [options.sideFirst=false] the side panel left of (above) the main panel
 * @param {Number} [options.sideWidth=600] start width in px
 * @param {String|null} [options.stateId=null] the splitter's state id
 * @param {String} [options.stackedMainHeight] CSS length
 * @param {String} [options.stackedSideHeight] CSS length
 * @param {String[]} [options.cls] more classes of the split
 * @returns {Object}
 */
export function splitView(main, side, {sideFirst = false, sideWidth = 600, stateId = null, stackedMainHeight = null,
    stackedSideHeight = null, cls = [], style = {}, ...config} = {}) {
    const mainItem = {...main, flex: 1, cls: [...(main.cls || []), 'go-split-main']},
          sideItem = {...side, flex: 'none', width: sideWidth, cls: [...(side.cls || []), 'go-split-side']},
          splitter = {module: Splitter, cls: ['go-split-splitter'], resizeTarget: sideFirst ? 'previous' : 'next', stateId};

    return {
        ntype : 'container',
        flex  : 1,
        layout: {ntype: 'vbox', align: 'stretch'},
        ...config,
        cls   : ['go-split', ...sideFirst ? ['go-split-side-first'] : [], ...cls],
        style : {
            ...style,
            ...stackedMainHeight ? {'--go-split-main-height': stackedMainHeight} : {},
            ...stackedSideHeight ? {'--go-split-side-height': stackedSideHeight} : {}
        },
        items : [{
            ntype : 'container',
            cls   : ['go-split-body'],
            flex  : 1,
            layout: {ntype: 'hbox', align: 'stretch'},
            items : sideFirst ? [sideItem, splitter, mainItem] : [mainItem, splitter, sideItem]
        }]
    }
}
