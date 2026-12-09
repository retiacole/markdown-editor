(() => {
  'use strict';

  const editor = window.markdownEditor;
  const { text: t } = window.editorI18n;
  const dialog = document.querySelector('#lan-dialog');
  const launcher = document.querySelector('#lan-button');
  const indicator = launcher.querySelector('.lan-indicator');
  const choices = document.querySelector('#lan-start');
  const createButton = document.querySelector('#lan-create');
  const joinButton = document.querySelector('#lan-join');
  const testButton = document.querySelector('#lan-test');
  const testStatus = document.querySelector('#lan-test-status');
  const localOption = document.querySelector('#lan-local-option');
  const openLocal = document.querySelector('#lan-open-local');
  const status = document.querySelector('#lan-status');
  const error = document.querySelector('#lan-error');
  const file = document.querySelector('#lan-file');
  const fileName = document.querySelector('#lan-file-name');
  const output = document.querySelector('#lan-output');
  const outputLabel = document.querySelector('#lan-outgoing-label');
  const outputHelp = document.querySelector('#lan-outgoing-help');
  const outgoing = document.querySelector('#lan-outgoing');
  const copy = document.querySelector('#lan-copy');
  const refreshReply = document.querySelector('#lan-refresh-reply');
  const copyFeedback = document.querySelector('#lan-copy-feedback');
  const input = document.querySelector('#lan-input');
  const inputLabel = document.querySelector('#lan-incoming-label');
  const incoming = document.querySelector('#lan-incoming');
  const apply = document.querySelector('#lan-apply');
  const footer = document.querySelector('#lan-footer');
  const reset = document.querySelector('#lan-reset');
  const returnForm = document.querySelector('#lan-return');
  const done = document.querySelector('#lan-done');

  const messages = {
    unsupported: [
      'このブラウザでは共同編集の接続を開始できません。',
      'This browser cannot start a collaboration connection.',
    ],
    'invalid-code': [
      'コードを読み取れません。メールからコード全体をコピーしてください。',
      'Could not read the code. Copy the entire code from the email.',
    ],
    'wrong-code': [
      '今回の招待に対応するコードを貼り付けてください。',
      'Paste the code that belongs to this invitation.',
    ],
    'not-ready': [
      '接続の準備が完了していません。画面の案内を確認してください。',
      'The connection is still being prepared. Check the instructions above.',
    ],
    'gathering-timeout': [
      'LANの接続情報を取得できませんでした。同じLANに接続してから再試行してください。',
      'Could not gather connection details. Check that both devices are on the same LAN and try again.',
    ],
    'no-local-candidates': [
      'ブラウザからLANの接続先を取得できませんでした。ブラウザとOSのローカルネットワークへのアクセス設定を確認してください。',
      'The browser provided no LAN connection details. Check local network access in your browser and system settings.',
    ],
    'connection-timeout': [
      'コード交換後にLANの接続を確立できず、タイムアウトしました。両方の端末で同じLANとブラウザのローカルネットワークへのアクセス設定を確認してください。',
      'The codes were exchanged, but the LAN connection timed out. Check that both devices are on the same LAN and that the browsers have local network access.',
    ],
    'data-channel-timeout': [
      'LANの経路は見つかりましたが、共同編集用の通信を開始できませんでした。新しい招待と応答で試してください。',
      'A LAN route was found, but the editing connection did not open. Try again with a new invitation and reply.',
    ],
    'popup-blocked': [
      '2枚目を開けませんでした。このHTMLのポップアップを許可して試してください。',
      'Could not open the second tab. Allow pop-ups for this HTML and try again.',
    ],
    'local-connection-timeout': [
      '2枚目の画面と接続できませんでした。開いた画面がこのエディタを表示しているか確認してください。',
      'Could not connect to the second tab. Check that it opened this editor.',
    ],
    'document-closed': [
      '共有していたタブを閉じたため共同編集を終了しました。',
      'Collaboration ended because the shared tab was closed.',
    ],
    'missing-document': [
      '共有するファイルが見つかりません。ファイルを開いて招待し直してください。',
      'The file to share could not be found. Open it and create another invitation.',
    ],
    'message-too-large': [
      '共有するデータが大きすぎます。小さいファイルで試してください。',
      'The shared update is too large. Try with a smaller document.',
    ],
    'sync-failed': [
      '文書を同期できませんでした。保存してから招待し直してください。',
      'Could not sync the document. Save your copy and start another invitation.',
    ],
    closed: [
      '相手との接続が終了しました。',
      'The connection to the other person ended.',
    ],
    'connection-failed': [
      '接続できませんでした。同じLANに接続して、新しい招待で試してください。',
      'Could not connect. Check that both devices are on the same LAN and start a new invitation.',
    ],
  };
  const states = {
    gathering: ['接続コードを準備しています…', 'Preparing the connection code…'],
    connecting: ['接続を確立しています…', 'Establishing the connection…'],
    connected: ['接続しました。この画面を閉じて一緒に編集できます。', 'Connected. Close this dialog to edit together.'],
    'reply-expired': ['ブラウザが接続待ちを打ち切りました。招待側が応答コードをまだ使っていなければ、ここで作り直せます。',
      'The browser stopped waiting to connect. If the host has yet to apply the reply code, you can create a new one here.'],
    disconnected: ['接続が一時的に途切れています。', 'The connection has been interrupted.'],
    ended: ['共同編集を終了しました。', 'Collaboration ended.'],
  };

  let role = null;
  let current = null;
  let busy = false;
  let ready = false;
  let sentResponse = false;
  let connectionState = 'idle';
  let problem;
  let copyState;
  let connectionTest;
  let testResult;
  const supported = typeof window.RTCPeerConnection === 'function';
  const localSupported = typeof window.MessageChannel === 'function' && typeof window.crypto?.getRandomValues === 'function';

  function render() {
    const host = role === 'host';
    const guest = role === 'guest';
    const local = Boolean(current?.local);
    const hasCode = outgoing.value.length > 0;
    const awaitingResponse = host && hasCode && !sentResponse;
    const awaitingInvitation = guest && !hasCode;
    const expired = guest && !local && hasCode && connectionState === 'reply-expired';
    const connected = ready && connectionState === 'connected';
    choices.hidden = role !== null;
    createButton.disabled = !supported;
    joinButton.disabled = !supported;
    testButton.hidden = !supported;
    testButton.disabled = Boolean(connectionTest);
    localOption.hidden = !localSupported;
    input.hidden = local || ready || (!awaitingResponse && !awaitingInvitation);
    output.hidden = local || ready || !hasCode;
    copy.disabled = expired;
    refreshReply.hidden = !expired;
    apply.disabled = busy;
    incoming.readOnly = busy;
    footer.hidden = role === null;
    returnForm.hidden = !ready;
    indicator.hidden = !connected;
    launcher.dataset.state = connected ? 'connected' : 'idle';
    launcher.title = connected ? t('共同編集中', 'Collaboration connected') : t('LANで共同編集', 'Collaborate over LAN');

    outputLabel.textContent = host ? t('招待コード', 'Invitation code') : t('応答コード', 'Reply code');
    outputHelp.textContent = expired ? t('招待側がこの応答コードですでに接続を試した場合は、新しい招待からやり直してください。',
      'If the host already tried to connect with this reply code, start with a new invitation.') : host
      ? t('コードをメールで送り、応答を貼り付けるまでこのタブを開いておいてください。',
        'Email this code. Keep this tab open until you paste the reply.')
      : t('応答コードを招待した人へメールで返信してください。接続するまでこのタブを開いておいてください。',
        'Email this reply code back to your host and keep this tab open until you connect.');
    inputLabel.textContent = host ? t('メールで届いた応答コード', 'Reply code from the email')
      : t('メールで届いた招待コード', 'Invitation code from the email');
    incoming.placeholder = t('コード全体をここに貼り付け', 'Paste the entire code here');
    apply.textContent = host ? t('応答コードで接続', 'Connect with reply code') : t('応答コードを作成', 'Create reply code');
    reset.textContent = ready ? t('接続を終了', 'End connection') : t('取り消す', 'Cancel');
    file.hidden = !current?.name;
    fileName.textContent = current?.name || '';

    status.dataset.state = connected ? 'connected' : connectionState === 'connected' ? 'connecting' : connectionState;
    if (local && !ready && connectionState === 'connecting') {
      status.textContent = t('同じブラウザの画面を接続しています…', 'Connecting the two tabs in this browser…');
    } else if (awaitingResponse && !busy) {
      status.textContent = t('応答コードを待っています。', 'Waiting for a reply code.');
    } else if (guest && hasCode && !ready && connectionState === 'waiting') {
      status.textContent = t('応答コードを返信して、招待した人が接続するまで待ちます。', 'Send the reply code and wait for the host to connect.');
    } else if (connectionState === 'connected' && !ready) {
      status.textContent = t('共有文書を同期しています…', 'Syncing the shared document…');
    } else {
      const message = states[connectionState];
      status.textContent = message ? t(...message) : '';
    }

    const issue = problem || (supported || localSupported ? undefined : 'unsupported');
    error.dataset.code = issue || '';
    error.hidden = !issue;
    error.textContent = issue ? t(...(messages[issue] || messages['connection-failed'])) : '';
    copyFeedback.hidden = expired || !copyState;
    copyFeedback.textContent = copyState === 'copied' ? t(
      'コピーしました。メールに貼り付けられます。', 'Copied. Paste the code into your email.',
    ) : copyState ? t(
      'コードを選択しました。コピー操作でメールに貼り付けてください。',
      'Code selected. Copy it and paste it into your email.',
    ) : '';
    testStatus.textContent = connectionTest ? t('この端末内で通信を試しています…', 'Checking communication within this device…')
      : testResult === 'passed' ? t(
        'この端末内で通信できました。相手の端末との接続は、招待コードを交換して確認してください。',
        'Communication worked within this device. Exchange invitation and reply codes to check the connection to the other device.',
      ) : testResult ? t(
        'この端末内の通信を確認できませんでした。ブラウザのローカルネットワーク設定を確認するか、同じブラウザの2画面で試してください。',
        'The connection check within this device failed. Check your browser’s local network settings, or try two tabs in the same browser.',
      ) : '';
  }

  function clearConnectionTest() {
    connectionTest?.abort();
    connectionTest = null;
    testResult = undefined;
  }

  async function checkConnection() {
    if (current || role !== null || connectionTest) return;
    const test = new AbortController();
    connectionTest = test;
    testResult = undefined;
    render();
    let result;
    try {
      await window.checkLanConnection(test.signal);
      result = 'passed';
    } catch (error) {
      result = error?.code || 'connection-failed';
    }
    if (connectionTest !== test) return;
    connectionTest = null;
    testResult = result;
    render();
  }

  function release(session) {
    if (current !== session) return;
    current = null;
    try {
      session.binding?.close();
    } finally {
      session.peer?.close();
    }
  }

  function stop(session, issue, ended = false) {
    if (session && current !== session) return;
    if (current) release(current);
    role = null;
    busy = ready = sentResponse = false;
    outgoing.value = incoming.value = '';
    copyState = undefined;
    problem = issue;
    connectionState = ended ? 'ended' : 'idle';
    render();
    if (ended && dialog.open) (session?.local || !supported ? openLocal : createButton).focus();
  }

  function createSession(sessionRole, snapshot, local = false) {
    const session = { role: sessionRole, documentId: snapshot?.id, name: snapshot?.name, local };
    const callbacks = {
      onState(next) {
        if (current !== session) return;
        if (next === 'closed') {
          stop(session, 'closed');
          return;
        }
        connectionState = next;
        render();
      },
      onOpen() {
        if (current !== session) return;
        try {
          session.binding = window.createMarkdownCollaboration({
            role: session.role,
            documentId: session.documentId,
            send(data) { session.peer.send(data); },
            onReady(shared) {
              if (current !== session) return;
              session.name = shared.name;
              ready = true;
              busy = false;
              connectionState = 'connected';
              render();
              if (dialog.open) done.focus();
            },
            onError(failure) {
              stop(session, messages[failure?.code] ? failure.code : 'sync-failed');
            },
            onEnd(reason) {
              stop(session, reason === 'document-closed' ? reason : 'closed');
            },
          });
          session.binding.start();
        } catch {
          stop(session, 'sync-failed');
        }
      },
      onMessage(data) {
        if (current === session) session.binding?.receive(data);
      },
      onError(failure) {
        const code = failure?.code || 'connection-failed';
        stop(session, local && code === 'connection-timeout' ? 'local-connection-timeout' : code);
      },
    };
    const createPeer = !local ? window.createLanPeer
      : sessionRole === 'host' ? window.createLocalLanHost : window.createLocalLanGuest;
    session.peer = createPeer(callbacks);
    current = session;
    return session;
  }

  async function invite(local) {
    clearConnectionTest();
    const snapshot = editor.getDocumentSnapshot(editor.activeDocumentId);
    if (!snapshot) {
      problem = 'missing-document';
      render();
      return;
    }
    role = 'host';
    busy = true;
    problem = undefined;
    connectionState = local ? 'connecting' : 'gathering';
    render();
    let session;
    try {
      session = createSession(role, snapshot, local);
      if (local) {
        render();
        return;
      }
      const code = await session.peer.offer();
      if (current !== session) return;
      outgoing.value = code;
      busy = false;
      render();
      if (dialog.open) copy.focus();
    } catch (failure) {
      if (!session || current === session) stop(session, failure?.code || 'connection-failed');
    }
  }

  function joinLocal() {
    role = 'guest';
    busy = true;
    connectionState = 'connecting';
    try {
      createSession(role, undefined, true);
    } catch (failure) {
      stop(null, failure?.code || 'connection-failed');
    }
    render();
    dialog.showModal();
  }

  function join() {
    clearConnectionTest();
    role = 'guest';
    problem = undefined;
    connectionState = 'idle';
    render();
    incoming.focus();
  }

  async function applyCode() {
    if (busy) return;
    const host = role === 'host';
    problem = undefined;
    busy = true;
    render();
    let session = current;
    try {
      if (host) {
        await session.peer.connect(incoming.value);
        if (current !== session) return;
        sentResponse = true;
      } else {
        session = createSession('guest');
        const code = await session.peer.answer(incoming.value);
        if (current !== session) return;
        outgoing.value = code;
      }
      busy = false;
      render();
      if (!host && !ready && dialog.open) {
        (connectionState === 'reply-expired' ? refreshReply : copy).focus();
      }
    } catch (failure) {
      if (session && current !== session) return;
      const code = failure?.code || 'connection-failed';
      if (host && !['invalid-code', 'wrong-code', 'not-ready'].includes(code)) {
        stop(session, code);
        return;
      }
      if (!host) {
        if (session) release(session);
        connectionState = 'idle';
      }
      busy = false;
      problem = code;
      render();
      if (dialog.open) incoming.focus();
    }
  }

  async function copyCode() {
    const code = outgoing.value;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      // Local files can require manual selection in some browsers.
    }
    if (!dialog.open || !code || code !== outgoing.value) return;
    if (!copied) {
      outgoing.focus();
      outgoing.select();
      try { copied = document.execCommand('copy'); } catch {}
      if (copied) copy.focus();
    }
    copyState = copied ? 'copied' : 'selected';
    render();
  }

  function renewReply() {
    if (!current || role !== 'guest' || connectionState !== 'reply-expired') return;
    release(current);
    outgoing.value = '';
    copyState = undefined;
    applyCode();
  }

  launcher.addEventListener('click', () => {
    render();
    dialog.showModal();
    if (ready) done.focus();
    else if (!output.hidden) copy.focus();
    else if (!input.hidden) incoming.focus();
  });
  createButton.addEventListener('click', () => invite(false));
  openLocal.addEventListener('click', () => invite(true));
  joinButton.addEventListener('click', join);
  testButton.addEventListener('click', checkConnection);
  dialog.addEventListener('close', () => {
    clearConnectionTest();
    render();
  });
  apply.addEventListener('click', applyCode);
  reset.addEventListener('click', () => stop(current, undefined, true));
  copy.addEventListener('click', copyCode);
  refreshReply.addEventListener('click', renewReply);
  incoming.addEventListener('input', () => {
    if (!problem) return;
    problem = undefined;
    render();
  });
  document.addEventListener('editor:language', render);
  window.addEventListener('pagehide', () => {
    clearConnectionTest();
    stop(current);
  });
  if (window.isLocalLanGuest) joinLocal();
  else render();
})();
