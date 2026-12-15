# Recomputing measured figures in Vashabid

Vashabid does not compute rank, batch, frequency or text coverage itself. They come only from Wörter imports.

## Why this is out of scope

Wörter derives these figures from film and TV subtitles and news corpora. Vashabid imports the results, not the
corpora, so it has nothing to compute them from.

A second source would also disagree with the first. The batch path, coverage and the current batch all rest on these
figures; a rank computed in Vashabid would differ from Wörter's and change again with the next import. A correction
belongs in Wörter, and the next import brings it here. That is why editors can read measured figures but not change
them.

This does not cover what Vashabid already computes: a sentence's i+1 scores when an editor changes the sentence, and
each learner's own coverage and progress.

Worth reconsidering if Vashabid gets a corpus of its own, or if Wörter is no longer maintained.

## Prior requests

- #55: "Recompute measured figures in Vashabid"
