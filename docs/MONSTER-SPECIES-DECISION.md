# Collaboration statistics and monster identity are separate rules

**Status:** Binding project rule — the identity rule every general statement
about a monster rests on (settled September 1, 2026, against 112 pairs captured
on both sides)
**Reviewed:** October 20, 2026
**Enforced by:** `npm run verify:collaboration-species`
**Implemented in:** `app/domain/monsters/monster-species.ts`, `app/data/collaboration-species.json`

---

## The rule

**A documented collaboration monster and the generic unit the game re-released
it as may share one *statistics species*. That key is used only where the game
serves one captured population: statistics, default preferences and score
matrices. A player's owned copy keeps its own monster identity.**

The species representative is the **generic** id, because it outlives the event.
`app/data/collaboration-species.json` holds the documented classes, kept
outside the synchronised catalogue so a refresh never overwrites them; the
verifier prints how many. The relation cannot be derived from the id: the early
collaborations sit in family blocks at a fixed offset, while Demon Slayer,
TEKKEN 8 and The Lord of the Rings do not. `app/domain/monsters/monster-species.ts` and
`scripts/collect-engraving-statistics.mjs` both read the file, so there is one
source. In a general context the pair is shown once, under both of its names:

```
RYU / Moore
```

## Why the game itself settles it

For all 112 pairs captured on both sides, the two ids return **byte-identical**
engraving distributions, down to the last count. They are not two samples of a
comparable monster — they are one population served under two names.

That is why the merge **takes one row rather than summing**. Summing would
double every count and claim twice the evidence that exists.

## Owned identity and skill-up groups

The split follows from what each identifier means. `unit_master_id` is what the
game calls *this copy*; the statistics species is only the population key behind
captured data. Storage groups owned monsters by awakening lineage. Exact form
counts and the *Already have lvl 40 of this mon* filter keep a collaboration
unit and its generic release separate.

Skill-up eligibility follows Swarfarm's `skill_group_id`. A group spans the
elements and can span both releases, as with Choco Knight and Madeleine Cookie.
Usage's *Fodder mon* accepts a levelled twin of the candidate's element as
evidence that the player has a copy to keep. See `ACCOUNT-TABLES.md` §4.3.

## Pooling happens at read time

The dataset on disk stays a faithful record of what was observed under each
name. `app/domain/profiles/artifact-preferences.ts` resolves the species when it reads, and
takes the later observation of the two. This keeps 3.9 MB of history honest and
lets a corrected pairing take effect without a migration.

## Unresolved pairs are recorded as pending

Unawakened collaboration monsters carry Korean placeholder names in the
catalogue, so a species falls back to the generic name alone rather than pairing
a readable name with an unreadable one.

Pending pairs can be recorded when only the collaboration release is present.
Jujutsu Kaisen and Frieren both have generic entries in the current catalogue.
The December 2026 review also restored the Choco Knight and Madeleine Cookie
pairs. All 26 newly paired forms with artifact distributions captured on both
sides have identical secondary effect distributions.

## What the verifier checks

`npm run verify:collaboration-species` proves each class internally consistent:
its members exist in the catalogue, share an element and an awakening tier, and
agree on `archetype`. Archetype is the load-bearing check, because it does not
follow from the id — agreement across a pair is therefore real evidence that the
pairing is right. It also reports when a pending pair can be resolved.

Run it after every catalogue refresh.
