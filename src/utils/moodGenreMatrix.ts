import type {Movie} from '../types/movie';
import type {ExclusionPreference, MoodPreference, MovieGenre} from '../types/quiz';

export type MoodCompatibilityTier = 0 | 1 | 2 | 3;

export interface MoodCompatibilityResult {
  /**
   * 3 = Exact coherent match (movie has the mood tag AND zero tonal clash)
   * 2 = Compatible adjacent match (no direct tag, zero clash, genres naturally align with mood)
   * 1 = Neutral fallback (no clash, weak genre affinity)
   * 0 = Hard tonal clash (e.g., pure Horror/War or sad ending for 'feel-good'/'fun-light',
   *     or pure Family/wholesome comedy for 'dark-entertaining')
   */
  tier: MoodCompatibilityTier;
  hasClash: boolean;
  hasDirectMoodTag: boolean;
  affinityScore: number;
  scoreBonus: number;
}

/**
 * Ordered genre preferences for each mood, used both to guide live catalog discovery
 * when the user leaves genres open ("Surprise me") and to score natural mood-genre affinity.
 */
export const MOOD_PREFERRED_GENRES: Record<MoodPreference, readonly MovieGenre[]> = {
  'fun-light': ['Comedy', 'Adventure', 'Musical', 'Family', 'Romance', 'Fantasy'],
  'feel-good': ['Comedy', 'Family', 'Romance', 'Musical', 'Adventure', 'Fantasy'],
  exciting: ['Action', 'Adventure', 'Thriller', 'Crime', 'Science fiction', 'War'],
  nostalgic: ['Adventure', 'Comedy', 'Family', 'Romance', 'Musical', 'Fantasy'],
  'weird-good': ['Science fiction', 'Fantasy', 'Horror', 'Mystery', 'Musical', 'Comedy'],
  'dark-entertaining': ['Horror', 'Thriller', 'Crime', 'Mystery', 'Science fiction', 'War'],
  unforgettable: ['Science fiction', 'Thriller', 'Mystery', 'Horror', 'Crime', 'Fantasy', 'War', 'Comedy'],
};

const CORE_GENRE_AFFINITY: Record<MoodPreference, ReadonlySet<MovieGenre>> = {
  'fun-light': new Set(['Comedy', 'Family', 'Musical', 'Romance', 'Adventure']),
  'feel-good': new Set(['Comedy', 'Family', 'Romance', 'Musical', 'Adventure', 'Fantasy']),
  exciting: new Set(['Action', 'Adventure', 'Thriller', 'Crime', 'War', 'Science fiction']),
  nostalgic: new Set(['Adventure', 'Family', 'Romance', 'Comedy', 'Musical', 'Fantasy']),
  'weird-good': new Set(['Science fiction', 'Fantasy', 'Horror', 'Mystery']),
  'dark-entertaining': new Set(['Horror', 'Thriller', 'Crime', 'Mystery', 'War']),
  unforgettable: new Set(['Science fiction', 'Thriller', 'Mystery', 'Horror', 'Crime', 'War', 'Fantasy']),
};

export const BLEAK_OVERVIEW_PATTERN =
  /\b(serial killer|massacre|slaughter|torture|rape|cannibal|splatter|gore|gory|mutilat|dismember|genocide|concentration camp|holocaust|nazi|suicide|tragic|tragedy|doomed|apocalypse|post-apocalyptic|dystopian|exorcism|satanic|demonic|demon|necrophilia|brutal murder|bloodbath|homicide|stalker|psycho killer|body horror|corpses?)\b/i;

export const TRAGIC_ENDING_OVERVIEW_PATTERN =
  /\b(tragic ending|tragedy|doomed|concentration camp|holocaust|genocide|suicide|fatal ending|heartbreaking)\b/i;

export const DARK_GRITTY_OVERVIEW_PATTERN =
  /\b(murder|killer|assassin|cartel|mafia|mobster|gangster|revenge|vengeance|hostage|kidnap|terrorist|haunting|haunted|vampire|zombie|slasher|occult|cultist|cursed|nightmare|sinister|macabre|noir|underworld|conspiracy|paranoia|psychopath|corrupt|brutal|violent|bloody|deadly|hellish)\b/i;

export const LIGHT_FUN_OVERVIEW_PATTERN =
  /\b(comedy|comedic|hilarious|lighthearted|heartwarming|charming|playful|whimsical|feel-good|cheerful|slapstick|rom-com|romantic comedy|misadventures?|bumbling|goofy|spoof|parody|zany|caper|buddy comedy|farce|screwball|delightful|uplifting|joyful|sunny)\b/i;

export const WEIRD_CULT_OVERVIEW_PATTERN =
  /\b(bizarre|surreal|eccentric|psychedelic|hallucinatory|absurd|dreamlike|fever dream|occult|mutant|time travel|alternate dimension|parallel universe|alien|extraterrestrial|mad scientist|rock opera|campy|camp|offbeat|mind-bending|body-swapping|telekinesis|psychic|otherworldly|weird|bizarro|cult classic)\b/i;

export const EXCITING_OVERVIEW_PATTERN =
  /\b(chase|heist|escape|explosion|explosive|martial arts|kung fu|adrenaline|race against time|mission|mercenary|showdown|shootout|thrilling|fast-paced|high-stakes|rescue|survival|quest|battle|combat)\b/i;

export const NOSTALGIC_OVERVIEW_PATTERN =
  /\b(coming-of-age|childhood|summer|nostalgia|nostalgic|hometown|memories|vintage|retro|teenage|adolescent|youth|reunion|friendship|classic|golden age|old-fashioned)\b/i;

/**
 * Returns mood-aligned genres filtered against user deal-breaker exclusions.
 */
export function getMoodPreferredGenres(
  mood: MoodPreference,
  exclusions: ExclusionPreference[] = [],
): MovieGenre[] {
  const avoidHorror = exclusions.includes('avoid-horror');
  const avoidRomance = exclusions.includes('avoid-romance');
  const preferred = MOOD_PREFERRED_GENRES[mood] || MOOD_PREFERRED_GENRES.unforgettable;

  return preferred.filter((genre) => {
    if (avoidHorror && genre === 'Horror') return false;
    if (avoidRomance && genre === 'Romance') return false;
    return true;
  });
}

/**
 * Detects genuine tonal contradictions between a movie and the user's chosen mood.
 * Never used to hide films in strict single-genre queries; used to push clashing films
 * to Tier 0 (strictly behind all coherent matches).
 */
export function hasHardMoodClash(
  movie: Pick<Movie, 'genres' | 'hasSadEnding' | 'synopsis' | 'moods'>,
  mood: MoodPreference,
): boolean {
  const genres = movie.genres;
  const synopsis = movie.synopsis || '';
  const hasHorror = genres.includes('Horror');
  const hasWar = genres.includes('War');
  const hasCrime = genres.includes('Crime');
  const hasThriller = genres.includes('Thriller');
  const hasMystery = genres.includes('Mystery');
  const hasComedy = genres.includes('Comedy');
  const hasFamily = genres.includes('Family');
  const hasMusical = genres.includes('Musical');
  const hasRomance = genres.includes('Romance');
  const hasSciFi = genres.includes('Science fiction');
  const hasFantasy = genres.includes('Fantasy');
  const hasAction = genres.includes('Action');
  const hasAdventure = genres.includes('Adventure');

  const hasLightAnchor = hasComedy || hasFamily || hasMusical;
  const hasWarmAnchor = hasLightAnchor || hasRomance;
  const hasDarkGenre = hasHorror || hasWar || hasCrime || hasThriller || hasMystery;
  const isBleakText = BLEAK_OVERVIEW_PATTERN.test(synopsis);
  const isGrittyText = DARK_GRITTY_OVERVIEW_PATTERN.test(synopsis);
  const isLightText = LIGHT_FUN_OVERVIEW_PATTERN.test(synopsis);

  switch (mood) {
    case 'feel-good': {
      if (movie.hasSadEnding) return true;
      // Pure Horror or War without Comedy/Family/Musical is never feel-good
      if (hasHorror && !hasLightAnchor) return true;
      if (hasWar && !hasLightAnchor) return true;
      // Bleak/gory/massacre plots clash even if comedy/fantasy is co-tagged
      if (isBleakText && !isLightText) return true;
      // Gritty Crime/Thriller without any warm anchor
      if ((hasCrime || hasThriller) && !hasWarmAnchor) return true;
      // Horror + Comedy that isn't explicitly curated as feel-good (e.g. splatter/black comedy)
      if (hasHorror && hasComedy && !movie.moods.includes('feel-good') && (isGrittyText || isBleakText)) {
        return true;
      }
      return false;
    }

    case 'fun-light': {
      if (movie.hasSadEnding) return true;
      // Pure Horror or pure War without Comedy/Family/Musical
      if (hasHorror && !hasLightAnchor) return true;
      if (hasWar && !hasLightAnchor) return true;
      // Bleak/splatter/torture/tragic plots are not fun & light
      if (isBleakText && !isLightText) return true;
      // Gritty Crime/Thriller without Comedy/Family/Musical/Romance
      if ((hasCrime || hasThriller) && !hasWarmAnchor) return true;
      return false;
    }

    case 'dark-entertaining': {
      // Pure Family films with no dark genres are never dark-entertaining
      if (hasFamily && !hasDarkGenre) return true;
      // Wholesome Comedy/Romance/Musical with zero dark/sci-fi/action edge and no dark text
      if (hasWarmAnchor && !hasDarkGenre && !hasSciFi && !hasAction && !isGrittyText && !isBleakText) {
        return true;
      }
      // Pure light Adventure/Fantasy without dark genre or gritty tone
      if ((hasAdventure || hasFantasy) && !hasDarkGenre && !hasSciFi && !hasAction && !isGrittyText && !isBleakText) {
        return true;
      }
      return false;
    }

    case 'weird-good': {
      // Straightforward realistic War or Action/Crime without Sci-Fi/Fantasy/Horror/Mystery/Comedy/Musical or weird text
      if (
        !hasSciFi &&
        !hasFantasy &&
        !hasHorror &&
        !hasMystery &&
        !hasMusical &&
        !WEIRD_CULT_OVERVIEW_PATTERN.test(synopsis) &&
        !movie.moods.includes('weird-good')
      ) {
        if (hasWar || hasFamily || hasRomance) return true;
      }
      return false;
    }

    case 'exciting': {
      // Quiet Romance/Family/Musical/Comedy with zero kinetic or suspense genres
      const hasKineticOrSuspense =
        hasAction || hasAdventure || hasThriller || hasCrime || hasWar || hasSciFi || hasHorror;
      if (!hasKineticOrSuspense && !EXCITING_OVERVIEW_PATTERN.test(synopsis) && !movie.moods.includes('exciting')) {
        return true;
      }
      return false;
    }

    case 'nostalgic': {
      // Extreme gore/splatter/torture horrors clash with nostalgic warmth unless explicitly tagged nostalgic
      if (hasHorror && isBleakText && !movie.moods.includes('nostalgic')) {
        return true;
      }
      return false;
    }

    case 'unforgettable':
    default:
      return false;
  }
}

/**
 * Evaluates full mood compatibility for ranking and tiering.
 */
export function evaluateMoodCompatibility(
  movie: Pick<Movie, 'genres' | 'moods' | 'hasSadEnding' | 'synopsis'>,
  mood: MoodPreference,
): MoodCompatibilityResult {
  const hasClash = hasHardMoodClash(movie, mood);
  const hasDirectMoodTag = movie.moods.includes(mood);

  const coreSet = CORE_GENRE_AFFINITY[mood];
  const preferredList = MOOD_PREFERRED_GENRES[mood];

  let matchedCoreCount = 0;
  let bestPreferredRank = -1;
  for (const genre of movie.genres) {
    if (coreSet.has(genre)) {
      matchedCoreCount += 1;
    }
    const idx = preferredList.indexOf(genre);
    if (idx !== -1 && (bestPreferredRank === -1 || idx < bestPreferredRank)) {
      bestPreferredRank = idx;
    }
  }

  // Reward natural genre-mood fit (up to +15 pts)
  const rankBonus = bestPreferredRank >= 0 ? Math.max(2, 10 - bestPreferredRank * 2) : 0;
  const affinityScore = Math.min(15, matchedCoreCount * 4 + rankBonus);

  if (hasClash) {
    return {
      tier: 0,
      hasClash: true,
      hasDirectMoodTag,
      affinityScore: 0,
      scoreBonus: -15,
    };
  }

  if (hasDirectMoodTag) {
    return {
      tier: 3,
      hasClash: false,
      hasDirectMoodTag: true,
      affinityScore,
      scoreBonus: 70 + affinityScore,
    };
  }

  if (matchedCoreCount > 0) {
    return {
      tier: 2,
      hasClash: false,
      hasDirectMoodTag: false,
      affinityScore,
      scoreBonus: 30 + Math.min(10, affinityScore),
    };
  }

  return {
    tier: 1,
    hasClash: false,
    hasDirectMoodTag: false,
    affinityScore: 0,
    scoreBonus: 10,
  };
}

/**
 * Context-aware mood and tone inference for live-discovered movies (JustWatch, TMDB,
 * Wikidata, Internet Archive). Evaluates the FULL genre combination plus synopsis cues
 * so dark/horror/war/crime combinations never receive contradictory 'fun-light' or
 * 'feel-good' tags, and plain family/romance comedies never get 'weird-good' or 'dark-entertaining'.
 */
export function inferMoodsAndTone(
  genres: MovieGenre[],
  overview?: string,
): {
  moods: MoodPreference[];
  hasSadEnding: boolean;
  isDarkCore: boolean;
  isBleakOverview: boolean;
} {
  const ov = (overview || '').trim();
  const hasHorror = genres.includes('Horror');
  const hasWar = genres.includes('War');
  const hasCrime = genres.includes('Crime');
  const hasThriller = genres.includes('Thriller');
  const hasMystery = genres.includes('Mystery');
  const hasAction = genres.includes('Action');
  const hasAdventure = genres.includes('Adventure');
  const hasComedy = genres.includes('Comedy');
  const hasFamily = genres.includes('Family');
  const hasMusical = genres.includes('Musical');
  const hasRomance = genres.includes('Romance');
  const hasFantasy = genres.includes('Fantasy');
  const hasSciFi = genres.includes('Science fiction');

  const isBleakOverview = Boolean(ov && BLEAK_OVERVIEW_PATTERN.test(ov));
  const isTragicOverview = Boolean(ov && TRAGIC_ENDING_OVERVIEW_PATTERN.test(ov));
  const isGrittyOverview = Boolean(ov && DARK_GRITTY_OVERVIEW_PATTERN.test(ov));
  const isLightOverview = Boolean(ov && LIGHT_FUN_OVERVIEW_PATTERN.test(ov));
  const isWeirdOverview = Boolean(ov && WEIRD_CULT_OVERVIEW_PATTERN.test(ov));
  const isExcitingOverview = Boolean(ov && EXCITING_OVERVIEW_PATTERN.test(ov));
  const isNostalgicOverview = Boolean(ov && NOSTALGIC_OVERVIEW_PATTERN.test(ov));

  const hasLightCore = hasComedy || hasFamily || hasMusical;
  const hasDarkCore = hasHorror || hasWar || hasCrime || hasThriller;
  const isPureDark = hasDarkCore && !hasLightCore;
  const isPureJustWatchActionBundle =
    hasAction &&
    hasAdventure &&
    !hasComedy &&
    !hasFamily &&
    !hasMusical &&
    !hasRomance &&
    !hasFantasy;

  const moods = new Set<MoodPreference>();

  // 1. Dark but entertaining
  if (hasHorror || hasThriller || hasCrime || hasWar) {
    moods.add('dark-entertaining');
  } else if (hasMystery && !hasFamily && !isLightOverview) {
    moods.add('dark-entertaining');
  } else if ((hasSciFi || hasAction) && (isBleakOverview || isGrittyOverview) && !hasFamily) {
    moods.add('dark-entertaining');
  }

  // 2. Exciting & fast-paced
  if (hasAction || hasThriller || hasWar || hasCrime) {
    moods.add('exciting');
  } else if (hasAdventure && !isTragicOverview) {
    moods.add('exciting');
  } else if (hasSciFi && (isExcitingOverview || hasHorror)) {
    moods.add('exciting');
  } else if (isExcitingOverview && !hasFamily) {
    moods.add('exciting');
  }

  // 3. Fun & light (strictly guarded against pure dark genres & bleak plots)
  const canBeFunLight =
    !isPureDark &&
    !isBleakOverview &&
    !isTragicOverview &&
    !(hasHorror && isGrittyOverview && !isLightOverview) &&
    !(hasWar && !hasLightCore);

  if (canBeFunLight) {
    if (hasComedy || hasFamily || hasMusical) {
      moods.add('fun-light');
    } else if (hasRomance && !hasDarkCore && !hasMystery && !isGrittyOverview) {
      moods.add('fun-light');
    } else if (hasAdventure && !isPureJustWatchActionBundle && !hasDarkCore && !isGrittyOverview) {
      moods.add('fun-light');
    } else if (isLightOverview && !hasDarkCore) {
      moods.add('fun-light');
    }
  }

  // 4. Feel-good & warm (even stricter than fun-light: no Horror/War/Crime/Thriller unless clearly light/warm)
  const canBeFeelGood =
    !hasHorror &&
    !isBleakOverview &&
    !isTragicOverview &&
    !(hasWar && !hasLightCore) &&
    !((hasCrime || hasThriller) && !hasLightCore && !hasRomance);

  if (canBeFeelGood) {
    if (hasFamily || hasMusical) {
      moods.add('feel-good');
    } else if (hasRomance && !isGrittyOverview) {
      moods.add('feel-good');
    } else if (hasComedy && !hasCrime && !hasThriller && !hasWar && !isGrittyOverview) {
      moods.add('feel-good');
    } else if (hasComedy && isLightOverview && !isGrittyOverview) {
      moods.add('feel-good');
    } else if (
      (hasAdventure || hasFantasy) &&
      !isPureJustWatchActionBundle &&
      !hasDarkCore &&
      !hasMystery &&
      !isGrittyOverview
    ) {
      moods.add('feel-good');
    }
  }

  // 5. Weird in a good way (reserved for genuinely offbeat/cult/speculative/surreal combinations)
  if (hasSciFi || hasFantasy || hasHorror) {
    moods.add('weird-good');
  } else if (hasMystery && !hasThriller && !hasAction && !hasWar && !hasCrime) {
    moods.add('weird-good');
  } else if (isWeirdOverview) {
    moods.add('weird-good');
  }

  // 6. Nostalgic & vintage (warm retro/coming-of-age/classic adventure/romance/family/musical)
  if ((hasFamily || hasRomance || hasMusical) && !isBleakOverview) {
    moods.add('nostalgic');
  } else if (hasComedy && !hasHorror && !isBleakOverview) {
    moods.add('nostalgic');
  } else if (hasAdventure && !hasHorror && !hasWar && !hasCrime && !isBleakOverview) {
    moods.add('nostalgic');
  } else if (hasFantasy && !hasHorror && !isBleakOverview) {
    moods.add('nostalgic');
  } else if (isNostalgicOverview && !isBleakOverview) {
    moods.add('nostalgic');
  }

  // 7. Unforgettable (distinctive dramatic/speculative/mystery/auteur-leaning genres)
  if (hasSciFi || hasMystery || hasWar || hasFantasy) {
    moods.add('unforgettable');
  } else if ((hasHorror || hasThriller || hasCrime) && (isBleakOverview || genres.length >= 2)) {
    moods.add('unforgettable');
  } else if (hasRomance && hasMusical) {
    moods.add('unforgettable');
  }

  // Safety net: ensure every movie gets at least one coherent mood
  if (moods.size === 0) {
    if (hasDarkCore || isBleakOverview || isGrittyOverview) {
      moods.add('dark-entertaining');
      moods.add('unforgettable');
    } else if (hasAction || hasAdventure) {
      moods.add('exciting');
      moods.add('nostalgic');
    } else {
      moods.add('nostalgic');
      moods.add('unforgettable');
    }
  }

  return {
    moods: Array.from(moods),
    hasSadEnding: isTragicOverview && !isLightOverview,
    isDarkCore: hasDarkCore,
    isBleakOverview,
  };
}
