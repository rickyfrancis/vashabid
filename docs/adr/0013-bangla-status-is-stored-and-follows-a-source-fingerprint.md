# The Bangla status is stored, and "outdated" follows a fingerprint of the German and English

Bangla is Vashabid's own content: a Wörter import neither writes it nor counts it when deciding whether a document was
edited (ADR 0001). The import does change the German and English it was written against. We decided that every save of a
document with Bangla fields works out its status (missing, to review, reviewed, outdated) in one hook and stores it, so
that the admin lists can filter 15,000 words and 133,000 examples by it.

At the moment of review the hook keeps a fingerprint of the source texts: the German, and the English counterparts of the
Bangla fields (`src/lib/content/bangla-texts.ts`). Outdated means reviewed, and the fingerprint differs. Rich text counts
by its plain text, so a change of formatting outdates nothing. Outdated Bangla stays visible: the gate is the reviewed
flag alone.

Bangla reviewed before there was a record has no reviewer, time or fingerprint. The migration computes none: the first
later save takes the fingerprint from the texts as they were before it. So nothing turns outdated by the migration, and a
change made by that very save is still noticed.

Restoring a version brings back its fingerprint with its texts, so Bangla that was outdated comes back outdated. The
restore is still a save: who restored is recorded as for any change.

## Considered options

- **Compute the status when read.** Nothing to keep right, but a list could not filter by it, and "outdated" needs what
  the texts were at review time in any case.
- **Compare with the version that was reviewed.** Drafts keep only so many versions, and the import writes many.
- **A date of the last source change.** Every writer would have to know which fields are sources; a re-import that writes
  the same text again would outdate.

## Consequences

A write that goes around Payload's hooks (SQL in a migration) changes neither status nor record: whoever writes one
that touches Bangla or source texts sets them too. The migration that added the status fills it for what had Bangla,
and unticks "reviewed" where there is none: the first text typed there would otherwise count as reviewed. A new Bangla field, or a new text one is written against, belongs in
`bangla-texts.ts`; a test walks the collection configs and fails for a Bangla field the status does not see.
