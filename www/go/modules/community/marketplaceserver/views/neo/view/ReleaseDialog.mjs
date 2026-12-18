import TextArea      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import {enableDragDrop} from '../../../../../../../views/neo/src/component/dragDrop.mjs';
import {toIsoAt}     from '../../../../../../../views/neo/src/DateUtil.mjs';
import AutocompleteField from '../../../../../../../views/neo/src/form/AutocompleteField.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import DateTimeField from '../../../../../../../views/neo/src/form/DateTimeField.mjs';
import Dialog        from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import {hint}        from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {isZip, parseBranches, releaseTitle} from '../marketplaceserverRules.mjs';
import PackageField  from '../form/PackageField.mjs';
import ProductCombo  from '../form/ProductCombo.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The branch list of the module settings (classic branchData(): "6.8,25,26" when not readable).
 * @returns {Promise<String[]>}
 */
async function supportedBranches() {
    try {
        const {list} = await client.queryGet('Module', {
            filter    : {package: 'community', name: 'marketplaceserver'},
            properties: ['id', 'settings']
        });

        return parseBranches(list[0]?.settings?.supportedGoBranches ?? '6.8,25,26')
    } catch (e) {
        return parseBranches('6.8,25,26')
    }
}

/**
 * @summary Create / edit a MarketplaceServerRelease (classic ReleaseDialog): the module product, the Group-Office
 * branch (the settings' branches offered, any other typed), version, changelog, the ZIP package (chosen or dropped
 * anywhere on the dialog; after an upload an empty changelog is filled from the package's CHANGELOG.md), published at
 * (now for a new release) and active. The title follows the fields: "Release: [branch] Module version".
 * "Release new version" passes the source release's product and branch in `values`.
 * @class GO.community.marketplaceserver.view.ReleaseDialog
 * @extends GO.form.Dialog
 */
class ReleaseDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.ReleaseDialog'
         * @protected
         */
        className   : 'GO.community.marketplaceserver.view.ReleaseDialog',
        entityName  : 'MarketplaceServerRelease',
        title       : t('Release'),
        properties  : ['id', 'productId', 'goVersion', 'version', 'changelog', 'blobId', 'publishedAt', 'active'],
        wrapperStyle: {height: '80vh', left: 'calc(50vw - 400px)', top: '10vh', width: '800px'}
    }

    /**
     * Title updates: a later one wins
     * @member {Number} titleGeneration=0
     */
    titleGeneration = 0

    /**
     * Product titles read for the title (id → title)
     * @member {Object} productTitles={}
     */
    productTitles = {}

    /**
     * The running changelog read of an uploaded package, null when none runs
     * @member {Promise|null} packageRead=null
     */
    packageRead = null

    /**
     * A Save waits for packageRead: a second Save meanwhile is refused
     * @member {Boolean} waitingForPackage=false
     */
    waitingForPackage = false

    /**
     * @summary A new release is active and published now (classic formValues / field defaults).
     * @param {Object} config
     */
    construct(config) {
        config.entityId || (config = {...config, values: {publishedAt: toIsoAt(new Date()), active: true, ...config.values}});
        super.construct(config)
    }

    /**
     * @summary The release fields.
     * @returns {Object[]}
     */
    createFormItems() {
        const me   = this,
              none = {flex: 'none', labelPosition: 'inline'},
              title = {change: () => me.updateReleaseTitle()};

        return [fieldset(null, [{
            module    : ProductCombo,
            ...none,
            reference : 'productId',
            labelText : t('Module'),
            required  : true,
            jmapFilter: {type: 'module'},
            jmapSort  : [{property: 'title', isAscending: true}],
            listeners : title
        }, {
            // classic editable branch combo: the settings' branches, any other typed
            module        : AutocompleteField,
            ...none,
            name          : 'goVersion',
            reference     : 'goVersion',
            labelText     : t('Group-Office branch'),
            required      : true,
            forceSelection: false,
            displayField  : 'text',
            valueProperty : 'text',
            fetch         : async text => (await supportedBranches()).filter(b => b.includes(String(text || '').trim())).map(text => ({text})),
            listeners     : title
        }, {
            module   : TextField,
            ...none,
            name     : 'version',
            reference: 'version',
            labelText: t('Version'),
            required : true,
            listeners: title
        }, {
            module   : TextArea,
            ...none,
            name     : 'changelog',
            reference: 'changelog',
            labelText: t('Changelog'),
            height   : 120
        }, {
            module   : PackageField,
            flex     : 'none',
            reference: 'package',
            required : true,
            listeners: {userChange: ({value}) => me.onPackageUploaded(value?.id)}
        },
        hint(t('…or drag & drop a .zip package anywhere onto this dialog.')),
        {module: DateTimeField, ...none, name: 'publishedAt', labelText: t('Published at')},
        {module: BoolCheckBox, flex: 'none', name: 'active', valueLabel: t('Active')}])]
    }

    /**
     * @summary Takes a .zip dropped anywhere on the dialog as the package.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        enableDragDrop(me, {files: true, onDrop: ({files}) => me.onFilesDropped(files)})
    }

    /**
     * @summary Sets the title once the release is loaded.
     */
    onReady() {
        super.onReady();
        this.updateReleaseTitle()
    }

    /**
     * @summary A dropped file goes through the package field's upload; anything but a ZIP is refused.
     * @param {File[]|null} files
     */
    onFilesDropped(files) {
        const me   = this,
              file = files?.[0];

        if (!file || me.isDestroyed) {
            return
        }

        if (!isZip(file)) {
            ConfirmDialog.alert({appName: me.appName, windowId: me.windowId, title: t('Package (ZIP)'),
                message: t('Please drop a .zip package file.')});
            return
        }

        me.getReference('package').upload(file)
    }

    /**
     * @summary After an upload: an empty changelog is filled from the package's CHANGELOG.md
     * (MarketplaceServerRelease/readPackageInfo); a failed read leaves it empty, as classic.
     * @param {String|null} blobId
     * @returns {Promise<void>}
     */
    onPackageUploaded(blobId) {
        const me        = this,
              changelog = me.getReference('changelog');

        if (!blobId || changelog.value) {
            return
        }

        const read = me.packageRead = (async () => {
            try {
                const response = await client.call('MarketplaceServerRelease/readPackageInfo', {blobId});

                // typed meanwhile, or another package chosen since: keep the field
                if (!me.isDestroyed && response?.changelog && !changelog.value &&
                    me.getReference('package').value?.id === blobId) {
                    changelog.value = response.changelog
                }
            } catch (e) {
                // classic: no message, the changelog stays empty
            } finally {
                me.packageRead === read && (me.packageRead = null)
            }
        })();

        return read
    }

    /**
     * @summary Save waits for a running changelog read, so a quick Save after the upload keeps the package's changelog.
     * @returns {Promise<Object|false>}
     */
    async submit() {
        const me = this;

        if (me.packageRead) {
            if (me.waitingForPackage) {
                return false
            }

            me.waitingForPackage = true;

            try {
                await me.packageRead
            } finally {
                me.waitingForPackage = false
            }
        }

        return me.isDestroyed ? false : super.submit()
    }

    /**
     * @summary "Release: [branch] Module version" from the current fields; the module's title is read when the combo
     * holds only its id (a loaded release: the combo resolves its text silently).
     * @returns {Promise<void>}
     */
    async updateReleaseTitle() {
        const me = this;

        if (me.isDestroyed || !me.getReference('version')) {
            return
        }

        const gen     = ++me.titleGeneration,
              value   = me.getReference('productId').value,
              id      = value && typeof value === 'object' ? value.id : value;
        let   product = value && typeof value === 'object' ? value.title : null;

        if (!product && id) {
            product = me.productTitles[id] ??= await client.get('MarketplaceServerProduct', [id], ['id', 'title'])
                .then(list => list[0]?.title || '', () => '')
        }

        if (me.isDestroyed || gen !== me.titleGeneration) {
            return
        }

        me.title = releaseTitle(t('Release'), {
            branch : me.getReference('goVersion').value,
            module : product,
            version: me.getReference('version').value
        })
    }
}

export default Neo.setupClass(ReleaseDialog);
