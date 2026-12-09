/* Peer-to-peer link for duels against a friend over the internet.
   There is no game server: the two browsers connect directly (WebRTC data
   channel). To find each other they swap two codes by any means you like
   (chat, email, text): the host's invite code and the guest's reply code.
   Only small messages travel over the link: names, ratings, the baton's
   position (a few numbers ~30 times a second) and scores. Never video.

   Optional third party: to connect across the internet (not just on the same
   Wi-Fi), each browser asks a public STUN server what its internet address is.
   We use Google's (stun.l.google.com). No game data goes through it. */
(function () {
  const PREFIX = 'PODIUM-DUEL-1:';
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];

  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  async function pipe(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }

  async function encode(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') return PREFIX + 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw')));
    return PREFIX + 'j' + b64(raw);
  }
  async function decode(code) {
    code = String(code || '').replace(/\s+/g, '');
    if (!code.startsWith(PREFIX)) throw new Error('not a Podium duel code');
    const kind = code[PREFIX.length], body = unb64(code.slice(PREFIX.length + 1));
    const raw = kind === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
    return JSON.parse(new TextDecoder().decode(raw));
  }

  class Link {
    constructor(opts = {}) {
      this.useStun = opts.stun !== false;
      this.onmessage = null; this.onopen = null; this.onclose = null;
      this.state = 'new'; this.ch = null; this.pc = null;
    }
    _pc() {
      const pc = new RTCPeerConnection({ iceServers: this.useStun ? STUN : [] });
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && this.state === 'open') this._closed();
        if (pc.connectionState === 'failed' && this.state !== 'open') this._closed('failed');
      };
      this.pc = pc; return pc;
    }
    _wire(ch) {
      this.ch = ch;
      ch.onopen = () => { this.state = 'open'; this.onopen && this.onopen(); };
      ch.onclose = () => this._closed();
      ch.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } this.onmessage && this.onmessage(m); };
    }
    _closed(why) { if (this.state === 'closed') return; this.state = 'closed'; this.onclose && this.onclose(why); }
    // Wait until the browser has found its network routes (or give up after a few seconds).
    _gathered() {
      const pc = this.pc;
      if (pc.iceGatheringState === 'complete') return Promise.resolve();
      return new Promise((res) => {
        const done = () => { pc.removeEventListener('icegatheringstatechange', chk); res(); };
        const chk = () => { if (pc.iceGatheringState === 'complete') done(); };
        pc.addEventListener('icegatheringstatechange', chk);
        setTimeout(done, 5000);
      });
    }
    // Host: make the invite code.
    async host() {
      const pc = this._pc();
      this._wire(pc.createDataChannel('podium', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      await this._gathered();
      this.state = 'offered';
      return encode({ t: 'offer', sdp: pc.localDescription.sdp });
    }
    // Host: accept the friend's reply code.
    async accept(code) {
      const m = await decode(code);
      if (m.t !== 'answer') throw new Error('That is an invite code. Paste the reply code your friend sends back.');
      await this.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      this.state = 'connecting';
    }
    // Guest: take the invite code, make the reply code.
    async join(code) {
      const m = await decode(code);
      if (m.t !== 'offer') throw new Error('That is a reply code. Paste the invite code from the host.');
      const pc = this._pc();
      pc.ondatachannel = (e) => this._wire(e.channel);
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await this._gathered();
      this.state = 'connecting';
      return encode({ t: 'answer', sdp: pc.localDescription.sdp });
    }
    send(obj) { if (this.ch && this.ch.readyState === 'open') { try { this.ch.send(JSON.stringify(obj)); } catch (e) { /* closing */ } } }
    close() { try { this.send({ t: 'bye' }); } catch (e) { /* ignore */ } try { this.ch && this.ch.close(); this.pc && this.pc.close(); } catch (e) { /* ignore */ } this._closed(); }
  }

  window.Podium = window.Podium || {};
  window.Podium.Net = { Link, encode, decode, PREFIX };
})();
