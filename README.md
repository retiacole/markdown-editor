# 綴 · Tsuzuri Markdown Editor

ブラウザで動く、日本語・英語対応のMarkdownエディタです。HTMLファイルをダウンロードすればオフラインで使えます。

A Japanese and English Markdown editor that runs in your browser. Download the HTML file to use it offline.

**[最新版の Tsuzuri.html をダウンロード / Download the latest Tsuzuri.html](https://github.com/retiacole/markdown-editor/releases/latest/download/Tsuzuri.html)**

## 使い方

1. 上のリンクから **Tsuzuri.html** をダウンロードします。
2. 保存したHTMLをブラウザで開きます。画面の **日本語 / English** で表示言語を切り替えられます。
3. **開く** でUTF-8のMarkdownやテキストファイルを読み込みます。複数ファイルをタブで編集できます。
4. **書き出し** からHTMLまたはPDFを選べます。**文書の言語** で言語を指定できます。PDFはブラウザの印刷画面で保存します。

ライブプレビュー、検索・置換、目次、スクロール同期、下書き履歴、表エディタ、Markdownリファレンスを利用できます。上書き保存は、ブラウザがファイルへの書き込みを許可している場合に使えます。ダウンロードで保存した場合は「コピーを保存」と表示されます。

上部の **ライト／ダーク** ボタンで配色を切り替えられます。配色はブラウザに保存されます。**履歴 → 比較** で以前の版と現在の本文の差分を確認できます。左上のバージョン番号から、機能ガイドとリリースノートを開けます。

- **テンプレート** で議事録・調査メモ・週次レビューのひな形を使えます。白紙や編集中の文書から自作したひな形はブラウザ内に保存され、使うときはコピーが別タブに開きます。
- **テキスト** からUTF-8の `.txt` メモを作れます。Markdown文書では、箇条書き・番号付きリスト・チェック項目の行末でEnterを押すと次の項目を作り、空の項目でEnterを押すとリストを抜けます。
- **タブ横断検索** は開いているタブのファイル名と本文を探し、該当箇所に移動します。結果は先頭100件まで表示します。
- 上部の **文字列生成** で文字の種類と長さ（8・12・16・20・32、初期値16）を選び、ランダムな文字列をオフラインで生成・コピーできます。

プレビューからタスクのチェックを切り替えられます。文書直下の段落・見出し・表のセルはダブルクリックか、フォーカスして Enter で開き、Markdown を編集できます。欄の外に移動するか Ctrl／⌘ + Enter で原文に反映します。Esc で取り消せます。

引用の先頭行に `> [!NOTE]` や `> [!WARNING]` を書くと、プレビューで注記の囲みになります。HTML・PDF・履歴付きHTMLには通常の引用として出力されます。本文中の画像はプレースホルダーとして表示され、代替テキストがあれば併記します。

編集とプレビューは端末内で動作し、下書きはブラウザ内に自動保存されます。自動保存できないときはファイル名の下に警告が出るので、**保存**で文書をファイルに残せます。外部リンクを開くとブラウザがリンク先に移動します。

ブラウザが元のファイルへの参照と最後に確認した内容を保存でき、読み取りが許可されている場合は、下書きの復元時に元のファイルと照合します。ファイルが外部で変わっていたときは、どちらを残すか選べます。照合できていない文書には「未照合」と表示されます。

履歴はタブごとに最大20版です。次回起動用に保存する履歴は、全タブの各版の本文とファイル名を合わせてUTF-16の80万コード単位までです。ブラウザの空き容量によっては、履歴を省いて開いている文書の下書きだけを保存します。差分比較は各版12,000行・UTF-16の80万コード単位までが対象です。差分が大きい場合は比較を打ち切ることがあり、結果の表示も最大1,500行までです。

**記法を直す** では、本文の段落にある強調・取り消し線・リンクの空白の修正候補を確認できます。一行全体を選ぶと、見出し記号の後ろに空白を入れる候補も出ます。CommonMark では閉じ記号がなくても文書末尾でコードブロックが閉じます。閉じ記号を明示したい場合は、文書全体を確認して追加の候補を選べます。確認画面で選んだ修正が適用されます。

### Mermaid のプレビュー

言語名に `mermaid` を指定したコードブロックは、プレビューに図として表示されます。描画に失敗した場合は、確認のため元の記述を表示します。図の描画はオフラインで動作します。HTML・PDF・履歴付きHTMLには Mermaid の記述がコードとして出力されます。

### 集中表示

編集ツールの **集中表示** で、ファイル操作や表示切り替えを使いながら編集領域を広げられます。対応するブラウザーでは **全画面** からブラウザーの全画面表示にも切り替えられます。**集中表示を終了** または `Esc` で通常の表示に戻せます。

### 履歴検証

- **書き出し → 履歴付きHTML** では、現在の本文と保存されている各版を1つのHTMLにまとめます。**履歴付きHTMLを検証** で本文と履歴の整合性を確認できます。書き出し時のSHA-256照合値を別に保存しておくと、元のファイルとも照合できます。

### 言葉遊び

**言葉遊び**では、1行に続くかなから5・7・5の候補を拾い、行頭の文字を縦読みできます。音数は近似で、漢字の読みや季語は読者が判断します。縦読みの下書きはカーソル位置に挿入できます。コードブロックを飛ばし、文書の先頭約20万文字から候補100件と行頭200件まで表示します。

## Getting started

1. Download **Tsuzuri.html** using the link above.
2. Open the downloaded HTML file in your browser. Use the **日本語 / English** selector to change the interface language.
3. Choose **Open** to load UTF-8 Markdown or text files. You can edit multiple documents in tabs.
4. Use **Export** to download HTML or save a PDF through your browser’s print dialog. Set **Document language** to specify the language of either export.

The editor includes a live preview, find and replace, a heading outline, scroll sync, draft history, a table editor, and a Markdown reference. Saving back to the original file requires browser write permission. A file download displays "Copy saved".

Click **Light** or **Dark** at the top to change the color theme. Your browser saves your preference. Use **History → Compare** to see changes between an earlier draft and the current text. Click the version number in the upper left to open the feature guide and release notes.

- Use **Templates** for meeting, research, and weekly review starters. You can create your own template from scratch or from the current document. The browser stores it locally and opens a copy in a separate tab when you use it.
- **Text note** creates a UTF-8 `.txt` note. In Markdown documents, press Enter at the end of a bullet, numbered item, or task to start the next item. Press Enter on an empty item to leave the list.
- **Search tabs** searches file names and text in open tabs and jumps to the match. It shows the first 100 results.
- Use **Generate string** in the top toolbar to choose character types and a length (8, 12, 16, 20, or 32, defaulting to 16). You can generate and copy the result offline.

Toggle task checkboxes directly in the preview. Double-click a top-level paragraph, heading, or table cell, or focus it and press Enter, to edit its Markdown. Move focus outside the field or press Ctrl/⌘ + Enter to apply the edit. Press Esc to cancel.

Start a quote with `> [!NOTE]` or `> [!WARNING]` to show a callout in the preview. HTML, PDF, and HTML-with-history exports show these as ordinary quotes. Images appear as placeholders with any alternative text provided in the document.

Editing and preview run on your device, and drafts autosave in your browser. If autosave fails, a warning appears below the file name. Use **Save** to save the document to a file. Opening an external link takes your browser to its destination.

If the browser can store the file reference and last known contents, and allows read access, the editor checks a restored draft against its original file. You can choose which version to keep if the file changed outside the editor. Files awaiting a check are marked "Not checked against file".

History keeps up to 20 revisions per tab. History saved for reopening shares a limit of 800,000 UTF-16 code units across all tabs, counting revision text and file names. If browser storage is tight, the editor may save just the current documents. Comparison supports up to 12,000 lines and 800,000 UTF-16 code units per revision. Large comparisons can stop early, and results show up to 1,500 rows.

**Fix notation** suggests whitespace corrections for emphasis, strikethrough and links in plain paragraphs. Select an entire line to review a missing space after a heading marker. CommonMark closes a fenced code block at the end of the document, where a whole-document review can suggest adding an explicit closing fence. Choose which suggestions to apply.

### Mermaid previews

Fenced code blocks labeled `mermaid` appear as diagrams in the preview. If rendering fails, the preview shows the source so you can check it. Diagrams render offline. HTML, PDF, and HTML-with-history exports include the Mermaid source as code.

### Focus mode

Choose **Focus** in the editing toolbar to expand the editor while keeping file actions and view selection available. On supported browsers, choose **Fullscreen** to use the browser’s fullscreen mode. To return to the regular layout, choose **Exit focus** or press `Esc`.

### History verification

- **Export → HTML with history** saves the current document and its retained revisions in one HTML file. **Verify history export** checks the integrity of the document and its history. Keep the SHA-256 fingerprint from export separately to check whether a file matches the original.

### Wordplay

**Wordplay** finds approximate 5–7–5 candidates in consecutive kana on a single line and shows the line heads for vertical reading (tateyomi). Readers can interpret kanji readings and season words themselves. You can insert a draft vertical message at the cursor. The tool skips code blocks and shows up to 100 candidates and 200 line heads from roughly the first 200,000 characters.

## ビルド / Build

編集用のソースは [src/](src/) にあります。次のコマンドで単体のHTMLを生成します。

The editable source is in [src/](src/). Run this command to rebuild the standalone HTML file.

```sh
python3 src/build.py index.html
```

ビルドでは公式 npm 配布の Mermaid 12.4.1 を単体 HTML に組み込みます。配布元のコードとライセンスは [src/vendor/](src/vendor/) にあります。

The build embeds Mermaid 12.4.1 from the official npm distribution. The upstream bundle and license are kept in [src/vendor/](src/vendor/).

## テスト / Tests

テストは [tests/](tests/) にあります。NodeとPython 3だけで動き、依存はありません。サニタイザ、ソースマップ、`build.py` の検証（プレースホルダとCSPハッシュ）を対象にします。

Tests live in [tests/](tests/) and run with only Node and Python 3, no dependencies. They cover the sanitizer, the source map, and the build checks (placeholders and CSP hashes).

```sh
node --test tests/*.test.mjs
```

マージ前にテストが通ることを確認し、`index.html` は上のビルドコマンドで再生成します。不具合修正では、再現できる場合は修正前に失敗するテストを追加します。機能の利用条件は機能の説明に添え、未検証の挙動はプルリクエストに記載します。

Before merging, run the tests and regenerate `index.html` with the build command above. When a bug can be reproduced, add a test that fails before the fix. Document usage limits alongside the feature and list any unverified behavior in the pull request.
