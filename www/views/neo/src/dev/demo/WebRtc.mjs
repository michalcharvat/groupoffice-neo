import Button from '../../button/Button.mjs';
import Video  from '../../component/Video.mjs';
import Page, {code, h3, output, p} from './Page.mjs';
import {t}    from '../../Translate.mjs';
import webRtc from '../../WebRtc.mjs';

/**
 * @summary Dev demo: GO.WebRtc with two peer connections in one window (loopback). Peer 'a' offers, peer 'b'
 * answers, the ICE candidates of one go to the other: the camera comes back through both connections, without a
 * second user, a signalling server or a TURN server.
 * @class GO.dev.demo.WebRtc
 * @extends GO.dev.demo.Page
 */
class WebRtc extends Page {
    static config = {
        className: 'GO.dev.demo.WebRtc',
        heading  : 'WebRTC'
    }

    /**
     * Removes the event listeners of the running call
     * @member {Function[]} offs=[]
     */
    offs = []
    /**
     * Token of the running call (capture()), null without one
     * @member {Number|null} token=null
     */
    token = null
    /**
     * Whether start() runs: a second Start click meanwhile is ignored, so one start creates the peers
     * @member {Boolean} starting=false
     */
    starting = false
    /**
     * @member {Boolean} muted=false
     */
    muted = false
    /**
     * @member {Boolean} cameraOff=false
     */
    cameraOff = false

    /**
     * @summary Text, the API example, the videos and the buttons (Share screen works after Start)
     * @returns {Object[]}
     */
    pageItems() {
        const me = this;

        return [
            p(t('The browser window that captures owns the call: GO.main.addon.WebRtc keeps the streams and the peer connections there, the App worker gets SDP strings, ICE candidates as objects and events. ICE servers are data the module gives; this demo uses none (host candidates).')),
            code(`const {token} = await WebRtc.capture({windowId: me.windowId});

await WebRtc.createPeer(userId, iceServers);   // [{urls: 'turn:…', username, credential}]
const offer = await WebRtc.createOffer(userId); // SDP string, signalled to the other side
await WebRtc.setRemoteDescription(userId, 'answer', answer);

WebRtc.on('iceCandidate', ({key, candidate}) => signal(key, candidate));  // {candidate, sdpMid, sdpMLineIndex}
WebRtc.addIceCandidate(userId, candidate);    // queued until the remote description is set
WebRtc.on('connectionState', ({key, state}) => …);
WebRtc.on('track', ({key, kind}) => …);       // {module: Video, stream: key}
WebRtc.closePeer(userId);                     // closePeer(): all; stop(): everything

await WebRtc.videoInputCount();               // switch button only with 2+
await WebRtc.switchCamera();                  // next camera, camera off stays
await WebRtc.bindScreenShare(button.id);      // the addon handles the click (user activation)
WebRtc.on('screenShareEnded', ({trackId, reason}) => …); // 'stopped' or 'ended' (browser); trackId: the share`),
            h3(t('Try it')),
            {
                ntype : 'container',
                layout: {ntype: 'hbox', align: 'center'},
                cls   : ['go-gap-sm'],
                style : {flexWrap: 'wrap'},
                items : [
                    {module: Button, ui: 'secondary', text: t('Start'),               handler: () => me.start()},
                    {module: Button, ui: 'secondary', text: t('Mute') + ' / ' + t('Unmute'), handler: () => me.toggle('audio')},
                    {module: Button, ui: 'secondary', text: t('Camera off') + ' / on', handler: () => me.toggle('video')},
                    {module: Button, ui: 'secondary', text: t('Switch camera'),       handler: () => me.switchCamera()},
                    // no handler: the addon listens to its clicks (bindScreenShare)
                    {module: Button, ui: 'secondary', text: t('Share screen'),        id: me.id + '-share'},
                    {module: Button, ui: 'secondary', text: t('Close') + ' b',         handler: () => me.running() && webRtc.closePeer('b')},
                    {module: Button, ui: 'secondary', text: t('Hang up'),             handler: () => me.running() && webRtc.stop('stopped', me.token)}
                ]
            },
            {
                ntype : 'container',
                layout: {ntype: 'hbox', align: 'stretch'},
                // the PiP video is positioned inside
                cls   : ['go-gap-sm'],
                style : {height: '300px', position: 'relative'},
                items : [
                    // loopback: the remote audio is the own microphone
                    {module: Video, stream: 'a', muted: true, flex: 1},
                    {module: Video, stream: 'b', muted: true, flex: 1},
                    {module: Video, stream: 'local', muted: true, mirror: true, pip: true}
                ]
            },
            p(t('Left: what peer a receives from b, right: what b receives from a, overlay: the local capture.')),
            output()
        ]
    }

    /**
     * @summary Whether the singleton's session is this page's call (not another window's or none)
     * @returns {Boolean}
     */
    running() {
        return this.token !== null && this.token === webRtc.token
    }

    /**
     * @summary Captures, opens peers a and b and connects them through each other
     * @returns {Promise<void>}
     */
    async start() {
        const me = this;

        if (!me.starting) {
            me.starting = true;

            try {
                await me.connect()
            } finally {
                me.starting = false
            }
        }
    }

    /**
     * @summary The body of start()
     * @returns {Promise<void>}
     */
    async connect() {
        const me     = this,
              result = await webRtc.capture({windowId: me.windowId});

        // left while the permission prompt was open
        if (me.isDestroyed) {
            result.ok && webRtc.stop('stopped', result.token);
            return
        }

        if (!result.ok) {
            me.log(result.code + ': ' + webRtc.errorText(result.code));
            return
        }

        me.listen(result.token);

        const cameras = await webRtc.videoInputCount(),
              share   = me.running() && await webRtc.bindScreenShare(me.id + '-share');

        // hung up meanwhile: leave the peers to the running call
        if (me.isDestroyed || !me.running() || me.token !== result.token) {
            return
        }

        me.log('cameras ' + cameras + ', screen share ' + (share ? 'bound' : 'not supported'));

        const ok = await webRtc.createPeer('a', []) && await webRtc.createPeer('b', []),
              offer = ok && await webRtc.createOffer('a');

        me.log('offer ' + (offer ? offer.length + ' bytes' : 'failed'));

        const answer = offer && await webRtc.setRemoteDescription('b', 'offer', offer) && await webRtc.createAnswer('b');

        me.log('answer ' + (answer ? answer.length + ' bytes' : 'failed'));

        answer && me.log('remote answer ' + (await webRtc.setRemoteDescription('a', 'answer', answer) ? 'set' : 'failed'))
    }

    /**
     * @summary Hands the ICE candidates of one peer to the other and logs the events of the call
     * @param {Number} token
     */
    listen(token) {
        const me = this;

        if (me.token === token) {
            return
        }

        me.unlisten();
        me.token = token;

        let candidates = 0;

        me.offs = [
            webRtc.on('iceCandidate', ({key, candidate}) => {
                candidates++ || me.log(`iceCandidate ${key}: sdpMid ${candidate.sdpMid}, sdpMLineIndex ${candidate.sdpMLineIndex}`);
                webRtc.addIceCandidate(key === 'a' ? 'b' : 'a', candidate)
            }),
            webRtc.on('track',           ({key, kind})  => me.log(`track ${key}: ${kind}`)),
            webRtc.on('connectionState', ({key, state}) => me.log(`connectionState ${key}: ${state} (${candidates} candidates)`)),
            webRtc.on('trackEnded',      ({kind})       => me.log(`trackEnded ${kind}`)),
            webRtc.on('screenShareStarted', ({trackId, failed}) => me.log('screenShareStarted ' + trackId + (failed ? ', not seen by ' + failed.join(', ') : ''))),
            webRtc.on('screenShareEnded',   ({trackId, reason, failed}) => me.log('screenShareEnded ' + trackId + ' ' + reason + (failed ? ', refused by ' + failed.join(', ') : ''))),
            webRtc.on('screenShareFailed',  ({code})    => me.log('screenShareFailed ' + code)),
            webRtc.on('ended',           ({reason})     => {me.log('ended ' + reason); me.unlisten()})
        ]
    }

    /**
     * @summary Removes the listeners of the call
     */
    unlisten() {
        this.offs.forEach(off => off());
        this.offs  = [];
        this.token = null
    }

    /**
     * @summary Switches to the next camera
     * @returns {Promise<void>}
     */
    async switchCamera() {
        if (this.running()) {
            const result = await webRtc.switchCamera();

            this.log('switchCamera ' + (result.ok ? 'ok' : result.code) + (result.failed ? ', refused by ' + result.failed.join(', ') : ''))
        }
    }

    /**
     * @summary Mutes / unmutes or turns the camera off / on
     * @param {String} kind 'audio' or 'video'
     * @returns {Promise<void>}
     */
    async toggle(kind) {
        if (!this.running()) {
            return
        }

        const me  = this,
              off = kind === 'audio' ? (me.muted = !me.muted) : (me.cameraOff = !me.cameraOff);

        me.log(`${kind} ${off ? 'off' : 'on'}: ` + await webRtc.setTrackEnabled(kind, !off))
    }

    destroy(...args) {
        this.running() && webRtc.stop('stopped', this.token);
        this.unlisten();
        super.destroy(...args)
    }
}

export default Neo.setupClass(WebRtc);
