// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {avatarColor, avatarHtml, avatarVdom, blobUrl, thumbUrl} = await import('../src/Format.mjs'),
      {default: client}                               = await import('../src/jmap/Client.mjs'),
      {contactAvatarHtml}                             = await import('../../../go/modules/community/addressbook/views/neo/util.mjs');

describe('GO avatar (avatarVdom / avatarHtml)', () => {
    let baseUrl;

    before(() => {baseUrl = client.baseUrl; client.baseUrl = '/go/'});
    after(() => {client.baseUrl = baseUrl});

    it('thumbUrl() is a square cropped thumbnail', () => {
        assert.equal(thumbUrl('a b'), '/go/api/thumb.php?blob=a%20b&w=64&h=64&zc=1');
        assert.equal(thumbUrl('x', 80), '/go/api/thumb.php?blob=x&w=80&h=80&zc=1');
        // width, height and crop (chat previews: 200 × 150 cropped, attachments 200 × 200 whole)
        assert.equal(thumbUrl('x', 200, 150), '/go/api/thumb.php?blob=x&w=200&h=150&zc=1');
        assert.equal(thumbUrl('x', 200, 200, false), '/go/api/thumb.php?blob=x&w=200&h=200&zc=0');
        assert.equal(thumbUrl('x', 200, 200, 0), '/go/api/thumb.php?blob=x&w=200&h=200&zc=0');
        assert.equal(thumbUrl('x', 200, 0, false), '/go/api/thumb.php?blob=x&w=200&h=0&zc=0');
    });

    it('blobUrl() encodes the id and adds inline and name', () => {
        assert.equal(blobUrl('a b&c'), '/go/api/download.php?blob=a%20b%26c');
        // module download routes keep working with their slashes encoded (download.php gets them decoded)
        assert.equal(blobUrl('core/moduleIcon/legacy/x'), '/go/api/download.php?blob=core%2FmoduleIcon%2Flegacy%2Fx');
        assert.equal(blobUrl('x', {inline: true}), '/go/api/download.php?blob=x&inline=1');
        assert.equal(blobUrl('x', {inline: true, name: 'a b.webm'}), '/go/api/download.php/a%20b.webm?blob=x&inline=1');
        assert.equal(blobUrl('x', {name: '..'}), '/go/api/download.php?blob=x');
        assert.equal(blobUrl('x', {name: '.'}), '/go/api/download.php?blob=x');
        assert.equal(blobUrl(null), null);
        assert.equal(blobUrl(''), null);
    });

    it('a photo wins over initials and icon', () => {
        assert.deepEqual(avatarVdom('Jan Smit', {blobId: 'b1', icon: 'business', cls: ['go-avatar-small']}),
            {tag: 'img', cls: ['go-avatar', 'go-avatar-small'], title: 'Jan Smit', alt: '', src: '/go/api/thumb.php?blob=b1&w=64&h=64&zc=1'});
        assert.equal(avatarHtml('A&B', [], {blobId: 'b"1', size: 80}),
            '<img class="go-avatar" title="A&amp;B" alt="" src="/go/api/thumb.php?blob=b%221&amp;w=80&amp;h=80&amp;zc=1">');
    });

    it('without a photo: initials on the name colour', () => {
        const v = avatarVdom('Jan Smit');

        assert.equal(v.tag, 'span');
        assert.equal(v.text, 'JS');
        assert.equal(v.style.backgroundColor, avatarColor('Jan Smit'));
        assert.equal(avatarHtml('<b>', ['go-avatar-small']),
            `<span class="go-avatar go-avatar-small" title="&lt;b&gt;" style="background-color:${avatarColor('<b>')}">B</span>`);
        assert.equal(avatarVdom(null).title, '');
        assert.match(avatarHtml('X', ['a"b']), /^<span class="go-avatar a&quot;b"/);
    });

    it('a given colour only when it is a hex colour, an icon replaces the initials', () => {
        assert.equal(avatarVdom('X', {color: 'e53935'}).style.backgroundColor, '#e53935');
        assert.equal(avatarVdom('X', {color: '#FFF'}).style.backgroundColor, '#FFF');
        assert.equal(avatarVdom('X', {color: 'red;background:url(x)'}).style.backgroundColor, avatarColor('X'));
        assert.deepEqual(avatarVdom('Acme', {icon: 'business'}).cn, [{tag: 'i', cls: ['go-icon'], text: 'business'}]);
        assert.match(avatarHtml('Acme', [], {icon: 'business'}), /><i class="go-icon">business<\/i><\/span>$/);
    });

    it('contactAvatarHtml(): photo at 80px, business icon for organizations, the contact colour', () => {
        assert.match(contactAvatarHtml({name: 'Ann', photoBlobId: 'p'}), /src="\/go\/api\/thumb.php\?blob=p&amp;w=80&amp;h=80/);
        assert.match(contactAvatarHtml({name: 'Acme', isOrganization: true, color: '00838F'}, ['go-avatar-small']),
            /^<span class="go-avatar go-avatar-small" title="Acme" style="background-color:#00838F"><i class="go-icon">business<\/i><\/span>$/);
        assert.match(contactAvatarHtml({name: 'Ann Lee'}), />AL<\/span>$/);
    });
});
