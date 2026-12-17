#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createVerificationServer as createServer } from './verification-server.mjs';

const server = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true } });

try {
  const { createMonsterCopyIndex, createMonsterSelectionIndex } = await server.ssrLoadModule('/app/domain/monsters/monster-selection.ts');
  const { monsterIdentity, monsterIdentityId, monsterSkillFamilyId } = await server.ssrLoadModule('/app/domain/monsters/monster-identity.ts');
  const { collaborationSpecies } = await server.ssrLoadModule('/app/domain/monsters/monster-species.ts');
  /* Most cases below ask about a monster, not a row: each record gets a key,
     and a question names the first record of that monster at that level, or a
     record the index does not hold when the candidate is hypothetical. */
  const selectionIndex = (records) => {
    const full = records.map((record, at) => ({ key: `record-${at}`, skillUps: 0, keepRank: 0, ...record }));
    const index = createMonsterSelectionIndex(full);
    return {
      keptBack: index.keptBack,
      matches: (masterId, requirements) => index.matches(masterId, {
        candidateKey: full.find((record) => String(record.masterId) === String(masterId)
          && (requirements.candidateLevel === null || record.level === requirements.candidateLevel))?.key ?? 'not-held',
        ...requirements,
      }),
    };
  };
  const haveLevel40 = { alreadyHaveLevel40: true, familyFullySkilled: false, fodderMon: false, notNeeded: false, candidateLevel: null };
  const familyMaxSkilled = { alreadyHaveLevel40: false, familyFullySkilled: true, fodderMon: false, notNeeded: false, candidateLevel: null };
  const both = { alreadyHaveLevel40: true, familyFullySkilled: true, fodderMon: false, notNeeded: false, candidateLevel: null };

  const trevor = selectionIndex([{ masterId: 20012, level: 40, maxSkilled: true, copies: 1 }]);
  assert.equal(trevor.matches(20002, haveLevel40), true,
    'a Lv. 40 Trevor must satisfy Neostone Fighter (Fire) ownership');
  assert.equal(trevor.matches(20002, both), true,
    'a max-skilled Lv. 40 Trevor must satisfy both Neostone Fighter conditions');

  const unskilledTrevor = selectionIndex([{ masterId: 20012, level: 40, maxSkilled: false, copies: 1 }]);
  assert.equal(unskilledTrevor.matches(20002, familyMaxSkilled), false,
    'one unskilled Lv. 40 family member must fail the family condition');
  assert.equal(unskilledTrevor.matches(20002, both), false,
    'two enabled conditions must combine with AND');

  const ryu = selectionIndex([{ masterId: 24012, level: 40, maxSkilled: true, copies: 1 }]);
  assert.equal(ryu.matches(24502, both), false,
    'RYU does not satisfy the generic Striker ownership condition');
  assert.equal(ryu.matches(24502, familyMaxSkilled), true,
    'the family condition includes a levelled collaboration twin');

  assert.equal(monsterIdentityId(10101), monsterIdentityId(10131),
    'an unawakened monster and its second awakening must share one identity');
  const secondAwakening = selectionIndex([{ masterId: 10131, level: 40, maxSkilled: true, copies: 1 }]);
  assert.equal(secondAwakening.matches(10101, both), true,
    'a Lv. 40 second awakening must satisfy both conditions for its base form');

  const noLevel40 = selectionIndex([{ masterId: 20012, level: 39, maxSkilled: true, copies: 1 }]);
  assert.equal(noLevel40.matches(20002, familyMaxSkilled), false,
    'a family with no Lv. 40 monster must not pass merely because it is empty');

  /* Copies are counted per form, not per entry: separate single entries
     count together, a stack counts its quantity, and neither may leave a
     form the list demonstrably holds twice out of a "have two" list. */
  assert.equal(createMonsterCopyIndex([{ masterId: 10101, copies: 1 }]).copies(10101), 1,
    'one entry of one copy is one copy');
  assert.equal(createMonsterCopyIndex([
    { masterId: 10101, copies: 1 },
    { masterId: 10101, copies: 1 },
  ]).copies(10101), 2, 'two separate single entries of one monster are two copies');
  assert.equal(createMonsterCopyIndex([{ masterId: 10101, copies: 2 }]).copies(10101), 2,
    'a shrine stack of two is two copies');
  /* "Have ≥" counts one form, unlike every other condition here
     (`ACCOUNT-TABLES.md` §4.1): an awakened copy does not inherit a shrine full
     of unawakened ones, and each stage keeps its own tally. */
  const threeStages = createMonsterCopyIndex([
    { masterId: 10101, copies: 12 },
    { masterId: 10111, copies: 1 },
    { masterId: 10131, copies: 1 },
  ]);
  assert.equal(threeStages.copies(10101), 12, 'the unawakened stack counts only itself');
  assert.equal(threeStages.copies(10111), 1, 'an awakened copy does not count its unawakened stack');
  assert.equal(threeStages.copies(10131), 1, 'a second awakening does not count its lesser stages');
  const awakened = selectionIndex([{ masterId: 10111, level: 40, maxSkilled: true, copies: 1 }]);
  assert.equal(awakened.matches(10101, both), true,
    'a Lv. 40 awakened copy must satisfy both conditions for its unawakened form');
  assert.equal(createMonsterCopyIndex([
    { masterId: 10101, copies: 1 },
    { masterId: 10102, copies: 1 },
  ]).copies(10101), 1, 'a sibling of another element is a different monster');
  assert.equal(createMonsterCopyIndex([
    { masterId: 99999999, copies: 1 },
    { masterId: 99999999, copies: 1 },
  ]).copies(99999999), 2, 'a monster the catalogue does not carry still counts its own copies');
  assert.equal(createMonsterCopyIndex([{ masterId: 10101, copies: 1 }]).copies(10102), 0,
    'a monster the list does not hold has no copies');

  /* Fodder has a real target: at least one other family member above Lv. 1
     must still need skill-ups. A unique specific monster stays out, while a duplicate or
     an already-levelled specific monster is useful. A 2A target narrows the
     acceptable candidates to 2A forms of that family. */
  const fodder = selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 10112, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10113, level: 1, maxSkilled: false, copies: 2 },
    { masterId: 10102, level: 1, maxSkilled: false, copies: 1 },
    { masterId: 10104, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10105, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(fodder.matches(10104, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 40 }), false,
    'a unique Lv. 40 specific monster must not count itself as a spare copy');
  assert.equal(fodder.matches(10101, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 1 }), true,
    'an unawakened copy can feed its awakened Lv. 40 monster');
  assert.equal(fodder.matches(10102, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 1 }), true,
    'an unawakened copy of another element feeds a Lv. 40 monster of its family: skill-up fodder crosses elements');
  assert.equal(fodder.matches(10113, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 1 }), true,
    'a duplicated specific monster is fodder');
  assert.equal(fodder.matches(10105, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 1 }), false,
    'a unique specific monster without a Lv. 40 copy is not fodder');

  /* Skill-up eligibility crosses elements, but safeguarding a lone copy
     still takes a levelled copy of its own element. */
  const madeleineFamily = selectionIndex([
    { masterId: 27113, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 26611, level: 1, maxSkilled: false, copies: 1 },
    { masterId: 26612, level: 1, maxSkilled: false, copies: 1 },
  ]);
  const fodderOnly = { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 1 };
  assert.equal(madeleineFamily.matches(26611, fodderOnly), false,
    'a unique Water Madeleine Cookie is protected by the same-element safeguard');
  assert.equal(madeleineFamily.matches(26612, fodderOnly), false,
    'a unique Fire Madeleine Cookie is protected by the same-element safeguard');
  assert.notEqual(monsterIdentityId(26611), monsterIdentityId(26612),
    'same-name monsters of different elements must have different identities');
  assert.equal(monsterSkillFamilyId(26611), monsterSkillFamilyId(27113),
    'Madeleine Cookie and Choco Knight share a skill-up family');
  assert.notEqual(monsterIdentity(26612).identityId, monsterIdentity(26611).identityId,
    'the canonical identity record must preserve the element distinction');
  const separateMadeleineFamily = selectionIndex([
    { masterId: 27113, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 27112, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 26611, level: 1, maxSkilled: false, copies: 1 },
    { masterId: 26612, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(separateMadeleineFamily.matches(26612, fodderOnly), true,
    'a max-skilled Fire Choco Knight safeguards Fire Madeleine Cookie, which can feed Praline');
  assert.equal(separateMadeleineFamily.matches(26611, fodderOnly), false,
    'a generic Praline family target does not make Water Madeleine Cookie fodder');

  /* The statistics pairing leaves every owned lineage distinct. */
  for (const [speciesId, entry] of Object.entries(collaborationSpecies)) {
    for (const memberId of entry.members) {
      assert.notEqual(monsterIdentityId(speciesId), monsterIdentityId(memberId),
        `collaboration member ${memberId} must keep a separate monster identity from ${speciesId}`);
      if (entry.collab !== "Frieren: Beyond Journey's End") continue;
      for (const [target, candidate] of [[memberId, speciesId], [speciesId, memberId]]) {
        const twins = selectionIndex([
          { masterId: target, level: 40, maxSkilled: false, copies: 1 },
          { masterId: candidate, level: 1, maxSkilled: false, copies: 1 },
        ]);
        assert.equal(twins.matches(candidate, fodderOnly), true,
          `${candidate} can feed its levelled alternate release ${target}`);
        assert.equal(twins.matches(candidate, haveLevel40), false,
          `${target} leaves the separate ownership of ${candidate} intact`);
      }
    }
  }

  const ordinaryElementFamily = selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 10102, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(ordinaryElementFamily.matches(10102, fodderOnly), false,
    'an ordinary family sibling of another element is not a duplicate');

  const secondAwakeningFodder = selectionIndex([
    { masterId: 10131, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 10132, level: 1, maxSkilled: false, copies: 2 },
    { masterId: 10101, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(secondAwakeningFodder.matches(10132, fodderOnly), true,
    'a 2A family member can feed an unskilled 2A target');
  assert.equal(secondAwakeningFodder.matches(10101, fodderOnly), false,
    'a non-2A family member cannot feed an unskilled 2A target');

  /* One copy is kept back however many there are, while nothing levelled
     stands for the monster: the most invested copy, and between equals the
     caller's place preference. */
  const keptTarget = { masterId: 10112, level: 40, maxSkilled: false, copies: 1 };
  const twoFresh = selectionIndex([
    keptTarget,
    { key: 'summoned', masterId: 10101, level: 1, maxSkilled: false, copies: 1, keepRank: 1 },
    { key: 'normal', masterId: 10101, level: 1, maxSkilled: false, copies: 1, keepRank: 0 },
  ]);
  assert.equal(twoFresh.keptBack('normal'), true, 'the preferred place keeps the copy');
  assert.equal(twoFresh.keptBack('summoned'), false, 'the other copy is offered');
  const raw = createMonsterSelectionIndex([
    { key: 'target', skillUps: 0, keepRank: 9, ...keptTarget },
    { key: 'summoned', masterId: 10101, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 1 },
    { key: 'normal', masterId: 10101, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 0 },
    { key: 'invested', masterId: 10101, level: 20, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 3 },
    { key: 'stack', masterId: 10103, level: 1, maxSkilled: false, skillUps: 0, copies: 2, keepRank: 1 },
  ]);
  const fodderFor = (key) => ({ ...fodderOnly, candidateKey: key });
  assert.equal(raw.matches(10101, fodderFor('invested')), false, 'the most levelled copy is kept, wherever it stands');
  assert.equal(raw.matches(10101, fodderFor('normal')), true, 'with a levelled copy kept, a fresh one is fodder');
  assert.equal(raw.matches(10101, fodderFor('summoned')), true, 'every copy but the kept one is fodder');
  assert.equal(raw.keptBack('stack'), true, 'a lone stack holds the kept copy');
  assert.equal(raw.matches(10103, fodderFor('stack')), true, 'a stack still offers the copies beyond the kept one');
  const levelledLineage = selectionIndex([
    keptTarget,
    { masterId: 10111, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10101, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(levelledLineage.keptBack('record-2'), false, 'a Lv. 40 of the lineage keeps nothing back');
  assert.equal(levelledLineage.matches(10101, fodderOnly), true, 'so even a lone copy is fodder');

  const twoLevel40Copies = selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: false, copies: 1 },
    { masterId: 10112, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10112, level: 40, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(twoLevel40Copies.matches(10112, { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: true, notNeeded: false, candidateLevel: 40 }), true,
    'two copies of a specific Lv. 40 monster satisfy the current duplicate rule');

  /* A target need not be Lv. 40: any copy above Lv. 1 that still wants
     skill-ups takes fodder (`ACCOUNT-TABLES.md` §4.3, December 17, 2026). The
     Tomb Warden case: a Lv. 38 Dark missing skill-ups, a finished Lv. 40 Fire,
     and two fresh Water copies of which one is kept back. */
  const tombWarden = createMonsterSelectionIndex([
    { key: 'fire', masterId: 31412, level: 40, maxSkilled: true, skillUps: 11, copies: 1, keepRank: 3 },
    { key: 'dark', masterId: 31415, level: 38, maxSkilled: false, skillUps: 6, copies: 1, keepRank: 3 },
    { key: 'water-summoned', masterId: 31401, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 1 },
    { key: 'water-normal', masterId: 31401, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 0 },
  ]);
  assert.equal(tombWarden.matches(31401, fodderFor('water-summoned')), true,
    'a Lv. 38 copy missing skill-ups is a target for spare family fodder');
  assert.equal(tombWarden.matches(31401, fodderFor('water-normal')), false,
    'the kept copy stays kept when the target is below Lv. 40');
  const freshOnly = createMonsterSelectionIndex([
    { key: 'fresh', masterId: 31401, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 0 },
    { key: 'fresh-2', masterId: 31401, level: 1, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 1 },
    { key: 'unknown', masterId: 31402, level: null, maxSkilled: false, skillUps: null, copies: 1, keepRank: 0 },
  ]);
  assert.equal(freshOnly.matches(31401, fodderFor('fresh-2')), false,
    'a Lv. 1 copy or a copy of unknown level is no target');
  const loneLevelled = createMonsterSelectionIndex([
    { key: 'finished', masterId: 31411, level: 40, maxSkilled: true, skillUps: 12, copies: 1, keepRank: 3 },
    { key: 'raised', masterId: 31401, level: 20, maxSkilled: false, skillUps: 0, copies: 1, keepRank: 3 },
  ]);
  assert.equal(loneLevelled.matches(31401, { ...fodderFor('raised'), candidateLevel: 20 }), false,
    'a levelled copy is never its own target');

  /* Not needed mirrors Fodder mon: a levelled copy exists, no Lv. 40 of the
     family has a skill left to take, and no other copy wants one, so there is
     nothing for this one to feed. */
  const notNeededOnly = { alreadyHaveLevel40: false, familyFullySkilled: false, fodderMon: false, notNeeded: true, candidateLevel: 1 };
  const finishedFamily = selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10101, level: 1, maxSkilled: false, copies: 1 },
    { masterId: 10102, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(finishedFamily.matches(10101, notNeededOnly), true,
    'an unawakened copy of a monster already levelled and max skilled is not needed');
  assert.equal(finishedFamily.matches(10102, notNeededOnly), false,
    'a sibling of another element is not levelled merely because its family is');
  assert.equal(finishedFamily.matches(10111, { ...notNeededOnly, candidateLevel: 40 }), false,
    'the only Lv. 40 copy must not count itself as the levelled one');
  assert.equal(fodder.matches(10101, notNeededOnly), false,
    'a family with an unskilled Lv. 40 still needs its fodder');
  assert.equal(selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10131, level: 1, maxSkilled: false, copies: 1 },
  ]).matches(10131, notNeededOnly), false, 'a Lv. 40 1A does not make its 2A spare');
  assert.equal(noLevel40.matches(20002, notNeededOnly), false,
    'a family without any Lv. 40 is not settled yet');
  const raisedSibling = selectionIndex([
    { masterId: 10111, level: 40, maxSkilled: true, copies: 1 },
    { masterId: 10102, level: 25, maxSkilled: false, copies: 1 },
    { masterId: 10101, level: 1, maxSkilled: false, copies: 1 },
  ]);
  assert.equal(raisedSibling.matches(10101, notNeededOnly), false,
    'a raised family member below Lv. 40 still needs the fodder');
  assert.equal(raisedSibling.matches(10101, fodderOnly), true,
    'and the same copy is its fodder');
  for (const [masterId, candidateLevel] of [[10101, 1], [10102, 1], [10113, 1], [10105, 1], [10104, 40]]) {
    const requirements = { alreadyHaveLevel40: false, familyFullySkilled: false, candidateLevel };
    assert.ok(!(fodder.matches(masterId, { ...requirements, fodderMon: true, notNeeded: false })
      && fodder.matches(masterId, { ...requirements, fodderMon: false, notNeeded: true })),
      `${masterId} must not be both fodder and not needed`);
  }

  console.log('Monster selection preserves owned lineages and recognizes shared skill-up groups.');
} finally {
  await server.close();
}
