# Wörter re-imports skip edited documents

Wörter keeps improving after its content is first imported, and editors also change that content in Vashabid's
admin. We decided that a Wörter import can run again at any time: it updates every imported document nobody has
edited since the last import, leaves edited documents as they are, and reports each one for which Wörter brings a
different value (an import conflict). Content Wörter no longer has is archived, never deleted.

## Considered Options

- One import, after which Vashabid owns the content: loses every later Wörter fix.
- Wörter always wins: loses editors' work.
- Skip edited documents (chosen). Conflicts are tracked per document, not per field, to keep the rule simple.
