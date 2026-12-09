(() => {
  'use strict';

  const version = 1;
  const prefix = 'TSUZURI1.';
  const channelLabel = 'tsuzuri-lan-v1';
  const maxSdpLength = 32 * 1024;
  const maxCodeLength = 48 * 1024;
  const maxMessageLength = 16 * 1024 * 1024;
  const maxQueuedBytes = 32 * 1024 * 1024;
  const maxFrameLength = 16 * 1024;
  const highWaterMark = 512 * 1024;
  const lowWaterMark = 128 * 1024;
  const gatherTimeout = 12_000;
  const connectionTimeout = 30_000;
  const reconnectTimeout = 12_000;
  const closeGrace = 1_500;

  function transportError(code, cause) {
    return Object.assign(new Error(code, { cause }), { code });
  }

  function isLocalAddress(address) {
    if (/^[\w-]{1,63}\.local\.?$/i.test(address)) return true;
    const ipv4 = address.split('.');
    if (ipv4.length === 4 && ipv4.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) {
      const [first, second] = ipv4.map(Number);
      return first === 10 || first === 127 || (first === 169 && second === 254)
        || (first === 172 && second >= 16 && second <= 31)
        || (first === 192 && second === 168);
    }
    if (!/^[a-f\d:]{2,39}$/i.test(address)) return false;
    try {
      const canonical = new URL('http://[' + address + ']/').hostname;
      return canonical === '[::1]' || /^\[(fc|fd|fe[89ab])/i.test(canonical);
    } catch {
      return false;
    }
  }

  function isLocalCandidate(line) {
    const [, component, protocol, , address, port, attribute, type] = line.trim().split(/\s+/);
    return component === '1' && /^(udp|tcp)$/i.test(protocol)
      && /^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535
      && attribute === 'typ' && type === 'host' && isLocalAddress(address);
  }

  function localSdp(sdp) {
    if (typeof sdp !== 'string' || sdp.length > maxSdpLength) throw transportError('invalid-code');
    const lines = sdp.trimEnd().split(/\r?\n/).map((line) => line.trim());
    const media = lines.filter((line) => line.startsWith('m='));
    if (lines[0] !== 'v=0' || lines.some((line) => !/^[a-z]=[^\x00-\x1f]*$/.test(line))
      || media.length !== 1 || !media[0].startsWith('m=application ')) {
      throw transportError('invalid-code');
    }
    const local = lines.filter((line) => !/^a=candidate:/i.test(line) || isLocalCandidate(line));
    if (!local.some((line) => line.startsWith('a=candidate:'))) throw transportError('no-local-candidates');
    return local.join('\r\n') + '\r\n';
  }

  function encodeCode(kind, room, sdp) {
    const payload = new TextEncoder().encode(JSON.stringify({ version, kind, room, sdp: localSdp(sdp) }));
    const encoded = btoa(String.fromCharCode(...payload));
    return prefix + encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeCode(code, kind, expectedRoom) {
    if (typeof code !== 'string' || code.length > maxCodeLength * 2) throw transportError('invalid-code');
    const compact = code.replace(/\s+/g, '');
    const encoded = compact.slice(prefix.length);
    if (!compact.startsWith(prefix) || compact.length > maxCodeLength || !/^[\w-]+$/.test(encoded)) {
      throw transportError('invalid-code');
    }
    let data;
    try {
      const decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(decoded, (character) => character.charCodeAt(0)),
      ));
    } catch {
      throw transportError('invalid-code');
    }
    if (!data || data.version !== version || !/^[a-f\d]{32}$/.test(data.room)
      || typeof data.room !== 'string' || !['offer', 'answer'].includes(data.kind)) {
      throw transportError('invalid-code');
    }
    if (data.kind !== kind || (expectedRoom && expectedRoom !== data.room)) throw transportError('wrong-code');
    try {
      return { room: data.room, sdp: localSdp(data.sdp) };
    } catch {
      throw transportError('invalid-code');
    }
  }

  function gatherCandidates(connection, signal) {
    if (signal.aborted) return Promise.reject(transportError('closed'));
    if (connection.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // Some browsers keep gathering after usable host routes are already in the SDP.
        try {
          localSdp(connection.localDescription?.sdp);
        } catch (error) {
          finish(transportError('gathering-timeout', error));
          return;
        }
        finish();
      }, gatherTimeout);
      function finish(error) {
        clearTimeout(timer);
        connection.removeEventListener('icegatheringstatechange', onGather);
        signal.removeEventListener('abort', onClose);
        if (error) reject(error);
        else resolve();
      }
      function onGather() {
        if (connection.iceGatheringState === 'complete') finish();
      }
      function onClose() { finish(transportError('closed')); }
      signal.addEventListener('abort', onClose, { once: true });
      connection.addEventListener('icegatheringstatechange', onGather);
      onGather();
    });
  }

  window.createLanPeer = ({ onOpen, onMessage, onState, onError }) => {
    const lifetime = new AbortController();
    const outgoing = [];
    let incoming = [];
    let receivedBytes = 0;
    let queuedBytes = 0;
    let connection;
    let channel;
    let room;
    let role;
    let state = 'idle';
    let phase = 'idle';
    let hasOpened = false;
    let connectionTimer;
    let reconnectTimer;

    function changeState(next) {
      if (next === state) return;
      state = next;
      onState?.(next);
    }

    function resetReceive() {
      incoming = [];
      receivedBytes = 0;
    }

    function closeTransport(next, notifyPeer = false) {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      clearTimeout(connectionTimer);
      clearTimeout(reconnectTimer);
      outgoing.length = 0;
      queuedBytes = 0;
      resetReceive();
      const finish = () => {
        channel?.close();
        connection?.close();
      };
      if (notifyPeer && channel?.readyState === 'open') {
        try {
          channel.send(Uint8Array.of(2));
          // Give SCTP time to deliver the close notice before shutting down the connection.
          const timer = setTimeout(finish, closeGrace);
          channel.addEventListener('close', () => {
            clearTimeout(timer);
            finish();
          }, { once: true });
        } catch {
          finish();
        }
      } else {
        finish();
      }
      phase = next;
      changeState(next);
    }

    function fail(code) {
      if (lifetime.signal.aborted) return;
      closeTransport('failed');
      onError?.(transportError(code));
    }

    function drain() {
      if (lifetime.signal.aborted || channel?.readyState !== 'open') return;
      const frameLimit = Math.min(maxFrameLength, connection.sctp?.maxMessageSize || maxFrameLength);
      if (frameLimit < 2) {
        fail('channel-failed');
        return;
      }
      while (outgoing.length) {
        const entry = outgoing[0];
        const end = Math.min(entry.bytes.length, entry.offset + frameLimit - 1);
        const frameLength = end - entry.offset + 1;
        if (channel.bufferedAmount + frameLength > highWaterMark) return;
        const frame = new Uint8Array(frameLength);
        // The first byte marks continuation; the ordered channel keeps each message's frames together.
        frame[0] = end < entry.bytes.length ? 1 : 0;
        frame.set(entry.bytes.subarray(entry.offset, end), 1);
        try {
          channel.send(frame);
        } catch {
          fail('channel-failed');
          return;
        }
        entry.offset = end;
        if (end === entry.bytes.length) {
          queuedBytes -= entry.bytes.length;
          outgoing.shift();
        }
      }
    }

    function receive(data) {
      if (lifetime.signal.aborted) return;
      if (!(data instanceof ArrayBuffer) || data.byteLength < 1 || data.byteLength > maxFrameLength) {
        fail('protocol-error');
        return;
      }
      const frame = new Uint8Array(data);
      if (frame[0] === 2 && frame.length === 1) {
        closeTransport('closed');
        return;
      }
      const payload = frame.subarray(1);
      const more = frame[0] === 1;
      if ((!more && frame[0] !== 0) || (more && !payload.length)
        || receivedBytes + payload.length > maxMessageLength || incoming.length >= 4096) {
        fail('protocol-error');
        return;
      }
      if (more || incoming.length) {
        incoming.push(payload);
        receivedBytes += payload.length;
      }
      if (more) return;
      let message = payload;
      if (incoming.length) {
        message = new Uint8Array(receivedBytes);
        let offset = 0;
        for (const part of incoming) {
          message.set(part, offset);
          offset += part.length;
        }
        resetReceive();
      }
      onMessage?.(message);
    }

    function attachChannel(candidate) {
      if (channel || candidate.label !== channelLabel || !candidate.ordered
        || candidate.maxRetransmits != null || candidate.maxPacketLifeTime != null) {
        candidate.close();
        fail('protocol-error');
        return;
      }
      channel = candidate;
      channel.binaryType = 'arraybuffer';
      channel.bufferedAmountLowThreshold = lowWaterMark;
      channel.addEventListener('bufferedamountlow', drain);
      channel.addEventListener('message', (event) => receive(event.data));
      channel.addEventListener('error', () => fail('channel-failed'));
      channel.addEventListener('close', () => closeTransport('closed'));
      channel.addEventListener('open', () => {
        if (lifetime.signal.aborted || hasOpened) return;
        hasOpened = true;
        phase = 'connected';
        clearTimeout(connectionTimer);
        changeState('connected');
        onOpen?.();
        drain();
      });
    }

    function observeConnection() {
      if (lifetime.signal.aborted) return;
      switch (connection.connectionState) {
        case 'connected':
          clearTimeout(reconnectTimer);
          if (hasOpened) changeState('connected');
          break;
        case 'disconnected':
          if (!hasOpened) break;
          changeState('disconnected');
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => fail('connection-timeout'), reconnectTimeout);
          break;
        case 'failed':
          if (role === 'offer' || hasOpened) fail('connection-failed');
          else if (phase === 'waiting') changeState('reply-expired');
          break;
        case 'closed':
          closeTransport('closed');
          break;
      }
    }

    function ensureOpen() {
      if (lifetime.signal.aborted) throw transportError('closed');
    }

    function start(kind, roomId) {
      ensureOpen();
      if (phase !== 'idle') throw transportError('not-ready');
      if (!window.RTCPeerConnection || !window.crypto?.getRandomValues) throw transportError('unsupported');
      try {
        connection = new RTCPeerConnection({ iceServers: [] });
      } catch {
        throw transportError('unsupported');
      }
      role = kind;
      room = roomId;
      phase = 'gathering';
      connection.addEventListener('connectionstatechange', observeConnection);
      connection.addEventListener('datachannel', ({ channel: incomingChannel }) => attachChannel(incomingChannel));
      changeState('gathering');
    }

    async function finishDescription(description) {
      await connection.setLocalDescription(description);
      await gatherCandidates(connection, lifetime.signal);
      ensureOpen();
      const code = encodeCode(description.type, room, connection.localDescription.sdp);
      phase = 'waiting';
      changeState(role === 'answer' && connection.connectionState === 'failed' ? 'reply-expired' : 'waiting');
      return code;
    }

    function operationError(error) {
      if (lifetime.signal.aborted) return transportError('closed');
      const code = typeof error?.code === 'string' ? error.code : 'connection-failed';
      closeTransport('failed');
      return transportError(code, error);
    }

    async function offer() {
      const roomId = window.crypto?.getRandomValues
        ? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
        : '';
      start('offer', roomId);
      try {
        attachChannel(connection.createDataChannel(channelLabel, { ordered: true }));
        return await finishDescription(await connection.createOffer());
      } catch (error) {
        throw operationError(error);
      }
    }

    async function answer(invitation) {
      const { room: roomId, sdp } = decodeCode(invitation, 'offer');
      start('answer', roomId);
      try {
        await connection.setRemoteDescription({ type: 'offer', sdp });
        return await finishDescription(await connection.createAnswer());
      } catch (error) {
        throw operationError(error);
      }
    }

    async function connect(response) {
      ensureOpen();
      if (role !== 'offer' || phase !== 'waiting') throw transportError('not-ready');
      const { sdp } = decodeCode(response, 'answer', room);
      phase = 'connecting';
      changeState('connecting');
      try {
        await connection.setRemoteDescription({ type: 'answer', sdp });
        ensureOpen();
      } catch (error) {
        if (!lifetime.signal.aborted && connection.signalingState === 'have-local-offer') {
          phase = 'waiting';
          changeState('waiting');
          throw transportError('invalid-code', error);
        }
        throw operationError(error);
      }
      if (!hasOpened) {
        connectionTimer = setTimeout(() => {
          const routeReady = ['connected', 'completed'].includes(connection.iceConnectionState);
          fail(routeReady ? 'data-channel-timeout' : 'connection-timeout');
        }, connectionTimeout);
      }
    }

    function send(bytes) {
      if (channel?.readyState !== 'open' || lifetime.signal.aborted) throw transportError('not-ready');
      if (!(bytes instanceof Uint8Array) || bytes.length > maxMessageLength) throw transportError('message-too-large');
      if (queuedBytes + bytes.length > maxQueuedBytes || outgoing.length >= 4096) throw transportError('queue-full');
      outgoing.push({ bytes: bytes.slice(), offset: 0 });
      queuedBytes += bytes.length;
      drain();
    }

    return { offer, answer, connect, send, close: () => closeTransport('closed', true) };
  };

  window.checkLanConnection = async (signal) => {
    let host;
    let guest;
    let timer;
    let abort;
    const sample = Uint8Array.of(1);

    try {
      await new Promise((resolve, reject) => {
        abort = () => reject(transportError('closed'));
        if (signal.aborted) {
          abort();
          return;
        }
        signal.addEventListener('abort', abort, { once: true });
        timer = setTimeout(() => reject(transportError('connection-timeout')), 2 * gatherTimeout + connectionTimeout);
        host = window.createLanPeer({
          onOpen() {
            try { host.send(sample); } catch (error) { reject(error); }
          },
          onMessage(data) {
            if (data.length === sample.length && data[0] === sample[0]) resolve();
            else reject(transportError('protocol-error'));
          },
          onError: reject,
        });
        guest = window.createLanPeer({
          onMessage(data) {
            try { guest.send(data); } catch (error) { reject(error); }
          },
          onError: reject,
        });
        host.offer().then(guest.answer).then(host.connect).catch(reject);
      });
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      guest?.close();
      host?.close();
    }
  };
})();
