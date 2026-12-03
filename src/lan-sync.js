(() => {
  'use strict';

  const initial = 1;
  const change = 2;
  const messageLimit = 8 * 1024 * 1024;
  const documentLimit = 2_000_000;
  const nameLimit = 4_096;
  const utf8 = new TextEncoder();
  const utf8Reader = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const t = (ja, en) => window.editorI18n.text(ja, en);

  function checkDocument(text) {
    if (text.length > documentLimit) {
      throw new Error(t('共同編集できる本文の上限を超えています。', 'This document exceeds the shared editing size limit.'));
    }
    if (text.includes('\r')) throw invalidMessage();
  }

  function invalidMessage() {
    return new Error(t('相手の共同編集データを読み込めませんでした。', 'Could not read the peer’s shared editing data.'));
  }

  function makeInitial(name, update) {
    const filename = utf8.encode(name);
    if (filename.length > nameLimit) {
      throw new Error(t('共有するファイル名が長すぎます。', 'The name of the shared file is too long.'));
    }
    const result = new Uint8Array(5 + filename.length + update.length);
    result[0] = initial;
    new DataView(result.buffer).setUint32(1, filename.length);
    result.set(filename, 5);
    result.set(update, 5 + filename.length);
    return result;
  }

  function readInitial(message) {
    if (message.length < 6) throw invalidMessage();
    const filenameSize = new DataView(message.buffer, message.byteOffset, message.byteLength).getUint32(1);
    if (filenameSize > nameLimit || 5 + filenameSize >= message.length) throw invalidMessage();
    return {
      filename: utf8Reader.decode(message.subarray(5, 5 + filenameSize)),
      update: message.subarray(5 + filenameSize),
    };
  }

  function splitsSurrogate(text, index) {
    return text.charCodeAt(index - 1) >= 0xd800 && text.charCodeAt(index - 1) <= 0xdbff
      && text.charCodeAt(index) >= 0xdc00 && text.charCodeAt(index) <= 0xdfff;
  }

  function changedRange(previous, next) {
    let start = 0;
    const minimumLength = Math.min(previous.length, next.length);
    while (start < minimumLength && previous[start] === next[start]) start += 1;
    if (splitsSurrogate(previous, start) || splitsSurrogate(next, start)) start -= 1;

    let previousEnd = previous.length;
    let nextEnd = next.length;
    while (previousEnd > start && nextEnd > start && previous[previousEnd - 1] === next[nextEnd - 1]) {
      previousEnd -= 1;
      nextEnd -= 1;
    }
    if (splitsSurrogate(previous, previousEnd) || splitsSurrogate(next, nextEnd)) {
      previousEnd += 1;
      nextEnd += 1;
    }
    return { start, deleted: previousEnd - start, inserted: next.slice(start, nextEnd) };
  }

  function moveOffset(offset, delta) {
    let before = 0;
    let after = 0;
    for (const operation of delta) {
      if (operation.retain) {
        if (offset < before + operation.retain) return after + offset - before;
        before += operation.retain;
        after += operation.retain;
      } else if (operation.delete) {
        if (offset < before + operation.delete) return after;
        before += operation.delete;
      } else if (typeof operation.insert === 'string') {
        after += operation.insert.length;
      }
    }
    return after + offset - before;
  }

  window.createMarkdownCollaboration = ({ role, documentId, send, onReady, onError, onEnd }) => {
    const editor = window.markdownEditor;
    const source = editor.source;
    const { Doc, UndoManager, applyUpdate, encodeStateAsUpdate, mergeUpdates } = window.MarkdownYjs;
    const shared = new Doc();
    const text = shared.getText('markdown');
    const local = Symbol('local edit');
    const remote = Symbol('peer edit');
    let undo;
    let unbind;
    let currentText = '';
    let started = false;
    let closed = false;
    let aborting = false;
    let composing = false;
    let compositionTimer;
    let pending = [];
    let pendingBytes = 0;

    function sendMessage(message) {
      if (message.length > messageLimit) {
        throw new Error(t('共同編集のデータが大きすぎます。', 'The shared editing update is too large.'));
      }
      send(message);
    }

    function fail(error) {
      if (closed || aborting) return;
      aborting = true;
      // A Yjs observer can report an error while its transaction is still being dispatched.
      queueMicrotask(() => {
        if (closed) return;
        close();
        onError(error);
      });
    }

    function applyLocal(next) {
      if (next === currentText) return;
      checkDocument(next);
      const { start, deleted, inserted } = changedRange(currentText, next);
      currentText = next;
      shared.transact(() => {
        if (deleted) text.delete(start, deleted);
        if (inserted) text.insert(start, inserted);
      }, local);
    }

    function onLocalEdit(next) {
      if (composing || aborting || closed) return;
      try {
        applyLocal(next);
      } catch (error) {
        fail(error);
      }
    }

    function updateEditor(event, transaction) {
      if (transaction.origin === local || aborting) return;
      try {
        const next = text.toString();
        checkDocument(next);
        currentText = next;
        const delta = event.delta;
        if (delta.some((operation) => operation.insert !== undefined && typeof operation.insert !== 'string')) {
          throw invalidMessage();
        }
        editor.applySharedText(documentId, next, (offset) => moveOffset(offset, delta));
      } catch (error) {
        fail(error);
      }
    }

    function sendUpdate(update, origin) {
      if (origin === remote || closed || aborting) return;
      try {
        const message = new Uint8Array(1 + update.length);
        message[0] = change;
        message.set(update, 1);
        sendMessage(message);
      } catch (error) {
        fail(error);
      }
    }

    function attach() {
      undo = new UndoManager(text, { trackedOrigins: new Set([local]) });
      unbind = editor.bindSharedDocument(documentId, {
        onEdit: onLocalEdit,
        onClose() {
          close();
          onEnd('document-closed');
        },
      });
      text.observe(updateEditor);
      shared.on('update', sendUpdate);
      source.addEventListener('keydown', onUndoKey);
      source.addEventListener('beforeinput', onUndoCommand);
      source.addEventListener('compositionstart', onCompositionStart);
      source.addEventListener('compositionend', scheduleCompositionEnd);
      document.addEventListener('editor:document', onDocumentChange);
    }

    function ready() {
      const snapshot = editor.getDocumentSnapshot(documentId);
      onReady({ documentId, name: snapshot.name });
    }

    function start() {
      if (closed || started) return;
      started = true;
      if (role === 'guest') return;
      try {
        const snapshot = editor.getDocumentSnapshot(documentId);
        if (!snapshot) throw new Error(t('招待したタブが閉じられました。', 'The invited document tab was closed.'));
        checkDocument(snapshot.text);
        currentText = snapshot.text;
        if (currentText) text.insert(0, currentText);
        attach();
        sendMessage(makeInitial(snapshot.name, encodeStateAsUpdate(shared)));
        if (!aborting) ready();
      } catch (error) {
        fail(error);
      }
    }

    function receive(message) {
      if (closed || aborting) return;
      try {
        if (!started || !(message instanceof Uint8Array) || message.length < 2 || message.length > messageLimit) {
          throw invalidMessage();
        }
        if (!unbind && role === 'guest' && message[0] === initial) {
          const { filename, update } = readInitial(message);
          applyUpdate(shared, update, remote);
          if (text.toDelta().some((operation) => typeof operation.insert !== 'string')) throw invalidMessage();
          currentText = text.toString();
          checkDocument(currentText);
          documentId = editor.openSharedDocument(filename, currentText);
          attach();
          ready();
          return;
        }
        if (!unbind || message[0] !== change) throw invalidMessage();
        const update = message.subarray(1);
        if (composing) {
          pendingBytes += update.length;
          if (pendingBytes > 2 * messageLimit || pending.length >= 512) throw invalidMessage();
          pending.push(update);
        } else {
          applyUpdate(shared, update, remote);
        }
      } catch (error) {
        fail(error);
      }
    }

    function isActive() {
      return !closed && !aborting && undo && editor.activeDocumentId === documentId;
    }

    function onUndoKey(event) {
      if (!isActive() || composing || event.isComposing || event.defaultPrevented || event.altKey
        || (!event.ctrlKey && !event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) undo.redo();
      else undo.undo();
    }

    function onUndoCommand(event) {
      if (!isActive() || composing || !['historyUndo', 'historyRedo'].includes(event.inputType)) return;
      event.preventDefault();
      if (event.inputType === 'historyUndo') undo.undo();
      else undo.redo();
    }

    function onCompositionStart() {
      if (!isActive()) return;
      window.clearTimeout(compositionTimer);
      if (composing) finishComposition();
      composing = true;
    }

    function scheduleCompositionEnd() {
      if (!composing) return;
      window.clearTimeout(compositionTimer);
      // Some browsers deliver the final input event after compositionend.
      compositionTimer = window.setTimeout(finishComposition, 0);
    }

    function onDocumentChange() {
      if (editor.activeDocumentId !== documentId) scheduleCompositionEnd();
    }

    function finishComposition() {
      if (!composing) return;
      composing = false;
      if (closed || aborting) return;
      try {
        const snapshot = editor.getDocumentSnapshot(documentId);
        if (snapshot) applyLocal(snapshot.text);
        if (pending.length && !aborting) {
          const update = pending.length === 1 ? pending[0] : mergeUpdates(pending);
          pending = [];
          pendingBytes = 0;
          applyUpdate(shared, update, remote);
        }
      } catch (error) {
        fail(error);
      }
    }

    function close() {
      if (closed) return;
      closed = true;
      window.clearTimeout(compositionTimer);
      source.removeEventListener('keydown', onUndoKey);
      source.removeEventListener('beforeinput', onUndoCommand);
      source.removeEventListener('compositionstart', onCompositionStart);
      source.removeEventListener('compositionend', scheduleCompositionEnd);
      document.removeEventListener('editor:document', onDocumentChange);
      const unsavedComposition = composing ? editor.getDocumentSnapshot(documentId) : null;
      if (unsavedComposition && pending.length && !aborting) {
        // Keep visible local composition text and any peer updates already received.
        try {
          applyLocal(unsavedComposition.text);
          const update = pending.length === 1 ? pending[0] : mergeUpdates(pending);
          applyUpdate(shared, update, remote);
        } catch {
          // The local document already retains the user's current input.
        }
      }
      pending = [];
      unbind?.();
      shared.destroy();
    }

    return { start, receive, close };
  };
})();
