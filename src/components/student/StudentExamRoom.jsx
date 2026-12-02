import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  WifiOff, ShieldAlert, CheckCircle2, RefreshCw, Cloud,
  Maximize, Clock, CheckSquare, AlertTriangle, Lock
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getPGCorrectAnswers, calculateExamScores } from '../../utils/examHelpers';
import StudentQuestionAudioPlayer from '../common/StudentQuestionAudioPlayer';
import LineMatchingCanvas from './LineMatchingCanvas';
import MathText from '../common/MathText';

function stringToSeed(str = '') {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStudentPGView(question, examId, studentId) {
  const keys = ['A', 'B', 'C', 'D'];
  const rng = createSeededRng(stringToSeed(`${examId}:${studentId}:${question.id}`));
  const pool = [...keys];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const options = {};
  const optionImages = {};
  const displayToRaw = {};
  const rawToDisplay = {};

  keys.forEach((displayKey, idx) => {
    const rawKey = pool[idx];
    options[displayKey] = question.options?.[rawKey] ?? '';
    optionImages[displayKey] = question.optionImages?.[rawKey] ?? null;
    displayToRaw[displayKey] = rawKey;
    rawToDisplay[rawKey] = displayKey;
  });

  return { options, optionImages, displayToRaw, rawToDisplay };
}

export default function StudentExamRoom({ exam, student, onFinish, showToast }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeLeft, setTimeLeft] = useState((Number(exam.duration_minutes) || 60) * 60);
  const [violations, setViolations] = useState([]);
  const [warningModal, setWarningModal] = useState(null);
  const [finalReport, setFinalReport] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [saveStatus, setSaveStatus] = useState('saved');
  const [sessionReady, setSessionReady] = useState(false);
  const [failedSubmitPayload, setFailedSubmitPayload] = useState(null);
  const [audioPlaysMap, setAudioPlaysMap] = useState({});
  const extraMinutesRef = useRef(0);

  const questionList = useMemo(
    () => (Array.isArray(exam.questions) ? exam.questions : []),
    [exam.questions]
  );

  // Acak tampilan opsi PG per siswa secara deterministik (0 query tambahan ke Supabase)
  const studentPGViews = useMemo(() => {
    const map = {};
    questionList.forEach((q) => {
      if (q.type === 'PG') {
        map[q.id] = buildStudentPGView(q, exam.id, student.id);
      }
    });
    return map;
  }, [questionList, exam.id, student.id]);

  const [shuffledMatchingOptions] = useState(() => {
    const map = {};
    (exam.questions || []).forEach((q) => {
      if (q.type === 'MENJODOHKAN' && Array.isArray(q.pairs)) {
        const rights = q.pairs.map((p) => p.right);
        for (let i = rights.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rights[i], rights[j]] = [rights[j], rights[i]];
        }
        map[q.id] = rights;
      }
    });
    return map;
  });

  const isFinishedRef = useRef(false);
  const violationsRef = useRef([]);
  const answersRef = useRef({});
  const timeLeftRef = useRef((Number(exam.duration_minutes) || 60) * 60);
  const lastViolationTimeRef = useRef(0);
  const saveDebounceRef = useRef(null);
  const submitFnRef = useRef(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  const countAnswered = useCallback(
    (ansObj) => {
      return questionList.filter((q) => {
        const ans = ansObj[q.id];
        if (!ans) return false;
        if (q.type === 'PG' && Array.isArray(ans)) {
          return ans.length > 0;
        }
        if (q.type === 'MENJODOHKAN' || (q.type === 'BS' && typeof ans === 'object')) {
          return Object.values(ans).some((v) => Boolean(v));
        }
        return String(ans).trim().length > 0;
      }).length;
    },
    [questionList]
  );

  const writeExamSessionSafe = useCallback(async (sessionPayload) => {
    const { error: upsertErr } = await supabase
      .from('exam_sessions')
      .upsert([sessionPayload], { onConflict: 'exam_id,student_id' });

    if (!upsertErr) return { error: null };

    const { data: existingRow, error: selErr } = await supabase
      .from('exam_sessions')
      .select('id')
      .eq('exam_id', sessionPayload.exam_id)
      .eq('student_id', sessionPayload.student_id)
      .maybeSingle();

    if (selErr) return { error: selErr };

    if (existingRow?.id) {
      const { error: updErr } = await supabase
        .from('exam_sessions')
        .update(sessionPayload)
        .eq('id', existingRow.id);
      return { error: updErr };
    }

    const { error: insErr } = await supabase
      .from('exam_sessions')
      .insert([sessionPayload]);
    return { error: insErr };
  }, []);

  const syncAutoSave = useCallback(
    async (latestAnswers = answersRef.current, latestSeconds = timeLeftRef.current) => {
      if (isFinishedRef.current) return;
      setSaveStatus('saving');
      try {
        const answeredCount = countAnswered(latestAnswers);
        try {
          localStorage.setItem(
            `ujianguard_backup_${exam.id}_${student.id}`,
            JSON.stringify({ answers: latestAnswers, remaining_seconds: latestSeconds })
          );
        } catch (e) {}

        const { error } = await writeExamSessionSafe({
          exam_id: exam.id,
          student_id: student.id,
          student_name: student.name,
          class_name: student.class_name,
          answers: latestAnswers,
          answered_count: answeredCount,
          total_questions: questionList.length,
          remaining_seconds: latestSeconds,
          status: 'working',
          last_active: new Date().toISOString(),
        });

        if (error) {
          setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
        } else {
          setSaveStatus('saved');
        }
      } catch (err) {
        setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
      }
    },
    [countAnswered, exam.id, student.id, student.name, student.class_name, questionList.length, writeExamSessionSafe]
  );

  useEffect(() => {
    let isMounted = true;
    const initLiveSession = async () => {
      try {
        let localBackup = null;
        try {
          const rawBackup = localStorage.getItem(`ujianguard_backup_${exam.id}_${student.id}`);
          if (rawBackup) localBackup = JSON.parse(rawBackup);
        } catch (e) {}

        const { data: existing } = await supabase
          .from('exam_sessions')
          .select('id, extra_minutes, remaining_seconds, answers')
          .eq('exam_id', exam.id)
          .eq('student_id', student.id)
          .maybeSingle();

        const baseSeconds = (Number(exam.duration_minutes) || 60) * 60;
        let initialSeconds = baseSeconds;

        if (existing && Number(existing.remaining_seconds) > 0) {
          initialSeconds = Number(existing.remaining_seconds);
        } else if (localBackup && Number(localBackup.remaining_seconds) > 0) {
          initialSeconds = Number(localBackup.remaining_seconds);
        }

        if (existing && Number(existing.extra_minutes) > 0) {
          extraMinutesRef.current = Number(existing.extra_minutes);
        }

        const mergedAnswers =
          existing && existing.answers && Object.keys(existing.answers).length > 0
            ? existing.answers
            : localBackup && localBackup.answers && Object.keys(localBackup.answers).length > 0
            ? localBackup.answers
            : answersRef.current || {};

        if (Object.keys(mergedAnswers).length > 0) {
          setAnswers(mergedAnswers);
          answersRef.current = mergedAnswers;
        }

        setTimeLeft(initialSeconds);
        timeLeftRef.current = initialSeconds;

        const { error } = await writeExamSessionSafe({
          exam_id: exam.id,
          student_id: student.id,
          student_name: student.name,
          class_name: student.class_name,
          answers: mergedAnswers,
          answered_count: countAnswered(mergedAnswers),
          total_questions: questionList.length,
          remaining_seconds: initialSeconds,
          extra_minutes: Number(existing?.extra_minutes) || 0,
          status: 'working',
          started_at: new Date().toISOString(),
          last_active: new Date().toISOString(),
        });

        if (error) {
          if (isMounted) setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
        } else if (isMounted) {
          setSaveStatus('saved');
        }
      } catch (err) {
        if (isMounted) setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
      } finally {
        if (isMounted) setSessionReady(true);
      }
    };

    initLiveSession();
    return () => {
      isMounted = false;
    };
  }, [
    exam.id,
    exam.duration_minutes,
    student.id,
    student.name,
    student.class_name,
    questionList.length,
    countAnswered,
    writeExamSessionSafe,
  ]);

  // Heartbeat ringan (~25-30 detik) untuk menjaga status aktif & cek tambahan waktu
  useEffect(() => {
    if (!sessionReady) return;
    const jitterMs = 25000 + Math.floor(Math.random() * 5000);

    const heartbeat = setInterval(async () => {
      if (isFinishedRef.current) return;

      try {
        const { data } = await supabase
          .from('exam_sessions')
          .select('extra_minutes')
          .eq('exam_id', exam.id)
          .eq('student_id', student.id)
          .maybeSingle();

        let currentSecs = timeLeftRef.current;
        if (data && Number(data.extra_minutes) > extraMinutesRef.current) {
          const addedMins = Number(data.extra_minutes) - extraMinutesRef.current;
          extraMinutesRef.current = Number(data.extra_minutes);
          currentSecs = timeLeftRef.current + addedMins * 60;
          setTimeLeft(currentSecs);
          timeLeftRef.current = currentSecs;
          showToast(`Pengawas menambahkan waktu ujian +${addedMins} menit!`);
        }

        const { error } = await supabase
          .from('exam_sessions')
          .upsert(
            [
              {
                exam_id: exam.id,
                student_id: student.id,
                student_name: student.name,
                class_name: student.class_name,
                answers: answersRef.current,
                answered_count: countAnswered(answersRef.current),
                total_questions: questionList.length,
                remaining_seconds: currentSecs,
                status: 'working',
                last_active: new Date().toISOString(),
              },
            ],
            { onConflict: 'exam_id,student_id' }
          );

        if (!error) {
          setSaveStatus('saved');
        } else {
          setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
        }
      } catch (e) {
        setSaveStatus(navigator.onLine ? 'sync_warning' : 'error');
      }
    }, jitterMs);

    return () => clearInterval(heartbeat);
  }, [
    sessionReady,
    exam.id,
    student.id,
    student.name,
    student.class_name,
    questionList.length,
    countAnswered,
    showToast,
  ]);

  const handleAnswerChange = useCallback(
    (newAnswersObj) => {
      setAnswers(newAnswersObj);
      answersRef.current = newAnswersObj;
      setSaveStatus('saving');

      try {
        localStorage.setItem(
          `ujianguard_backup_${exam.id}_${student.id}`,
          JSON.stringify({ answers: newAnswersObj, remaining_seconds: timeLeftRef.current })
        );
      } catch (e) {}

      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = setTimeout(() => {
        syncAutoSave(newAnswersObj, timeLeftRef.current);
      }, 4500);
    },
    [exam.id, student.id, syncAutoSave]
  );

  // Klik opsi pada tampilan teracak -> konversi ke label/kunci asli soal
  const handleSelectPGOption = (q, displayOpt) => {
    const pgView = studentPGViews[q.id];
    const rawOpt = pgView?.displayToRaw?.[displayOpt] || displayOpt;
    const isMultiKey = getPGCorrectAnswers(q).length > 1;

    if (!isMultiKey) {
      handleAnswerChange({ ...answersRef.current, [q.id]: rawOpt });
      return;
    }

    const rawCur = answersRef.current[q.id];
    const curArr = Array.isArray(rawCur) ? [...rawCur] : rawCur ? [rawCur] : [];

    const nextArr = curArr.includes(rawOpt)
      ? curArr.filter((item) => item !== rawOpt)
      : [...curArr, rawOpt].sort();

    handleAnswerChange({
      ...answersRef.current,
      [q.id]: nextArr.length > 0 ? nextArr : null,
    });
  };

  const retrySubmitPayload = useCallback(
    async (payloadToSend) => {
      setSubmitting(true);
      try {
        await supabase
          .from('submissions')
          .delete()
          .eq('exam_id', exam.id)
          .eq('student_id', student.id);

        const { error } = await supabase.from('submissions').insert([payloadToSend]);
        if (error) throw error;

        await supabase
          .from('exam_sessions')
          .update({
            answers: payloadToSend.answers,
            answered_count: countAnswered(payloadToSend.answers),
            remaining_seconds: 0,
            status: payloadToSend.status === 'terminated' ? 'kicked' : 'submitted',
            last_active: new Date().toISOString(),
          })
          .eq('exam_id', exam.id)
          .eq('student_id', student.id);

        try {
          localStorage.removeItem(`ujianguard_backup_${exam.id}_${student.id}`);
        } catch (e) {}

        setFailedSubmitPayload(null);
        setSubmitting(false);
        setFinalReport({
          ...payloadToSend,
          hasEssay: questionList.some((q) => q.type === 'ESAI'),
          hasAuto: questionList.some((q) => q.type !== 'ESAI'),
        });
      } catch (err) {
        setSubmitting(false);
        setFailedSubmitPayload(payloadToSend);
        showToast('Koneksi terputus! Jawaban aman tersimpan di perangkat. Klik Kirim Ulang.', 'error');
      }
    },
    [exam.id, student.id, countAnswered, questionList, showToast]
  );

  const submitExamToDatabase = useCallback(
    async (forcedReason = null, latestViolations = violationsRef.current) => {
      if (isFinishedRef.current) return;
      isFinishedRef.current = true;
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
      setSubmitting(true);

      try {
        if (document.fullscreenElement) await document.exitFullscreen();
      } catch (e) {}

      const scoreResult = calculateExamScores(questionList, answersRef.current, {}, false);

      const payload = {
        exam_id: exam.id,
        student_id: student.id,
        answers: answersRef.current,
        pg_score: scoreResult.pgScore,
        essay_score: 0,
        total_score: scoreResult.totalScore,
        is_essay_graded: !scoreResult.hasEssay,
        status: forcedReason ? 'terminated' : 'completed',
        termination_reason: forcedReason,
        violations: latestViolations,
        allow_retake: false,
        submitted_at: new Date().toISOString(),
      };

      try {
        localStorage.setItem(`ujianguard_final_${exam.id}_${student.id}`, JSON.stringify(payload));
      } catch (e) {}

      await retrySubmitPayload(payload);
    },
    [exam.id, student.id, questionList, retrySubmitPayload]
  );

  useEffect(() => {
    submitFnRef.current = submitExamToDatabase;
  }, [submitExamToDatabase]);

  const triggerViolation = useCallback((reason) => {
    if (isFinishedRef.current) return;
    const now = Date.now();
    if (now - lastViolationTimeRef.current < 1800) return;
    lastViolationTimeRef.current = now;

    const timeStr = new Date().toLocaleTimeString('id-ID');
    const updatedViolations = [...violationsRef.current, { time: timeStr, reason }];
    violationsRef.current = updatedViolations;
    setViolations(updatedViolations);

    if (updatedViolations.length >= 3) {
      const stopMsg = `Ujian dihentikan paksa setelah 3x pelanggaran. Pelanggaran terakhir: ${reason}`;
      submitFnRef.current?.(stopMsg, updatedViolations);
    } else {
      setWarningModal({
        count: updatedViolations.length,
        reason,
      });
    }
  }, []);

  useEffect(() => {
    const initialHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerViolation('Meninggalkan halaman/tab ujian atau membuka aplikasi lain');
      }
    };

    const handleWindowBlur = () => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'TEXTAREA' || activeTag === 'INPUT') return;
      triggerViolation('Layar ujian kehilangan fokus');
    };

    const handleViewportResize = () => {
      if (isFinishedRef.current) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'TEXTAREA' || activeTag === 'INPUT') return;
      const currentH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (initialHeight > 0 && currentH < initialHeight * 0.62) {
        triggerViolation('Ukuran layar menyusut drastis (indikasi split screen / jendela terbagi)');
      }
    };

    const handlePaste = (e) => {
      e.preventDefault();
      triggerViolation('Mencoba melakukan Tempel (Paste) teks');
    };

    const handleCopyCut = (e) => {
      e.preventDefault();
      triggerViolation('Mencoba menyalin (Copy/Cut) soal ujian');
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
    };

    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'p', 's', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        triggerViolation(`Menekan tombol pintasan terlarang (${e.key.toUpperCase()})`);
      }
      if (e.key === 'PrintScreen' || e.key === 'F12') {
        e.preventDefault();
        triggerViolation('Mencoba mengambil tangkapan layar / membuka DevTools');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportResize);
    } else {
      window.addEventListener('resize', handleViewportResize);
    }
    document.addEventListener('paste', handlePaste);
    document.addEventListener('copy', handleCopyCut);
    document.addEventListener('cut', handleCopyCut);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleViewportResize);
      } else {
        window.removeEventListener('resize', handleViewportResize);
      }
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('copy', handleCopyCut);
      document.removeEventListener('cut', handleCopyCut);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [triggerViolation]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (isFinishedRef.current) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitFnRef.current?.(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const reEnterFullscreen = () => {
    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
    } catch (e) {}
    setWarningModal(null);
  };

  const isQuestionAnswered = (q) => {
    const ans = answers[q.id];
    if (!ans) return false;
    if (q.type === 'PG' && Array.isArray(ans)) {
      return ans.length > 0;
    }
    if (q.type === 'MENJODOHKAN' && Array.isArray(q.pairs)) {
      return q.pairs.every((_, idx) => Boolean(ans[idx]));
    }
    if (q.type === 'BS' && Array.isArray(q.statements)) {
      return typeof ans === 'object' && q.statements.every((_, idx) => Boolean(ans[idx]));
    }
    return String(ans).trim().length > 0;
  };

  if (failedSubmitPayload) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-amber-500">
          <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <WifiOff className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Koneksi Internet Terputus!</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Jangan tutup halaman ini. Seluruh jawaban Anda sudah diamankan di perangkat ini dan siap dikirim begitu sinyal kembali stabil.
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => retrySubmitPayload(failedSubmitPayload)}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold rounded-xl text-sm shadow-lg"
          >
            {submitting ? 'Mencoba Mengirim...' : '🔄 Kirim Ulang Jawaban Sekarang'}
          </button>
        </div>
      </div>
    );
  }

  if (finalReport) {
    const isTerminated = finalReport.status === 'terminated';
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl">
          <div className={`p-6 text-center text-white ${isTerminated ? 'bg-rose-600' : 'bg-emerald-600'}`}>
            {isTerminated ? (
              <ShieldAlert className="w-14 h-14 mx-auto mb-2" />
            ) : (
              <CheckCircle2 className="w-14 h-14 mx-auto mb-2" />
            )}
            <h2 className="text-xl font-extrabold">
              {isTerminated ? 'UJIAN DIHENTIKAN PAKSA!' : 'UJIAN TELAH SELESAI'}
            </h2>
            <p className="text-xs opacity-90 mt-1">{exam.title}</p>
          </div>

          <div className="p-6 space-y-4">
            {isTerminated && (
              <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl text-xs text-rose-900 space-y-1">
                <p className="font-bold">Alasan Penghentian:</p>
                <p>{finalReport.termination_reason}</p>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
              <span className="text-xs font-bold uppercase text-slate-500">
                {finalReport.hasEssay
                  ? finalReport.hasAuto
                    ? 'Nilai Sementara (Objektif Skala 100)'
                    : 'Menunggu Koreksi Esai Guru'
                  : 'Nilai Akhir Anda'}
              </span>
              <p className="text-4xl font-extrabold text-indigo-700 mt-1">{finalReport.total_score}</p>
              {finalReport.hasEssay && (
                <p className="text-[11px] text-amber-700 font-semibold mt-1.5 leading-relaxed">
                  {finalReport.hasAuto
                    ? '*Nilai di atas adalah nilai murni soal objektif (skala 100). Nilai akhir akan digabung setelah esai diperiksa Guru (60% Objektif + 40% Esai).'
                    : '*Seluruh soal pada ujian ini berbentuk Esai dan akan dinilai langsung oleh Guru.'}
                </p>
              )}
            </div>

            {finalReport.violations.length > 0 && (
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-700">Catatan Pelanggaran ({finalReport.violations.length}x):</p>
                <ul className="list-disc pl-4 space-y-0.5 text-rose-700">
                  {finalReport.violations.map((v, i) => (
                    <li key={i}>
                      [{v.time}] {v.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={onFinish}
              className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm transition"
            >
              Kembali ke Halaman Utama
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (questionList.length === 0) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl">
          <h2 className="text-lg font-extrabold text-slate-900">Butir Soal Tidak Tersedia</h2>
          <p className="text-xs text-slate-600">
            Data soal gagal dimuat atau belum tersedia. Silakan kembali lalu klik Mulai Ujian ulang.
          </p>
          <button
            type="button"
            onClick={onFinish}
            className="w-full py-3 bg-indigo-600 text-white font-bold rounded-xl text-sm"
          >
            Kembali ke Daftar Ujian
          </button>
        </div>
      </div>
    );
  }

  const totalBaseSeconds = (Number(exam.duration_minutes) || 60) * 60;
  const minRequiredSeconds = Math.ceil(totalBaseSeconds / 2);
  const maxAllowedRemainingSeconds = totalBaseSeconds - minRequiredSeconds;
  const secondsUntilCanSubmit = Math.max(0, timeLeft - maxAllowedRemainingSeconds);
  const isMinTimeReached = secondsUntilCanSubmit === 0;

  const currentQuestion = questionList[currentIndex] || questionList[0];
  const answeredCount = questionList.filter((q) => isQuestionAnswered(q)).length;
  const isCurrentPGMulti =
    currentQuestion.type === 'PG' && getPGCorrectAnswers(currentQuestion).length > 1;
  const currentPGView =
    currentQuestion.type === 'PG' ? studentPGViews[currentQuestion.id] : null;

  let bsGroupStart = currentIndex;
  let bsGroupEnd = currentIndex;
  if (currentQuestion.type === 'BS' && !Array.isArray(currentQuestion.statements)) {
    while (
      bsGroupStart > 0 &&
      questionList[bsGroupStart - 1].type === 'BS' &&
      !Array.isArray(questionList[bsGroupStart - 1].statements)
    ) {
      bsGroupStart -= 1;
    }
    while (
      bsGroupEnd < questionList.length - 1 &&
      questionList[bsGroupEnd + 1].type === 'BS' &&
      !Array.isArray(questionList[bsGroupEnd + 1].statements)
    ) {
      bsGroupEnd += 1;
    }
  }
  const isGroupedBSTable =
    currentQuestion.type === 'BS' && !Array.isArray(currentQuestion.statements);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col select-none">
      <header className="bg-slate-900 text-white px-4 py-3 sticky top-0 z-30 shadow-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div>
              <h1 className="font-bold text-sm sm:text-base line-clamp-1">{exam.title}</h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>
                  Pelanggaran: <b className="text-rose-400">{violations.length}/3</b>
                </span>
                <span>•</span>
                {saveStatus === 'saving' ? (
                  <span className="text-amber-300 inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Menyimpan...
                  </span>
                ) : saveStatus === 'error' ? (
                  <span className="text-rose-400 inline-flex items-center gap-1">
                    <WifiOff className="w-3 h-3" /> Offline (Menunggu sinyal)
                  </span>
                ) : saveStatus === 'sync_warning' ? (
                  <span className="text-amber-400 inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3" /> Tersimpan Lokal (Sinkronisasi Ulang...)
                  </span>
                ) : (
                  <span className="text-emerald-400 inline-flex items-center gap-1">
                    <Cloud className="w-3 h-3" /> Tersimpan Otomatis
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={reEnterFullscreen}
              title="Aktifkan Layar Penuh"
              className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-300"
            >
              <Maximize className="w-4 h-4" />
            </button>
            <div
              className={`px-3 py-1.5 rounded-xl font-mono font-extrabold text-sm sm:text-base flex items-center gap-1.5 ${
                timeLeft < 300 ? 'bg-rose-600 text-white animate-pulse' : 'bg-indigo-600 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(timeLeft)}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-3 sm:p-6 space-y-4">
        <div className="bg-white p-3 rounded-2xl border border-slate-200 flex gap-2 overflow-x-auto">
          {questionList.map((q, idx) => {
            const answered = isQuestionAnswered(q);
            const isCurrent = isGroupedBSTable
              ? idx >= bsGroupStart && idx <= bsGroupEnd
              : idx === currentIndex;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className={`w-9 h-9 rounded-xl font-bold text-xs shrink-0 transition ${
                  isCurrent
                    ? 'bg-indigo-600 text-white ring-2 ring-indigo-300'
                    : answered
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full">
              {isGroupedBSTable && bsGroupStart !== bsGroupEnd
                ? `Soal Nomor ${bsGroupStart + 1} – ${bsGroupEnd + 1} dari ${questionList.length}`
                : `Soal ${currentIndex + 1} dari ${questionList.length}`}
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {currentQuestion.type === 'PG'
                ? isCurrentPGMulti
                  ? 'Pilihan Ganda (Bisa Lebih dari 1 Jawaban)'
                  : 'Pilihan Ganda'
                : currentQuestion.type === 'BS'
                ? 'Tabel Benar / Salah'
                : currentQuestion.type === 'MENJODOHKAN'
                ? 'Menjodohkan Tarik Garis'
                : 'Jawaban Uraian / Esai'}
            </span>
          </div>

          {currentQuestion.type === 'PG' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <div className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed">
                <MathText text={currentQuestion.question} />
              </div>

              {isCurrentPGMulti && (
                <div className="px-3.5 py-2 bg-indigo-50 border border-indigo-200 rounded-xl text-xs font-semibold text-indigo-900">
                  ℹ️ Soal ini memiliki lebih dari satu pilihan benar. Anda dapat memilih <b>satu atau lebih</b> jawaban yang tepat.
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                {['A', 'B', 'C', 'D'].map((displayOpt) => {
                  const rawOpt = currentPGView?.displayToRaw?.[displayOpt] || displayOpt;
                  const curAns = answers[currentQuestion.id];
                  const selected = Array.isArray(curAns)
                    ? curAns.includes(rawOpt)
                    : curAns === rawOpt;
                  const optText = currentPGView?.options?.[displayOpt] ?? currentQuestion.options?.[displayOpt];
                  const optImg =
                    currentPGView?.optionImages?.[displayOpt] ?? currentQuestion.optionImages?.[displayOpt];

                  return (
                    <button
                      key={displayOpt}
                      type="button"
                      onClick={() => handleSelectPGOption(currentQuestion, displayOpt)}
                      className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 transition flex items-start gap-3 ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                          : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                          selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isCurrentPGMulti && selected ? '✓' : displayOpt}
                      </span>
                      <div className="flex-1 space-y-2 pt-0.5">
                        {optText && (
                          <span className="text-sm sm:text-base block">
                            <MathText text={optText} />
                          </span>
                        )}
                        {optImg && (
                          <div className="bg-white p-2 rounded-xl border border-slate-200 inline-block">
                            <img
                              src={optImg}
                              alt={`Pilihan ${displayOpt}`}
                              className="max-h-44 w-auto rounded-lg object-contain"
                            />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {isGroupedBSTable && (
            <div className="space-y-3">
              <p className="text-sm sm:text-base font-semibold text-slate-700">
                Berilah tanda centang (✓) pada kolom <b>Benar</b> atau <b>Salah</b> untuk setiap nomor pernyataan berikut!
              </p>

              <div className="overflow-hidden rounded-2xl border-2 border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-xs sm:text-sm uppercase border-b-2 border-slate-200">
                      <th className="py-3 px-2.5 w-14 text-center border-r border-slate-200">No. Soal</th>
                      <th className="py-3 px-4 border-r border-slate-200">Pernyataan</th>
                      <th className="py-3 px-2.5 w-20 sm:w-24 text-center border-r border-slate-200 text-emerald-700">
                        Benar
                      </th>
                      <th className="py-3 px-2.5 w-20 sm:w-24 text-center text-rose-700">Salah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm sm:text-base">
                    {questionList.slice(bsGroupStart, bsGroupEnd + 1).map((bsQ, offset) => {
                      const realIdx = bsGroupStart + offset;
                      const picked = answers[bsQ.id];
                      const isRowFocused = realIdx === currentIndex;

                      return (
                        <tr
                          key={bsQ.id}
                          onClick={() => setCurrentIndex(realIdx)}
                          className={`transition ${isRowFocused ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'}`}
                        >
                          <td className="py-3.5 px-2.5 text-center font-extrabold text-indigo-700 border-r border-slate-200">
                            {realIdx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-800 border-r border-slate-200 leading-snug space-y-2">
                            {bsQ.audio && (
                              <StudentQuestionAudioPlayer
                                audioSrc={bsQ.audio}
                                maxPlays={bsQ.audioMaxPlays}
                                playCount={audioPlaysMap[bsQ.id] || 0}
                                onPlayIncrement={() =>
                                  setAudioPlaysMap((prev) => ({
                                    ...prev,
                                    [bsQ.id]: (prev[bsQ.id] || 0) + 1,
                                  }))
                                }
                              />
                            )}
                            {bsQ.image && (
                              <img
                                src={bsQ.image}
                                alt={`Gambar Soal ${realIdx + 1}`}
                                className="max-h-40 rounded-lg border border-slate-200 object-contain"
                              />
                            )}
                            <div>
                              <MathText text={bsQ.question} />
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAnswerChange({ ...answersRef.current, [bsQ.id]: 'BENAR' });
                              }}
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold text-base transition ${
                                picked === 'BENAR'
                                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm scale-105'
                                  : 'border-slate-300 bg-white text-transparent hover:border-emerald-400'
                              }`}
                              aria-label={`Nomor ${realIdx + 1} Benar`}
                            >
                              ✓
                            </button>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAnswerChange({ ...answersRef.current, [bsQ.id]: 'SALAH' });
                              }}
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold text-base transition ${
                                picked === 'SALAH'
                                  ? 'border-rose-600 bg-rose-600 text-white shadow-sm scale-105'
                                  : 'border-slate-300 bg-white text-transparent hover:border-rose-400'
                              }`}
                              aria-label={`Nomor ${realIdx + 1} Salah`}
                            >
                              ✓
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {currentQuestion.type === 'BS' && Array.isArray(currentQuestion.statements) && (() => {
            const currentTableAns =
              typeof answers[currentQuestion.id] === 'object' && answers[currentQuestion.id] !== null
                ? answers[currentQuestion.id]
                : {};
            return (
              <>
                <div className="text-base sm:text-lg font-medium text-slate-800">
                  <MathText text={currentQuestion.question} />
                </div>
                <div className="pt-2 overflow-hidden rounded-2xl border-2 border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 text-xs uppercase border-b-2 border-slate-200">
                        <th className="py-3 px-3 w-12 text-center border-r border-slate-200">No</th>
                        <th className="py-3 px-4 border-r border-slate-200">Pernyataan</th>
                        <th className="py-3 px-3 w-20 text-center border-r border-slate-200 text-emerald-700">Benar</th>
                        <th className="py-3 px-3 w-20 text-center text-rose-700">Salah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {currentQuestion.statements.map((st, sIdx) => (
                        <tr key={sIdx}>
                          <td className="py-3 px-3 text-center font-bold text-slate-500 border-r border-slate-200">{sIdx + 1}</td>
                          <td className="py-3 px-4 font-medium text-slate-800 border-r border-slate-200">
                            <MathText text={st.text} />
                          </td>
                          <td className="py-3 px-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={() =>
                                handleAnswerChange({
                                  ...answersRef.current,
                                  [currentQuestion.id]: { ...currentTableAns, [sIdx]: 'BENAR' },
                                })
                              }
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold ${
                                currentTableAns[sIdx] === 'BENAR'
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              ✓
                            </button>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                handleAnswerChange({
                                  ...answersRef.current,
                                  [currentQuestion.id]: { ...currentTableAns, [sIdx]: 'SALAH' },
                                })
                              }
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold ${
                                currentTableAns[sIdx] === 'SALAH'
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              ✓
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {currentQuestion.type === 'MENJODOHKAN' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <div className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed">
                <MathText text={currentQuestion.question} />
              </div>
              <LineMatchingCanvas
                question={currentQuestion}
                leftAnswerPool={
                  shuffledMatchingOptions[currentQuestion.id] ||
                  (currentQuestion.pairs || []).map((p) => p.right)
                }
                valueObj={answers[currentQuestion.id] || {}}
                onChange={(updatedMap) =>
                  handleAnswerChange({ ...answersRef.current, [currentQuestion.id]: updatedMap })
                }
              />
            </>
          )}

          {currentQuestion.type === 'ESAI' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <div className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed">
                <MathText text={currentQuestion.question} />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-500">
                  Ketik jawaban esai Anda di bawah ini (Paste dinonaktifkan):
                </label>
                <textarea
                  rows="6"
                  value={answers[currentQuestion.id] || ''}
                  onChange={(e) =>
                    handleAnswerChange({ ...answersRef.current, [currentQuestion.id]: e.target.value })
                  }
                  onPaste={(e) => {
                    e.preventDefault();
                    triggerViolation('Mencoba melakukan Paste pada kolom esai');
                  }}
                  placeholder="Tuliskan jawaban lengkap Anda di sini..."
                  className="w-full p-4 rounded-2xl border-2 border-slate-300 focus:border-indigo-600 outline-none text-sm sm:text-base"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={isGroupedBSTable ? bsGroupStart === 0 : currentIndex === 0}
            onClick={() =>
              setCurrentIndex((prev) =>
                isGroupedBSTable ? Math.max(0, bsGroupStart - 1) : Math.max(0, prev - 1)
              )
            }
            className="px-5 py-3 rounded-2xl bg-white border border-slate-300 disabled:opacity-40 text-sm font-bold text-slate-700"
          >
            ← Sebelumnya
          </button>

          {(isGroupedBSTable ? bsGroupEnd < questionList.length - 1 : currentIndex < questionList.length - 1) ? (
            <button
              type="button"
              onClick={() =>
                setCurrentIndex((prev) =>
                  isGroupedBSTable
                    ? Math.min(questionList.length - 1, bsGroupEnd + 1)
                    : Math.min(questionList.length - 1, prev + 1)
                )
              }
              className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
            >
              Selanjutnya →
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                if (!isMinTimeReached) {
                  const minMinutesLabel = Math.ceil(minRequiredSeconds / 60);
                  showToast(
                    `Belum bisa mengumpulkan! Minimal waktu pengerjaan adalah ${minMinutesLabel} menit (setengah dari total waktu ujian). Tunggu ${formatTimer(secondsUntilCanSubmit)} lagi.`,
                    'error'
                  );
                  return;
                }

                const unansweredIndices = questionList
                  .map((q, idx) => (!isQuestionAnswered(q) ? idx : -1))
                  .filter((idx) => idx !== -1);

                if (unansweredIndices.length > 0) {
                  const unansweredNumbers = unansweredIndices.map((idx) => idx + 1);
                  const previewNums =
                    unansweredNumbers.length > 8
                      ? `${unansweredNumbers.slice(0, 8).join(', ')}, dll.`
                      : unansweredNumbers.join(', ');
                  showToast(
                    `Wajib mengisi semua soal! Masih ada ${unansweredNumbers.length} soal kosong (No: ${previewNums}).`,
                    'error'
                  );
                  setCurrentIndex(unansweredIndices[0]);
                  return;
                }

                if (
                  window.confirm(
                    `Seluruh soal (${answeredCount} dari ${questionList.length}) sudah terisi. Kumpulkan ujian sekarang?`
                  )
                ) {
                  submitExamToDatabase(null);
                }
              }}
              className={`px-6 py-3 rounded-2xl text-white text-sm font-extrabold shadow-lg flex items-center gap-2 transition ${
                !isMinTimeReached
                  ? 'bg-slate-600 hover:bg-slate-700 shadow-slate-200 cursor-not-allowed'
                  : answeredCount < questionList.length
                  ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-200'
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200'
              }`}
            >
              {!isMinTimeReached ? <Lock className="w-4 h-4" /> : <CheckSquare className="w-4 h-4" />}
              <span>
                {submitting
                  ? 'Mengirim...'
                  : !isMinTimeReached
                  ? `Tunggu ${formatTimer(secondsUntilCanSubmit)} untuk Kumpul`
                  : answeredCount < questionList.length
                  ? `Belum Lengkap (${answeredCount}/${questionList.length})`
                  : 'Kumpulkan Ujian'}
              </span>
            </button>
          )}
        </div>
      </main>

      {warningModal && (
        <div className="fixed inset-0 bg-rose-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-rose-600">
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto animate-bounce">
              <AlertTriangle className="w-9 h-9" />
            </div>
            <span className="px-3 py-1 bg-rose-600 text-white text-xs font-extrabold rounded-full uppercase">
              Peringatan Pelanggaran Ke-{warningModal.count} dari 3
            </span>
            <h3 className="text-xl font-extrabold text-slate-900">Jangan Keluar dari Layar Ujian!</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sistem mendeteksi aktivitas terlarang: <b className="text-rose-700">{warningModal.reason}</b>.
              Jika mencapai <b>3x pelanggaran</b>, ujian Anda akan otomatis dihentikan dan dikumpulkan!
            </p>
            <button
              type="button"
              onClick={reEnterFullscreen}
              className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-sm shadow-lg transition"
            >
              Saya Mengerti, Kembali ke Ujian
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
