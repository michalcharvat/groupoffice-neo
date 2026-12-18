import BlobField    from '../../../../../../../views/neo/src/form/BlobField.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The ZIP package of a release (classic go.form.FileField on `blobId`): core GO.form.BlobField whose
 * value goes to the server as the blob id string, as `MarketplaceServerRelease.blobId` stores it. upload(file) takes
 * a file dropped elsewhere (the release dialog) the same way as the chooser.
 *
 *     {module: PackageField, required: true}
 *
 * @class GO.community.marketplaceserver.form.PackageField
 * @extends GO.form.BlobField
 */
class PackageField extends BlobField {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.form.PackageField'
         * @protected
         */
        className: 'GO.community.marketplaceserver.form.PackageField',
        name     : 'blobId',
        labelText: t('Package (ZIP)'),
        accept   : '.zip,application/zip'
    }

    /**
     * @summary The blob id, null without a file.
     * @returns {String|null}
     */
    getSubmitValue() {
        return this.value?.id ?? null
    }

    /**
     * @summary Uploads a file as if it was chosen (a drop on the dialog).
     * @param {File} file
     * @returns {Promise<void>}
     */
    upload(file) {
        return this.onInputChange({files: [file]})
    }
}

export default Neo.setupClass(PackageField);
