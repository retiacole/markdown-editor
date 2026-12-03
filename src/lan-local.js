(() => {
  'use strict';

  const protocol = 'tsuzuri-local-v1';
  const guestToken = /^#tsuzuri-local-v1=([a-f0-9]{32})$/.exec(location.hash)?.[1];
  const targetOrigin = location.protocol === 'file:' ? '*' : location.origin;
  const maxMessageLength = 16 * 1024 * 1024;
  const handshakeTimeout = 15_000;

  window.isLocalLanPage = !!guestToken;
  window.isLocalLanGuest = !!guestToken && !!window.opener && !window.opener.closed;

  function transportError(code) {
    return Object.assign(new Error(code), { code });
  }

  function checkSupport() {
    if (typeof MessageChannel !== 'function' || !window.crypto?.getRandomValues || targetOrigin === 'null') {
      throw transportError('unsupported');
    }
  }

  function isBootstrap(event, expectedWindow, token, type) {
    // File URLs need a wildcard target origin. Bind both directions to the
    // specific opened window and a fresh token, then transfer a private port.
    return event.source === expectedWindow
      && (targetOrigin === '*' || event.origin === targetOrigin)
      && event.data?.protocol === protocol && event.data.token === token && event.data.type === type;
  }

  function createTransport(remoteWindow, { onOpen, onMessage, onState, onError }) {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let port;
    let opened = false;

    function finish(state, notifyPeer = false) {
      if (signal.aborted) return;
      lifetime.abort();
      clearTimeout(timeout);
      clearInterval(watchWindow);
      if (notifyPeer) port?.postMessage({ type: 'close' });
      port?.close();
      onState?.(state);
    }

    function fail(code) {
      if (signal.aborted) return;
      finish('failed', true);
      onError?.(transportError(code));
    }

    const timeout = setTimeout(() => fail('connection-timeout'), handshakeTimeout);
    const watchWindow = setInterval(() => {
      if (remoteWindow.closed) finish('closed');
    }, 1000);
    window.addEventListener('pagehide', () => finish('closed', true), { once: true, signal });
    queueMicrotask(() => {
      if (!signal.aborted) onState?.('connecting');
    });

    function attach(candidate, role) {
      port = candidate;
      port.addEventListener('message', ({ data }) => {
        if (signal.aborted) return;
        if (data?.type === 'close') {
          finish('closed');
          return;
        }
        if (!opened) {
          const expected = role === 'host' ? 'ready' : 'accept';
          if (data?.type !== expected) {
            fail('protocol-error');
            return;
          }
          if (role === 'host') port.postMessage({ type: 'accept' });
          opened = true;
          clearTimeout(timeout);
          onState?.('connected');
          onOpen?.();
          return;
        }
        if (data?.type !== 'update' || !(data.bytes instanceof Uint8Array) || data.bytes.length > maxMessageLength) {
          fail('protocol-error');
          return;
        }
        onMessage?.(data.bytes);
      }, { signal });
      port.addEventListener('messageerror', () => fail('protocol-error'), { signal });
      port.start();
      if (role === 'guest') port.postMessage({ type: 'ready' });
    }

    const peer = {
      send(bytes) {
        if (!opened || signal.aborted) throw transportError('not-ready');
        if (!(bytes instanceof Uint8Array) || bytes.length > maxMessageLength) throw transportError('message-too-large');
        port.postMessage({ type: 'update', bytes });
      },
      close() { finish('closed', true); },
    };
    return { signal, attach, fail, peer };
  }

  window.createLocalLanHost = (callbacks) => {
    checkSupport();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const url = new URL(location.href);
    url.hash = protocol + '=' + token;
    const child = window.open(url.href, '_blank');
    if (!child) throw transportError('popup-blocked');
    const transport = createTransport(child, callbacks);

    function acceptHello(event) {
      if (!isBootstrap(event, child, token, 'hello')) return;
      window.removeEventListener('message', acceptHello);
      const channel = new MessageChannel();
      transport.attach(channel.port1, 'host');
      try {
        child.postMessage({ protocol, token, type: 'port' }, targetOrigin, [channel.port2]);
      } catch {
        channel.port2.close();
        transport.fail('connection-failed');
      }
    }
    window.addEventListener('message', acceptHello, { signal: transport.signal });
    return transport.peer;
  };

  window.createLocalLanGuest = (callbacks) => {
    checkSupport();
    const host = window.opener;
    if (!guestToken || !host || host.closed) throw transportError('not-ready');
    const transport = createTransport(host, callbacks);

    function releaseOpener() {
      if (window.opener === host) window.opener = null;
    }

    function acceptPort(event) {
      if (event.ports.length !== 1 || !isBootstrap(event, host, guestToken, 'port')) return;
      window.removeEventListener('message', acceptPort);
      releaseOpener();
      transport.attach(event.ports[0], 'guest');
    }
    transport.signal.addEventListener('abort', releaseOpener, { once: true });
    window.addEventListener('message', acceptPort, { signal: transport.signal });
    try {
      host.postMessage({ protocol, token: guestToken, type: 'hello' }, targetOrigin);
    } catch {
      queueMicrotask(() => transport.fail('connection-failed'));
    }
    return transport.peer;
  };
})();
