import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ShieldAlert,
  Clock,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { supabase, calculateAutoQuestionScore } from '../../lib/supabase';
import { StudentQuestionAudioPlayer } from '../common/UIElements';
import LineMatchingCanvas from './LineMatchingCanvas';

export default function StudentExamRoom({ user, exam, onFinish, showToast }) {
  const questions = exam.questions || [];
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [audioPlayCounts, setAudioPlayCounts] = useState({});
  const [timeLeft, setTimeLeft] = useState((exam.duration_minutes || 60) * 60);
  const [violations, setViolations] = useState([]);
  const [warningModal, setWarningModal] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [syncStatus, setSyncStatus] = useState('saving');
  const [extraMinutesGranted, setExtraMinutesGranted] = useState(0);

  const isFinishingRef = useRef(false);
  const lastViolationTimeRef = useRef(0);
  const answersRef = useRef(answers);
  const timeLeftRef = useRef(timeLeft);
  const extraMinutesRef = useRef(0);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  const countAnsweredQuestions = useCallback(
    (ansMap) => {
      let count = 0;
      questions.forEach((q) => {
        const val = ansMap?.[q.id];
        if (!val) return;
        if (typeof val === 'string' && val.trim() !== '') count += 1;
        else if (typeof val === 'object' && Object.keys(val).length > 0) count += 1;
      });
      return count;
    },
    [questions]
  );

  useEffect(() => {
    let isMounted = true;
    const initOrRestoreSession = async () => {
      try {
        const { data, error } = await supabase
          .from('exam_sessions')
          .select('*')
          .eq('exam_id', exam.id)
          .eq('student_id', user.id)
          .maybeSingle();

        if (!isMounted) return;

        if (!error && data && data.status === 'working') {
          if (data.answers && typeof data.answers === 'object') {
            setAnswers(data.answers);
            answersRef.current = data.answers;
          }
          if (typeof data.remaining_seconds === 'number' && data.remaining_seconds > 0) {
            setTimeLeft(data.remaining_seconds);
            timeLeftRef.current = data.remaining_seconds;
          }
          const prevExtra = Number(data.extra_minutes) || 0;
          extraMinutesRef.current = prevExtra;
          setExtraMinutesGranted(prevExtra);
          setSyncStatus('saved');

          if (Object.keys(data.answers || {}).length > 0) {
            showToast('Jawaban sebelumnya berhasil dipulihkan otomatis!');
          }
        } else {
          const initialSecs = (exam.duration_minutes || 60) * 60;
          await supabase.from('exam_sessions').upsert(
            [
              {
                exam_id: exam.id,
                student_id: user.id,
                student_name: user.name,
                class_name: user.class_name,
                answers: {},
                answered_count: 0,
                total_questions: questions.length,
                remaining_seconds: initialSecs,
                extra_minutes: 0,
                status: 'working',
                started_at: new Date().toISOString(),
                last_active: new Date().toISOString(),
              },
            ],
            { onConflict: 'exam_id,student_id' }
          );
          if (isMounted) setSyncStatus('saved');
        }
      } catch (err) {
        console.warn('Inisialisasi sesi auto-save dilewati:', err);
      } finally {
        if (isMounted) setSessionLoaded(true);
      }
    };

    initOrRestoreSession();
    return () => {
      isMounted = false;
    };
  }, [exam.id, exam.duration_minutes, user.id, user.name, user.class_name, questions.length, showToast]);

  const syncSessionToServer = useCallback(
    async (customAnswers) => {
      if (isFinishingRef.current || !sessionLoaded) return;
      const currentAns = customAnswers !== undefined ? customAnswers : answersRef.current;
      setSyncStatus('saving');

      try {
        const { data: latestRow } = await supabase
          .from('exam_sessions')
          .select('extra_minutes')
          .eq('exam_id', exam.id)
          .eq('student_id', user.id)
          .maybeSingle();

        let latestSecondsToSave = timeLeftRef.current;
        if (latestRow) {
          const serverExtra = Number(latestRow.extra_minutes) || 0;
          if (serverExtra > extraMinutesRef.current) {
            const addedMinutes = serverExtra - extraMinutesRef.current;
            extraMinutesRef.current = serverExtra;
            setExtraMinutesGranted(serverExtra);
            latestSecondsToSave += addedMinutes * 60;
            setTimeLeft((prev) => prev + addedMinutes * 60);
            showToast(`⏱️ Pengawas memberikan tambahan waktu +${addedMinutes} menit!`);
          }
        }

        const { error } = await supabase.from('exam_sessions').upsert(
          [
            {
              exam_id: exam.id,
              student_id: user.id,
              student_name: user.name,
              class_name: user.class_name,
              answers: currentAns,
              answered_count: countAnsweredQuestions(currentAns),
              total_questions: questions.length,
              remaining_seconds: latestSecondsToSave,
              extra_minutes: extraMinutesRef.current,
              status: 'working',
              last_active: new Date().toISOString(),
            },
          ],
          { onConflict: 'exam_id,student_id' }
        );

        setSyncStatus(error ? 'offline' : 'saved');
      } catch (err) {
        setSyncStatus('offline');
      }
    },
    [
      sessionLoaded,
      exam.id,
      user.id,
      user.name,
      user.class_name,
      questions.length,
      countAnsweredQuestions,
      showToast,
    ]
  );

  useEffect(() => {
    if (!sessionLoaded) return;
    const hbInterval = setInterval(() => {
      syncSessionToServer();
    }, 10000);
    return () => clearInterval(hbInterval);
  }, [sessionLoaded, syncSessionToServer]);

  const submitExamToServer = useCallback(
    async (status = 'completed', terminationReason = null, finalViolations = violations) => {
      if (isFinishingRef.current) return;
      isFinishingRef.current = true;
      setIsSubmitting(true);

      let autoScore = 0;
      questions.forEach((q) => {
        const ans = answersRef.current[q.id];
        autoScore += calculateAutoQuestionScore(q, ans);
      });
      autoScore = Number(autoScore.toFixed(2));

      const payload = {
        exam_id: exam.id,
        student_id: user.id,
        student_name: user.name,
        class_name: user.class_name,
        answers: answersRef.current,
        auto_score: autoScore,
        total_score: autoScore,
        status,
        violations: finalViolations,
        termination_reason: terminationReason,
        allow_retake: false,
      };

      const { data: existing } = await supabase
        .from('submissions')
        .select('id')
        .eq('exam_id', exam.id)
        .eq('student_id', user.id)
        .maybeSingle();

      if (existing) {
        await supabase.from('submissions').update(payload).eq('id', existing.id);
      } else {
        await supabase.from('submissions').insert([payload]);
      }

      await supabase
        .from('exam_sessions')
        .update({
          status: status === 'terminated' ? 'terminated' : 'submitted',
          answers: answersRef.current,
          answered_count: countAnsweredQuestions(answersRef.current),
          remaining_seconds: timeLeftRef.current,
          last_active: new Date().toISOString(),
        })
        .eq('exam_id', exam.id)
        .eq('student_id', user.id);

      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch (e) {}

      if (status === 'terminated') {
        showToast('Ujian dihentikan otomatis karena melanggar batas ketertiban 3 kali!', 'error');
      } else {
        showToast('Jawaban ujian berhasil dikumpulkan!');
      }
      onFinish();
    },
    [exam, user, questions, violations, onFinish, showToast, countAnsweredQuestions]
  );

  useEffect(() => {
    if (!sessionLoaded) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExamToServer('completed', null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionLoaded, submitExamToServer]);

  const registerViolation = useCallback(
    (reason) => {
      if (isFinishingRef.current) return;
      const now = Date.now();
      if (now - lastViolationTimeRef.current < 1500) return;
      lastViolationTimeRef.current = now;

      setViolations((prev) => {
        const next = [...prev, { time: new Date().toISOString(), reason }];
        if (next.length >= 3) {
          submitExamToServer('terminated', `3x Pelanggaran: ${reason}`, next);
        } else {
          setWarningModal({
            count: next.length,
            reason,
          });
        }
        return next;
      });
    },
    [submitExamToServer]
  );

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        registerViolation('Berpindah tab atau meminimalkan browser');
      }
    };

    const handleBlur = () => {
      registerViolation('Membuka aplikasi lain / keluar jendela ujian');
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && !isFinishingRef.current) {
        registerViolation('Keluar dari mode layar penuh (Fullscreen)');
      }
    };

    const preventCopyContext = (e) => {
      e.preventDefault();
      return false;
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', preventCopyContext);
    document.addEventListener('copy', preventCopyContext);
    document.addEventListener('paste', preventCopyContext);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('contextmenu', preventCopyContext);
      document.removeEventListener('copy', preventCopyContext);
      document.removeEventListener('paste', preventCopyContext);
    };
  }, [registerViolation]);

  const handleReturnFullscreen = async () => {
    setWarningModal(null);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {}
  };

  const currentQ = questions[currentIdx];
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  const setAnswer = (qId, val) => {
    setAnswers((prev) => {
      const updated = { ...prev, [qId]: val };
      answersRef.current = updated;
      syncSessionToServer(updated);
      return updated;
    });
  };

  if (!currentQ) {
    return <div className="p-8 text-center">Memuat soal ujian...</div>;
  }

  return (
    <div className="fixed inset-0 bg-slate-100 z-40 flex flex-col select-none">
      <div className="bg-indigo-950 text-white px-4 sm:px-6 py-3 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <span className="font-bold text-sm sm:text-base truncate max-w-[160px] sm:max-w-xs">
            {exam.title}
          </span>
          <span className="px-2.5 py-0.5 bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold rounded-full flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Pelanggaran: {violations.length}/3</span>
          </span>
          <span
            className={`hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              syncStatus === 'saved'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : syncStatus === 'saving'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
            }`}
          >
            {syncStatus === 'saved'
              ? '☁️ Tersimpan Otomatis'
              : syncStatus === 'saving'
              ? '⏳ Menyimpan...'
              : '⚠️ Koneksi Lemah (Lokal Aman)'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {extraMinutesGranted > 0 && (
            <span className="hidden sm:inline-block px-2 py-1 bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-extrabold rounded-lg">
              +{extraMinutesGranted}m Ekstra
            </span>
          )}
          <div className={`px-3.5 py-1.5 rounded-xl font-mono font-extrabold text-sm sm:text-base flex items-center gap-1.5 ${
            timeLeft < 300 ? 'bg-rose-600 animate-pulse' : 'bg-indigo-800'
          }`}>
            <Clock className="w-4 h-4" />
            <span>
              {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
            </span>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-4xl w-full mx-auto space-y-5">
        <div className="flex gap-1.5 overflow-x-auto pb-2">
          {questions.map((q, idx) => {
            const ansVal = answers[q.id];
            const isAnswered =
              ansVal !== undefined &&
              ansVal !== '' &&
              (typeof ansVal !== 'object' || Object.keys(ansVal).length > 0);
            return (
              <button
                key={q.id}
                onClick={() => setCurrentIdx(idx)}
                className={`w-9 h-9 rounded-xl font-bold text-xs shrink-0 transition ${
                  currentIdx === idx
                    ? 'bg-indigo-600 text-white ring-2 ring-indigo-300'
                    : isAnswered
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white text-slate-600 border border-slate-300'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
              Soal Nomor {currentIdx + 1} dari {questions.length} ({currentQ.type})
            </span>
            <span className="text-xs font-bold text-slate-400">Bobot: {currentQ.points} Poin</span>
          </div>

          <p className="text-base sm:text-lg text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">
            {currentQ.text}
          </p>

          {currentQ.image && (
            <img
              src={currentQ.image}
              alt="Gambar Soal"
              className="max-h-64 rounded-2xl border border-slate-200 mx-auto"
            />
          )}

          {currentQ.audio && (
            <StudentQuestionAudioPlayer
              key={currentQ.id}
              audioSrc={currentQ.audio}
              maxPlays={currentQ.audioMaxPlays ?? 0}
              playCount={audioPlayCounts[currentQ.id] || 0}
              onPlayIncrement={() =>
                setAudioPlayCounts((prev) => ({
                  ...prev,
                  [currentQ.id]: (prev[currentQ.id] || 0) + 1,
                }))
              }
            />
          )}

          {currentQ.type === 'PG' && (
            <div className="space-y-2.5 pt-2">
              {['A', 'B', 'C', 'D'].map((letter, idx) => {
                const selected = answers[currentQ.id] === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setAnswer(currentQ.id, letter)}
                    className={`w-full text-left p-3.5 rounded-2xl border-2 transition flex items-center gap-3 ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                        : 'border-slate-200 hover:border-indigo-300 text-slate-700'
                    }`}
                  >
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                      selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {letter}
                    </span>
                    <span className="text-sm sm:text-base">{currentQ.options?.[idx]}</span>
                  </button>
                );
              })}
            </div>
          )}

          {currentQ.type === 'BS' && (
            <div className="pt-2">
              {Array.isArray(currentQ.statements) && currentQ.statements.length > 0 ? (
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="grid grid-cols-12 bg-slate-100 px-4 py-2.5 text-xs font-extrabold uppercase text-slate-600 border-b border-slate-200">
                    <div className="col-span-7 sm:col-span-8">Pernyataan</div>
                    <div className="col-span-5 sm:col-span-4 text-center">Pilihan Jawaban</div>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {currentQ.statements.map((st, sIdx) => {
                      const currentChoice = answers[currentQ.id]?.[sIdx];
                      return (
                        <div
                          key={sIdx}
                          className="grid grid-cols-12 items-center px-4 py-3.5 gap-2 bg-white hover:bg-slate-50"
                        >
                          <div className="col-span-7 sm:col-span-8 text-xs sm:text-sm font-medium text-slate-800 pr-2">
                            <span className="font-bold text-slate-400 mr-1.5">{sIdx + 1}.</span>
                            {st.text}
                          </div>
                          <div className="col-span-5 sm:col-span-4 flex items-center justify-center gap-2">
                            {['BENAR', 'SALAH'].map((choice) => {
                              const isSelected = currentChoice === choice;
                              return (
                                <button
                                  key={choice}
                                  type="button"
                                  onClick={() => {
                                    const updated = {
                                      ...(answers[currentQ.id] || {}),
                                      [sIdx]: choice,
                                    };
                                    setAnswer(currentQ.id, updated);
                                  }}
                                  className={`px-2.5 sm:px-3.5 py-1.5 rounded-xl border-2 text-xs font-extrabold transition ${
                                    isSelected
                                      ? choice === 'BENAR'
                                        ? 'border-emerald-600 bg-emerald-600 text-white'
                                        : 'border-rose-600 bg-rose-600 text-white'
                                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                                  }`}
                                >
                                  {choice}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {['BENAR', 'SALAH'].map((choice) => {
                    const selected = answers[currentQ.id] === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setAnswer(currentQ.id, choice)}
                        className={`py-4 rounded-2xl border-2 font-extrabold text-base transition ${
                          selected
                            ? choice === 'BENAR'
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                              : 'border-rose-600 bg-rose-50 text-rose-700'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {currentQ.type === 'MENJODOHKAN' && (
            <div className="pt-2">
              <LineMatchingCanvas
                key={currentQ.id}
                question={currentQ}
                currentAnswer={answers[currentQ.id] || {}}
                onChangeAnswer={(val) => setAnswer(currentQ.id, val)}
              />
            </div>
          )}

          {currentQ.type === 'ESSAY' && (
            <div className="pt-2">
              <textarea
                rows="5"
                value={answers[currentQ.id] || ''}
                onChange={(e) => setAnswer(currentQ.id, e.target.value)}
                placeholder="Ketik jawaban uraian Anda dengan jelas dan lengkap di sini..."
                className="w-full p-4 rounded-2xl border-2 border-slate-200 focus:border-indigo-600 outline-none text-sm sm:text-base"
              />
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between">
        <button
          type="button"
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Sebelumnya</span>
        </button>

        {currentIdx < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1"
          >
            <span>Selanjutnya</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              if (window.confirm('Yakin ingin mengumpulkan semua jawaban ujian sekarang?')) {
                submitExamToServer('completed', null);
              }
            }}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-100"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isSubmitting ? 'Mengumpulkan...' : 'Selesai & Kumpulkan'}</span>
          </button>
        )}
      </div>

      {warningModal && (
        <div className="fixed inset-0 bg-rose-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-rose-500">
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-9 h-9" />
            </div>
            <h3 className="text-xl font-extrabold text-rose-700">
              PERINGATAN PELANGGARAN ({warningModal.count}/3)
            </h3>
            <p className="text-sm text-slate-700 font-medium">
              Sistem mendeteksi aktivitas terlarang: <br />
              <b className="text-rose-600">"{warningModal.reason}"</b>
            </p>
            <p className="text-xs text-slate-500 bg-slate-100 p-3 rounded-xl">
              Jika pelanggaran mencapai <b>3 kali</b>, sesi ujian Anda akan <b>dihentikan paksa</b> dan dikunci secara otomatis!
            </p>
            <button
              onClick={handleReturnFullscreen}
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-sm shadow-lg"
            >
              Saya Mengerti & Kembali ke Layar Penuh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
