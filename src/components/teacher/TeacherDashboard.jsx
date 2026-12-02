import React, { useState, useMemo } from 'react';
import {
  FileText,
  Users,
  Activity,
  ClipboardCheck,
  Calendar,
  Plus,
  Edit3,
  Trash2,
  Eye,
  X,
  RotateCcw,
  CheckCircle2,
  Search,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import QuestionEditorPanel from './QuestionEditorPanel';
import LiveMonitoringPanel from '../shared/LiveMonitoringPanel';

const EMPTY_FORM = {
  id: null,
  title: '',
  subject: '',
  target_class: '',
  duration_minutes: 60,
  token: '',
};

function generateRandomToken(length = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function normalizeAnswerValue(val) {
  if (val === undefined || val === null) return '';
  return String(val).trim().toUpperCase();
}

function computePgEssay6040(questions = [], answers = {}, essayDetail = {}, isEssayGraded = false) {
  const qList = Array.isArray(questions) ? questions : [];
  const pgQuestions = qList.filter((q) => q.type !== 'ESAI');
  const essayQuestions = qList.filter((q) => q.type === 'ESAI');

  let pgCorrect = 0;
  let pgTotalWeight = 0;
  let pgEarnedWeight = 0;

  pgQuestions.forEach((q) => {
    const qWeight = Number(q.points) > 0 ? Number(q.points) : 1;
    pgTotalWeight += qWeight;
    const rawAns = answers?.[q.id];

    if (q.type === 'BS') {
      const expected = normalizeAnswerValue(q.correct_answer);
      const actual = normalizeAnswerValue(rawAns);
      if (expected && actual && expected === actual) {
        pgCorrect += 1;
        pgEarnedWeight += qWeight;
      }
      return;
    }

    if (q.type === 'MATCH') {
      const pairs = Array.isArray(q.pairs) ? q.pairs : [];
      if (pairs.length > 0 && rawAns && typeof rawAns === 'object') {
        let matchedCount = 0;
        pairs.forEach((p, idx) => {
          const expectedRight = normalizeAnswerValue(p.right);
          const actualRight = normalizeAnswerValue(rawAns[idx] ?? rawAns[String(idx)]);
          if (expectedRight && actualRight && expectedRight === actualRight) {
            matchedCount += 1;
          }
        });
        const ratio = matchedCount / pairs.length;
        if (ratio === 1) pgCorrect += 1;
        pgEarnedWeight += qWeight * ratio;
      }
      return;
    }

    // Default Pilihan Ganda (PG)
    const expected = normalizeAnswerValue(q.correct_answer);
    const actual = normalizeAnswerValue(rawAns);
    if (expected && actual && expected === actual) {
      pgCorrect += 1;
      pgEarnedWeight += qWeight;
    }
  });

  const pgScore =
    pgQuestions.length === 0
      ? 100
      : pgTotalWeight > 0
      ? Number(((pgEarnedWeight / pgTotalWeight) * 100).toFixed(2))
      : Number(((pgCorrect / pgQuestions.length) * 100).toFixed(2));

  let essayScore = 0;
  let hasPendingEssay = false;

  if (essayQuestions.length > 0) {
    const detailObj = essayDetail && typeof essayDetail === 'object' ? essayDetail : {};
    let maxEssayPoints = 0;
    let earnedEssayPoints = 0;
    let anyGradedItem = false;

    essayQuestions.forEach((eq, idx) => {
      const maxPts = Number(eq.max_score || eq.points) > 0 ? Number(eq.max_score || eq.points) : 100;
      maxEssayPoints += maxPts;
      const itemVal = detailObj[eq.id] ?? detailObj[idx];
      if (itemVal !== undefined && itemVal !== null && itemVal !== '') {
        anyGradedItem = true;
        const numVal = Number(itemVal);
        earnedEssayPoints += Number.isFinite(numVal) ? Math.min(maxPts, Math.max(0, numVal)) : 0;
      }
    });

    if (anyGradedItem || isEssayGraded) {
      if (anyGradedItem && maxEssayPoints > 0) {
        const allNormalizedTo100 = essayQuestions.every((eq, idx) => {
          const v = Number(detailObj[eq.id] ?? detailObj[idx] ?? 0);
          return v <= 100;
        });
        if (allNormalizedTo100 && essayQuestions.length === 1) {
          essayScore = Number(Math.min(100, Math.max(0, earnedEssayPoints)).toFixed(2));
        } else {
          essayScore = Number(((earnedEssayPoints / maxEssayPoints) * 100).toFixed(2));
        }
      } else {
        essayScore = 0;
      }
      hasPendingEssay = !anyGradedItem && !isEssayGraded;
    } else {
      essayScore = 0;
      hasPendingEssay = true;
    }
  } else {
    essayScore = 100;
    hasPendingEssay = false;
  }

  const finalScore =
    essayQuestions.length === 0
      ? pgScore
      : Number((0.6 * pgScore + 0.4 * essayScore).toFixed(2));

  return {
    pgScore,
    essayScore,
    finalScore,
    pgCorrect,
    pgTotal: pgQuestions.length,
    hasPendingEssay,
  };
}

export default function TeacherDashboard({
  currentUser,
  exams = [],
  submissions = [],
  users = [],
  schedules = [],
  refreshData,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState('exams'); // exams | monitoring | grading | schedules
  const [isEditingExam, setIsEditingExam] = useState(false);
  const [examForm, setExamForm] = useState(EMPTY_FORM);
  const [questions, setQuestions] = useState([]);
  const [savingExam, setSavingExam] = useState(false);
  const [loadingExamId, setLoadingExamId] = useState(null);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState('');

  // State penilaian / rekap nilai
  const [selectedGradeExamId, setSelectedGradeExamId] = useState('');
  const [essayScoresDraft, setEssayScoresDraft] = useState({});
  const [savingGradeId, setSavingGradeId] = useState(null);
  const [recalculatingAll, setRecalculatingAll] = useState(false);

  const myExams = useMemo(() => {
    if (!currentUser?.id) return exams;
    const filtered = exams.filter((e) => String(e.teacher_id) === String(currentUser.id));
    return filtered.length > 0 ? filtered : exams;
  }, [exams, currentUser]);

  const availableExamSubjects = useMemo(() => {
    return [
      ...new Set(
        (myExams || [])
          .map((e) => String(e.subject || '').trim())
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, 'id'));
  }, [myExams]);

  const availableExamClasses = useMemo(() => {
    return [
      ...new Set(
        (myExams || [])
          .map((e) => String(e.target_class || '').trim().toUpperCase())
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, 'id'));
  }, [myExams]);

  const isExamFilterSelected = Boolean(selectedSubjectFilter || selectedClassFilter);

  const filteredExams = useMemo(() => {
    if (!isExamFilterSelected) return [];
    return (myExams || []).filter((e) => {
      const subj = String(e.subject || '').trim();
      const cls = String(e.target_class || '').trim().toUpperCase();
      const matchSubj =
        !selectedSubjectFilter ||
        selectedSubjectFilter === 'ALL' ||
        subj.toLowerCase() === selectedSubjectFilter.toLowerCase();
      const matchClass =
        !selectedClassFilter ||
        selectedClassFilter === 'ALL' ||
        cls === selectedClassFilter.toUpperCase();
      return matchSubj && matchClass;
    });
  }, [myExams, isExamFilterSelected, selectedSubjectFilter, selectedClassFilter]);

  const handleOpenCreateExam = () => {
    setExamForm({
      ...EMPTY_FORM,
      token: generateRandomToken(6),
    });
    setQuestions([]);
    setIsEditingExam(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenEditExam = async (examMeta) => {
    if (!examMeta?.id) return;
    setLoadingExamId(examMeta.id);
    try {
      let fullExam = examMeta;
      if (!Array.isArray(examMeta.questions)) {
        const { data, error } = await supabase
          .from('exams')
          .select('*')
          .eq('id', examMeta.id)
          .single();
        if (error || !data) {
          showToast('Gagal memuat detail paket soal.', 'error');
          return;
        }
        fullExam = data;
      }

      const rawQuestions = Array.isArray(fullExam.questions) ? fullExam.questions : [];
      const hydratedQuestions = rawQuestions.map((q, idx) => ({
        ...q,
        id: q.id || `q_loaded_${fullExam.id}_${idx}`,
      }));

      setExamForm({
        id: fullExam.id,
        title: fullExam.title || '',
        subject: fullExam.subject || '',
        target_class: fullExam.target_class || '',
        duration_minutes: Number(fullExam.duration_minutes) || 60,
        token: fullExam.token || generateRandomToken(6),
      });
      setQuestions(hydratedQuestions);
      setIsEditingExam(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setLoadingExamId(null);
    }
  };

  const handleCancelEditor = () => {
    setIsEditingExam(false);
    setExamForm(EMPTY_FORM);
    setQuestions([]);
  };

  const handleSaveAndPublishExam = async (e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    if (!String(examForm.title || '').trim()) {
      showToast('Judul paket ujian wajib diisi!', 'error');
      return;
    }
    if (!String(examForm.subject || '').trim()) {
      showToast('Mata pelajaran wajib diisi!', 'error');
      return;
    }
    if (!String(examForm.target_class || '').trim()) {
      showToast('Target kelas wajib diisi!', 'error');
      return;
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      showToast('Tambahkan minimal 1 butir soal sebelum menyimpan paket ujian!', 'error');
      return;
    }

    setSavingExam(true);
    try {
      const payload = {
        title: String(examForm.title).trim(),
        subject: String(examForm.subject).trim(),
        target_class: String(examForm.target_class).trim().toUpperCase(),
        duration_minutes: Math.max(5, Number(examForm.duration_minutes) || 60),
        token: String(examForm.token || generateRandomToken(6)).trim().toUpperCase(),
        questions,
        teacher_id: currentUser?.id,
      };

      if (examForm.id) {
        const { error } = await supabase
          .from('exams')
          .update(payload)
          .eq('id', examForm.id);
        if (error) {
          showToast(`Gagal memperbarui paket soal: ${error.message}`, 'error');
          return;
        }
        showToast('Paket ujian & butir soal berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('exams').insert([payload]);
        if (error) {
          showToast(`Gagal menerbitkan paket soal: ${error.message}`, 'error');
          return;
        }
        showToast('Paket ujian baru berhasil disimpan & diterbitkan!');
      }

      setIsEditingExam(false);
      setExamForm(EMPTY_FORM);
      setQuestions([]);
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Terjadi kesalahan: ${err.message}`, 'error');
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteExam = async (examItem) => {
    if (!examItem?.id) return;
    if (!window.confirm(`Hapus paket ujian "${examItem.title}"?`)) return;
    const { error } = await supabase.from('exams').delete().eq('id', examItem.id);
    if (error) {
      showToast(`Gagal menghapus paket ujian: ${error.message}`, 'error');
    } else {
      showToast('Paket ujian berhasil dihapus.');
      if (refreshData) await refreshData();
    }
  };

  const activeGradeExam = useMemo(
    () => myExams.find((e) => String(e.id) === String(selectedGradeExamId)) || myExams[0] || null,
    [myExams, selectedGradeExamId]
  );

  const gradeSubmissions = useMemo(() => {
    if (!activeGradeExam) return [];
    return submissions.filter((s) => String(s.exam_id) === String(activeGradeExam.id));
  }, [submissions, activeGradeExam]);

  const handleSaveEssayScore = async (sub) => {
    if (!sub || !activeGradeExam) return;
    setSavingGradeId(sub.id);
    try {
      let examQuestions = Array.isArray(activeGradeExam.questions) ? activeGradeExam.questions : null;
      if (!examQuestions) {
        const { data } = await supabase
          .from('exams')
          .select('questions')
          .eq('id', activeGradeExam.id)
          .single();
        examQuestions = Array.isArray(data?.questions) ? data.questions : [];
      }

      const draftVal =
        essayScoresDraft[sub.id] !== undefined ? essayScoresDraft[sub.id] : sub.essay_score;
      const numericEssay = Math.min(100, Math.max(0, Number(draftVal) || 0));

      const calc = computePgEssay6040(
        examQuestions,
        sub.answers || {},
        sub.essay_detail || {},
        true
      );

      const finalEssay = essayQuestions.some((q) => q.type === 'ESAI') ? numericEssay : calc.essayScore;
      const finalTotal = essayQuestions.some((q) => q.type === 'ESAI')
        ? Number((0.6 * calc.pgScore + 0.4 * finalEssay).toFixed(2))
        : calc.finalScore;

      const { error } = await supabase
        .from('submissions')
        .update({
          pg_score: calc.pgScore,
          essay_score: finalEssay,
          total_score: finalTotal,
          is_essay_graded: true,
        })
        .eq('id', sub.id);

      if (error) {
        showToast(`Gagal menyimpan nilai: ${error.message}`, 'error');
      } else {
        showToast(`Nilai tersimpan! Total: ${finalTotal}`);
        if (refreshData) await refreshData();
      }
    } finally {
      setSavingGradeId(null);
    }
  };

  const handleRecalculateAllSubmissions = async () => {
    if (!activeGradeExam || gradeSubmissions.length === 0) return;
    setRecalculatingAll(true);
    try {
      let examQuestions = Array.isArray(activeGradeExam.questions) ? activeGradeExam.questions : null;
      if (!examQuestions) {
        const { data } = await supabase
          .from('exams')
          .select('questions')
          .eq('id', activeGradeExam.id)
          .single();
        examQuestions = Array.isArray(data?.questions) ? data.questions : [];
      }

      await Promise.all(
        gradeSubmissions.map((sub) => {
          const calc = computePgEssay6040(
            examQuestions,
            sub.answers || {},
            sub.essay_detail || {},
            Boolean(sub.is_essay_graded)
          );
          return supabase
            .from('submissions')
            .update({
              pg_score: calc.pgScore,
              essay_score: calc.essayScore,
              total_score: calc.finalScore,
              is_essay_graded: !calc.hasPendingEssay,
            })
            .eq('id', sub.id);
        })
      );

      showToast(`Berhasil menghitung ulang ${gradeSubmissions.length} data nilai!`);
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Gagal menghitung ulang nilai: ${err.message}`, 'error');
    } finally {
      setRecalculatingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Navigasi Tab Guru */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('exams')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
            activeTab === 'exams'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Bank Soal & Paket Ujian</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsEditingExam(false);
            setActiveTab('monitoring');
          }}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
            activeTab === 'monitoring'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Live Monitoring</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsEditingExam(false);
            setActiveTab('grading');
          }}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
            activeTab === 'grading'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>Rekap & Nilai</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsEditingExam(false);
            setActiveTab('schedules');
          }}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
            activeTab === 'schedules'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Jadwal Ujian</span>
        </button>
      </div>

      {/* TAB 1: BANK SOAL & EDITOR SOAL */}
      {activeTab === 'exams' && (
        <>
          {isEditingExam ? (
            <div className="space-y-4">
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-slate-800 text-base sm:text-lg">
                      {examForm.id ? 'Edit Paket Ujian & Butir Soal' : 'Buat Paket Ujian Baru'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Lengkapi identitas paket lalu susun butir soal menggunakan panel editor di bawah.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelEditor}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 transition"
                  >
                    <X className="w-4 h-4" />
                    <span>Batal</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Judul Paket Ujian
                    </label>
                    <input
                      type="text"
                      value={examForm.title}
                      onChange={(e) => setExamForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Contoh: Penilaian Akhir Semester IPA"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Mata Pelajaran
                    </label>
                    <input
                      type="text"
                      value={examForm.subject}
                      onChange={(e) => setExamForm((f) => ({ ...f, subject: e.target.value }))}
                      placeholder="Contoh: Matematika"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target Kelas
                    </label>
                    <input
                      type="text"
                      value={examForm.target_class}
                      onChange={(e) => setExamForm((f) => ({ ...f, target_class: e.target.value }))}
                      placeholder="Contoh: 8A"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm uppercase outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Durasi (Mnt)
                      </label>
                      <input
                        type="number"
                        min="5"
                        max="300"
                        value={examForm.duration_minutes}
                        onChange={(e) =>
                          setExamForm((f) => ({ ...f, duration_minutes: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Token
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={examForm.token}
                          onChange={(e) =>
                            setExamForm((f) => ({ ...f, token: e.target.value.toUpperCase() }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs font-mono font-bold uppercase outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setExamForm((f) => ({ ...f, token: generateRandomToken(6) }))
                          }
                          aria-label="Acak Token"
                          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <QuestionEditorPanel
                questions={questions}
                onChangeQuestions={setQuestions}
                onSaveAndPublish={handleSaveAndPublishExam}
                saving={savingExam}
                isActiveEditor={isEditingExam}
              />
            </div>
          ) : (
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-800 text-base">Bank Soal & Paket Ujian</h2>
                  <p className="text-xs text-slate-500">
                    Kelola paket ujian, token akses siswa, dan edit butir soal kapan saja.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateExam}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Paket Ujian</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Filter Mata Pelajaran
                  </label>
                  <select
                    value={selectedSubjectFilter}
                    onChange={(e) => setSelectedSubjectFilter(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-semibold outline-none transition ${
                      !selectedSubjectFilter
                        ? 'bg-amber-50/70 border-amber-300 text-slate-800 focus:border-indigo-500'
                        : 'bg-white border-slate-300 text-slate-800 focus:border-indigo-500'
                    }`}
                  >
                    <option value="">-- Pilih Mata Pelajaran --</option>
                    {availableExamSubjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                    <option value="ALL">Semua Mata Pelajaran ({myExams.length})</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Filter Target Kelas
                  </label>
                  <select
                    value={selectedClassFilter}
                    onChange={(e) => setSelectedClassFilter(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-semibold outline-none transition ${
                      !selectedClassFilter
                        ? 'bg-amber-50/70 border-amber-300 text-slate-800 focus:border-indigo-500'
                        : 'bg-white border-slate-300 text-slate-800 focus:border-indigo-500'
                    }`}
                  >
                    <option value="">-- Pilih Kelas --</option>
                    {availableExamClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        Kelas {cls}
                      </option>
                    ))}
                    <option value="ALL">Semua Kelas</option>
                  </select>
                </div>
              </div>

              {!isExamFilterSelected ? (
                <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 text-center space-y-1.5">
                  <p className="text-sm font-bold text-slate-700">
                    Pilih Mata Pelajaran atau Kelas Terlebih Dahulu
                  </p>
                  <p className="text-xs text-slate-500">
                    Paket soal disembunyikan di awal agar halaman lebih ringkas. Silakan pilih dropdown di atas untuk menampilkannya.
                  </p>
                </div>
              ) : filteredExams.length === 0 ? (
                <div className="p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                  Belum ada paket ujian yang cocok dengan filter yang dipilih.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredExams.map((item) => {
                    const subCount = submissions.filter(
                      (s) => String(s.exam_id) === String(item.id)
                    ).length;
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 bg-slate-50/50 flex flex-col justify-between gap-3 transition"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                              {item.subject || 'Umum'}
                            </span>
                            {item.token && (
                              <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 text-amber-900 font-mono text-[11px] font-extrabold">
                                Token: {item.token}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Kelas: <strong>{item.target_class || '-'}</strong> • Durasi:{' '}
                            <strong>{item.duration_minutes || 60} mnt</strong> • Terkumpul:{' '}
                            <strong>{subCount} siswa</strong>
                          </p>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                          <button
                            type="button"
                            disabled={loadingExamId === item.id}
                            onClick={() => handleOpenEditExam(item)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{loadingExamId === item.id ? 'Memuat...' : 'Edit Soal'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExam(item)}
                            className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 transition"
                            aria-label="Hapus Paket"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 2: LIVE MONITORING */}
      {activeTab === 'monitoring' && (
        <LiveMonitoringPanel
          exams={myExams}
          schedules={schedules}
          users={users}
          submissions={submissions}
          currentUser={currentUser}
          refreshData={refreshData}
          showToast={showToast}
          allowFinishDisconnected={true}
          computePgEssay6040={computePgEssay6040}
        />
      )}

      {/* TAB 3: REKAP & NILAI */}
      {activeTab === 'grading' && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-800 text-base">Rekap & Penilaian Hasil Ujian</h2>
              <p className="text-xs text-slate-500">
                Periksa nilai peserta, input nilai esai (skala 0–100), atau hitung ulang akumulasi nilai.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeGradeExam?.id || ''}
                onChange={(e) => setSelectedGradeExamId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 outline-none focus:border-indigo-500"
              >
                {myExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.target_class})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={recalculatingAll || gradeSubmissions.length === 0}
                onClick={handleRecalculateAllSubmissions}
                className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-slate-950 text-xs font-extrabold transition"
              >
                {recalculatingAll ? 'Menghitung...' : 'Hitung Ulang (60:40)'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">No</th>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">PG</th>
                  <th className="px-4 py-3">Esai</th>
                  <th className="px-4 py-3">Nilai Akhir</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gradeSubmissions.map((sub, idx) => {
                  const student = users.find((u) => String(u.id) === String(sub.student_id));
                  const essayVal =
                    essayScoresDraft[sub.id] !== undefined
                      ? essayScoresDraft[sub.id]
                      : sub.essay_score ?? 0;

                  return (
                    <tr key={sub.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-800">{student?.name || sub.student_id}</p>
                        <p className="text-[11px] text-slate-500">{student?.class_name || '-'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-700">
                        {sub.pg_score ?? 0}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={essayVal}
                          onChange={(e) =>
                            setEssayScoresDraft((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono font-bold outline-none focus:border-indigo-500"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono font-extrabold text-indigo-700">
                        {sub.total_score ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={savingGradeId === sub.id}
                          onClick={() => handleSaveEssayScore(sub)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{savingGradeId === sub.id ? 'Simpan...' : 'Simpan'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {gradeSubmissions.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-slate-400 text-sm">
                      Belum ada pengumpulan nilai untuk paket ujian ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: JADWAL UJIAN */}
      {activeTab === 'schedules' && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div>
            <h2 className="font-bold text-slate-800 text-base">Jadwal Ujian</h2>
            <p className="text-xs text-slate-500">
              Daftar jadwal ujian aktif yang terjadwal di sistem.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Mata Pelajaran / Ujian</th>
                  <th className="px-4 py-3">Kelas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((sch) => (
                  <tr key={sch.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-700">{sch.exam_date || '-'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {sch.start_time || ''} {sch.end_time ? `- ${sch.end_time}` : ''}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      {sch.title || sch.subject || '-'}
                    </td>
                    <td className="px-4 py-3 font-bold text-indigo-700">{sch.target_class || '-'}</td>
                  </tr>
                ))}
                {schedules.length === 0 && (
                  <tr>
                    <td colSpan="4" className="text-center py-8 text-slate-400 text-sm">
                      Belum ada jadwal ujian yang terdaftar.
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
