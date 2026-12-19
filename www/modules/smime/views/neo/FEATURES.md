# S/MIME: feature checklist and e2e coverage

`PORTING.md` maps components; this file lists **behaviours** of the classic client (26 ExtJS) and neo, and the test
that asserts each (coverage card M05, `docs/neo-test-coverage.md`). Legend as in the e-mail module's `FEATURES.md`:
✓ an e2e test asserts it through the UI and the server's end state; ◐ part of it; ✗ no test yet.

The specs run on the Dovecot of the e-mail module's `e2e/dovecot/`, each test in an e-mail account of its own; the
certificates are made by the spec (openssl).

| # | behaviour | test | |
|---|---|---|---|
| 1 | Account dialog "SMIME settings": "Always sign" needs a certificate; upload a PKCS#12 certificate, listed and on the server; Always sign saved | smimeCertificates: "upload a certificate, always sign ..." | ✓ |
| 2 | Account dialog: download and delete the certificate | — | ✗ |
| 3 | Composer: a new message is signed (options menu shows Sign checked), sending asks the certificate password once | smimeCertificates: "upload a certificate ..." | ✓ |
| 4 | Composer: encrypt (needs the recipients' public certificates), the password lost from the session (4011) asks again | — | ✗ |
| 5 | Message pane: the "digitally signed" bar of a signed message, Verify shows the certificate | smimeCertificates: "upload a certificate ..." (the bar and a Verify answer; the verdict and the certificate window not asserted) | ◐ |
| 6 | Message pane: an encrypted message asks the password and decrypts; attachment menu imports a certificate | — | ✗ |
| 7 | E-mail menu "Public SMIME certificates": import a certificate for an address, its details, delete it on the server | smimeCertificates: "public certificates ..." | ✓ |
