import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert, CheckCircle2,
  Clock, Send, Maximize2,
  WifiOff, RefreshCw
} from 'lucide-react';
import { supabase, calculateAutoQuestionScore } from '../../lib/supabase';
import { StudentQuestionAudioPlayer } from '../common/UIElements';
import LineMatchingCanvas from './LineMatchingCanvas';

// ============================================================================
// 5. RUANG UJIAN SISWA (FULLSCREEN LOCK, ANTI-CHEAT 3X, AUTO-SAVE & TAMBAH WAKTU)
// ============================================================================
export default function StudentExamRoom({ user, exam, onExitExam, showToast }) {
  const [answers, setAnswers] = useState({});
  const [audioPlayCounts, setAudioPlayCounts] = useState({});
  const [violations, setViolations] = useState([]);
  const [warningModal, setWarningModal] = useState(null);
  const [timeLeft, setTimeLeft] = useState((exam.duration_minutes || 60) * 60);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [finalReport, setFinalReport] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [sessionInitialized, setSessionInitialized] = useState(false);
  const [extraMinutesGranted, setExtraMinutesGranted] = useState(0);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [failedSubmitPayload, setFailedSubmitPayload] = useState(null);
  const [syncStatus, setSyncStatus] = useState('saved');

  const isTerminatedRef = useRef(false);
  const isFinishedRef = useRef(false);
  const lastViolationTimeRef = useRef(0);
  const answersRef = useRef(answers);
  const violationsRef = useRef(violations);
  const timeLeftRef = useRef(timeLeft);
  const knownExtraMinutesRef = useRef(0);
  const localBackupKey = `ujianguard_backup_${exam.id}_${user.id}`;

  useEffect(() => {
    answersRef.current = answers;
    try {
      localStorage.setItem(
        localBackupKey,
        JSON.stringify({
          answers,
          updatedAt: Date.now(),
        })
      );
    } catch (e) {}
  }, [answers, localBackupKey]);

  useEffect(() => {
    violationsRef.current = violations;
  }, [violations]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  useEffect(() => {
    const goOnline = () => {
      setIsOffline(false);
      showToast('Koneksi internet kembali terhubung!');
    };
    const goOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [showToast]);

  // Pulihkan sesi auto-save & periksa apakah ada tambahan waktu dari Guru/Admin
  useEffect(() => {
    let isMounted = true;
    const initLiveSession = async () => {
      try {
        let localRestoredAnswers = null;
        try {
          const rawBackup = localStorage.getItem(localBackupKey);
          if (rawBackup) {
            const parsed = JSON.parse(rawBackup);
            if (parsed?.answers && typeof parsed.answers === 'object') {
              localRestoredAnswers = parsed.answers;
            }
          }
        } catch (e) {}

        const { data: existingSession } = await supabase
          .from('exam_sessions')
          .select('id, answers, remaining_seconds, extra_minutes, status')
          .eq('exam_id', exam.id)
          .eq('student_id', user.id)
          .maybeSingle();

        if (!isMounted) return;

        if (existingSession && existingSession.status === 'working') {
          const serverAnswers =
            existingSession.answers && typeof existingSession.answers === 'object'
              ? existingSession.answers
              : {};
          const mergedAnswers = { ...serverAnswers, ...(localRestoredAnswers || {}) };
          if (Object.keys(mergedAnswers).length > 0) {
            setAnswers(mergedAnswers);
            answersRef.current = mergedAnswers;
          }
          if (
            typeof existingSession.remaining_seconds === 'number' &&
            existingSession.remaining_seconds > 0
          ) {
            setTimeLeft(existingSession.remaining_seconds);
            timeLeftRef.current = existingSession.remaining_seconds;
          }
          const extra = Number(existingSession.extra_minutes) || 0;
          knownExtraMinutesRef.current = extra;
          setExtraMinutesGranted(extra);

          if (Object.keys(mergedAnswers).length > 0) {
            showToast('Jawaban sebelumnya berhasil dipulihkan otomatis dari sistem!');
          }
        } else {
          const initialAnswers = localRestoredAnswers || {};
          if (Object.keys(initialAnswers).length > 0) {
            setAnswers(initialAnswers);
            answersRef.current = initialAnswers;
          }
          const initialSecs = (exam.duration_minutes || 60) * 60;
          await supabase.from('exam_sessions').upsert(
            [
              {
                exam_id: exam.id,
                student_id: user.id,
                student_name: user.name,
                class_name: user.class_name,
                answers: initialAnswers,
                answered_count: Object.keys(initialAnswers).length,
                total_questions: exam.questions?.length || 0,
                remaining_seconds: initialSecs,
                extra_minutes: 0,
                status: 'working',
                last_active: new Date().toISOString(),
              },
            ],
            { onConflict: 'exam_id,student_id' }
          );
        }
      } catch (err) {
        console.error('Init session auto-save error:', err);
      } finally {
        if (isMounted) setSessionInitialized(true);
      }
    };

    initLiveSession();
    return () => {
      isMounted = false;
    };
  }, [exam.id, exam.duration_minutes, exam.questions, user.id, user.name, user.class_name, showToast, localBackupKey]);

  // Sinkronisasi heartbeat + auto-save jawaban + deteksi tambahan waktu dari Guru/Admin (Jitter 16-22 detik)
  useEffect(() => {
    if (!sessionInitialized || isFinishedRef.current) return;

    let timeoutId;
    let isCancelled = false;

    const runHeartbeat = async () => {
      if (isCancelled || isFinishedRef.current) return;

      const currentAns = answersRef.current;
      const answeredCount = Object.keys(currentAns).filter((k) => {
        const val = currentAns[k];
        if (val === null || val === undefined || val === '') return false;
        if (typeof val === 'object') return Object.keys(val).length > 0;
        return true;
      }).length;

      if (!navigator.onLine) {
        setSyncStatus('offline');
      } else {
        setSyncStatus('syncing');
        try {
          const { data: syncedRow, error } = await supabase
            .from('exam_sessions')
            .upsert(
              [
                {
                  exam_id: exam.id,
                  student_id: user.id,
                  student_name: user.name,
                  class_name: user.class_name,
                  answers: currentAns,
                  answered_count: answeredCount,
                  total_questions: exam.questions?.length || 0,
                  remaining_seconds: timeLeftRef.current,
                  status: 'working',
                  last_active: new Date().toISOString(),
                },
              ],
              { onConflict: 'exam_id,student_id' }
            )
            .select('extra_minutes')
            .single();

          if (error) {
            setSyncStatus('offline');
          } else {
            setSyncStatus('saved');
            if (syncedRow) {
              const latestExtra = Number(syncedRow.extra_minutes) || 0;
              if (latestExtra > knownExtraMinutesRef.current) {
                const addedMins = latestExtra - knownExtraMinutesRef.current;
                knownExtraMinutesRef.current = latestExtra;
                setExtraMinutesGranted(latestExtra);
                setTimeLeft((prev) => prev + addedMins * 60);
                showToast(`⏱️ Pengawas/Guru menambahkan waktu +${addedMins} menit untuk Anda!`);
              }
            }
          }
        } catch (err) {
          setSyncStatus('offline');
        }
      }

      // Jeda acak antara 16.000 ms - 22.000 ms agar 500 siswa tidak menembak DB pada detik yang persis sama
      const jitterMs = 16000 + Math.floor(Math.random() * 6000);
      if (!isCancelled && !isFinishedRef.current) {
        timeoutId = setTimeout(runHeartbeat, jitterMs);
      }
    };

    const initialJitter = 3000 + Math.floor(Math.random() * 3000);
    timeoutId = setTimeout(runHeartbeat, initialJitter);

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [sessionInitialized, exam.id, exam.questions, user.id, user.name, user.class_name, showToast]);

  const requestEnterFullscreen = async () => {
    try {
      const elem = document.documentElement;
      if (!document.fullscreenElement) {
        if (elem.requestFullscreen) await elem.requestFullscreen();
        else if (elem.webkitRequestFullscreen) await elem.webkitRequestFullscreen();
      }
      setIsFullscreen(true);
    } catch (err) {
      console.warn('Fullscreen ditolak browser:', err);
    }
  };

  useEffect(() => {
    requestEnterFullscreen();
  }, []);

  const recordViolation = (reason) => {
    if (isTerminatedRef.current || isFinishedRef.current) return;

    const now = Date.now();
    if (now - lastViolationTimeRef.current < 2000) return;
    lastViolationTimeRef.current = now;

    const timeStr = new Date().toLocaleTimeString('id-ID');
    const updatedViolations = [...violationsRef.current, { time: timeStr, reason }];
    violationsRef.current = updatedViolations;
    setViolations(updatedViolations);

    const count = updatedViolations.length;
    if (count >= 3) {
      isTerminatedRef.current = true;
      setWarningModal(null);
      submitExamToDatabase('terminated', `Dihentikan otomatis (3x pelanggaran). Terakhir: ${reason}`, updatedViolations);
    } else {
      setWarningModal({
        count,
        reason,
        remaining: 3 - count,
      });
    }
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) recordViolation('Meninggalkan tab / berpindah ke aplikasi lain');
    };

    const handleWindowBlur = () => {
      recordViolation('Jendela ujian kehilangan fokus (membuka aplikasi mengambang / notifikasi)');
    };

    const handleFullscreenChange = () => {
      const fsActive = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(fsActive);
      if (!fsActive) {
        recordViolation('Keluar dari mode Layar Penuh (Fullscreen)');
      }
    };

    const handleResize = () => {
      if (window.innerWidth < screen.width * 0.72 || window.innerHeight < screen.height * 0.72) {
        recordViolation('Ukuran layar menyusut (indikasi Split-Screen / Multi-Window)');
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'PrintScreen' || e.keyCode === 44) {
        e.preventDefault();
        recordViolation('Mencoba mengambil tangkapan layar (PrintScreen)');
      }
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'p', 's', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        recordViolation(`Menggunakan pintasan keyboard terlarang (Ctrl+${e.key.toUpperCase()})`);
      }
      if (e.key === 'F12') {
        e.preventDefault();
        recordViolation('Mencoba membuka Developer Tools (F12)');
      }
    };

    const preventDefaultAction = (e) => e.preventDefault();

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('contextmenu', preventDefaultAction);
    document.addEventListener('copy', preventDefaultAction);
    document.addEventListener('cut', preventDefaultAction);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('contextmenu', preventDefaultAction);
      document.removeEventListener('copy', preventDefaultAction);
      document.removeEventListener('cut', preventDefaultAction);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (isFinishedRef.current || isTerminatedRef.current) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExamToDatabase('completed', null, violationsRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const submitExamToDatabase = async (status, terminationReason = null, finalViolations = []) => {
    if (isFinishedRef.current) return;
    isFinishedRef.current = true;
    setIsSubmitting(true);

    let pgScore = 0;
    const currentAnswers = answersRef.current;

    (exam.questions || []).forEach((q) => {
      if (q.type === 'PG' || q.type === 'BS' || q.type === 'MENJODOHKAN') {
        pgScore += calculateAutoQuestionScore(q, currentAnswers[q.id]);
      }
    });
    pgScore = Number(pgScore.toFixed(2));

    const payload = {
      exam_id: exam.id,
      student_id: user.id,
      answers: currentAnswers,
      pg_score: pgScore,
      essay_score: 0,
      total_score: pgScore,
      status,
      termination_reason: terminationReason,
      violations: finalViolations,
      allow_retake: false,
      submitted_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('submissions').upsert([payload], {
      onConflict: 'exam_id,student_id',
    });

    if (error) {
      isFinishedRef.current = false;
      setIsSubmitting(false);
      setFailedSubmitPayload(payload);
      showToast('Koneksi terputus saat mengirim jawaban! Jawaban aman tersimpan di perangkat Anda.', 'error');
      return;
    }

    setFailedSubmitPayload(null);

    try {
      localStorage.removeItem(localBackupKey);
    } catch (e) {}

    await supabase
      .from('exam_sessions')
      .update({
        status: status === 'terminated' ? 'terminated' : 'submitted',
        remaining_seconds: 0,
        last_active: new Date().toISOString(),
      })
      .eq('exam_id', exam.id)
      .eq('student_id', user.id);

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch (e) {}
    }

    setIsSubmitting(false);
    setFinalReport({
      status,
      terminationReason,
      pgScore,
      violationsCount: finalViolations.length,
      hasEssay: exam.questions.some((q) => q.type === 'ESAI'),
    });
  };

  const handleManualSubmit = () => {
    const unanswered = exam.questions.filter((q) => !answers[q.id]).length;
    const msg =
      unanswered > 0
        ? `Masih ada ${unanswered} soal yang belum dijawab. Yakin ingin mengumpulkan ujian sekarang?`
        : 'Apakah Anda yakin ingin mengakhiri dan mengumpulkan ujian ini?';

    if (window.confirm(msg)) {
      submitExamToDatabase('completed', null, violations);
    }
  };

  const handleRetryFailedSubmit = async () => {
    if (!failedSubmitPayload) return;
    setIsSubmitting(true);
    const { error } = await supabase.from('submissions').upsert([failedSubmitPayload], {
      onConflict: 'exam_id,student_id',
    });

    if (error) {
      setIsSubmitting(false);
      showToast('Masih gagal terhubung ke server. Periksa sinyal internet Anda lalu coba lagi.', 'error');
      return;
    }

    isFinishedRef.current = true;
    const savedPayload = failedSubmitPayload;
    setFailedSubmitPayload(null);

    try {
      localStorage.removeItem(localBackupKey);
    } catch (e) {}

    await supabase
      .from('exam_sessions')
      .update({
        status: savedPayload.status === 'terminated' ? 'terminated' : 'submitted',
        remaining_seconds: 0,
        last_active: new Date().toISOString(),
      })
      .eq('exam_id', exam.id)
      .eq('student_id', user.id);

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch (e) {}
    }

    setIsSubmitting(false);
    setFinalReport({
      status: savedPayload.status,
      terminationReason: savedPayload.termination_reason,
      pgScore: savedPayload.pg_score,
      violationsCount: savedPayload.violations?.length || 0,
      hasEssay: exam.questions.some((q) => q.type === 'ESAI'),
    });
  };

  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (finalReport) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 sm:p-8 text-center space-y-5">
          {finalReport.status === 'terminated' ? (
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
              <ShieldAlert className="w-9 h-9" />
            </div>
          ) : (
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
          )}

          <div>
            <h2 className="text-xl font-extrabold text-slate-800">
              {finalReport.status === 'terminated' ? 'Ujian Dihentikan Paksa!' : 'Ujian Berhasil Dikumpulkan'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {finalReport.status === 'terminated'
                ? finalReport.terminationReason
                : 'Terima kasih telah mengerjakan ujian dengan jujur dan tertib.'}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <p className="text-xs font-bold uppercase text-slate-400">Skor Otomatis (PG / BS / Menjodohkan)</p>
            <p className="text-4xl font-extrabold text-indigo-700">{finalReport.pgScore}</p>
            {finalReport.hasEssay && (
              <p className="text-[11px] text-purple-700 font-semibold">
                * Nilai akhir akan bertambah setelah Guru mengoreksi jawaban Esai.
              </p>
            )}
          </div>

          <button
            onClick={onExitExam}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition"
          >
            Kembali ke Beranda Siswa
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 select-none flex flex-col">
      <header className="bg-indigo-950 text-white px-4 py-3 sticky top-0 z-30 shadow-md flex items-center justify-between gap-2">
        <div>
          <h1 className="font-bold text-sm sm:text-base line-clamp-1">{exam.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-indigo-300">
            <span>
              {user.name} ({user.class_name})
            </span>
            <span>•</span>
            <span>Pelanggaran: {violations.length}/3</span>
            {extraMinutesGranted > 0 && (
              <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 font-bold rounded">
                +{extraMinutesGranted}m Tambahan
              </span>
            )}
            <span
              className={`px-1.5 py-0.5 rounded font-bold ${
                isOffline || syncStatus === 'offline'
                  ? 'bg-rose-500/30 text-rose-200'
                  : syncStatus === 'syncing'
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {isOffline || syncStatus === 'offline'
                ? '● Offline (Tersimpan Lokal)'
                : syncStatus === 'syncing'
                ? '↻ Menyimpan...'
                : '✓ Tersimpan'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {!isFullscreen && (
            <button
              onClick={requestEnterFullscreen}
              className="px-2.5 py-1.5 bg-amber-500 text-slate-950 rounded-lg text-xs font-extrabold flex items-center gap-1 animate-pulse"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Layar Penuh</span>
            </button>
          )}

          <div
            className={`px-3 py-1.5 rounded-xl font-mono font-extrabold text-sm sm:text-base flex items-center gap-1.5 ${
              timeLeft < 300 ? 'bg-rose-600 text-white animate-pulse' : 'bg-indigo-800 text-amber-300'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatTime(timeLeft)}</span>
          </div>
        </div>
      </header>

      {(isOffline || failedSubmitPayload) && (
        <div className="bg-rose-600 text-white px-4 py-3 shadow-md flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
            <WifiOff className="w-5 h-5 shrink-0 animate-pulse" />
            <span>
              {failedSubmitPayload
                ? 'Pengiriman ujian tertunda karena jaringan terputus! Jawaban Anda AMAN tersimpan di perangkat.'
                : 'Koneksi internet terputus! Jangan tutup halaman — jawaban Anda tetap tersimpan otomatis di perangkat.'}
            </span>
          </div>
          {failedSubmitPayload && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleRetryFailedSubmit}
              className="px-4 py-1.5 bg-white text-rose-700 hover:bg-rose-50 font-extrabold text-xs rounded-xl shadow flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSubmitting ? 'animate-spin' : ''}`} />
              <span>{isSubmitting ? 'Mengirim Ulang...' : 'Kirim Ulang Jawaban Sekarang'}</span>
            </button>
          )}
        </div>
      )}

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-5">
        {(() => {
          const renderedBlocks = [];
          const qList = exam.questions || [];
          let i = 0;

          while (i < qList.length) {
            const q = qList[i];

            if (q.type === 'BS' && !(Array.isArray(q.statements) && q.statements.length > 0)) {
              const bsGroup = [];
              const startIdx = i;
              while (
                i < qList.length &&
                qList[i].type === 'BS' &&
                !(Array.isArray(qList[i].statements) && qList[i].statements.length > 0)
              ) {
                bsGroup.push({ questionObj: qList[i], number: i + 1 });
                i += 1;
              }

              const endIdx = i;
              const isMultiBS = bsGroup.length > 1;

              renderedBlocks.push(
                <div key={`bs_group_${startIdx}`} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="px-3 py-1 bg-amber-100 text-amber-900 font-extrabold text-xs rounded-lg">
                      {isMultiBS ? `Soal No. ${startIdx + 1} – ${endIdx} (Benar / Salah)` : `Soal No. ${startIdx + 1} (Benar / Salah)`}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {isMultiBS ? `${bsGroup.length} Pernyataan` : `${q.points} Poin`}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-slate-600">
                    Tentukan apakah pernyataan berikut <b>Benar</b> atau <b>Salah</b> dengan memilih tombol pada kolom yang tersedia:
                  </p>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2.5 w-12 text-center">No</th>
                          <th className="px-3 py-2.5">Pernyataan</th>
                          <th className="px-3 py-2.5 w-20 text-center">Benar</th>
                          <th className="px-3 py-2.5 w-20 text-center">Salah</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bsGroup.map(({ questionObj, number }) => {
                          const selectedVal = answers[questionObj.id];
                          return (
                            <tr key={questionObj.id} className="hover:bg-slate-50/80">
                              <td className="px-3 py-3 text-center font-bold text-slate-500 align-top">
                                {number}
                              </td>
                              <td className="px-3 py-3 text-slate-800 leading-relaxed space-y-2">
                                <p className="whitespace-pre-wrap">{questionObj.question}</p>
                                {questionObj.image && (
                                  <img
                                    src={questionObj.image}
                                    alt={`Lampiran Soal ${number}`}
                                    className="max-h-40 rounded-lg border border-slate-200 object-contain"
                                  />
                                )}
                                {questionObj.audio && (
                                  <StudentQuestionAudioPlayer
                                    audioSrc={questionObj.audio}
                                    maxPlays={questionObj.audioMaxPlays || 0}
                                    playCount={audioPlayCounts[questionObj.id] || 0}
                                    onPlayIncrement={() =>
                                      setAudioPlayCounts((prev) => ({
                                        ...prev,
                                        [questionObj.id]: (prev[questionObj.id] || 0) + 1,
                                      }))
                                    }
                                  />
                                )}
                              </td>
                              <td className="px-2 py-3 text-center align-middle">
                                <button
                                  type="button"
                                  onClick={() => setAnswers({ ...answers, [questionObj.id]: 'BENAR' })}
                                  className={`w-10 h-9 rounded-xl font-extrabold text-xs transition ${
                                    selectedVal === 'BENAR'
                                      ? 'bg-emerald-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                >
                                  B
                                </button>
                              </td>
                              <td className="px-2 py-3 text-center align-middle">
                                <button
                                  type="button"
                                  onClick={() => setAnswers({ ...answers, [questionObj.id]: 'SALAH' })}
                                  className={`w-10 h-9 rounded-xl font-extrabold text-xs transition ${
                                    selectedVal === 'SALAH'
                                      ? 'bg-rose-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-700'
                                  }`}
                                >
                                  S
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
              continue;
            }

            const idx = i;
            i += 1;
            renderedBlocks.push(
              <div key={q.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="px-3 py-1 bg-indigo-50 text-indigo-700 font-extrabold text-xs rounded-lg">
                    Soal No. {idx + 1}
                  </span>
                  <span className="text-xs font-semibold text-slate-400">{q.points} Poin</span>
                </div>

                <p className="text-sm sm:text-base font-medium text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {q.question}
                </p>

                {q.image && (
                  <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 inline-block">
                    <img src={q.image} alt={`Lampiran Soal ${idx + 1}`} className="max-h-64 rounded-lg object-contain" />
                  </div>
                )}

                {q.audio && (
                  <StudentQuestionAudioPlayer
                    audioSrc={q.audio}
                    maxPlays={q.audioMaxPlays || 0}
                    playCount={audioPlayCounts[q.id] || 0}
                    onPlayIncrement={() =>
                      setAudioPlayCounts((prev) => ({
                        ...prev,
                        [q.id]: (prev[q.id] || 0) + 1,
                      }))
                    }
                  />
                )}

                {q.type === 'PG' && (
                  <div className="space-y-2.5">
                    {['A', 'B', 'C', 'D'].map((opt) => {
                      const isSelected = answers[q.id] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers({ ...answers, [q.id]: opt })}
                          className={`w-full text-left p-3.5 rounded-xl border-2 flex items-center gap-3 transition ${
                            isSelected
                              ? 'border-indigo-600 bg-indigo-50/70'
                              : 'border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                              isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {opt}
                          </span>
                          <span className="text-sm text-slate-800">{q.options[opt]}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === 'BS' && Array.isArray(q.statements) && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2.5 w-10 text-center">No</th>
                          <th className="px-3 py-2.5">Pernyataan</th>
                          <th className="px-3 py-2.5 w-20 text-center">Benar</th>
                          <th className="px-3 py-2.5 w-20 text-center">Salah</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {q.statements.map((st, sIdx) => {
                          const currentMap = answers[q.id] || {};
                          const selectedVal = currentMap[sIdx];
                          return (
                            <tr key={sIdx} className="hover:bg-slate-50/80">
                              <td className="px-3 py-3 text-center font-bold text-slate-500">{sIdx + 1}</td>
                              <td className="px-3 py-3 text-slate-800 leading-relaxed">{st.text}</td>
                              <td className="px-2 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAnswers({
                                      ...answers,
                                      [q.id]: { ...currentMap, [sIdx]: 'BENAR' },
                                    })
                                  }
                                  className={`w-10 h-9 rounded-xl font-extrabold text-xs transition ${
                                    selectedVal === 'BENAR'
                                      ? 'bg-emerald-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                >
                                  B
                                </button>
                              </td>
                              <td className="px-2 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAnswers({
                                      ...answers,
                                      [q.id]: { ...currentMap, [sIdx]: 'SALAH' },
                                    })
                                  }
                                  className={`w-10 h-9 rounded-xl font-extrabold text-xs transition ${
                                    selectedVal === 'SALAH'
                                      ? 'bg-rose-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-700'
                                  }`}
                                >
                                  S
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {q.type === 'MENJODOHKAN' && (
                  <LineMatchingCanvas
                    question={q}
                    value={answers[q.id] || {}}
                    onChange={(newMap) => setAnswers({ ...answers, [q.id]: newMap })}
                  />
                )}

                {q.type === 'ESAI' && (
                  <textarea
                    rows="4"
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Ketik jawaban uraian Anda di sini..."
                    className="w-full p-3.5 rounded-xl border border-slate-300 focus:border-indigo-600 outline-none text-sm select-text"
                  />
                )}
              </div>
            );
          }

          return renderedBlocks;
        })()}

        <button
          onClick={handleManualSubmit}
          disabled={isSubmitting}
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-2xl shadow-lg shadow-emerald-200 flex items-center justify-center gap-2 transition"
        >
          <Send className="w-5 h-5" />
          <span>{isSubmitting ? 'Mengumpulkan Jawaban...' : 'Selesai & Kumpulkan Ujian'}</span>
        </button>
      </main>

      {warningModal && (
        <div className="fixed inset-0 bg-rose-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-rose-500">
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto animate-bounce">
              <ShieldAlert className="w-10 h-10" />
            </div>
            <h2 className="text-xl font-extrabold text-rose-700">
              PERINGATAN PELANGGARAN ({warningModal.count} / 3)
            </h2>
            <p className="text-sm text-slate-700 font-medium">{warningModal.reason}</p>
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 font-bold">
              Sisa toleransi Anda: {warningModal.remaining} kali lagi. Jika melanggar sekali lagi pada batas ke-3, ujian akan DIHENTIKAN OTOMATIS!
            </div>
            <button
              onClick={() => {
                setWarningModal(null);
                requestEnterFullscreen();
              }}
              className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-lg"
            >
              Saya Mengerti & Kembali ke Layar Penuh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
