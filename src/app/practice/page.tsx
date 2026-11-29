"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { VOCABULARY_LIST, Vocabulary } from "@/data/vocabularies";
import { playVocabAudio, playSentenceAudio } from "@/utils/audio";

interface QuizOption {
  text: string;
  isCorrect: boolean;
}

// Shuffle helper
const shuffleArray = <T,>(array: T[]): T[] => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

function PracticeContent() {
  const searchParams = useSearchParams();
  const idsParam = searchParams.get("ids");

  // Determine active pool based on URL search params
  const activePool: Vocabulary[] = useMemo(() => {
    if (!idsParam) return VOCABULARY_LIST;
    const ids = idsParam
      .split(",")
      .map((id) => parseInt(id.trim(), 10))
      .filter((n) => !isNaN(n));

    const filtered = VOCABULARY_LIST.filter((v) => ids.includes(v.id));
    return filtered.length > 0 ? filtered : VOCABULARY_LIST;
  }, [idsParam]);

  const isCustomSelection = activePool.length !== VOCABULARY_LIST.length;

  // Has started state: false = preparation / ready screen with start button
  const [hasStarted, setHasStarted] = useState(false);

  // Test queue and state
  const [queue, setQueue] = useState<Vocabulary[]>(activePool);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Guard to ensure audio only plays once per unique question
  const lastPlayedVocabIdRef = useRef<number | null>(null);

  // Scoring & tracking
  const [isRetestMode, setIsRetestMode] = useState(false);
  const [initialRunTotal, setInitialRunTotal] = useState(activePool.length);
  const [firstAttemptCorrect, setFirstAttemptCorrect] = useState(0);
  const [wrongVocabs, setWrongVocabs] = useState<Vocabulary[]>([]);
  const [retestWrongVocabs, setRetestWrongVocabs] = useState<Vocabulary[]>([]);

  // Time & Speed Tracking
  const [questionStartTime, setQuestionStartTime] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [answerDuration, setAnswerDuration] = useState<number | null>(null);
  const [totalTimeSpent, setTotalTimeSpent] = useState<number>(0);
  const [speedPointsTotal, setSpeedPointsTotal] = useState<number>(0);

  // Current question interaction
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [options, setOptions] = useState<QuizOption[]>([]);

  // Quiz Mode: "multiple_choice" (Pilihan Ganda) vs "text_input" (Isian / Ketik)
  const [quizMode, setQuizMode] = useState<"multiple_choice" | "text_input">("multiple_choice");
  const [typedAnswer, setTypedAnswer] = useState("");
  const [inputIsCorrect, setInputIsCorrect] = useState<boolean | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Display settings
  const [showRomaji, setShowRomaji] = useState(true);

  // Audio settings
  const [autoPlay, setAutoPlay] = useState(true);
  const [audioSpeed, setAudioSpeed] = useState<number>(0.9);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isPlayingSentenceAudio, setIsPlayingSentenceAudio] = useState(false);

  // Completion state
  const [isFinished, setIsFinished] = useState(false);

  // Initialize Quiz (for starting or retest)
  const startQuiz = useCallback((items?: Vocabulary[], retest: boolean = false) => {
    const listToUse = items && items.length > 0 ? items : activePool;
    const shuffled = shuffleArray(listToUse);

    lastPlayedVocabIdRef.current = null;
    setQueue(shuffled);
    setCurrentIndex(0);
    setIsRetestMode(retest);
    setIsFinished(false);
    setSelectedOptionIndex(null);
    setIsAnswered(false);
    setTypedAnswer("");
    setInputIsCorrect(null);
    setElapsedSeconds(0);
    setAnswerDuration(null);

    if (!retest) {
      setInitialRunTotal(shuffled.length);
      setFirstAttemptCorrect(0);
      setWrongVocabs([]);
      setRetestWrongVocabs([]);
      setTotalTimeSpent(0);
      setSpeedPointsTotal(0);
    } else {
      setRetestWrongVocabs([]);
    }
  }, [activePool]);

  // When activePool changes (e.g. navigation), reset to preparation screen
  useEffect(() => {
    setHasStarted(false);
    setQueue(activePool);
    setInitialRunTotal(activePool.length);
  }, [activePool]);

  const currentVocab: Vocabulary | undefined = queue[currentIndex];

  // Generate 5 options whenever currentVocab changes and quiz has started
  useEffect(() => {
    if (!hasStarted || !currentVocab) return;

    // Pick 4 wrong options from VOCABULARY_LIST
    const otherVocabs = VOCABULARY_LIST.filter((v) => v.id !== currentVocab.id);
    const shuffledOthers = shuffleArray(otherVocabs);
    const chosenDistractors = shuffledOthers.slice(0, 4);

    const allOptions: QuizOption[] = [
      { text: currentVocab.meaning, isCorrect: true },
      ...chosenDistractors.map((d) => ({ text: d.meaning, isCorrect: false })),
    ];

    setOptions(shuffleArray(allOptions));
    setSelectedOptionIndex(null);
    setIsAnswered(false);

    // Auto-play audio only once per question
    if (autoPlay && lastPlayedVocabIdRef.current !== currentVocab.id) {
      lastPlayedVocabIdRef.current = currentVocab.id;
      playAudio(currentVocab);
    }
  }, [hasStarted, currentIndex, currentVocab, autoPlay]);

  // Live thinking stopwatch interval
  useEffect(() => {
    if (!hasStarted || isAnswered || isFinished || !currentVocab) return;

    const start = Date.now();
    setQuestionStartTime(start);
    setElapsedSeconds(0);
    setAnswerDuration(null);

    const interval = setInterval(() => {
      setElapsedSeconds((Date.now() - start) / 1000);
    }, 100);

    return () => clearInterval(interval);
  }, [hasStarted, currentIndex, currentVocab, isAnswered, isFinished]);

  const playAudio = (vocab?: Vocabulary) => {
    const target = vocab || currentVocab;
    if (!target) return;
    setIsPlayingAudio(true);
    playVocabAudio(target.id, target.kana, audioSpeed);
    setTimeout(() => {
      setIsPlayingAudio(false);
    }, 1200);
  };

  const playSentence = (vocab?: Vocabulary) => {
    const target = vocab || currentVocab;
    if (!target || !target.exampleSentence) return;
    setIsPlayingSentenceAudio(true);
    playSentenceAudio(target.id, target.exampleSentence.kana, audioSpeed);
    setTimeout(() => {
      setIsPlayingSentenceAudio(false);
    }, 3000);
  };

  const handleStartPractice = () => {
    startQuiz(activePool, false);
    setHasStarted(true);
  };

  const handleSelectOption = (index: number) => {
    if (isAnswered || !currentVocab) return;

    const duration = questionStartTime > 0 ? (Date.now() - questionStartTime) / 1000 : 1.0;
    setAnswerDuration(duration);
    setSelectedOptionIndex(index);
    setIsAnswered(true);

    const isCorrect = options[index].isCorrect;

    if (!isRetestMode) {
      setTotalTimeSpent((prev) => prev + duration);

      if (isCorrect) {
        setFirstAttemptCorrect((prev) => prev + 1);
        const points = duration <= 3.0 ? 1.0 : duration <= 6.0 ? 0.85 : 0.65;
        setSpeedPointsTotal((prev) => prev + points);
      } else {
        setWrongVocabs((prev) => [...prev, currentVocab]);
      }
    } else {
      if (!isCorrect) {
        setRetestWrongVocabs((prev) => [...prev, currentVocab]);
      }
    }
  };

  // Auto focus input when switching to text input or moving to next question
  useEffect(() => {
    if (hasStarted && quizMode === "text_input" && !isAnswered && !isFinished) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [hasStarted, currentIndex, quizMode, isAnswered, isFinished]);

  const handleSubmitInput = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isAnswered || !currentVocab) return;

    const trimmed = typedAnswer.trim().toLowerCase();
    if (!trimmed) return;

    const duration = questionStartTime > 0 ? (Date.now() - questionStartTime) / 1000 : 1.0;
    setAnswerDuration(duration);
    setIsAnswered(true);

    const validAnswers = (currentVocab.acceptedAnswers || []).map((a) => a.trim().toLowerCase());
    const isMatch = validAnswers.includes(trimmed) || currentVocab.meaning.trim().toLowerCase() === trimmed;

    setInputIsCorrect(isMatch);

    if (!isRetestMode) {
      setTotalTimeSpent((prev) => prev + duration);

      if (isMatch) {
        setFirstAttemptCorrect((prev) => prev + 1);
        const points = duration <= 3.0 ? 1.0 : duration <= 6.0 ? 0.85 : 0.65;
        setSpeedPointsTotal((prev) => prev + points);
      } else {
        setWrongVocabs((prev) => [...prev, currentVocab]);
      }
    } else {
      if (!isMatch) {
        setRetestWrongVocabs((prev) => [...prev, currentVocab]);
      }
    }
  };

  const handleSkipInput = () => {
    if (isAnswered || !currentVocab) return;

    const duration = questionStartTime > 0 ? (Date.now() - questionStartTime) / 1000 : 3.0;
    setAnswerDuration(duration);
    setIsAnswered(true);
    setInputIsCorrect(false);

    if (!isRetestMode) {
      setTotalTimeSpent((prev) => prev + duration);
      setWrongVocabs((prev) => [...prev, currentVocab]);
    } else {
      setRetestWrongVocabs((prev) => [...prev, currentVocab]);
    }
  };

  const handleNextQuestion = () => {
    setTypedAnswer("");
    setInputIsCorrect(null);
    if (currentIndex + 1 < queue.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setIsFinished(true);
    }
  };

  // Base Accuracy Win Rate (First Attempt)
  const winRate = useMemo(() => {
    if (initialRunTotal === 0) return 0;
    return Math.round((firstAttemptCorrect / initialRunTotal) * 100);
  }, [firstAttemptCorrect, initialRunTotal]);

  // Speed-Adjusted WR
  const speedAdjustedWR = useMemo(() => {
    if (initialRunTotal === 0) return 0;
    return Math.round((speedPointsTotal / initialRunTotal) * 100);
  }, [speedPointsTotal, initialRunTotal]);

  // Average Thinking Time
  const averageThinkingTime = useMemo(() => {
    if (initialRunTotal === 0) return "0.0";
    return (totalTimeSpent / initialRunTotal).toFixed(1);
  }, [totalTimeSpent, initialRunTotal]);

  // Japanese Mastery Rank
  const masteryRank = useMemo(() => {
    const avgSec = initialRunTotal > 0 ? totalTimeSpent / initialRunTotal : 0;

    if (winRate >= 90 && avgSec < 3.0) {
      return {
        kanji: "神",
        romaji: "Kami (Level Dewa)",
        badge: "⚡ Insting Kilat",
        bg: "bg-[#faeae8]",
        border: "border-[#e07a72]",
        color: "text-[#c53d34]",
        desc: "Luar biasa! Akurasi mendekati sempurna dan kecepatan mengingat secepat kilat layaknya penutur asli!",
      };
    } else if (winRate >= 80 && avgSec < 5.0) {
      return {
        kanji: "達人",
        romaji: "Tatsujin (Master)",
        badge: "🥋 Cepat & Tepat",
        bg: "bg-[#fff3e0]",
        border: "border-[#ffb74d]",
        color: "text-[#e65100]",
        desc: "Hebat! Kosakata sudah dikuasai dengan sangat baik tanpa banyak ragu.",
      };
    } else if (winRate >= 70) {
      return {
        kanji: "武士",
        romaji: "Bushi (Pendekar Mahir)",
        badge: "⚔️ Mahir",
        bg: "bg-[#e8f5e9]",
        border: "border-[#81c784]",
        color: "text-[#2e7d32]",
        desc: "Bagus! Kamu sudah memahami sebagian besar kosakata dengan stabil.",
      };
    } else {
      return {
        kanji: "見習い",
        romaji: "Minarai (Pemula)",
        badge: "📖 Terus Latih Refleks",
        bg: "bg-[#eceff1]",
        border: "border-[#b0bec5]",
        color: "text-[#455a64]",
        desc: "Awal yang baik! Terus ulangi kuis untuk melatih refleks dan kecepatan ingatanmu.",
      };
    }
  }, [winRate, totalTimeSpent, initialRunTotal]);

  // Start Retest for incorrect words
  const handleStartRetest = () => {
    const listToReview = isRetestMode ? retestWrongVocabs : wrongVocabs;
    if (listToReview.length === 0) return;
    startQuiz(listToReview, true);
  };

  // =========================================================================
  // SCREEN 1: PREPARATION / READY SCREEN (BEFORE PRACTICE STARTS)
  // =========================================================================
  if (!hasStarted) {
    return (
      <div className="py-6 sm:py-10 px-3.5 sm:px-6 max-w-2xl mx-auto space-y-5 sm:space-y-6">
        {/* Top Breadcrumb */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#6d5e53] hover:text-[#c53d34] transition-colors"
          >
            <span>←</span>
            <span>Kembali ke Beranda</span>
          </Link>
          <span className="text-[11px] sm:text-xs font-mono font-medium px-2.5 py-1 rounded-full bg-[#f4ece0] text-[#78695d] border border-[#dfd3be]">
            {activePool.length} Kosakata Siap
          </span>
        </div>

        {/* Main Ready Card */}
        <div className="p-5 sm:p-8 rounded-3xl bg-white border border-[#e8dfcf] shadow-sm text-center space-y-6">
          {/* Badge & Title */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#fcf5e8] border border-[#e4d6bf] text-[#7d4838] text-xs font-semibold">
              <span>{isCustomSelection ? "🎯 Mode Pilihan Khusus" : "📚 Mode Lengkap"}</span>
              <span>•</span>
              <span>{activePool.length} Kata</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#2b2520] tracking-tight">
              Siap Latihan Kosakata?
            </h1>
            <p className="text-xs sm:text-sm text-[#6d6054] max-w-md mx-auto leading-relaxed">
              {isCustomSelection
                ? `Kamu akan menguji ${activePool.length} kosakata pilihan yang kamu tentukan. Persiapkan diri sebelum stopwatch berjalan!`
                : `Kamu akan menguji ${activePool.length} kosakata bahasa Jepang. Pilih mode soal dan atur setelan di bawah saat siap.`}
            </p>
          </div>

          {/* Quick Settings before Starting */}
          <div className="p-4 rounded-2xl bg-[#fbf9f5] border border-[#ebdcc9] text-left space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#7a6a5d] border-b border-[#ebdcc9] pb-2 flex items-center justify-between">
              <span>⚙️ Setelan Latihan</span>
              <span className="text-[10px] text-[#9c8e82] font-normal normal-case">
                Bisa diubah kapan saja
              </span>
            </h3>

            {/* Mode Switcher */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#3d332a] block">
                Mode Ujian:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setQuizMode("multiple_choice")}
                  className={`p-2.5 sm:p-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    quizMode === "multiple_choice"
                      ? "bg-white border-[#c53d34] text-[#c53d34] shadow-sm ring-1 ring-[#c53d34]/20"
                      : "bg-[#faf6ee] border-[#dfd4be] text-[#6d6054] hover:bg-white"
                  }`}
                >
                  <span>🎯</span>
                  <span>Pilihan Ganda</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuizMode("text_input")}
                  className={`p-2.5 sm:p-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    quizMode === "text_input"
                      ? "bg-white border-[#c53d34] text-[#c53d34] shadow-sm ring-1 ring-[#c53d34]/20"
                      : "bg-[#faf6ee] border-[#dfd4be] text-[#6d6054] hover:bg-white"
                  }`}
                >
                  <span>✍️</span>
                  <span>Isian / Ketik</span>
                </button>
              </div>
            </div>

            {/* Display & Audio Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {/* Romaji Toggle */}
              <button
                type="button"
                onClick={() => setShowRomaji(!showRomaji)}
                className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-between transition-all ${
                  showRomaji
                    ? "bg-white border-[#c53d34]/40 text-[#2b2520]"
                    : "bg-[#f5eee3] border-[#e0d4c0] text-[#8c7f73]"
                }`}
              >
                <span>Tulisan Abjad:</span>
                <span className={`font-bold ${showRomaji ? "text-[#c53d34]" : "text-[#7a6d61]"}`}>
                  {showRomaji ? "ON" : "OFF"}
                </span>
              </button>

              {/* Auto Audio Toggle */}
              <button
                type="button"
                onClick={() => setAutoPlay(!autoPlay)}
                className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-between transition-all ${
                  autoPlay
                    ? "bg-white border-[#c53d34]/40 text-[#2b2520]"
                    : "bg-[#f5eee3] border-[#e0d4c0] text-[#8c7f73]"
                }`}
              >
                <span>Auto Audio:</span>
                <span className={`font-bold ${autoPlay ? "text-[#c53d34]" : "text-[#7a6d61]"}`}>
                  {autoPlay ? "ON" : "OFF"}
                </span>
              </button>

              {/* Audio Speed */}
              <button
                type="button"
                onClick={() => setAudioSpeed(audioSpeed === 0.9 ? 0.75 : 0.9)}
                className="p-2.5 rounded-xl border border-[#dfd4be] bg-white text-[#2b2520] text-xs font-medium flex items-center justify-between hover:bg-[#faf6ee] transition-all"
              >
                <span>Kecepatan Suara:</span>
                <span className="font-bold text-[#c53d34]">
                  {audioSpeed === 0.9 ? "1.0x" : "0.75x"}
                </span>
              </button>
            </div>
          </div>

          {/* Vocabulary Preview Cards (Previewing words to test) */}
          <div className="text-left space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#44382e] flex items-center gap-1.5">
                <span>📋</span>
                <span>Kosakata yang Akan Diuji ({activePool.length} kata):</span>
              </span>
              <span className="text-[11px] text-[#948477]">
                Intip sekilas sebelum mulai
              </span>
            </div>

            <div className="max-h-48 sm:max-h-56 overflow-y-auto pr-1 space-y-1.5 rounded-xl border border-[#ebdcc9] p-2 bg-[#faf7f0]">
              {activePool.map((v) => (
                <div
                  key={v.id}
                  className="px-3 py-2 rounded-lg bg-white border border-[#e8ded0] flex items-center justify-between gap-2 shadow-2xs hover:border-[#c53d34]/40 transition-colors"
                >
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-japanese font-bold text-sm sm:text-base text-[#2b2520]">
                      {v.kanji}
                    </span>
                    <span className="text-[11px] text-[#827265]">
                      ({v.kana})
                    </span>
                    {showRomaji && (
                      <span className="text-[11px] font-mono font-medium text-[#c53d34]">
                        {v.romaji}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-[#544a41] truncate text-right">
                    {v.meaning}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Big Start Button */}
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handleStartPractice}
              className="w-full py-4 px-8 rounded-2xl bg-[#c53d34] text-white font-extrabold text-base sm:text-lg shadow-lg hover:bg-[#b0342b] active:scale-[0.98] transition-all flex items-center justify-center gap-2 group cursor-pointer"
            >
              <span>Mulai Latihan Sekarang</span>
              <span className="group-hover:translate-x-1.5 transition-transform text-xl">🚀</span>
            </button>

            {isCustomSelection && (
              <Link
                href="/practice"
                className="inline-block text-xs text-[#7d6f63] hover:text-[#c53d34] underline transition-colors"
              >
                Ganti ke Semua Kosakata ({VOCABULARY_LIST.length} Kata)
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 2: ACTIVE PRACTICE QUIZ (AFTER START BUTTON IS CLICKED)
  // =========================================================================
  return (
    <div className="py-4 sm:py-8 px-3.5 sm:px-6 max-w-2xl mx-auto space-y-4 sm:space-y-6">
      {/* Top Header / Mode Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-[#e8dfcf] shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setHasStarted(false)}
            className="w-8 h-8 rounded-lg bg-[#f4ede2] text-[#6b5f54] flex items-center justify-center hover:bg-[#e8ded0] active:scale-95 transition-all flex-shrink-0"
            title="Keluar / Jeda ke Layar Persiapan"
          >
            ←
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-[#2b2520] text-xs sm:text-base truncate">
                {isRetestMode
                  ? "Sesi Ulang (Remedial)"
                  : isCustomSelection
                  ? "Tes Kata Pilihan"
                  : "Tes Kosakata"}
              </span>
              {isCustomSelection && !isRetestMode && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#fcf0db] text-[#8a5316] font-semibold border border-[#eedab8]">
                  Khusus
                </span>
              )}
              {isRetestMode && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#faeae8] text-[#c53d34] font-semibold border border-[#eed0ce]">
                  Fokus Salah
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#7e7166] truncate">
              {isRetestMode
                ? `${queue.length} kata yang perlu diulang`
                : `${initialRunTotal} kosakata • Uji Kecepatan & Akurasi`}
            </p>
          </div>
        </div>

        {/* Controls: Audio & Display Settings */}
        <div className="flex items-center gap-1.5 sm:gap-2 justify-end pt-1 sm:pt-0 border-t sm:border-t-0 border-[#f0e8dc] flex-wrap">
          {/* Romaji Visibility Toggle */}
          <button
            type="button"
            onClick={() => setShowRomaji(!showRomaji)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium border transition-colors flex items-center gap-1 active:scale-95 ${
              showRomaji
                ? "bg-[#f4ede2] border-[#dfd2be] text-[#6b5f54]"
                : "bg-white border-[#e0d6c4] text-[#a09488]"
            }`}
            title={showRomaji ? "Sembunyikan tulisan abjad/romaji" : "Tampilkan tulisan abjad/romaji"}
          >
            <span>Abjad:</span>
            <span className={showRomaji ? "text-[#c53d34] font-bold" : "text-[#786c62] font-semibold"}>
              {showRomaji ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAutoPlay(!autoPlay)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium border transition-colors flex items-center gap-1 active:scale-95 ${
              autoPlay
                ? "bg-[#f4ede2] border-[#dfd2be] text-[#6b5f54]"
                : "bg-white border-[#e0d6c4] text-[#a09488]"
            }`}
          >
            <span>Auto:</span>
            <span className={autoPlay ? "text-[#c53d34] font-bold" : ""}>
              {autoPlay ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAudioSpeed(audioSpeed === 0.9 ? 0.75 : 0.9)}
            className="px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium border border-[#dfd2be] bg-[#f4ede2] text-[#6b5f54] hover:bg-[#ede3d4] active:scale-95 transition-colors"
          >
            Speed: {audioSpeed === 0.9 ? "1.0x" : "0.75x"}
          </button>
        </div>
      </div>

      {/* Mode Switcher Banner */}
      {!isFinished && (
        <div className="flex items-center justify-between p-2 rounded-2xl bg-white border border-[#e8dfcf] shadow-xs gap-2">
          <div className="flex items-center gap-1.5 pl-2">
            <span className="text-xs sm:text-sm font-semibold text-[#554b42]">Mode Ujian:</span>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[#f4ede2] border border-[#e2d6c2] text-xs font-semibold">
            <button
              type="button"
              disabled={isAnswered}
              onClick={() => {
                setQuizMode("multiple_choice");
                setTypedAnswer("");
                setInputIsCorrect(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                quizMode === "multiple_choice"
                  ? "bg-white text-[#c53d34] shadow-xs font-bold"
                  : "text-[#786b5e] hover:text-[#2b2520]"
              }`}
            >
              <span>🎯</span>
              <span>Pilihan Ganda</span>
            </button>
            <button
              type="button"
              disabled={isAnswered}
              onClick={() => {
                setQuizMode("text_input");
                setTypedAnswer("");
                setInputIsCorrect(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                quizMode === "text_input"
                  ? "bg-white text-[#c53d34] shadow-xs font-bold"
                  : "text-[#786b5e] hover:text-[#2b2520]"
              }`}
            >
              <span>✍️</span>
              <span>Isian / Ketik</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {!isFinished && currentVocab ? (
        <div className="space-y-4 sm:space-y-6">
          {/* Progress Bar & Indicators */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] sm:text-xs text-[#75685d] font-medium px-1">
              <span>
                Soal <strong className="text-[#2b2520]">{currentIndex + 1}</strong> / {queue.length}
              </span>
              {!isRetestMode && (
                <span>
                  Benar: <strong className="text-[#3b7e4f]">{firstAttemptCorrect}</strong> (WR {winRate}%)
                </span>
              )}
            </div>
            <div className="h-2 w-full bg-[#ece5d8] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#c53d34] transition-all duration-300 rounded-full"
                style={{
                  width: `${((currentIndex + 1) / queue.length) * 100}%`,
                }}
              ></div>
            </div>
          </div>

          {/* Question Card */}
          <div className="p-4 sm:p-7 rounded-2xl sm:rounded-3xl bg-white border border-[#e8dfcf] shadow-sm text-center space-y-3 sm:space-y-5 relative overflow-hidden">
            {/* Top Bar inside Card: ID badge & Thinking Stopwatch */}
            <div className="flex items-center justify-between">
              {/* Live Thinking Timer Badge */}
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold transition-all ${
                  isAnswered
                    ? "bg-[#f0f4f8] text-[#334e68] border border-[#d9e2ec]"
                    : elapsedSeconds > 5
                    ? "bg-[#fff3e0] text-[#d97706] border border-[#fde68a] animate-pulse"
                    : "bg-[#f4efe4] text-[#786a5d] border border-[#e2d8c7]"
                }`}
              >
                <span>⏱️</span>
                <span>
                  {isAnswered && answerDuration !== null
                    ? `${answerDuration.toFixed(1)}s`
                    : `${elapsedSeconds.toFixed(1)}s`}
                </span>
                {!isAnswered && (
                  <span className="text-[10px] text-[#9c8e82] hidden sm:inline">
                    (mikir)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowRomaji(!showRomaji)}
                  className={`text-[10px] sm:text-xs px-2.5 py-0.5 rounded-full border transition-all flex items-center gap-1 active:scale-95 ${
                    showRomaji
                      ? "bg-[#faf7f0] border-[#e0d6c4] text-[#6b5f54] hover:bg-[#f0e6d6]"
                      : "bg-[#faeae8] border-[#eed0ce] text-[#c53d34] font-semibold hover:bg-[#f7dfdd]"
                  }`}
                  title={showRomaji ? "Sembunyikan tulisan abjad (romaji)" : "Tampilkan tulisan abjad (romaji)"}
                >
                  <span>{showRomaji ? "👁️ Abjad: ON" : "🙈 Abjad: OFF"}</span>
                </button>
                <div className="text-[10px] sm:text-xs px-2.5 py-0.5 rounded-full bg-[#fbf9f5] border border-[#e8ded0] text-[#8f8175] font-mono">
                  #{currentVocab.id}
                </div>
              </div>
            </div>

            {/* Kanji & Kana & Romaji */}
            <div className="space-y-1 sm:space-y-2 pt-1">
              <div className="text-3xl sm:text-5xl font-extrabold text-[#2b2520] font-japanese tracking-wide break-words">
                {currentVocab.kanji}
              </div>
              <div className="text-sm sm:text-lg text-[#7a6d61] font-medium">
                {currentVocab.kana}
              </div>
              {showRomaji ? (
                <div className="text-xs sm:text-sm font-mono text-[#c53d34] font-semibold">
                  {currentVocab.romaji}
                </div>
              ) : (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowRomaji(true)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#faf7f0] border border-[#e6d8c5] text-[11px] font-mono text-[#9e8f82] hover:text-[#c53d34] hover:border-[#c53d34]/40 transition-colors shadow-2xs"
                    title="Klik untuk menampilkan abjad/romaji"
                  >
                    <span>👁️</span>
                    <span>Abjad tersembunyi (klik untuk lihat)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Audio Button */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => playAudio(currentVocab)}
                aria-label={`Dengarkan pengucapan ${currentVocab.romaji}`}
                className={`px-5 py-2.5 sm:py-2.5 sm:px-6 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-sm transition-all active:scale-95 ${
                  isPlayingAudio
                    ? "bg-[#c53d34] text-white scale-105"
                    : "bg-[#f4ebd9] text-[#784637] hover:bg-[#c53d34] hover:text-white"
                }`}
              >
                <span className="text-base sm:text-lg">🔊</span>
                <span>{isPlayingAudio ? "Memutar Suara..." : "Dengarkan Pengucapan"}</span>
              </button>
            </div>

            <p className="text-[11px] sm:text-xs text-[#8c7e73] italic">
              {quizMode === "multiple_choice"
                ? "Pilih arti yang tepat dalam bahasa Indonesia di bawah:"
                : "Ketik arti kata ini dalam bahasa Indonesia di bawah (lalu tekan Enter):"}
            </p>
          </div>

          {/* Mode 1: Multiple Choice Options */}
          {quizMode === "multiple_choice" ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              {options.map((opt, idx) => {
                const isSelected = selectedOptionIndex === idx;
                const isLastOption = idx === options.length - 1;

                let btnStyle = "bg-white border-[#e0d6c4] text-[#332b25] hover:border-[#c53d34]/60 hover:bg-[#fcfbf8] active:bg-[#f8f5ee]";

                if (isAnswered) {
                  if (opt.isCorrect) {
                    btnStyle = "bg-[#e8f5e9] border-[#66bb6a] text-[#1b5e20] font-bold shadow-sm";
                  } else if (isSelected && !opt.isCorrect) {
                    btnStyle = "bg-[#ffebee] border-[#ef5350] text-[#c62828] font-bold";
                  } else {
                    btnStyle = "bg-[#faf8f4] border-[#e8ded0] text-[#9c8e82] opacity-50";
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => handleSelectOption(idx)}
                    className={`min-h-[46px] sm:min-h-[52px] p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border text-left font-medium text-xs sm:text-sm flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${btnStyle} ${
                      isLastOption ? "col-span-2" : "col-span-1"
                    }`}
                  >
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#f4ece0] text-[#6b5e53] text-[10px] sm:text-xs font-bold flex items-center justify-center border border-[#e0d6c4] flex-shrink-0">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="leading-snug break-words text-xs sm:text-sm">{opt.text}</span>
                    </div>

                    {isAnswered && (
                      <span className="text-[11px] sm:text-xs flex-shrink-0 font-bold">
                        {opt.isCorrect ? "✓" : isSelected ? "✗" : ""}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            /* Mode 2: Text Input Form */
            <div className="space-y-3">
              <form onSubmit={handleSubmitInput} className="space-y-2">
                <div className="relative">
                  <input
                    ref={inputRef}
                    type="text"
                    disabled={isAnswered}
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder="Ketik arti kata di sini... (misal: mendengar)"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`w-full px-4 py-3.5 sm:py-4 rounded-2xl border text-sm sm:text-base font-medium transition-all shadow-sm focus:outline-none ${
                      isAnswered
                        ? inputIsCorrect
                          ? "bg-[#e8f5e9] border-[#66bb6a] text-[#1b5e20]"
                          : "bg-[#ffebee] border-[#ef5350] text-[#c62828]"
                        : "bg-white border-[#d8cdb9] text-[#2b2520] focus:ring-2 focus:ring-[#c53d34] focus:border-transparent"
                    }`}
                  />
                  {!isAnswered && typedAnswer.trim() && (
                    <button
                      type="submit"
                      className="absolute right-2 top-2 bottom-2 px-4 rounded-xl bg-[#c53d34] text-white text-xs sm:text-sm font-semibold hover:bg-[#b0342b] active:scale-95 transition-all flex items-center gap-1 shadow-xs"
                    >
                      <span>Kirim</span>
                      <span>↵</span>
                    </button>
                  )}
                </div>

                {!isAnswered && (
                  <div className="flex items-center justify-between text-xs px-1">
                    <span className="text-[#8c7e73] text-[11px]">
                      💡 Cukup ketik salah satu artinya atau kata dasarnya.
                    </span>
                    <button
                      type="button"
                      onClick={handleSkipInput}
                      className="text-[#9c8e82] hover:text-[#c53d34] font-medium text-[11px] underline underline-offset-2"
                    >
                      Tidak Tahu (Lewati)
                    </button>
                  </div>
                )}
              </form>

              {/* Input Result Feedback Card */}
              {isAnswered && (
                <div
                  className={`p-3.5 sm:p-4 rounded-2xl border text-left space-y-1.5 transition-all ${
                    inputIsCorrect
                      ? "bg-[#e8f5e9] border-[#a5d6a7]"
                      : "bg-[#ffebee] border-[#ef9a9a]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs sm:text-sm font-bold flex items-center gap-1.5 ${
                        inputIsCorrect ? "text-[#2e7d32]" : "text-[#c62828]"
                      }`}
                    >
                      <span>{inputIsCorrect ? "✓ Tepat Sekali!" : "✗ Kurang Tepat"}</span>
                    </span>
                    {typedAnswer && (
                      <span className="text-[11px] text-[#554b42]">
                        Jawabanmu: &ldquo;{typedAnswer}&rdquo;
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-[#2b2520] font-medium">
                    <span>Arti utama: </span>
                    <strong className="text-[#c53d34]">{currentVocab.meaning}</strong>
                    <span className="text-[#786c62] italic ml-1">({currentVocab.englishMeaning})</span>
                  </div>

                  {currentVocab.acceptedAnswers.length > 1 && (
                    <div className="text-[11px] text-[#5e5145] pt-1 border-t border-black/5">
                      <span className="text-[#7a6d61]">Variasi jawaban yang diterima: </span>
                      <span className="font-semibold text-[#3d332a]">
                        {currentVocab.acceptedAnswers.join(", ")}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Post-Answer Feedback & Next Button */}
          {isAnswered && (
            <div className="p-3.5 sm:p-5 rounded-2xl bg-white border border-[#e2d8c7] shadow-sm space-y-3 sm:space-y-4">
              {/* Answer Speed Feedback Pill */}
              {answerDuration !== null && (
                <div className="flex items-center justify-between text-xs px-3.5 py-2 rounded-xl bg-[#faf7f0] border border-[#ebdcc9]">
                  <div className="flex items-center gap-1.5 text-[#5e5145]">
                    <span>⏱️</span>
                    <span>
                      Waktu berpikir: <strong>{answerDuration.toFixed(1)} detik</strong>
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      (quizMode === "multiple_choice"
                        ? options[selectedOptionIndex ?? 0]?.isCorrect
                        : inputIsCorrect)
                        ? answerDuration <= 3.0
                          ? "bg-[#e8f5e9] text-[#2e7d32]"
                          : answerDuration <= 6.0
                          ? "bg-[#fff3e0] text-[#e65100]"
                          : "bg-[#eceff1] text-[#455a64]"
                        : "bg-[#ffebee] text-[#c62828]"
                    }`}
                  >
                    {(quizMode === "multiple_choice"
                      ? options[selectedOptionIndex ?? 0]?.isCorrect
                      : inputIsCorrect)
                      ? answerDuration <= 3.0
                        ? "⚡ Kilat (100% Poin)"
                        : answerDuration <= 6.0
                        ? "🎯 Cepat (85% Poin)"
                        : "🤔 Masih Ragu (65% Poin)"
                      : "❌ Salah (0 Poin)"}
                  </span>
                </div>
              )}

              {currentVocab.exampleSentence && (
                <div className="bg-[#faf6ee] p-3.5 sm:p-4 rounded-xl border border-[#ebdcc9] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-[#ebdcc9] pb-2">
                    <span className="text-xs font-bold text-[#7d4838] flex items-center gap-1.5">
                      <span>📝</span>
                      <span>Contoh Kalimat (例文)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => playSentence(currentVocab)}
                      aria-label="Dengarkan pengucapan contoh kalimat"
                      className={`px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 shadow-xs transition-all active:scale-95 ${
                        isPlayingSentenceAudio
                          ? "bg-[#c53d34] text-white scale-105"
                          : "bg-white border border-[#dac7b3] text-[#7d4838] hover:bg-[#c53d34] hover:text-white"
                      }`}
                    >
                      <span>🔊</span>
                      <span>{isPlayingSentenceAudio ? "Memutar Kalimat..." : "Dengarkan Kalimat"}</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="font-japanese text-sm sm:text-base font-bold text-[#2b2520] tracking-wide">
                      {currentVocab.exampleSentence.japanese}
                    </div>
                    <div className="text-[11px] sm:text-xs text-[#736557]">
                      <span className="font-medium text-[#948171]">Cara baca: </span>
                      {currentVocab.exampleSentence.kana}
                    </div>
                    <div className="text-[11px] sm:text-xs font-mono font-medium text-[#c53d34]">
                      {currentVocab.exampleSentence.romaji}
                    </div>
                    <div className="text-xs text-[#3d332a] font-medium pt-1 border-t border-[#ede3d4] flex items-start gap-1">
                      <span className="text-[#948171]">Arti:</span>
                      <span>&ldquo;{currentVocab.exampleSentence.indonesian}&rdquo;</span>
                    </div>
                    {currentVocab.exampleSentence.english && (
                      <div className="text-[11px] text-[#63554b] italic flex items-start gap-1">
                        <span className="text-[#948171] not-italic font-semibold">EN:</span>
                        <span>&ldquo;{currentVocab.exampleSentence.english}&rdquo;</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleNextQuestion}
                className="w-full py-3.5 rounded-xl bg-[#c53d34] text-white font-semibold text-sm sm:text-base shadow hover:bg-[#b0342b] active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {currentIndex + 1 < queue.length ? "Lanjut ke Soal Berikutnya" : "Lihat Hasil Akhir"}
                </span>
                <span>→</span>
              </button>
            </div>
          )}
        </div>
      ) : isFinished ? (
        /* Completion / Results Screen */
        <div className="p-5 sm:p-8 rounded-3xl bg-white border border-[#e8dfcf] shadow-sm text-center space-y-6">
          <div className="space-y-2">
            <div className="text-4xl sm:text-5xl">🎌</div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#2b2520]">
              {isRetestMode
                ? retestWrongVocabs.length === 0
                  ? "Selamat! Remedial Tuntas Sempurna!"
                  : "Sesi Remedial Selesai!"
                : isCustomSelection
                ? `Latihan ${activePool.length} Kata Pilihan Selesai!`
                : "Tes Kosakata Selesai!"}
            </h2>
            <p className="text-xs sm:text-sm text-[#73665c] max-w-sm mx-auto leading-relaxed">
              {isRetestMode && retestWrongVocabs.length === 0
                ? "Semua kosakata yang sebelumnya salah sekarang sudah berhasil kamu jawab dengan benar!"
                : "Berikut rekap performa akurasi, waktu berpikir, dan peringkat refleks belajarmu."}
            </p>
          </div>

          {/* Japanese Mastery Rank Badge */}
          {!isRetestMode && (
            <div
              className={`p-5 rounded-2xl border ${masteryRank.bg} ${masteryRank.border} text-center space-y-2 max-w-lg mx-auto shadow-sm`}
            >
              <div className="inline-block px-3 py-0.5 rounded-full bg-white/80 border text-[11px] font-semibold tracking-wide text-[#554b42]">
                Gelar Penguasaan • 称号
              </div>
              <div className="flex items-center justify-center gap-3">
                <span className={`text-4xl sm:text-5xl font-black font-japanese ${masteryRank.color}`}>
                  {masteryRank.kanji}
                </span>
                <div className="text-left">
                  <div className={`font-bold text-base sm:text-lg ${masteryRank.color}`}>
                    {masteryRank.romaji}
                  </div>
                  <div className="text-xs font-semibold text-[#665a50]">
                    {masteryRank.badge}
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#5f5348] leading-relaxed pt-1">
                {masteryRank.desc}
              </p>
            </div>
          )}

          {/* 4 Performance Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 max-w-xl mx-auto">
            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#faf6ee] border border-[#ebdcc9]">
              <span className="text-[10px] sm:text-xs text-[#7d6f63] font-medium block">
                Akurasi (Base WR)
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-[#c53d34] mt-1">
                {winRate}%
              </div>
              <span className="text-[10px] text-[#9c8e82]">
                {firstAttemptCorrect}/{initialRunTotal} Benar
              </span>
            </div>

            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#fff8e1] border border-[#ffe082]">
              <span className="text-[10px] sm:text-xs text-[#b78103] font-medium block">
                Speed-Adjusted WR
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-[#f57f17] mt-1">
                {speedAdjustedWR}%
              </div>
              <span className="text-[10px] text-[#b78103]">
                Akurasi + Kecepatan
              </span>
            </div>

            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#eef7f0] border border-[#d2edd6]">
              <span className="text-[10px] sm:text-xs text-[#3b7e4f] font-medium block">
                Rata-rata Berpikir
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-[#2e7d32] mt-1">
                {averageThinkingTime}s
              </div>
              <span className="text-[10px] text-[#558b2f]">
                per soal
              </span>
            </div>

            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#faeae8] border border-[#f5cfca]">
              <span className="text-[10px] sm:text-xs text-[#b83b32] font-medium block">
                Perlu Diulang
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-[#c53d34] mt-1">
                {isRetestMode ? retestWrongVocabs.length : wrongVocabs.length}
              </div>
              <span className="text-[10px] text-[#b83b32]">
                Kata Keliru
              </span>
            </div>
          </div>

          {/* Incorrect Words Review (if any) */}
          {(isRetestMode ? retestWrongVocabs : wrongVocabs).length > 0 && (
            <div className="text-left space-y-2.5 pt-3 border-t border-[#ede4d5]">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[#2b2520] text-xs sm:text-sm">
                  Kata yang Perlu Dipelajari (
                  {(isRetestMode ? retestWrongVocabs : wrongVocabs).length})
                </h3>
                <span className="text-[10px] text-[#9c8e82]">
                  Dengarkan & pelajari
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {(isRetestMode ? retestWrongVocabs : wrongVocabs).map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 sm:p-3 rounded-xl bg-[#fdfaf5] border border-[#e8dfcf] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm text-[#2b2520] font-japanese truncate">
                        {item.kanji}{" "}
                        <span className="text-[10px] font-normal text-[#8a7a6e]">
                          ({item.kana})
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[#c53d34] truncate">
                        {item.romaji}
                      </div>
                      <div className="text-[11px] font-semibold text-[#5a4f45] truncate">
                        {item.meaning}
                      </div>
                      <div className="text-[10px] text-[#7a6d62] italic truncate">
                        EN: {item.englishMeaning}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => playAudio(item)}
                        className="w-8 h-8 rounded-full bg-[#f4ebd9] text-[#784637] hover:bg-[#c53d34] hover:text-white active:scale-90 transition-all flex items-center justify-center cursor-pointer"
                        title="Dengarkan Kata"
                        aria-label={`Dengarkan pengucapan kata ${item.romaji}`}
                      >
                        🔊
                      </button>
                      {item.exampleSentence && (
                        <button
                          type="button"
                          onClick={() => playSentence(item)}
                          className="px-2 h-8 rounded-full bg-[#f4ebd9] text-[#784637] hover:bg-[#c53d34] hover:text-white active:scale-90 transition-all flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                          title="Dengarkan Contoh Kalimat"
                          aria-label={`Dengarkan contoh kalimat ${item.romaji}`}
                        >
                          <span>💬</span>
                          <span>Kalimat</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            {(isRetestMode ? retestWrongVocabs : wrongVocabs).length > 0 ? (
              <button
                type="button"
                onClick={handleStartRetest}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#c53d34] text-white font-semibold text-sm sm:text-base shadow hover:bg-[#b0342b] active:scale-98 transition-all cursor-pointer"
              >
                Uji Ulang Soal yang Salah (
                {(isRetestMode ? retestWrongVocabs : wrongVocabs).length} Kata)
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => handleStartPractice()}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-white border border-[#d8cdb9] text-[#554b42] font-semibold text-xs sm:text-sm hover:bg-[#f5ede0] active:scale-98 transition-colors cursor-pointer"
            >
              Ulangi Latihan ({activePool.length} Kata)
            </button>

            <Link
              href="/"
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#f4ede2] text-[#6b5f54] font-semibold text-xs sm:text-sm hover:bg-[#eae0d2] active:scale-98 transition-colors text-center"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center space-y-3">
          <div className="inline-block w-8 h-8 border-3 border-[#c53d34] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs text-[#7a6d61] font-medium">Memuat Latihan Kosakata...</p>
        </div>
      }
    >
      <PracticeContent />
    </Suspense>
  );
}
