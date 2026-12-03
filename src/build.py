from argparse import ArgumentParser
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import re

work = Path(__file__).resolve().parent
arguments = ArgumentParser(description="Compile the standalone Markdown editor.")
arguments.add_argument("output", type=Path, nargs="?", default=work.parent / "index.html")
output = arguments.parse_args().output
template = (work / "shell.html").read_text(encoding="utf-8")
styles = "\n" + (work / "style.css").read_text(encoding="utf-8")
export_styles = "\n" + (work / "export.css").read_text(encoding="utf-8")
scripts = {
    "__I18N__": "\n" + (work / "i18n.js").read_text(encoding="utf-8"),
    "__MARKDOWN__": "\n" + (work / "markdown.js").read_text(encoding="utf-8"),
    "__EDITOR__": "\n" + (work / "editor.js").read_text(encoding="utf-8"),
    "__NAVIGATION__": "\n" + (work / "navigation.js").read_text(encoding="utf-8"),
    "__EDIT_TOOLS__": "\n" + (work / "edit-tools.js").read_text(encoding="utf-8"),
    "__REFERENCE__": "\n" + (work / "reference.js").read_text(encoding="utf-8"),
    "__EXPORT__": "\n" + (work / "export.js").read_text(encoding="utf-8"),
}
fragments = {
    "__SEARCH_PANEL__": (work / "search-panel.html").read_text(encoding="utf-8"),
    "__TABLE_DIALOG__": (work / "table-dialog.html").read_text(encoding="utf-8"),
    "__REFERENCE_DIALOG__": (work / "reference.html").read_text(encoding="utf-8"),
}

lan_scripts = [
    "\n" + (work / filename).read_text(encoding="utf-8")
    for filename in ("lan-yjs.js", "lan-peer.js", "lan-sync.js", "lan-ui.js")
]
lan_styles = "\n" + (work / "lan.css").read_text(encoding="utf-8")
lan_local = "\n" + (work / "lan-local.js").read_text(encoding="utf-8")
fragments.update({
    "__LAN_BUTTON__": (work / "lan-button.html").read_text(encoding="utf-8"),
    "__LAN_DIALOG__": (work / "lan-dialog.html").read_text(encoding="utf-8"),
    "__LAN_STYLE_ELEMENT__": f"  <style>{lan_styles}</style>",
    "__LAN_LOCAL_SCRIPT__": f"  <script>{lan_local}</script>",
    "__LAN_SCRIPT_ELEMENTS__": "\n".join(f"  <script>{source}</script>" for source in lan_scripts),
})

history_integrity = "\n" + (work / "history-integrity.js").read_text(encoding="utf-8")
history_self = "\n" + (work / "history-self.js").read_text(encoding="utf-8")
history_export = "\n" + (work / "history-export.js").read_text(encoding="utf-8")
history_ui = "\n" + (work / "history-ui.js").read_text(encoding="utf-8")
history_styles = "\n" + (work / "history-ui.css").read_text(encoding="utf-8")
history_export_styles = "\n" + (work / "history-export.css").read_text(encoding="utf-8")
fragments.update({
    "__HISTORY_ACTIONS__": (work / "history-actions.html").read_text(encoding="utf-8"),
    "__HISTORY_DIALOGS__": (work / "history-dialogs.html").read_text(encoding="utf-8"),
    "__HISTORY_STYLE_ELEMENTS__": (
        f'  <style>{history_styles}</style>\n'
        f'  <style id="history-export-style">{history_export_styles}</style>'
    ),
    "__HISTORY_SCRIPT_ELEMENTS__": "\n".join((
        f'  <script id="history-integrity-source">{history_integrity}</script>',
        f'  <script id="history-self-source" type="text/plain">{history_self}</script>',
        f"  <script>{history_export}</script>",
        f"  <script>{history_ui}</script>",
    )),
})

sources = [*scripts.values(), *lan_scripts, history_integrity, history_export, history_ui, lan_local]
for source in [*sources, history_self]:
    assert not re.search(r"</script|<!--", source, re.IGNORECASE)
assert all("</style" not in style.lower() for style in (styles, export_styles, lan_styles, history_styles, history_export_styles))

hashes = " ".join(
    "'sha256-" + b64encode(sha256(source.encode("utf-8")).digest()).decode("ascii") + "'"
    for source in sources
)
values = {"__STYLES__": styles, "__EXPORT_STYLES__": export_styles, "__SCRIPT_HASHES__": hashes, **scripts, **fragments}
placeholders = "|".join(re.escape(key) for key in values)
html = re.sub(placeholders, lambda match: values[match[0]], template)
output.write_text(html, encoding="utf-8")
