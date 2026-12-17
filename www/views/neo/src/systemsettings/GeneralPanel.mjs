import Button        from '../button/Button.mjs';
import {download}    from '../download.mjs';
import HtmlEditor     from '../form/HtmlEditor.mjs';
import {fieldset}    from '../form/fieldset.mjs';
import LanguageCombo from '../form/LanguageCombo.mjs';
import client        from '../jmap/Client.mjs';
import {notifyError} from '../Notify.mjs';
import {t}           from '../Translate.mjs';
import SettingsPanel from './Panel.mjs';
import {checkField, hint, selectField, textField} from './fields.mjs';

/**
 * Fonts of the "PDF font" setting (core Settings::$pdfFont, TCPDF font names); '' picks one for the system language
 * @returns {Array[]} [[value, text]]
 */
export const PDF_FONTS = () => [
    ['', t('Automatic')],
    ['dejavusans', 'DejaVu Sans'],
    ['freesans', 'FreeSans'],
    ['freeserif', 'FreeSerif'],
    ['helvetica', 'Helvetica'],
    ['times', 'Times'],
    ['kozgopromedium', 'Kozuka Gothic - ' + t('Japanese')],
    ['kozminproregular', 'Kozuka Mincho - ' + t('Japanese')],
    ['stsongstdlight', 'STSong - ' + t('Chinese (Simplified)')],
    ['msungstdlight', 'MSung - ' + t('Chinese (Traditional)')],
    ['hysmyeongjostdmedium', 'HYSMyeongJo - ' + t('Korean')]
];

/**
 * "General" card of System settings (go.systemsettings.GeneralPanel): title, default
 * language (with the translation spreadsheet of the dev module), PDF font, URL, maintenance mode
 * and the login message.
 */
class GeneralPanel extends SettingsPanel {
    static config = {
        className   : 'GO.systemsettings.GeneralPanel',
        reloadOnSave: true
    }

    /**
     * @summary The fields of the general system settings.
     */
    createFields() {
        let me = this;

        return [
            fieldset(t('General'), [
                textField('title', t('Title')),
                hint(t('Used as page title and sender name for notifications')),
                {
                    ntype : 'container',
                    flex  : 'none',
                    layout: {ntype: 'hbox', align: 'center'},
                    items : [{module: LanguageCombo, name: 'settings.language', flex: 1}, {
                        module   : Button,
                        icon     : 'cloud_download',
                        reference: 'exportLanguage',
                        tooltip  : t('Download spreadsheet to translate'),
                        // the export is community/dev's (ExtJS shows the button without it, the call then fails)
                        hidden   : !client.hasCapability('go:community:dev'),
                        handler  : () => me.exportLanguage()
                    }]
                },
                hint(t('The language is automatically detected from the browser. If the language is not available then this language will be used.')),
                selectField('pdfFont', t('PDF font'), PDF_FONTS()),
                hint(t('Font of generated PDF files. Automatic uses a font with the characters of the system language, like Japanese or Chinese.')),
                textField('URL', t('URL')),
                hint(t('The full URL to GroupOffice.'))
            ]),
            fieldset(t('Login'), [
                checkField('maintenanceMode', t('Enable maintenance mode')),
                hint(t('When maintenance mode is enabled only administrators can login')),
                checkField('loginMessageEnabled', t('Enable login message'), {
                    listeners: {change: () => me.syncLoginMessage()}
                }),
                {
                    module   : HtmlEditor,
                    name     : 'settings.loginMessage',
                    reference: 'loginMessage',
                    labelText: t('Login message'),
                    height   : 200,
                    flex     : 'none'
                },
                hint(t('This message will show on the login screen'))
            ])
        ]
    }

    /**
     * @summary Downloads the translation spreadsheet (CSV) of the chosen language (community/dev Language/export).
     */
    async exportLanguage() {
        let me = this;

        me.isLoading = t('Exporting...');

        try {
            const {blobId} = await client.call('community/dev/Language/export', {language: await me.getSetting('language')});

            await download(me.windowId, client.apiUrl + 'download.php?blob=' + encodeURIComponent(blobId))
        } catch (e) {
            notifyError(me, e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    async onSettingsLoad(module) {
        await super.onSettingsLoad(module);
        this.syncLoginMessage()
    }

    /**
     * The message is edited while it is enabled
     * @protected
     */
    async syncLoginMessage() {
        const enabled = await this.getSetting('loginMessageEnabled');

        this.isDestroyed || (this.getReference('loginMessage').readOnly = !enabled)
    }
}

export default Neo.setupClass(GeneralPanel);
