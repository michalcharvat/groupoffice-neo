# S/MIME: component map 6.8 → 26 → neo

Ported by component, as notes (`go/modules/community/notes/views/neo/PORTING.md`, the reference). S/MIME is a
legacy module: its classic client is the ExtJS in the module root (`*.js`), the same files in 6.8 and 26; it has no
GOUI client. It extends the e-mail client through its extension points (`docs/neo-email-module.md`).

| 6.8 / 26 ExtJS | neo (`views/neo`) | Used by (neo) |
|---|---|---|
| `PluginAccountDialog.js` (`GO.email.AccountDialog` override: SMIME tab) | `Index.mjs` `emailAccountDialogCards` ("Always sign messages"), `view/CertificatesPanel.mjs` `GO.legacy.smime.CertificatesPanel` | e-mail AccountDialog |
| `PluginAccountDialog.js` upload window | `view/UploadDialog.mjs` `GO.legacy.smime.UploadDialog` | CertificatesPanel |
| `PluginEmailComposer.js` (incl. `sendfailure`: password lost from the session, 4011) | `view/composerPlugin.mjs` (`emailComposerPlugins`, `sendFailure` asks again and sends) | e-mail ComposerWindow |
| `PluginMessagePanel.js` | `view/messagePlugin.mjs` (`emailMessagePanelPlugins`), `view/SmimeBar.mjs` `GO.legacy.smime.SmimeBar` | e-mail MessagePanel |
| `AttachmentContextMenuOverride.js` | `view/messagePlugin.mjs` `attachmentMenuItems` | e-mail MessagePanel attachments |
| `GO.dialog.PasswordDialog` (core, in PluginEmailComposer and `GO.email.MessagePanel`) | `view/askPassword.mjs` (core `PasswordPrompt`) | composerPlugin, messagePlugin |
| `CertificateDetailWindow.js` | `view/CertificateDetailWindow.mjs` `GO.legacy.smime.CertificateDetailWindow` | messagePlugin (Verify), PublicCertsDialog |
| `PublicCertsGrid.js` (`PublicCertsGrid`, `PublicCertsWindow`) | `view/PublicCertsDialog.mjs` `GO.legacy.smime.PublicCertsDialog` | e-mail ⋮ menu (`emailMenuItems`) |
| `PublicCertsGrid.js` `uploadCert` (file + `window.prompt`) | `view/ImportDialog.mjs` `GO.legacy.smime.ImportDialog` | PublicCertsDialog |
| `PublicCertsGrid.js` `GO.email.MessagesGrid` override (menu item) | `Index.mjs` `emailMenuItems` | e-mail ⋮ menu |
| `GO.smime.checkCert`, `GO.smime.passwordsInSession` | `api.mjs` `checkCert()`, `hasPassword()` | messagePlugin, composerPlugin |

## Decisions

- **One certificate password prompt.** The composer (before sending) and the message view (to decrypt) asked the
  same question with the same texts inline; both call `askPassword()` now. No visible change.
- **Grid and window in one dialog.** `PublicCertsGrid` has one host, `PublicCertsWindow`; neo has one
  `PublicCertsDialog` with the list.
- **Plugins, not overrides.** The ExtJS overrides of e-mail classes are the e-mail extension points in neo
  (`emailAccountDialogCards`, `emailComposerPlugins`, `emailMessagePanelPlugins`, `emailMenuItems`), registered in
  `Index.mjs`.
