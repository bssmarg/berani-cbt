import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity, RefreshCw, PlusCircle, WifiOff, RotateCcw,
  Users, Trash2, CheckCircle2, AlertTriangle
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import LiveMonitoringExamSelector from '../common/LiveMonitoringExamSelector';

export default function LiveMonitoringPanel({
  exams = [],
  schedules = [],
  users = [],
  submissions = [],
  currentUser,
  refreshData,
  showToast,
  allowFinishDisconnected = false,
  computePgEssay6040,
}) {
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('__NONE__');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | WORKING | ISSUE | FINISHED
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(10);
  const [updatingTimeId, setUpdatingTimeId] = useState(null);
  const [togglingRetakeId, setTogglingRetakeId] = useState(null);
  const [deletingSubId, setDeletingSubId] = useState(null);
  const [finishingStudentId, setFinishingStudentId] = useState(null);

  const safeExams = useMemo(() => (Array.isArray(exams) ? exams : []), [exams]);
  const safeUsers = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  const safeSubmissions = useMemo(
    () => (Array.isArray(submissions) ? submissions : []),
    [submissions]
  );

  // Jika mode guru monitor seluruh mapel aktif, izinkan semua mapel & kelas pada daftar ujian
  const canMonitorAllSubjects = Boolean(
    currentUser?.role === 'admin' || currentUser?.isTeacherMonitorAll
  );

  const availableSubjects = useMemo(() => {
    const set = new Set();
    safeExams.forEach((e) => {
      if (e?.subject && String(e.subject).trim()) {
        set.add(String(e.subject).trim());
      }
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [safeExams]);

  const examsBySubject = useMemo(() => {
    if (!selectedSubject || selectedSubject === 'ALL') return safeExams;
    return safeExams.filter(
      (e) => String(e?.subject || '').trim().toLowerCase() === selectedSubject.toLowerCase()
    );
  }, [safeExams, selectedSubject]);

  const availableClasses = useMemo(() => {
    const set = new Set();
    examsBySubject.forEach((e) => {
      if (e?.target_class && String(e.target_class).trim()) {
        set.add(String(e.target_class).trim().toUpperCase());
      }
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [examsBySubject]);

  const filteredExamsForDropdown = useMemo(() => {
    return examsBySubject.filter((e) => {
      if (!selectedClass || selectedClass === 'ALL') return true;
      return (
        String(e?.target_class || '').trim().toUpperCase() === selectedClass.toUpperCase()
      );
    });
  }, [examsBySubject, selectedClass]);

  const activeExam =
    selectedExamId && selectedExamId !== '__NONE__'
      ? safeExams.find((e) => String(e.id) === String(selectedExamId)) || null
      : null;

  const fetchSessions = useCallback(async () => {
    if (!selectedExamId || selectedExamId === '__NONE__') {
      setSessions([]);
      return;
    }
    setLoadingSessions(true);
    try {
      const { data, error } = await supabase
        .from('exam_sessions')
        .select(
          'id, exam_id, student_id, student_name, class_name, answers, answered_count, total_questions, remaining_seconds, extra_minutes, status, last_active, started_at'
        )
        .eq('exam_id', selectedExamId);

      if (!error && data) {
        const latestByStudent = {};
        data.forEach((row) => {
          const key = String(row.student_id);
          const prev = latestByStudent[key];
          if (
            !prev ||
            new Date(row.last_active || 0) >= new Date(prev.last_active || 0)
          ) {
            latestByStudent[key] = row;
          }
        });
        setSessions(Object.values(latestByStudent));
      }
    } catch (err) {
      console.error('Gagal mengambil sesi live:', err);
    } finally {
      setLoadingSessions(false);
    }
  }, [selectedExamId]);

  useEffect(() => {
    if (!selectedExamId || selectedExamId === '__NONE__') {
      setSessions([]);
      return;
    }
    fetchSessions();
    const interval = setInterval(() => {
      fetchSessions();
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchSessions, selectedExamId]);

  const targetStudents = useMemo(() => {
    if (!activeExam) return [];
    const targetCls = String(activeExam.target_class || '').trim().toUpperCase();
    return safeUsers
      .filter(
        (u) =>
          u.role === 'siswa' &&
          (!targetCls ||
            String(u.class_name || '').trim().toUpperCase() === targetCls)
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [activeExam, safeUsers]);

  const examSubmissions = useMemo(() => {
    if (!activeExam) return [];
    return safeSubmissions.filter(
      (s) => String(s.exam_id) === String(activeExam.id)
    );
  }, [activeExam, safeSubmissions]);

  const handleAddTimeStudent = async (stu, minutesToAdd) => {
    if (!activeExam || !minutesToAdd || Number(minutesToAdd) <= 0) return;
    const mins = Number(minutesToAdd);
    setUpdatingTimeId(stu.id);

    try {
      const existingSession = sessions.find(
        (s) => String(s.student_id) === String(stu.id)
      );
      if (existingSession) {
        const nextExtra = (Number(existingSession.extra_minutes) || 0) + mins;
        const nextRemaining =
          (Number(existingSession.remaining_seconds) || 0) + mins * 60;
        const { error } = await supabase
          .from('exam_sessions')
          .update({
            extra_minutes: nextExtra,
            remaining_seconds: nextRemaining,
          })
          .eq('id', existingSession.id);

        if (error) {
          showToast?.(`Gagal menambah waktu: ${error.message}`, 'error');
        } else {
          showToast?.(`+${mins} menit berhasil ditambahkan untuk ${stu.name}!`);
          fetchSessions();
        }
      } else {
        const baseSecs =
          (Number(activeExam.duration_minutes) || 60) * 60 + mins * 60;
        const { error } = await supabase.from('exam_sessions').insert([
          {
            exam_id: activeExam.id,
            student_id: stu.id,
            student_name: stu.name,
            class_name: stu.class_name,
            answers: {},
            answered_count: 0,
            total_questions: activeExam.questions?.length || 0,
            remaining_seconds: baseSecs,
            extra_minutes: mins,
            status: 'working',
            last_active: new Date().toISOString(),
          },
        ]);

        if (error) {
          showToast?.(
            `Gagal menyiapkan tambahan waktu: ${error.message}`,
            'error'
          );
        } else {
          showToast?.(`+${mins} menit disiapkan untuk ${stu.name}!`);
          fetchSessions();
        }
      }
    } finally {
      setUpdatingTimeId(null);
    }
  };

  const handleAddTimeAllWorking = async (minutesToAdd) => {
    if (!activeExam || !minutesToAdd || Number(minutesToAdd) <= 0) return;
    const mins = Number(minutesToAdd);
    const workingSessions = sessions.filter((s) => s.status === 'working');
    if (workingSessions.length === 0) {
      showToast?.(
        'Tidak ada siswa yang berstatus sedang mengerjakan saat ini.',
        'error'
      );
      return;
    }
    if (
      !window.confirm(
        `Tambahkan +${mins} menit untuk seluruh ${workingSessions.length} siswa yang sedang mengerjakan ujian ini?`
      )
    ) {
      return;
    }

    setUpdatingTimeId('ALL');
    try {
      await Promise.all(
        workingSessions.map((sess) =>
          supabase
            .from('exam_sessions')
            .update({
              extra_minutes: (Number(sess.extra_minutes) || 0) + mins,
              remaining_seconds:
                (Number(sess.remaining_seconds) || 0) + mins * 60,
            })
            .eq('id', sess.id)
        )
      );
      showToast?.(
        `+${mins} menit berhasil ditambahkan ke ${workingSessions.length} peserta aktif!`
      );
      fetchSessions();
    } catch {
      showToast?.('Terjadi kesalahan saat menambah waktu massal.', 'error');
    } finally {
      setUpdatingTimeId(null);
    }
  };

  const handleToggleRetake = async (sub, stu) => {
    if (!sub || !activeExam) return;
    setTogglingRetakeId(sub.id);
    try {
      const nextVal = !sub.allow_retake;
      const { error } = await supabase
        .from('submissions')
        .update({ allow_retake: nextVal })
        .eq('id', sub.id);

      if (error) {
        showToast?.(`Gagal mengubah izin ulang: ${error.message}`, 'error');
      } else {
        if (nextVal) {
          await supabase
            .from('exam_sessions')
            .delete()
            .eq('exam_id', activeExam.id)
            .eq('student_id', stu.id);
        }
        showToast?.(
          nextVal
            ? `Izin ulang ujian DIAKTIFKAN untuk ${stu.name}!`
            : `Izin ulang ujian dinonaktifkan untuk ${stu.name}.`
        );
        fetchSessions();
        if (refreshData) await refreshData();
      }
    } finally {
      setTogglingRetakeId(null);
    }
  };

  const handleDeleteSubmission = async (sub, stu) => {
    if (!sub || !activeExam) return;
    if (
      !window.confirm(
        `Hapus riwayat nilai & sesi milik "${stu.name}" pada ujian ini?\nSiswa akan dianggap belum pernah ujian dan bisa mengerjakan dari awal.`
      )
    ) {
      return;
    }
    setDeletingSubId(sub.id);
    try {
      await supabase
        .from('exam_sessions')
        .delete()
        .eq('exam_id', activeExam.id)
        .eq('student_id', stu.id);

      const { error } = await supabase
        .from('submissions')
        .delete()
        .eq('id', sub.id);
      if (error) {
        showToast?.(`Gagal menghapus data nilai: ${error.message}`, 'error');
      } else {
        showToast?.(
          `Riwayat nilai & sesi ${stu.name} berhasil dihapus (reset penuh).`
        );
        fetchSessions();
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingSubId(null);
    }
  };

  const handleAdminFinishDisconnected = async (stu, sess) => {
    if (!activeExam || !stu || finishingStudentId) return;

    const existingSubLocal = examSubmissions.find(
      (s) => String(s.student_id) === String(stu.id)
    );

    const confirmMsg = `Tandai ujian "${stu.name}" sebagai SELESAI berdasarkan jawaban terbaru dari server?\n\nNilai PG (skala 0-100) akan dihitung otomatis (60% PG + 40% Esai), dan tidak akan menimpa nilai yang sudah tersimpan menjadi 0.`;

    if (!window.confirm(confirmMsg)) return;

    setFinishingStudentId(stu.id);
    try {
      // 1. Tarik data terbaru langsung dari Supabase agar tidak memakai state stale (answers kosong)
      const [sessionRes, subRes, examRes] = await Promise.all([
        supabase
          .from('exam_sessions')
          .select('id, answers, status')
          .eq('exam_id', activeExam.id)
          .eq('student_id', stu.id)
          .order('last_active', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('submissions')
          .select('id, answers, pg_score, essay_score, essay_detail, total_score, is_essay_graded')
          .eq('exam_id', activeExam.id)
          .eq('student_id', stu.id)
          .order('submitted_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        Array.isArray(activeExam.questions) && activeExam.questions.length > 0
          ? Promise.resolve({ data: { questions: activeExam.questions } })
          : supabase
              .from('exams')
              .select('questions')
              .eq('id', activeExam.id)
              .single(),
      ]);

      const latestSess = sessionRes?.data || sess || null;
      const existingSub = subRes?.data || existingSubLocal || null;
      const examQuestions = Array.isArray(examRes?.data?.questions)
        ? examRes.data.questions
        : [];

      const sessionAnswers =
        latestSess && latestSess.answers && typeof latestSess.answers === 'object'
          ? latestSess.answers
          : {};
      const existingSubAnswers =
        existingSub &&
        existingSub.answers &&
        typeof existingSub.answers === 'object'
          ? existingSub.answers
          : {};

      const mergedAnswers = { ...existingSubAnswers, ...sessionAnswers };
      const hasAnyAnswers = Object.keys(mergedAnswers).length > 0;
      const existingEssayDetail =
        existingSub &&
        existingSub.essay_detail &&
        typeof existingSub.essay_detail === 'object'
          ? existingSub.essay_detail
          : {};

      const hasEssayQuestions = examQuestions.some((q) => q.type === 'ESAI');
      const hasGradedEssay =
        Object.keys(existingEssayDetail).length > 0 ||
        Boolean(existingSub?.is_essay_graded);

      let pgScore = Number(existingSub?.pg_score ?? 0);
      let essayScore = Number(existingSub?.essay_score ?? 0);
      let totalScore = Number(existingSub?.total_score ?? 0);
      let isEssayGraded = !hasEssayQuestions || hasGradedEssay;

      if (hasAnyAnswers && examQuestions.length > 0) {
        if (typeof computePgEssay6040 === 'function') {
          const calc = computePgEssay6040(
            examQuestions,
            mergedAnswers,
            existingEssayDetail,
            hasGradedEssay
          );
          pgScore = calc.pgScore;
          essayScore = calc.essayScore;
          totalScore = calc.finalScore;
          isEssayGraded = !calc.hasPendingEssay;
        } else {
          const pgQuestions = examQuestions.filter((q) => q.type !== 'ESAI');
          let pgCorrect = 0;
          pgQuestions.forEach((q) => {
            const ans = mergedAnswers?.[q.id];
            const rawCorrect = q.correct_answer ?? q.correctAnswer ?? '';
            if (
              ans !== undefined &&
              ans !== null &&
              String(ans).trim() !== '' &&
              String(ans).trim().toUpperCase() ===
                String(rawCorrect).trim().toUpperCase()
            ) {
              pgCorrect += 1;
            }
          });
          pgScore =
            pgQuestions.length > 0
              ? Number(((pgCorrect / pgQuestions.length) * 100).toFixed(2))
              : 100;
          essayScore = hasEssayQuestions
            ? Number(existingSub?.essay_score || 0)
            : 100;
          totalScore = Number((0.6 * pgScore + 0.4 * essayScore).toFixed(2));
        }

        // Pengaman: jangan sampai hasil hitung ulang menimpa nilai lama > 0 menjadi 0 jika key soal tidak cocok
        if (
          totalScore === 0 &&
          existingSub &&
          Number(existingSub.total_score) > 0
        ) {
          pgScore = Number(existingSub.pg_score ?? pgScore);
          essayScore = Number(existingSub.essay_score ?? essayScore);
          totalScore = Number(existingSub.total_score);
        }
      }

      const submissionPayload = {
        exam_id: activeExam.id,
        student_id: stu.id,
        answers: mergedAnswers,
        pg_score: pgScore,
        essay_score: essayScore,
        total_score: totalScore,
        is_essay_graded: isEssayGraded,
        status: 'completed',
        allow_retake: false,
        submitted_at: new Date().toISOString(),
      };

      if (existingSub?.id) {
        const { error: updErr } = await supabase
          .from('submissions')
          .update(submissionPayload)
          .eq('id', existingSub.id);
        if (updErr) {
          showToast?.(`Gagal menyimpan nilai ke rekap: ${updErr.message}`, 'error');
          return;
        }
      } else {
        const { error: insErr } = await supabase
          .from('submissions')
          .insert([submissionPayload]);
        if (insErr) {
          showToast?.(
            `Gagal memasukkan nilai ke rekap: ${insErr.message}`,
            'error'
          );
          return;
        }
      }

      const targetSessionId = latestSess?.id || sess?.id;
      if (targetSessionId) {
        await supabase
          .from('exam_sessions')
          .update({
            status: 'completed',
            remaining_seconds: 0,
            last_active: new Date().toISOString(),
          })
          .eq('id', targetSessionId);
      }

      showToast?.(
        `Status ${stu.name} ditandai SELESAI! PG: ${pgScore} | Nilai: ${totalScore}`
      );
      await fetchSessions();
      if (refreshData) await refreshData();
    } catch (err) {
      showToast?.(`Gagal menyelesaikan sesi siswa: ${err.message}`, 'error');
    } finally {
      setFinishingStudentId(null);
    }
  };

  const handleResetStudentSession = async (stu) => {
    if (!activeExam) return;
    if (
      !window.confirm(
        `Reset data sesi live / auto-save milik "${stu.name}"?\nGunakan ini jika layar siswa macet atau diminta mengulang dari soal nomor 1.`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from('exam_sessions')
      .delete()
      .eq('exam_id', activeExam.id)
      .eq('student_id', stu.id);

    if (!error) {
      showToast?.(`Sesi auto-save ${stu.name} berhasil direset.`);
      fetchSessions();
    }
  };

  const formatSec = (sec) => {
    if (sec === null || sec === undefined) return '-';
    const safe = Math.max(0, Number(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (safeExams.length === 0) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
        Belum ada paket ujian yang tersedia untuk dipantau.
      </div>
    );
  }

  let workingCount = 0;
  let idleCount = 0;
  let submittedCount = 0;
  let terminatedOrRetakeCount = 0;
  let notStartedCount = 0;

  const enrichedRows = targetStudents.map((stu, idx) => {
    const sub = examSubmissions.find(
      (s) => String(s.student_id) === String(stu.id)
    );
    const sess = sessions.find(
      (s) => String(s.student_id) === String(stu.id)
    );
    const isTerminated = sub?.status === 'terminated';
    const isRetakeAllowed = Boolean(sub?.allow_retake);
    const isFinished = Boolean(sub) && !isRetakeAllowed;

    let category = 'NOT_STARTED';

    if (sub && (isTerminated || isRetakeAllowed)) {
      terminatedOrRetakeCount += 1;
      category = 'ISSUE';
    } else if (isFinished) {
      submittedCount += 1;
      category = 'FINISHED';
    } else if (sess) {
      const diffSec =
        (Date.now() - new Date(sess.last_active || 0).getTime()) / 1000;
      if (diffSec <= 110) {
        workingCount += 1;
        category = 'WORKING';
      } else {
        idleCount += 1;
        category = 'IDLE';
      }
    } else {
      notStartedCount += 1;
      category = 'NOT_STARTED';
    }

    return {
      idx,
      stu,
      sub,
      sess,
      isTerminated,
      isRetakeAllowed,
      isFinished,
      category,
    };
  });

  const filteredRows = enrichedRows.filter((row) => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'WORKING') return row.category === 'WORKING';
    if (statusFilter === 'ISSUE')
      return row.category === 'ISSUE' || row.category === 'IDLE';
    if (statusFilter === 'FINISHED') return row.category === 'FINISHED';
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-800 text-base">
                  Live Monitoring, Tambah Waktu & Izin Ulang Ujian
                </h2>
                {activeExam && (
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-extrabold rounded-full uppercase animate-pulse">
                    LIVE 8s
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {canMonitorAllSubjects
                  ? 'Pilih mata pelajaran, kelas, dan paket ujian untuk memantau seluruh mapel secara real-time.'
                  : 'Pantau progres peserta secara real-time, tambah waktu pengerjaan, atau berikan izin ulang ujian.'}
              </p>
            </div>
          </div>

          {activeExam && (
            <div className="flex flex-wrap items-center gap-2">
              {activeExam?.token && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                  Token:{' '}
                  <span className="font-mono font-extrabold tracking-wider">
                    {activeExam.token}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  fetchSessions();
                  if (refreshData) refreshData();
                }}
                className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingSessions ? 'animate-spin' : ''}`}
                />
                <span>Segarkan</span>
              </button>
            </div>
          )}
        </div>

        {/* Dropdown bertingkat Mapel -> Kelas -> Paket Ujian (seluruh mapel aktif untuk guru) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              1. Pilih Mata Pelajaran
            </label>
            <select
              value={selectedSubject}
              onChange={(e) => {
                setSelectedSubject(e.target.value);
                setSelectedClass('');
                setSelectedExamId('__NONE__');
                setStatusFilter('ALL');
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
            >
              <option value="">-- Semua / Pilih Mapel --</option>
              <option value="ALL">Semua Mata Pelajaran</option>
              {availableSubjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              2. Pilih Kelas
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedExamId('__NONE__');
                setStatusFilter('ALL');
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
            >
              <option value="">-- Semua / Pilih Kelas --</option>
              <option value="ALL">Semua Kelas</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              3. Pilih Paket Ujian
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => {
                setSelectedExamId(e.target.value);
                setStatusFilter('ALL');
              }}
              className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                !activeExam
                  ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                  : 'border-slate-300 text-slate-800 bg-white'
              }`}
            >
              <option value="__NONE__">-- Pilih Paket Ujian --</option>
              {filteredExamsForDropdown.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.subject || '-'} • Kelas {ex.target_class || '-'}] {ex.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Selector bawaan tetap dirender tersembunyi bila diperlukan kompatibilitas */}
        {false && (
          <LiveMonitoringExamSelector
            exams={filteredExamsForDropdown}
            schedules={schedules}
            users={safeUsers}
            currentUser={{ ...currentUser, role: 'admin' }}
            selectedExamId={selectedExamId}
            onSelectExam={(id) => {
              setSelectedExamId(id);
              setStatusFilter('ALL');
            }}
          />
        )}

        {activeExam && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`p-3 rounded-xl border text-left transition ${
                  statusFilter === 'ALL'
                    ? 'bg-sky-100 text-sky-950 border-sky-400 ring-2 ring-sky-200 shadow-xs'
                    : 'bg-sky-50/60 hover:bg-sky-100/70 border-sky-200/80 text-sky-900'
                }`}
              >
                <span className="text-[11px] font-bold opacity-80 block">
                  👥 Total Peserta
                </span>
                <span className="text-lg font-extrabold">
                  {targetStudents.length} Siswa
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter('WORKING')}
                className={`p-3 rounded-xl border text-left transition ${
                  statusFilter === 'WORKING'
                    ? 'bg-emerald-100 text-emerald-950 border-emerald-400 ring-2 ring-emerald-200 shadow-xs'
                    : 'bg-emerald-50/70 hover:bg-emerald-100/70 border-emerald-200/80 text-emerald-900'
                }`}
              >
                <span className="text-[11px] font-bold opacity-85 block">
                  🟢 Sedang Aktif
                </span>
                <span className="text-lg font-extrabold">
                  {workingCount} Siswa
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter('ISSUE')}
                className={`p-3 rounded-xl border text-left transition ${
                  statusFilter === 'ISSUE'
                    ? 'bg-rose-100 text-rose-950 border-rose-400 ring-2 ring-rose-200 shadow-xs'
                    : 'bg-rose-50/70 hover:bg-rose-100/70 border-rose-200/80 text-rose-900'
                }`}
              >
                <span className="text-[11px] font-bold opacity-85 block">
                  ⛔ Dihentikan / Putus
                </span>
                <span className="text-lg font-extrabold">
                  {terminatedOrRetakeCount + idleCount} Siswa
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter('FINISHED')}
                className={`p-3 rounded-xl border text-left transition ${
                  statusFilter === 'FINISHED'
                    ? 'bg-violet-100 text-violet-950 border-violet-400 ring-2 ring-violet-200 shadow-xs'
                    : 'bg-violet-50/70 hover:bg-violet-100/70 border-violet-200/80 text-violet-900'
                }`}
              >
                <span className="text-[11px] font-bold opacity-85 block">
                  ✅ Sudah Selesai
                </span>
                <span className="text-lg font-extrabold">
                  {submittedCount} Siswa
                </span>
              </button>

              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-amber-900">
                <span className="text-[11px] font-bold opacity-80 block">
                  ⚪ Belum Masuk
                </span>
                <span className="text-lg font-extrabold">
                  {notStartedCount} Siswa
                </span>
              </div>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-indigo-950">
                <span className="font-bold block">
                  ⏱️ Tambahan Waktu Massal (Seluruh Peserta Aktif):
                </span>
                <span className="text-indigo-700">
                  Menambah menit sekaligus untuk semua siswa yang sedang mengerjakan ujian ini.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[5, 10, 15].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={updatingTimeId === 'ALL'}
                    onClick={() => handleAddTimeAllWorking(m)}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1 transition"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>+{m} Menit Semua</span>
                  </button>
                ))}
                <div className="flex items-center gap-1 bg-white border border-indigo-300 rounded-lg px-2 py-1">
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    className="w-12 text-xs font-bold text-center outline-none"
                  />
                  <button
                    type="button"
                    disabled={updatingTimeId === 'ALL'}
                    onClick={() => handleAddTimeAllWorking(customMinutes)}
                    className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold rounded"
                  >
                    +Menit
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {!activeExam ? (
        <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-slate-800 text-sm sm:text-base">
            Silakan Pilih Paket Ujian Terlebih Dahulu
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Pilih mata pelajaran, kelas, lalu klik dropdown{' '}
            <strong>"-- Pilih Paket Ujian --"</strong> di atas untuk memantau peserta dari seluruh mapel.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-10 text-center">No</th>
                  <th className="px-4 py-3">
                    Peserta ({activeExam?.target_class})
                  </th>
                  <th className="px-4 py-3">Status Live & Nilai</th>
                  <th className="px-4 py-3">Progres Jawaban</th>
                  <th className="px-4 py-3">Sisa Waktu</th>
                  <th className="px-4 py-3 text-right">
                    Aksi (Waktu / Izin Ulang)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map(
                  ({
                    idx,
                    stu,
                    sub,
                    sess,
                    isTerminated,
                    isRetakeAllowed,
                    isFinished,
                  }) => {
                    const totalQ =
                      activeExam?.questions?.length ||
                      sess?.total_questions ||
                      0;
                    const answeredQ = sess?.answered_count || 0;
                    const pct =
                      totalQ > 0
                        ? Math.min(100, Math.round((answeredQ / totalQ) * 100))
                        : 0;
                    const diffSecNow = sess
                      ? Math.max(
                          0,
                          Math.round(
                            (Date.now() -
                              new Date(sess.last_active || 0).getTime()) /
                              1000
                          )
                        )
                      : 0;
                    const isDisconnected = Boolean(
                      !sub && sess && diffSecNow > 110
                    );

                    let liveBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                        ⚪ Belum Masuk
                      </span>
                    );

                    if (sub) {
                      if (isRetakeAllowed) {
                        liveBadge = (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 inline-flex items-center gap-1">
                            <RotateCcw className="w-3 h-3" />
                            Izin Ulang Aktif (Nilai Lama: {sub.total_score})
                          </span>
                        );
                      } else if (isTerminated) {
                        liveBadge = (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Dihentikan ({sub.violations?.length || 3}x) • Nilai:{' '}
                            {sub.total_score}
                          </span>
                        );
                      } else {
                        liveBadge = (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Selesai (Nilai: {sub.total_score})
                          </span>
                        );
                      }
                    } else if (sess) {
                      const diffSec = Math.max(
                        0,
                        Math.round(
                          (Date.now() -
                            new Date(sess.last_active || 0).getTime()) /
                            1000
                        )
                      );
                      if (diffSec <= 110) {
                        liveBadge = (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                            Aktif ({diffSec}d lalu)
                          </span>
                        );
                      } else {
                        const minsAgo = Math.floor(diffSec / 60);
                        liveBadge = (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                            <WifiOff className="w-3 h-3" />
                            Terputus ({minsAgo > 0 ? `${minsAgo}m` : `${diffSec}d`}{' '}
                            lalu)
                          </span>
                        );
                      }
                    }

                    return (
                      <tr
                        key={stu.id}
                        className={`hover:bg-slate-50 ${
                          isTerminated && !isRetakeAllowed
                            ? 'bg-rose-50/40'
                            : ''
                        }`}
                      >
                        <td className="px-4 py-3 text-center font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-800">{stu.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            @{stu.username}{' '}
                            {stu.exam_number ? `• No. ${stu.exam_number}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">{liveBadge}</td>
                        <td className="px-4 py-3 min-w-[140px]">
                          {isFinished ? (
                            <span className="text-xs font-semibold text-slate-500">
                              Terkumpul ke Server
                            </span>
                          ) : sess ? (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] font-bold text-slate-700">
                                <span>
                                  {answeredQ} / {totalQ} Soal
                                </span>
                                <span>{pct}%</span>
                              </div>
                              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isFinished ? (
                            <span className="text-xs text-slate-400">
                              Selesai
                            </span>
                          ) : sess ? (
                            <div>
                              <span className="font-mono font-extrabold text-sm text-slate-800">
                                {formatSec(sess.remaining_seconds)}
                              </span>
                              {Number(sess.extra_minutes) > 0 && (
                                <span className="ml-1.5 px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-extrabold rounded">
                                  +{sess.extra_minutes}m
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {activeExam?.duration_minutes}:00
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {sub ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={togglingRetakeId === sub.id}
                                onClick={() => handleToggleRetake(sub, stu)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                                  sub.allow_retake
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    : 'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300'
                                }`}
                                title="Izinkan siswa mengerjakan ulang ujian ini"
                              >
                                {togglingRetakeId === sub.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3 h-3" />
                                )}
                                <span>
                                  {sub.allow_retake
                                    ? 'Izin Ulang Aktif ✓'
                                    : 'Izinkan Ulang'}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={deletingSubId === sub.id}
                                onClick={() => handleDeleteSubmission(sub, stu)}
                                className="p-1.5 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white rounded-lg transition"
                                title="Hapus Riwayat Nilai (Ulang Penuh dari Awal)"
                              >
                                {deletingSubId === sub.id ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={updatingTimeId === stu.id}
                                onClick={() => handleAddTimeStudent(stu, 5)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 rounded-lg text-[11px] font-bold transition"
                                title="Tambah 5 Menit"
                              >
                                +5m
                              </button>
                              <button
                                type="button"
                                disabled={updatingTimeId === stu.id}
                                onClick={() => handleAddTimeStudent(stu, 10)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 rounded-lg text-[11px] font-bold transition"
                                title="Tambah 10 Menit"
                              >
                                +10m
                              </button>
                              {allowFinishDisconnected && isDisconnected && (
                                <button
                                  type="button"
                                  disabled={finishingStudentId === stu.id}
                                  onClick={() =>
                                    handleAdminFinishDisconnected(stu, sess)
                                  }
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shadow-xs transition"
                                  title="Selesaikan ujian siswa yang terputus koneksi & hitung nilai"
                                >
                                  {finishingStudentId === stu.id ? (
                                    <RefreshCw className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3" />
                                  )}
                                  <span>
                                    {finishingStudentId === stu.id
                                      ? 'Memproses...'
                                      : 'Selesai'}
                                  </span>
                                </button>
                              )}
                              {sess && (
                                <button
                                  type="button"
                                  onClick={() => handleResetStudentSession(stu)}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                  title="Reset Sesi Auto-Save Siswa"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  }
                )}

                {filteredRows.length === 0 && (
                  <tr>
                    <td
                      colSpan="6"
                      className="text-center py-8 text-slate-400 text-sm"
                    >
                      Tidak ada peserta yang sesuai dengan filter status saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
