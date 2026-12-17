# Features ask AI for a purpose, not for a provider

Grading, reading handwriting, explanations and conversation will need an AI from outside. We decided that features ask
one layer (`src/lib/ai`) for one of these purposes and get an answer or a typed reason why there is none. Which company
answers, with which model, is a setting. A provider is one adapter that passes the same contract tests as the others;
Anthropic is the first.

The layer, not the feature, makes sure of what must hold for every request: the account may use AI (nobody may until
something says who), it has agreed that its data goes to this provider, and the cost fits the limits. What a learner
wrote is sent as data, apart from the instructions. We store what a request cost and never what was in it.

- **The limits are money**, per account and day and for the installation and month. The highest possible cost is
  reserved in the database before a request and replaced by the real one after it, so many requests at once can't exceed
  a limit. The price: a request is refused when its highest cost no longer fits, although the real one might. A request
  that got no answer in time counts at its highest cost, as the provider may charge for it. The monthly sum doesn't name
  accounts, so it stays right when one is deleted.
- **No other model steps in.** Anthropic can pass a refused request on to another model by itself (`fallbacks`). We leave
  that out: a grade must come from the model that was tested for grading, and a switch nobody sees would change grades.
  A refusal is a result the feature explains.
- **Only models with a known price** can be set, as the cost of others can't be limited.
- **One deadline for all tries.** The SDK repeats a request after a short failure, but not after our deadline: the
  provider may charge for each try. If a connection breaks after a request was sent and the SDK repeats it, we count one
  request, though the provider might charge for two.

## Considered Options

- The provider's SDK in each feature: the least code at first, but every feature would repeat consent, limits and
  failures, and changing the provider would touch them all.
- A library for many providers: one more dependency between us and the few calls we need, and its common ground hides
  what we rely on (effort, refusals, cache prices).
- Limits checked after the fact, from the usage: simpler, but requests at once would exceed them.
- Our own small interface with one adapter for each provider (chosen).
