# The Wörter import goes through Payload's Local API

The import writes through Payload's Local API rather than SQL into Payload's Postgres tables, so Payload's
validation and schema apply and a change to Payload's table layout cannot break it. It is slower: a first import of
about 15,000 words and 150,000 other documents may take one to two hours. If the measured time is too long, the bulk
example sentences may be written directly instead; no other content is.
