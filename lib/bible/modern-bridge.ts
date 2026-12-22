/**
 * Modern words the 1611 text never uses, paired with the wording it uses for the same thing.
 * "favoritism" appears nowhere in the KJV; "respect of persons" (Acts 10:34, James 2:1) and
 * "partiality" (1 Tim 5:21) do.
 *
 * Rules for this list, so it stays a dictionary and not a commentary:
 * - Lexical equivalents only, never a doctrinal or thematic reading ("anxiety" → "take no
 *   thought", never "anxiety" → a verse someone thinks is about it).
 * - Every wording must occur in the 1611 text (each was counted against it when added). search.ts
 *   also skips any wording whose words are absent from the index, so a bad entry finds nothing
 *   rather than something wrong.
 * - Search always reports which wordings it used (`expanded`), so no result arrives unexplained.
 *
 * Keys are lower-case modern words as typed. Spelling variants (favour/favor) are NOT listed:
 * the near-spelling pass in search.ts reaches those.
 */
export const MODERN_BRIDGE: Record<string, string[]> = {};

const GROUPS: [string[], string[]][] = [
  [
    ["favoritism", "favouritism", "favorites", "favourites", "partial", "impartial", "impartiality", "bias", "biased", "prejudice", "prejudiced", "discrimination"],
    ["respect of persons", "respecter of persons", "partiality", "accept the person"],
  ],
  [["gossip", "gossips", "gossiping", "gossiper"], ["whisperer", "busybodies", "tattlers", "backbiters"]],
  [["anxiety", "anxious", "worry", "worried", "worrying", "worries"], ["take no thought", "careful", "heaviness"]],
  [["depression", "depressed", "sadness"], ["heaviness", "sorrow"]],
  [["greed", "greedy"], ["covetousness"]],
  [["jealousy"], ["jealous", "envy"]],
  [["laziness", "lazy"], ["slothful", "sluggard"]],
  [["revenge"], ["vengeance", "avenge"]],
  [["slavery"], ["bondage"]],
  [["tax", "taxes"], ["tribute"]],
  [["gluttony"], ["glutton"]],
  [["arrogance", "arrogant"], ["arrogancy", "pride"]],
  [["divorce", "divorced"], ["divorcement", "put away his wife"]],
  [["generosity", "generous"], ["bountiful", "liberal"]],
  [["happiness"], ["happy", "joy"]],
  [["loneliness", "lonely"], ["alone"]],
  [["cheating", "dishonesty"], ["deceit"]],
  [["alcohol"], ["strong drink", "drunkenness"]],
  [["salary", "paycheck"], ["wages", "hire"]],
];
for (const [words, wordings] of GROUPS) for (const w of words) MODERN_BRIDGE[w] = wordings;
