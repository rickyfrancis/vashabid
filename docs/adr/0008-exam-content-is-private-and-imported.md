# Exam content is private and imported

Exam tasks are written for Vashabid, and this repository is public. Whoever could read them here would know the right
answers before practising, and a copyright mistake in them would be published at once. We decided that the exam tasks live
in a private folder, the exam bundle, and come in through an import command, as Wörter's content does. The repository holds
the folder format (`docs/exam-bundle.md`), the checker and a small invented example, which is also the seed's and the
tests' content.

The exam import follows the rules of the Wörter import (ADR 0001, 0003) and uses its code: the same fingerprint, edited
documents, import conflicts and archiving instead of deleting. Like Wörter's content (ADR 0005), what it brings is
published as it is, because the checker and the author come before it. A broken bundle imports nothing.

Nobody but editors and admins can read exam tasks through the API. The site reads them itself, and its normal way to read
a task returns a type without right answers, explanations and transcript, so that handing them to a page is a choice in the
code and not an oversight.

## Considered Options

- Exam tasks in the repository, as the seed fixture: simple, but public with all answers.
- Written in the admin area only: private, but no review of a whole set, no checker and no second copy.
- A private folder and an import (chosen).
