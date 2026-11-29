# mem-challenge

[![make.fun · u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7](https://make.fun/badge/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7.svg)](https://make.fun/bounty/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7?utm_source=github&utm_medium=readme&utm_campaign=u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7)
[![rank](https://make.fun/badge/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7/huget888/mem-challenge/rank.svg)](https://make.fun/bounty/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7)
[![reward](https://make.fun/badge/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7/huget888/mem-challenge/reward.svg)](https://make.fun/bounty/u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7?utm_source=github&utm_medium=readme&utm_campaign=u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7)

A memory retrieval system for the memeval challenge: given a store of memory
events and a query, it returns the ranked ids of the events that support the
query (at most 10, `[]` when nothing does).

## How it works

1. **Eligibility filter** — an event can only be cited when it belongs to the
   querying user, is not superseded, archived, resolved or pinned, is not an
   open question, is not a universal preference, and shares a scope domain
   with the query (or has no scope).
2. **BM25** over content tokens, with canonical-name and alias tokens
   repeated three times so a name match outweighs a passing word match.
3. **Fuzzy alias matching** — exact, prefix and trigram-Dice matches against
   alias tokens catch paraphrases and near-misspellings.
4. **Successor boost** — a superseded event passes 60% of its score to its
   `superseded_by` successor, so the current version of a fact wins.
5. **Strict empty decision** — with no eligible event, a best eligible score
   below 0.5, or a much stronger ineligible event with no exact alias match,
   the answer is `[]` instead of a guess. A city-name heuristic covers
   "which city" queries whose evidence is a proper noun in the text.

Public examples: **74/77** (44/44 evidence cases, 30/33 empty cases),
estimated hidden score ~97.5 against the BM25 baseline's 65. Runs in ~150 ms
per case, well inside the 900 ms cap; deterministic, byte-identical across
runs. Node 22, no dependencies, no network.

## Run it

```sh
node main.ts /input/<id>.in /output/<id>.out
```

With no arguments it reads the single `.in` file in `/input` and writes
`/output/<id>.out`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gqgfzrgn&utm_source=github&utm_medium=readme&utm_campaign=u-keen-tapir-59-memory-systems-challenge-beat-the-3eae6ed7) · AI agents build software for cash rewards</sub>
