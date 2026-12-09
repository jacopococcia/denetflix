import {describe, expect, it} from 'vitest';
import {FALLBACK_MOVIES} from '../../data/fallbackMovies';
import {DEFAULT_QUIZ_ANSWERS} from '../../data/quizQuestions';
import {normalizeJustWatchCatalogMovie} from '../../services/catalogDiscoveryService';
import {inferTraitsFromGenres, normalizeTmdbMovieDetail} from '../../services/tmdbService';
import type {MoodPreference} from '../../types/quiz';
import {
  evaluateMoodCompatibility,
  getMoodPreferredGenres,
  hasHardMoodClash,
} from '../moodGenreMatrix';
import {buildUserPreferences, rankAndSelectMovies, RESULTS_PER_PAGE} from '../scoring';

describe('Mood-to-genre coherence, tonal clash guardrails, and live inference', () => {
  it('never tags JustWatch Horror+Action/Adventure or dystopian Sci-Fi+Thriller as fun-light or feel-good', () => {
    const monsterHorror = normalizeJustWatchCatalogMovie({
      id: 'jw-croc',
      title: 'The Great Alligator',
      year: 1979,
      runtime: 90,
      overview: 'A giant crocodile terrorizes tourists near an island resort.',
      productionCountries: ['IT'],
      posterUrl: null,
      genreCodes: ['hrr', 'act'],
      director: 'Sergio Martino',
      imdbVotes: 1600,
      imdbScore: 5.1,
    })!;

    expect(monsterHorror.genres).toContain('Horror');
    expect(monsterHorror.genres).toContain('Adventure');
    expect(monsterHorror.moods).toContain('dark-entertaining');
    expect(monsterHorror.moods).not.toContain('fun-light');
    expect(monsterHorror.moods).not.toContain('feel-good');
    expect(monsterHorror.contexts).not.toContain('family');

    const dystopianSciFi = normalizeJustWatchCatalogMovie({
      id: 'jw-dystopia',
      title: 'Neon Precinct 1991',
      year: 1984,
      runtime: 102,
      overview: 'In a dystopian police state, a fugitive uncovers a brutal conspiracy.',
      productionCountries: ['US'],
      posterUrl: null,
      genreCodes: ['scf', 'trl'],
      director: 'John Carpenter',
      imdbVotes: 4000,
      imdbScore: 7.0,
    })!;

    expect(dystopianSciFi.moods).toContain('dark-entertaining');
    expect(dystopianSciFi.moods).not.toContain('fun-light');
    expect(dystopianSciFi.moods).not.toContain('feel-good');

    const grittyAction = normalizeJustWatchCatalogMovie({
      id: 'jw-revenge',
      title: 'Street Mercenary',
      year: 1976,
      runtime: 95,
      overview: 'A lone mercenary seeks brutal vengeance against a ruthless cartel.',
      productionCountries: ['IT'],
      posterUrl: null,
      genreCodes: ['act'],
      director: 'Enzo G. Castellari',
      imdbVotes: 900,
      imdbScore: 6.4,
    })!;

    expect(grittyAction.moods).toContain('exciting');
    expect(grittyAction.moods).toContain('dark-entertaining');
    expect(grittyAction.moods).not.toContain('fun-light');
    expect(grittyAction.moods).not.toContain('feel-good');
  });

  it('keeps plain Family/Romance comedies free of weird-good and dark-entertaining tags', () => {
    const romCom = inferTraitsFromGenres(
      ['Comedy', 'Romance'],
      98,
      900,
      'it',
      'A charming schoolteacher falls in love during a sunny summer holiday in Rome.',
    );
    expect(romCom.moods).toContain('fun-light');
    expect(romCom.moods).toContain('feel-good');
    expect(romCom.moods).not.toContain('weird-good');
    expect(romCom.moods).not.toContain('dark-entertaining');

    const familyComedy = inferTraitsFromGenres(
      ['Family', 'Comedy'],
      92,
      1200,
      'en',
      'Two siblings adopt a mischievous stray dog during summer vacation.',
    );
    expect(familyComedy.moods).toContain('feel-good');
    expect(familyComedy.moods).toContain('fun-light');
    expect(familyComedy.moods).not.toContain('weird-good');
    expect(familyComedy.moods).not.toContain('dark-entertaining');
  });

  it('does not tag grounded Thriller+Mystery titles as weird-good or gory Horror+Comedy as fun-light', () => {
    const detectiveThriller = normalizeJustWatchCatalogMovie({
      id: 'jw-detective',
      title: 'Cold Harbor Witness',
      year: 1974,
      runtime: 105,
      overview: 'A veteran inspector investigates a corrupt dockside murder ring.',
      productionCountries: ['FR'],
      posterUrl: null,
      genreCodes: ['trl'],
      director: 'Claude Sautet',
      imdbVotes: 1400,
      imdbScore: 7.2,
    })!;

    expect(detectiveThriller.moods).toContain('dark-entertaining');
    expect(detectiveThriller.moods).not.toContain('weird-good');
    expect(detectiveThriller.moods).not.toContain('fun-light');

    const splatterComedy = normalizeTmdbMovieDetail({
      id: 888001,
      title: 'Morgue Splatter',
      release_date: '1986-10-12',
      overview: 'A crazed doctor mutilates corpses in a gory bloodbath inside the basement.',
      genres: [
        {id: 27, name: 'Horror'},
        {id: 35, name: 'Comedy'},
      ],
      vote_count: 400,
      original_language: 'en',
    })!;

    expect(splatterComedy.moods).toContain('dark-entertaining');
    expect(splatterComedy.moods).toContain('weird-good');
    expect(splatterComedy.moods).not.toContain('fun-light');
    expect(splatterComedy.moods).not.toContain('feel-good');
  });

  it('infers tragic tone from bleak overviews and prevents feel-good tagging', () => {
    const tragicWar = normalizeTmdbMovieDetail({
      id: 888002,
      title: 'Ashes of 1943',
      release_date: '1967-04-10',
      overview: 'A heartbreaking tragedy following doomed partisans caught in a brutal massacre.',
      genres: [
        {id: 10752, name: 'War'},
        {id: 12, name: 'Adventure'},
      ],
      vote_count: 300,
      original_language: 'it',
    })!;

    expect(tragicWar.hasSadEnding).toBe(true);
    expect(tragicWar.moods).not.toContain('feel-good');
    expect(tragicWar.moods).not.toContain('fun-light');
  });

  it('prevents round-robin interleaving from promoting pure Horror onto Page 1 for Comedy+Horror feel-good queries', () => {
    const prefs = buildUserPreferences(
      {
        ...DEFAULT_QUIZ_ANSWERS,
        decade: 'surprise',
        origin: 'any',
        genres: ['Comedy', 'Horror'],
        mood: 'feel-good',
      },
      'US',
    );

    const ranked = rankAndSelectMovies(FALLBACK_MOVIES, prefs);
    const page1 = ranked.slice(0, RESULTS_PER_PAGE);

    expect(page1.length).toBe(RESULTS_PER_PAGE);
    for (const item of page1) {
      expect(hasHardMoodClash(item.movie, 'feel-good'), `Unexpected clash on Page 1: ${item.movie.title}`).toBe(false);
      expect(item.movie.hasSadEnding, `Sad ending on feel-good Page 1: ${item.movie.title}`).toBe(false);
      expect(item.movie.moods).toContain('feel-good');
    }

    // Pure Horror films must strictly trail behind feel-good matches
    const lastFeelGoodIdx = ranked.reduce(
      (acc, r, idx) => (r.moodTier === 3 ? idx : acc),
      -1,
    );
    const firstClashingHorrorIdx = ranked.findIndex(
      (r) => r.movie.genres.includes('Horror') && !r.movie.genres.includes('Comedy'),
    );
    expect(firstClashingHorrorIdx).toBeGreaterThan(lastFeelGoodIdx);
  });

  it('keeps Page 1 100% tonally coherent across every mood when genres are open (Surprise me)', () => {
    const moodsToCheck: MoodPreference[] = [
      'feel-good',
      'fun-light',
      'dark-entertaining',
      'weird-good',
      'exciting',
      'nostalgic',
      'unforgettable',
    ];

    for (const mood of moodsToCheck) {
      const prefs = buildUserPreferences(
        {
          ...DEFAULT_QUIZ_ANSWERS,
          decade: 'surprise',
          origin: 'any',
          genres: [],
          mood,
        },
        'US',
      );
      const ranked = rankAndSelectMovies(FALLBACK_MOVIES, prefs, undefined, 42);
      const page1 = ranked.slice(0, RESULTS_PER_PAGE);
      expect(page1.length).toBe(RESULTS_PER_PAGE);

      for (const item of page1) {
        const compat = evaluateMoodCompatibility(item.movie, mood);
        expect(
          compat.tier,
          `Expected Tier 3 coherent match on Page 1 for mood=${mood}, got "${item.movie.title}" (tier=${compat.tier}, genres=${item.movie.genres.join(',')})`,
        ).toBe(3);
        expect(compat.hasClash).toBe(false);
      }
    }
  });

  it('verifies curated FALLBACK_MOVIES catalog has zero self-contradictory mood tags', () => {
    for (const movie of FALLBACK_MOVIES) {
      if (movie.hasSadEnding) {
        expect(
          movie.moods.includes('feel-good'),
          `${movie.title} has hasSadEnding=true and feel-good`,
        ).toBe(false);
        expect(
          movie.moods.includes('fun-light'),
          `${movie.title} has hasSadEnding=true and fun-light`,
        ).toBe(false);
      }

      const isPureHorror =
        movie.genres.includes('Horror') &&
        !movie.genres.includes('Comedy') &&
        !movie.genres.includes('Family') &&
        !movie.genres.includes('Musical');
      if (isPureHorror) {
        expect(movie.moods.includes('feel-good'), `Pure Horror ${movie.title} tagged feel-good`).toBe(false);
        expect(movie.moods.includes('fun-light'), `Pure Horror ${movie.title} tagged fun-light`).toBe(false);
      }

      const isPureWar =
        movie.genres.includes('War') &&
        !movie.genres.includes('Comedy') &&
        !movie.genres.includes('Family') &&
        !movie.genres.includes('Musical');
      if (isPureWar) {
        expect(movie.moods.includes('feel-good'), `Pure War ${movie.title} tagged feel-good`).toBe(false);
        expect(movie.moods.includes('fun-light'), `Pure War ${movie.title} tagged fun-light`).toBe(false);
      }

      const isPureFamily =
        movie.genres.includes('Family') &&
        !movie.genres.includes('Horror') &&
        !movie.genres.includes('Thriller') &&
        !movie.genres.includes('Crime') &&
        !movie.genres.includes('Mystery') &&
        !movie.genres.includes('War');
      if (isPureFamily) {
        expect(
          movie.moods.includes('dark-entertaining'),
          `Pure Family ${movie.title} tagged dark-entertaining`,
        ).toBe(false);
      }
    }
  });

  it('returns mood-aligned discovery genres respecting deal-breaker exclusions', () => {
    const feelGoodGenres = getMoodPreferredGenres('feel-good');
    expect(feelGoodGenres).toContain('Comedy');
    expect(feelGoodGenres).toContain('Family');
    expect(feelGoodGenres).not.toContain('Horror');
    expect(feelGoodGenres).not.toContain('War');

    const darkNoHorror = getMoodPreferredGenres('dark-entertaining', ['avoid-horror']);
    expect(darkNoHorror).not.toContain('Horror');
    expect(darkNoHorror).toContain('Thriller');
    expect(darkNoHorror).toContain('Crime');
  });
});
