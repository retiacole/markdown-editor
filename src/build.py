from argparse import ArgumentParser
from base64 import b64encode
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import re

work = Path(__file__).resolve().parent
arguments = ArgumentParser(description="Compile the standalone Markdown editor.")
arguments.add_argument("output", type=Path, nargs="?", default=work.parent / "index.html")
output = arguments.parse_args().output


def fail(message):
    raise SystemExit(f"build.py: error: {message}")


def read(name):
    return (work / name).read_text(encoding="utf-8")


def script_hash(source):
    return "'sha256-" + b64encode(sha256(source.encode("utf-8")).digest()).decode("ascii") + "'"


class GeneratedHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.csp = ""
        self.in_executable_script = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
            self.csp = attrs.get("content") or ""
        if tag == "script":
            if "src" in attrs:
                fail("generated HTML contains a script with a src attribute")
            self.in_executable_script = (attrs.get("type") or "").strip().lower() != "text/plain"
            if self.in_executable_script:
                self.scripts.append("")

    def handle_data(self, data):
        if self.in_executable_script:
            self.scripts[-1] += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_executable_script = False


template = read("shell.html")
styles = "\n" + read("style.css")
export_styles = "\n" + read("export.css")
# In this pinned bundle the three HTML comment openers occur inside string
# or regular expression literals. Escape '<' for inline HTML parsing.
mermaid = read("vendor/mermaid-12.4.1.min.js").replace("<!--", r"\x3c!--")
mermaid = "\n/* Mermaid 12.4.1\n" + read("vendor/mermaid.LICENSE") + "*/\n" + mermaid
scripts = {
    "__I18N__": "\n" + read("i18n.js"),
    "__MARKDOWN__": "\n" + read("markdown.js"),
    "__MERMAID__": mermaid,
    "__MERMAID_PREVIEW__": "\n" + read("mermaid-preview.js"),
    "__RECONCILE__": "\n" + read("reconcile.js"),
    "__EDITOR__": "\n" + read("editor.js"),
    "__NAVIGATION__": "\n" + read("navigation.js"),
    "__EDIT_TOOLS__": "\n" + read("edit-tools.js"),
    "__FOCUS_MODE__": "\n" + read("focus-mode.js"),
    "__WORDPLAY__": "\n" + read("wordplay.js"),
    "__REFERENCE__": "\n" + read("reference.js"),
    "__EXPORT__": "\n" + read("export.js"),
}
fragments = {
    "__SEARCH_PANEL__": read("search-panel.html"),
    "__TABLE_DIALOG__": read("table-dialog.html"),
    "__REFERENCE_DIALOG__": read("reference.html"),
}

lan_scripts = [
    "\n" + read(filename)
    for filename in ("lan-yjs.js", "lan-peer.js", "lan-sync.js", "lan-ui.js")
]
lan_styles = "\n" + read("lan.css")
lan_local = "\n" + read("lan-local.js")
fragments.update({
    "__LAN_BUTTON__": read("lan-button.html"),
    "__LAN_DIALOG__": read("lan-dialog.html"),
    "__LAN_STYLE_ELEMENT__": f"  <style>{lan_styles}</style>",
    "__LAN_LOCAL_SCRIPT__": f"  <script>{lan_local}</script>",
    "__LAN_SCRIPT_ELEMENTS__": "\n".join(f"  <script>{source}</script>" for source in lan_scripts),
})

history_integrity = "\n" + read("history-integrity.js")
history_self = "\n" + read("history-self.js")
history_export = "\n" + read("history-export.js")
history_ui = "\n" + read("history-ui.js")
history_styles = "\n" + read("history-ui.css")
history_export_styles = "\n" + read("history-export.css")
fragments.update({
    "__HISTORY_ACTIONS__": read("history-actions.html"),
    "__HISTORY_DIALOGS__": read("history-dialogs.html"),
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
    if re.search(r"</script|<!--", source, re.IGNORECASE):
        fail("a script source contains '</script' or '<!--', which cannot be inlined safely")
if any("</style" in style.lower() for style in (styles, export_styles, lan_styles, history_styles, history_export_styles)):
    fail("a style source contains '</style', which cannot be inlined safely")

hashes = " ".join(script_hash(source) for source in sources)
values = {"__STYLES__": styles, "__EXPORT_STYLES__": export_styles, "__SCRIPT_HASHES__": hashes, **scripts, **fragments}

# Substitution only scans the template. A placeholder inside an input would
# otherwise survive into the output instead of being replaced.
for placeholder in values:
    count = template.count(placeholder)
    if count != 1:
        fail(f"placeholder {placeholder} appears {count} times in shell.html (expected exactly 1)")
    for name, source in values.items():
        if placeholder in source:
            fail(f"source {name} contains the placeholder string {placeholder}; refusing to build")

placeholders = "|".join(re.escape(key) for key in values)
html = re.sub(placeholders, lambda match: values[match[0]], template)

for placeholder in values:
    if placeholder in html:
        fail(f"placeholder {placeholder} is still present in the generated HTML")

generated = GeneratedHTML()
generated.feed(html)
generated.close()
if len(generated.scripts) != len(sources):
    fail(f"generated HTML has {len(generated.scripts)} inline scripts (expected {len(sources)})")
declared = re.search(r"(?:^|;)\s*script-src\s+([^;]+)", generated.csp)
if declared is None or sorted(declared.group(1).split()) != sorted(script_hash(source) for source in generated.scripts):
    fail("CSP script-src hashes do not match the inline scripts in the generated HTML")

output.write_text(html, encoding="utf-8")
