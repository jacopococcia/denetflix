import {lazy, Suspense, useCallback, useEffect, useRef, useState} from 'react';
import {Footer} from './components/Footer';
import {Header} from './components/Header';
import type {LegalModalTopic} from './components/LegalModal';
import {RetroBackdrop} from './components/RetroBackdrop';
import {DEFAULT_QUIZ_ANSWERS, QUIZ_QUESTIONS} from './data/quizQuestions';
import {HomePage} from './pages/HomePage';
import type {RecommendationBundle} from './types/movie';
import type {QuizAnswersMap} from './types/quiz';
import {getDefaultCountryCode} from './utils/formatters';
import {syncPageSeo} from './utils/seo';
import {playReelSpin, playResultsReady} from './utils/soundEffects';

// Code-split non-initial views & modals so the HomePage initial JS bundle stays minimal for fast mobile FCP/TBT
const loadQuizPage = () => import('./pages/QuizPage').then((m) => ({default: m.QuizPage}));
const loadResultsPage = () => import('./pages/ResultsPage').then((m) => ({default: m.ResultsPage}));
const loadLoadingMessages = () =>
  import('./components/LoadingMessages').then((m) => ({default: m.LoadingMessages}));
const loadLegalModal = () => import('./components/LegalModal').then((m) => ({default: m.LegalModal}));
const loadErrorBanner = () =>
  import('./components/ErrorBanner').then((m) => ({default: m.ErrorBanner}));

const QuizPage = lazy(loadQuizPage);
const ResultsPage = lazy(loadResultsPage);
const LoadingMessages = lazy(loadLoadingMessages);
const LegalModal = lazy(loadLegalModal);
const ErrorBanner = lazy(loadErrorBanner);

type ActiveView = 'home' | 'quiz' | 'loading' | 'results';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswersMap>(DEFAULT_QUIZ_ANSWERS);
  const [countryCode, setCountryCode] = useState<string>(() => getDefaultCountryCode());
  const [bundle, setBundle] = useState<RecommendationBundle | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalModalTopic | null>(null);

  const activeRequestRef = useRef<AbortController | null>(null);
  const quizPrefetchedRef = useRef(false);

  const prefetchQuizChunk = useCallback(() => {
    if (quizPrefetchedRef.current) return;
    quizPrefetchedRef.current = true;
    void loadQuizPage();
  }, []);

  const cancelInFlightRequest = useCallback(() => {
    if (activeRequestRef.current) {
      activeRequestRef.current.abort();
      activeRequestRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelInFlightRequest();
  }, [cancelInFlightRequest]);

  useEffect(() => {
    syncPageSeo({
      activeView,
      currentStepIndex,
      totalSteps: QUIZ_QUESTIONS.length,
      answers,
      bundle,
    });
  }, [activeView, currentStepIndex, answers, bundle]);

  const runRecommendationSearch = useCallback(
    async (quizAnswers: QuizAnswersMap, targetCountry: string, shuffleSeed?: number) => {
      cancelInFlightRequest();
      const controller = new AbortController();
      activeRequestRef.current = controller;

      setErrorMessage(null);
      setActiveView('loading');
      const htmlEl = document.documentElement;
      const prevBehavior = htmlEl.style.scrollBehavior;
      htmlEl.style.scrollBehavior = 'auto';
      window.scrollTo({top: 0, left: 0, behavior: 'instant' as ScrollBehavior});
      htmlEl.scrollTop = 0;
      document.body.scrollTop = 0;
      htmlEl.style.scrollBehavior = prevBehavior;

      // Dynamically load recommendation engine chunk on demand so HomePage stays ultra-lean
      playReelSpin();
      void loadResultsPage();
      const recModule = await import('./services/recommendationService');

      if (controller.signal.aborted) return;

      const startedAt = Date.now();
      // Hard upper bound guard so UI never hangs in loading loop even if network stalls
      const safetyTimer = window.setTimeout(() => {
        if (activeRequestRef.current === controller) {
          controller.abort();
        }
      }, 15000);

      try {
        const result = await recModule.generateRecommendations(
          quizAnswers,
          targetCountry,
          controller.signal,
          typeof shuffleSeed === 'number' ? {shuffleSeed} : undefined,
        );

        const elapsed = Date.now() - startedAt;
        if (elapsed < 700) {
          await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(resolve, 700 - elapsed);
            controller.signal.addEventListener(
              'abort',
              () => {
                window.clearTimeout(timeout);
                reject(new DOMException('Aborted', 'AbortError'));
              },
              {once: true},
            );
          });
        }

        if (controller.signal.aborted) return;

        setBundle(result);
        playResultsReady(result.recommendations.length > 0);
        setActiveView('results');
        window.scrollTo({top: 0, behavior: 'smooth'});
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') {
          // Only surface timeout fallback if user didn't intentionally cancel
          if (activeRequestRef.current === controller) {
            setErrorMessage(
              'That lookup took longer than expected. Please try once more!',
            );
            setActiveView('quiz');
          }
          return;
        }
        if (import.meta.env.DEV) {
          console.error('[Denetflix] Recommendation error:', error);
        }
        setErrorMessage(
          'Looks like the movie gremlins are busy. We could not complete that lookup right now—please try again.',
        );
        setActiveView('quiz');
      } finally {
        window.clearTimeout(safetyTimer);
        if (activeRequestRef.current === controller) {
          activeRequestRef.current = null;
        }
      }
    },
    [cancelInFlightRequest],
  );

  const handleStartQuiz = useCallback(() => {
    cancelInFlightRequest();
    setAnswers(DEFAULT_QUIZ_ANSWERS);
    setCurrentStepIndex(0);
    setErrorMessage(null);
    setActiveView('quiz');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, [cancelInFlightRequest]);

  const handleGoHome = useCallback(() => {
    cancelInFlightRequest();
    setErrorMessage(null);
    setActiveView('home');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, [cancelInFlightRequest]);

  const handleNavigateSection = useCallback(
    (sectionId: string) => {
      if (activeView !== 'home') {
        cancelInFlightRequest();
        setActiveView('home');
        window.setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({behavior: 'smooth'});
        }, 60);
        return;
      }
      document.getElementById(sectionId)?.scrollIntoView({behavior: 'smooth'});
    },
    [activeView, cancelInFlightRequest],
  );

  const handleModifyAnswers = useCallback(() => {
    cancelInFlightRequest();
    setCurrentStepIndex(0);
    setActiveView('quiz');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, [cancelInFlightRequest]);

  const handleCountryChangeFromResults = useCallback(
    (newCountry: string) => {
      setCountryCode(newCountry);
      void runRecommendationSearch(answers, newCountry);
    },
    [answers, runRecommendationSearch],
  );

  const handleShuffleLineup = useCallback(() => {
    const nextSeed = Math.floor(Math.random() * 100000) + 1;
    void runRecommendationSearch(answers, countryCode, nextSeed);
  }, [answers, countryCode, runRecommendationSearch]);

  return (
    <div className="film-grain relative flex min-h-dvh flex-col bg-[#0B0D14] text-[#F6F4EE]">
      <RetroBackdrop />

      <Header
        activeView={activeView}
        onStartQuiz={handleStartQuiz}
        onGoHome={handleGoHome}
        onNavigateSection={handleNavigateSection}
      />

      <main className="relative z-10 flex-1">
        {errorMessage ? (
          <Suspense fallback={null}>
            <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
              <ErrorBanner title="Could not load lineup" message={errorMessage} />
            </div>
          </Suspense>
        ) : null}

        {activeView === 'home' ? (
          <HomePage
            countryCode={countryCode}
            onChangeCountry={setCountryCode}
            onStartQuiz={handleStartQuiz}
            onPrefetchQuiz={prefetchQuizChunk}
          />
        ) : null}

        {activeView === 'quiz' ? (
          <Suspense
            fallback={
              <div className="mx-auto flex min-h-[55vh] max-w-3xl items-center justify-center px-4 py-16 text-sm text-[#A8B1C7]">
                Loading retro quiz...
              </div>
            }
          >
            <QuizPage
              currentStepIndex={currentStepIndex}
              answers={answers}
              onUpdateAnswers={setAnswers}
              onStepChange={setCurrentStepIndex}
              onRestart={handleStartQuiz}
              onSubmit={() => void runRecommendationSearch(answers, countryCode)}
            />
          </Suspense>
        ) : null}

        {activeView === 'loading' ? (
          <Suspense
            fallback={
              <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center px-4 py-16 text-center text-base font-semibold text-[#F6F4EE]">
                Digging up your rare retro lineup...
              </div>
            }
          >
            <LoadingMessages
              onCancel={() => {
                cancelInFlightRequest();
                setActiveView('quiz');
              }}
            />
          </Suspense>
        ) : null}

        {activeView === 'results' && bundle ? (
          <Suspense
            fallback={
              <div className="mx-auto flex min-h-[60vh] max-w-5xl items-center justify-center px-4 py-16 text-sm text-[#A8B1C7]">
                Preparing your lineup...
              </div>
            }
          >
            <ResultsPage
              bundle={bundle}
              countryCode={countryCode}
              onChangeCountry={handleCountryChangeFromResults}
              onShuffleLineup={handleShuffleLineup}
              onModifyAnswers={handleModifyAnswers}
              onStartOver={handleStartQuiz}
            />
          </Suspense>
        ) : null}
      </main>

      <div className="cv-auto relative z-10">
        <Footer onOpenLegalModal={setLegalTopic} />
      </div>

      {legalTopic ? (
        <Suspense fallback={null}>
          <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} />
        </Suspense>
      ) : null}
    </div>
  );
}
