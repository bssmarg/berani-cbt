import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BookOpen,
  Activity,
  Award,
  FileText,
  Edit3,
  RefreshCw,
  Plus,
  Trash2,
  Copy,
  CheckCircle2,
  XCircle,
  Printer,
  Calendar,
  ShieldCheck,
  X,
  RotateCcw,
  FileSpreadsheet,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  generateToken,
  normalizeQuestionsScale100,
  calculateExamScores,
} from '../../utils/examHelpers';
import TabButton from '../common/TabButton';
import MathText from '../common/MathText';
import QuestionEditorPanel from './QuestionEditorPanel';
import GradesAndCorrectionPanel from './GradesAndCorrectionPanel';
import CloneExamModal from '../shared/CloneExamModal';
import LiveMonitoringPanel from '../shared/LiveMonitoringPanel';
import BeritaAcaraAttendancePanel from '../shared/BeritaAcaraAttendancePanel';
import AdminScheduleSection from '../admin/AdminScheduleSection';
import ERaporDinasPanel from '../shared/ERaporDinasPanel';

const EMPTY_FORM = {
  id: null,
  title: '',
  subject: '',
  target_class: '',
  duration_minutes: 60,
  token: '',
};

const TEACHER_KKM_STORAGE_PREFIX = 'cbt_teacher_kkm_v1';

function normalizeTeacherKkmInput(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return Number(num.toFixed(2));
}

function getTeacherKkmKey(teacherId, examId, className, subjectName) {
  const tPart = teacherId ? String(teacherId).trim() : 'ALL_TEACHER';
  const ePart = examId && examId !== 'ALL' ? String(examId).trim() : 'ALL_EXAM';
  const cPart = className && className !== 'ALL' ? String(className).trim().toUpperCase() : 'ALL_CLASS';
  const sPart = subjectName && subjectName !== 'ALL' ? String(subjectName).trim().toLowerCase() : 'ALL_SUBJECT';
  return `${TEACHER_KKM_STORAGE_PREFIX}::${tPart}::${ePart}::${cPart}::${sPart}`;
}

function readTeacherSavedKkm(teacherId, examId, className, subjectName) {
  try {
    const keysToCheck = [
      getTeacherKkmKey(teacherId, examId, className, subjectName),
      getTeacherKkmKey(teacherId, examId, 'ALL', 'ALL'),
      getTeacherKkmKey(teacherId, 'ALL', className, subjectName),
      getTeacherKkmKey(teacherId, 'ALL', 'ALL', 'ALL'),
      getTeacherKkmKey('ALL_TEACHER', 'ALL', 'ALL', 'ALL'),
    ];
    for (const k of keysToCheck) {
      const raw = window.localStorage.getItem(k);
      if (raw !== null) {
        const parsed = normalizeTeacherKkmInput(raw);
        if (parsed !== null) return parsed;
      }
    }
  } catch {
    // Abaikan error akses localStorage
  }
  return null;
}

function writeTeacherSavedKkm(teacherId, examId, className, subjectName, value) {
  const norm = normalizeTeacherKkmInput(value);
  if (norm === null) return null;
  try {
    window.localStorage.setItem(getTeacherKkmKey(teacherId, examId, className, subjectName), String(norm));
    window.localStorage.setItem(getTeacherKkmKey(teacherId, 'ALL', className, subjectName), String(norm));
    window.localStorage.setItem(getTeacherKkmKey(teacherId, 'ALL', 'ALL', 'ALL'), String(norm));
    window.localStorage.setItem(getTeacherKkmKey('ALL_TEACHER', 'ALL', 'ALL', 'ALL'), String(norm));
  } catch {
    // Abaikan error akses localStorage
  }
  return norm;
}

export default function TeacherDashboard({
  currentUser = {},
  exams = [],
  submissions = [],
  users = [],
  schedules = [],
  refreshData,
  showToast = () => {},
}) {
  // Tab utama: exams | all_schedules | proctor_schedules | live | grades | berita_acara | erapor
  const [tab, setTab] = useState('exams');

  // State Gabungan Bank Soal & Buat/Edit Paket Ujian
  const [isEditingExam, setIsEditingExam] = useState(false);
  const [examForm, setExamForm] = useState(EMPTY_FORM);
  const [questions, setQuestions] = useState([]);
  const [savingExam, setSavingExam] = useState(false);
  const [loadingExamId, setLoadingExamId] = useState(null);
  const [deletingExamId, setDeletingExamId] = useState(null);
  const [cloningExam, setCloningExam] = useState(null);

  // 1. Filter Bank Soal Saya (data & angka banner muncul setelah kelas/mapel dipilih)
  const [myExamClassFilter, setMyExamClassFilter] = useState('');
  const [myExamSubjectFilter, setMyExamSubjectFilter] = useState('');

  // 2. Filter Jadwal Seluruh Ujian (cukup pilih Tanggal saja)
  const [allSchedDateFilter, setAllSchedDateFilter] = useState('');
  const [showAdminScheduleSection, setShowAdminScheduleSection] = useState(false);

  // 3. Filter Jadwal Mengawas Saya (cukup pilih Tanggal saja)
  const [proctorDateFilter, setProctorDateFilter] = useState('');

  // 5. State Nilai & Koreksi Esai (angka banner muncul setelah data dimuat di panel)
  const [loadedGradesCount, setLoadedGradesCount] = useState(null);
  const [teacherKkmValue, setTeacherKkmValue] = useState(() => {
    const saved = readTeacherSavedKkm(currentUser?.id, 'ALL', 'ALL', 'ALL');
    return saved !== null ? saved : 75;
  });
  const [teacherKkmDraft, setTeacherKkmDraft] = useState(() => {
    const saved = readTeacherSavedKkm(currentUser?.id, 'ALL', 'ALL', 'ALL');
    return String(saved !== null ? saved : 75);
  });
  const [teacherKkmScope, setTeacherKkmScope] = useState({
    examId: 'ALL',
    className: 'ALL',
    subject: 'ALL',
  });

  useEffect(() => {
    const saved = readTeacherSavedKkm(
      currentUser?.id,
      teacherKkmScope.examId,
      teacherKkmScope.className,
      teacherKkmScope.subject
    );
    const nextKkm = saved !== null ? saved : 75;
    setTeacherKkmValue(nextKkm);
    setTeacherKkmDraft(String(nextKkm));
  }, [currentUser?.id, teacherKkmScope.examId, teacherKkmScope.className, teacherKkmScope.subject]);

  const handleSaveTeacherKkm = React.useCallback(
    (nextVal) => {
      const normalized = normalizeTeacherKkmInput(nextVal);
      if (normalized === null) {
        showToast('Nilai KKM harus berupa angka antara 0 sampai 100.', 'error');
        return null;
      }
      writeTeacherSavedKkm(
        currentUser?.id,
        teacherKkmScope.examId,
        teacherKkmScope.className,
        teacherKkmScope.subject,
        normalized
      );
      setTeacherKkmValue(normalized);
      setTeacherKkmDraft(String(normalized));
      showToast(`KKM ${normalized} berhasil disimpan.`);
      return normalized;
    },
    [currentUser?.id, teacherKkmScope.examId, teacherKkmScope.className, teacherKkmScope.subject, showToast]
  );
  const [gradingSubmission, setGradingSubmission] = useState(null);
  const [essayScoresInput, setEssayScoresInput] = useState({});
  const [savingEssay, setSavingEssay] = useState(false);

  const computePgEssay6040 = useCallback(
    (qList = [], answers = {}, essayDetail = {}, isEssayGraded = false) => {
      const list = Array.isArray(qList) ? qList : [];
      const pgQuestions = list.filter((q) => q.type !== 'ESAI');
      const essayQuestions = list.filter((q) => q.type === 'ESAI');

      let pgCorrect = 0;
      pgQuestions.forEach((q) => {
        const userAns = answers?.[q.id];
        if (
          userAns !== undefined &&
          userAns !== null &&
          String(userAns).trim() !== '' &&
          String(userAns) === String(q.correctAnswer ?? q.correct_answer)
        ) {
          pgCorrect += 1;
        }
      });
      const pgScore =
        pgQuestions.length > 0
          ? Number(((pgCorrect / pgQuestions.length) * 100).toFixed(2))
          : 100;

      let essayScore = 0;
      if (essayQuestions.length === 0) {
        essayScore = 100;
      } else if (
        essayDetail &&
        typeof essayDetail === 'object' &&
        Object.keys(essayDetail).length > 0
      ) {
        const totalPts = essayQuestions.reduce(
          (acc, q) => acc + (Number(q.points) > 0 ? Number(q.points) : 1),
          0
        );
        const earnedPts = essayQuestions.reduce((acc, q) => {
          const raw = essayDetail[q.id];
          const num =
            typeof raw === 'object' && raw !== null
              ? Number(raw.score ?? raw.points ?? 0)
              : Number(raw ?? 0);
          return acc + (Number.isFinite(num) ? Math.max(0, num) : 0);
        }, 0);
        essayScore =
          totalPts > 0
            ? Number(Math.min(100, (earnedPts / totalPts) * 100).toFixed(2))
            : 0;
      }

      const hasPendingEssay = essayQuestions.length > 0 && !isEssayGraded;
      const finalScore = Number((0.6 * pgScore + 0.4 * essayScore).toFixed(2));

      return {
        pgScore,
        essayScore,
        finalScore,
        hasPendingEssay,
        statusLabel: hasPendingEssay ? 'Nilai Sementara' : 'Final',
      };
    },
    []
  );

  // 1 & 5. Batasi ketat hanya paket soal & submission milik guru bersangkutan
  const myExams = useMemo(() => {
    const list = Array.isArray(exams) ? exams : [];
    if (!currentUser?.id) return [];
    return list.filter((e) => String(e.teacher_id) === String(currentUser.id));
  }, [exams, currentUser?.id]);

  const mySubmissions = useMemo(() => {
    const subList = Array.isArray(submissions) ? submissions : [];
    return subList.filter((s) =>
      myExams.some((e) => String(e.id) === String(s.exam_id))
    );
  }, [submissions, myExams]);

  const availableMyExamClasses = useMemo(
    () =>
      [
        ...new Set(
          myExams
            .map((e) => String(e.target_class || '').trim().toUpperCase())
            .filter(Boolean)
        ),
      ].sort(),
    [myExams]
  );

  const availableMyExamSubjects = useMemo(
    () =>
      [
        ...new Set(
          myExams.map((e) => String(e.subject || '').trim()).filter(Boolean)
        ),
      ].sort(),
    [myExams]
  );

  const isMyExamFilterSelected = Boolean(myExamClassFilter || myExamSubjectFilter);

  const filteredMyExams = useMemo(() => {
    if (!isMyExamFilterSelected) return [];
    return myExams.filter((ex) => {
      const cls = String(ex.target_class || '').trim().toUpperCase();
      const subj = String(ex.subject || '').trim();
      const matchClass =
        !myExamClassFilter ||
        myExamClassFilter === 'ALL' ||
        cls === myExamClassFilter.toUpperCase();
      const matchSubject =
        !myExamSubjectFilter ||
        myExamSubjectFilter === 'ALL' ||
        subj.toLowerCase() === myExamSubjectFilter.toLowerCase();
      return matchClass && matchSubject;
    });
  }, [myExams, isMyExamFilterSelected, myExamClassFilter, myExamSubjectFilter]);

  const handleOpenCreateExam = () => {
    setExamForm({
      ...EMPTY_FORM,
      token: generateToken(),
    });
    setQuestions([]);
    setIsEditingExam(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenEditExam = async (ex) => {
    if (!ex?.id) return;
    setLoadingExamId(ex.id);
    try {
      let fullExam = ex;
      if (!Array.isArray(ex.questions)) {
        const { data, error } = await supabase
          .from('exams')
          .select('*')
          .eq('id', ex.id)
          .single();
        if (error || !data) {
          showToast('Gagal memuat butir soal ujian untuk diedit.', 'error');
          return;
        }
        fullExam = data;
      }

      const cloned = Array.isArray(fullExam.questions)
        ? JSON.parse(JSON.stringify(fullExam.questions))
        : [];
      const hydrated = normalizeQuestionsScale100(cloned).map((q, idx) => ({
        ...q,
        id: q.id || `q_loaded_${fullExam.id}_${idx}`,
      }));

      setExamForm({
        id: fullExam.id,
        title: fullExam.title || '',
        subject: fullExam.subject || '',
        target_class: fullExam.target_class || '',
        duration_minutes: Number(fullExam.duration_minutes) || 60,
        token: fullExam.token || generateToken(),
      });
      setQuestions(hydrated);
      setIsEditingExam(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Mode Edit aktif untuk ujian "${fullExam.title}".`);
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
      showToast('Tambahkan minimal 1 butir soal sebelum menyimpan!', 'error');
      return;
    }

    const finalNormalizedQuestions = normalizeQuestionsScale100(questions);

    setSavingExam(true);
    try {
      const payload = {
        title: String(examForm.title).trim(),
        subject: String(examForm.subject).trim(),
        target_class: String(examForm.target_class).trim().toUpperCase(),
        duration_minutes: Math.max(5, Number(examForm.duration_minutes) || 60),
        token: String(examForm.token || generateToken()).trim().toUpperCase(),
        teacher_id: currentUser?.id,
        questions: finalNormalizedQuestions,
      };

      let error = null;
      if (examForm.id) {
        const res = await supabase
          .from('exams')
          .update({
            title: payload.title,
            subject: payload.subject,
            target_class: payload.target_class,
            duration_minutes: payload.duration_minutes,
            token: payload.token,
            questions: payload.questions,
          })
          .eq('id', examForm.id);
        error = res.error;
      } else {
        const res = await supabase.from('exams').insert([payload]);
        error = res.error;
      }

      if (error) {
        showToast(`Gagal menyimpan ujian: ${error.message}`, 'error');
      } else {
        showToast(
          examForm.id
            ? `Perubahan ujian "${payload.title}" berhasil disimpan!`
            : `Paket ujian tersimpan! Token Ujian: ${payload.token}`
        );
        setMyExamClassFilter(payload.target_class);
        handleCancelEditor();
        if (refreshData) await refreshData();
      }
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteExam = async (examObj) => {
    const relatedCount = mySubmissions.filter(
      (s) => String(s.exam_id) === String(examObj.id)
    ).length;
    const warningMsg =
      relatedCount > 0
        ? `PERINGATAN: Paket ujian "${examObj.title}" memiliki ${relatedCount} data nilai siswa!\nMenghapus paket soal ini akan ikut menghapus seluruh nilai siswa pada ujian tersebut.\n\nLanjutkan hapus permanen?`
        : `Hapus paket ujian "${examObj.title}" secara permanen?`;

    if (!window.confirm(warningMsg)) return;

    setDeletingExamId(examObj.id);
    try {
      await supabase.from('submissions').delete().eq('exam_id', examObj.id);
      const { error } = await supabase.from('exams').delete().eq('id', examObj.id);

      if (error) {
        showToast(`Gagal menghapus ujian: ${error.message}`, 'error');
      } else {
        showToast('Paket ujian berhasil dihapus.');
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingExamId(null);
    }
  };

  const formatIndoDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const safeSchedules = useMemo(
    () => (Array.isArray(schedules) ? schedules : []),
    [schedules]
  );

  // 2. Jadwal Seluruh Ujian (cukup filter tanggal saja)
  const availableScheduleDates = useMemo(
    () => [...new Set(safeSchedules.map((s) => s.exam_date).filter(Boolean))].sort(),
    [safeSchedules]
  );

  const isAllSchedFilterSelected = Boolean(allSchedDateFilter);

  const filteredAllSchedules = useMemo(() => {
    if (!isAllSchedFilterSelected) return [];
    return safeSchedules.filter(
      (sch) => allSchedDateFilter === 'ALL' || sch.exam_date === allSchedDateFilter
    );
  }, [isAllSchedFilterSelected, safeSchedules, allSchedDateFilter]);

  const filteredAllSchedSessionsCount = useMemo(() => {
    if (!isAllSchedFilterSelected) return null;
    return filteredAllSchedules.reduce(
      (sum, sch) => sum + (sch.slots || []).length,
      0
    );
  }, [isAllSchedFilterSelected, filteredAllSchedules]);

  // 3. Jadwal Mengawas Saya (cukup filter tanggal saja)
  const isMyProctorSlot = useCallback(
    (slot) => {
      const proctor = String(
        slot?.proctor_name || slot?.teacher_name || slot?.proctor || ''
      )
        .trim()
        .toLowerCase();
      const myName = String(currentUser?.name || '').trim().toLowerCase();
      if (!proctor || !myName) return false;
      return (
        proctor === myName ||
        proctor.includes(myName) ||
        myName.includes(proctor)
      );
    },
    [currentUser?.name]
  );

  const allMyProctorDays = useMemo(() => {
    return safeSchedules
      .map((sch) => ({
        ...sch,
        mySlots: (sch.slots || []).filter((sl) => isMyProctorSlot(sl)),
      }))
      .filter((sch) => sch.mySlots.length > 0);
  }, [safeSchedules, isMyProctorSlot]);

  const availableProctorDates = useMemo(
    () => [...new Set(allMyProctorDays.map((s) => s.exam_date).filter(Boolean))].sort(),
    [allMyProctorDays]
  );

  const isProctorFilterSelected = Boolean(proctorDateFilter);

  const myProctorSchedules = useMemo(() => {
    if (!isProctorFilterSelected) return [];
    return allMyProctorDays.filter(
      (sch) => proctorDateFilter === 'ALL' || sch.exam_date === proctorDateFilter
    );
  }, [isProctorFilterSelected, allMyProctorDays, proctorDateFilter]);

  const filteredProctorSessionsCount = useMemo(() => {
    if (!isProctorFilterSelected) return null;
    return myProctorSchedules.reduce(
      (sum, sch) => sum + (sch.mySlots || []).length,
      0
    );
  }, [isProctorFilterSelected, myProctorSchedules]);

  // 4. Prop user khusus Live Monitoring agar guru dapat memilih & memantau seluruh mapel
  const liveMonitorViewerUser = useMemo(
    () => ({
      ...currentUser,
      role: 'admin',
      isTeacherMonitorAll: true,
    }),
    [currentUser]
  );

  const openEssayGradingModal = async (sub, preloadedExam = null) => {
    let examObj =
      preloadedExam || myExams.find((e) => String(e.id) === String(sub.exam_id));
    if (examObj && !Array.isArray(examObj.questions)) {
      const { data, error } = await supabase
        .from('exams')
        .select('*')
        .eq('id', examObj.id)
        .single();
      if (error || !data) {
        showToast('Gagal memuat butir soal ujian dari server.', 'error');
        return;
      }
      examObj = data;
    }

    const normalizedExam = examObj
      ? { ...examObj, questions: normalizeQuestionsScale100(examObj.questions || []) }
      : null;

    const initialScores = {
      _manual_essay: sub.essay_detail?._manual_essay ?? sub.essay_score ?? 0,
    };
    normalizedExam?.questions?.forEach((q) => {
      if (q.type === 'ESAI') {
        initialScores[q.id] = sub.essay_detail?.[q.id] ?? 0;
      }
    });
    setEssayScoresInput(initialScores);
    setGradingSubmission({ sub, exam: normalizedExam });
  };

  const handleSaveEssayGrades = async () => {
    if (!gradingSubmission || savingEssay) return;
    const { sub, exam } = gradingSubmission;

    if (!exam || !Array.isArray(exam.questions)) {
      showToast('Data paket soal ujian tidak ditemukan.', 'error');
      return;
    }

    setSavingEssay(true);
    try {
      const normalizedQs = normalizeQuestionsScale100(exam.questions);
      const essayQs = normalizedQs.filter((q) => q.type === 'ESAI');
      const normalizedDetail = {};

      normalizedQs.forEach((q) => {
        if (q.type === 'ESAI') {
          const pts = Number(q.points) || 0;
          const rawVal = Number(essayScoresInput[q.id]);
          normalizedDetail[q.id] = Number.isFinite(rawVal)
            ? Math.min(pts, Math.max(0, rawVal))
            : 0;
        }
      });

      if (essayQs.length === 0) {
        const manualVal = Number(essayScoresInput._manual_essay);
        normalizedDetail._manual_essay = Number.isFinite(manualVal)
          ? Math.min(100, Math.max(0, manualVal))
          : 0;
      }

      const result = calculateExamScores(
        normalizedQs,
        sub.answers,
        normalizedDetail,
        true
      );

      const { error } = await supabase
        .from('submissions')
        .update({
          pg_score: result.pgScore,
          essay_score: result.essayScore,
          essay_detail: normalizedDetail,
          total_score: result.totalScore,
          is_essay_graded: true,
        })
        .eq('id', sub.id);

      if (error) {
        showToast(`Gagal menyimpan nilai esai: ${error.message}`, 'error');
        return;
      }

      showToast(
        result.hasAuto && result.hasEssay
          ? `Nilai Final: ${result.totalScore} (60% dari ${result.pgScore} + 40% dari ${result.essayScore})!`
          : `Nilai akhir berhasil diperbarui menjadi ${result.totalScore}!`
      );
      setGradingSubmission(null);
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Terjadi kesalahan sistem: ${err.message}`, 'error');
    } finally {
      setSavingEssay(false);
    }
  };

  const handlePrintProctorSchedulePDF = () => {
    if (!isProctorFilterSelected) {
      showToast(
        'Silakan pilih tanggal mengawas terlebih dahulu sebelum mencetak PDF.',
        'error'
      );
      return;
    }
    if (!myProctorSchedules || myProctorSchedules.length === 0) {
      showToast(
        'Tidak ada jadwal mengawas pada filter saat ini untuk dicetak.',
        'error'
      );
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=720');
    if (!printWindow) {
      showToast(
        'Pop-up diblokir oleh browser. Izinkan pop-up untuk mencetak PDF.',
        'error'
      );
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const proctorDisplayName = currentUser?.name || 'Pengawas Ruang';

    const daysHtml = myProctorSchedules
      .map((sch) => {
        const rowsHtml = (sch.mySlots || [])
          .map(
            (sl, idx) => `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td style="text-align:center;">
                <span class="session-pill">Sesi ${sl.session || idx + 1}</span>
              </td>
              <td style="text-align:center; font-weight:bold; color:#0c4a6e;">
                ${sl.start_time || '-'} – ${sl.end_time || '-'} WIB
              </td>
              <td><strong>${sl.subject || '-'}</strong></td>
              <td style="text-align:center;">
                <span class="class-badge">${sl.class_name || sl.target_class || '-'}</span>
              </td>
              <td style="text-align:center; font-weight:bold; color:#0369a1;">
                ${sl.room || '-'}
              </td>
            </tr>
          `
          )
          .join('');

        return `
          <div class="day-card">
            <div class="day-header">
              <span>📅 ${formatIndoDate(sch.exam_date)}</span>
              <span class="day-count">${sch.mySlots?.length || 0} Sesi Mengawas</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:40px;">No</th>
                  <th style="width:85px;">Sesi</th>
                  <th style="width:135px;">Waktu Ujian</th>
                  <th>Mata Pelajaran</th>
                  <th style="width:105px;">Kelas</th>
                  <th style="width:115px;">Ruang Tugas</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Mengawas Ujian - ${proctorDisplayName}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            padding: 24px;
            color: #1e293b;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .header-kop {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            border-bottom: 3px double #0f172a;
            padding-bottom: 10px;
            margin-bottom: 16px;
          }
          .kop-logo { width: 56px; height: 56px; object-fit: contain; flex-shrink: 0; }
          .kop-text { text-align: center; }
          .kop-text h1 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop-text p { margin: 4px 0 0 0; font-size: 12px; color: #475569; }
          .proctor-info {
            background: #f0f9ff;
            border: 1px solid #bae6fd;
            border-left: 4px solid #0284c7;
            border-radius: 8px;
            padding: 10px 14px;
            margin-bottom: 18px;
            font-size: 13px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }
          .day-card {
            border: 1.5px solid #cbd5e1;
            border-radius: 10px;
            overflow: hidden;
            margin-bottom: 16px;
            page-break-inside: avoid;
          }
          .day-header {
            background: #0f172a;
            color: #ffffff;
            padding: 9px 14px;
            font-weight: bold;
            font-size: 12.5px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 3px solid #0ea5e9;
          }
          .day-count {
            font-size: 11px;
            font-weight: normal;
            background: rgba(255, 255, 255, 0.15);
            padding: 2px 10px;
            border-radius: 999px;
          }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          th, td { border-bottom: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; padding: 7px 9px; }
          th:last-child, td:last-child { border-right: none; }
          tr:last-child td { border-bottom: none; }
          th { background: #f8fafc; color: #475569; font-size: 10.5px; text-transform: uppercase; text-align: center; }
          .session-pill {
            display: inline-block;
            background: #0284c7;
            color: #ffffff;
            font-weight: bold;
            font-size: 10.5px;
            padding: 2px 8px;
            border-radius: 5px;
          }
          .class-badge {
            display: inline-block;
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            font-weight: bold;
            padding: 2px 8px;
            border-radius: 4px;
          }
          .footer {
            display: flex;
            justify-content: flex-end;
            font-size: 12px;
            margin-top: 24px;
            page-break-inside: avoid;
          }
          .sign { text-align: center; width: 220px; }
          @media print { body { padding: 0; } @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        <div class="header-kop">
          <img src="${logoUrl}" alt="Logo Sekolah" class="kop-logo" onerror="this.style.display='none'" />
          <div class="kop-text">
            <h1>SMA IT RIJALUL GOD</h1>
            <p>Jadwal Tugas Pengawas Ruang Ujian Online</p>
          </div>
        </div>

        <div class="proctor-info">
          <div>Nama Pengawas Ruang: <strong>${proctorDisplayName}</strong></div>
          <div>Tanggal Cetak: <strong>${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</strong></div>
        </div>

        ${daysHtml}

        <div class="footer">
          <div class="sign">
            <p>Pengawas Ruang Ujian,</p>
            <br/><br/><br/>
            <p><strong><u>${proctorDisplayName}</u></strong></p>
          </div>
        </div>

        <script>
          window.onload = function() {
            var imgs = document.images;
            var loaded = 0;
            if (!imgs || imgs.length === 0) { setTimeout(function() { window.print(); }, 250); return; }
            function checkDone() {
              loaded++;
              if (loaded >= imgs.length) setTimeout(function() { window.print(); }, 250);
            }
            for (var i = 0; i < imgs.length; i++) {
              if (imgs[i].complete) checkDone();
              else { imgs[i].onload = checkDone; imgs[i].onerror = checkDone; }
            }
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      {/* NAVIGASI TAB GURU (Angka badge hanya muncul setelah filter/data dipilih) */}
      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton
          active={tab === 'exams'}
          onClick={() => setTab('exams')}
          icon={<BookOpen className="w-4 h-4" />}
          label={
            isMyExamFilterSelected
              ? `Bank Soal & Paket Ujian (${filteredMyExams.length})`
              : 'Bank Soal & Paket Ujian'
          }
        />
        <TabButton
          active={tab === 'all_schedules'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('all_schedules');
          }}
          icon={<Calendar className="w-4 h-4" />}
          label={
            filteredAllSchedSessionsCount !== null
              ? `Jadwal Seluruh Ujian (${filteredAllSchedSessionsCount})`
              : 'Jadwal Seluruh Ujian'
          }
        />
        <TabButton
          active={tab === 'proctor_schedules'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('proctor_schedules');
          }}
          icon={<ShieldCheck className="w-4 h-4" />}
          label={
            filteredProctorSessionsCount !== null
              ? `Jadwal Mengawas Saya (${filteredProctorSessionsCount})`
              : 'Jadwal Mengawas Saya'
          }
        />
        <TabButton
          active={tab === 'live'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('live');
          }}
          icon={<Activity className="w-4 h-4" />}
          label="Live Monitoring"
        />
        <TabButton
          active={tab === 'grades'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('grades');
          }}
          icon={<Award className="w-4 h-4" />}
          label={
            loadedGradesCount !== null
              ? `Nilai & Koreksi Esai (${loadedGradesCount})`
              : 'Nilai & Koreksi Esai'
          }
        />
        <TabButton
          active={tab === 'berita_acara'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('berita_acara');
          }}
          icon={<FileText className="w-4 h-4" />}
          label="Berita Acara & Absensi"
        />
        <TabButton
          active={tab === 'erapor'}
          onClick={() => {
            setIsEditingExam(false);
            setTab('erapor');
          }}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          label="e-Rapor Dinas"
        />
      </div>

      {/* TAB 1: BANK SOAL & BUAT/EDIT PAKET UJIAN */}
      {tab === 'exams' && (
        <>
          {isEditingExam ? (
            <div className="space-y-4">
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-slate-800 text-base sm:text-lg">
                      {examForm.id
                        ? 'Edit Paket Ujian & Butir Soal'
                        : 'Buat Paket Ujian Baru'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Lengkapi identitas paket ujian lalu susun butir soal menggunakan panel editor di bawah.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelEditor}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1.5 transition"
                  >
                    <X className="w-4 h-4" />
                    <span>Kembali ke Bank Soal</span>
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
                      onChange={(e) =>
                        setExamForm((f) => ({ ...f, title: e.target.value }))
                      }
                      placeholder="Contoh: Penilaian Akhir Semester Kimia"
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
                      onChange={(e) =>
                        setExamForm((f) => ({ ...f, subject: e.target.value }))
                      }
                      placeholder="Contoh: Kimia"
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
                      onChange={(e) =>
                        setExamForm((f) => ({ ...f, target_class: e.target.value }))
                      }
                      placeholder="Contoh: X-A"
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
                          setExamForm((f) => ({
                            ...f,
                            duration_minutes: e.target.value,
                          }))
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
                            setExamForm((f) => ({
                              ...f,
                              token: e.target.value.toUpperCase(),
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs font-mono font-bold uppercase outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setExamForm((f) => ({ ...f, token: generateToken() }))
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
            <div className="space-y-4">
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-800 text-base">
                      Bank Soal & Paket Ujian Saya
                    </h2>
                    <p className="text-xs text-slate-500">
                      Menampilkan khusus paket ujian yang Anda buat. Pilih kelas atau mata pelajaran terlebih dahulu melalui dropdown.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCreateExam}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Buat Paket Ujian Baru</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      1. Pilih Target Kelas
                    </label>
                    <select
                      value={myExamClassFilter}
                      onChange={(e) => setMyExamClassFilter(e.target.value)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                        !isMyExamFilterSelected
                          ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                          : 'border-slate-300 text-slate-700 bg-white'
                      }`}
                    >
                      <option value="">-- Pilih Kelas Terlebih Dahulu --</option>
                      {availableMyExamClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          Kelas {cls}
                        </option>
                      ))}
                      <option value="ALL">Tampilkan Semua Kelas</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      2. Pilih Mata Pelajaran
                    </label>
                    <select
                      value={myExamSubjectFilter}
                      onChange={(e) => setMyExamSubjectFilter(e.target.value)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                        !isMyExamFilterSelected
                          ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                          : 'border-slate-300 text-slate-700 bg-white'
                      }`}
                    >
                      <option value="">-- Pilih Mata Pelajaran --</option>
                      {availableMyExamSubjects.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                      <option value="ALL">Semua Mata Pelajaran</option>
                    </select>
                  </div>
                </div>
              </div>

              {!isMyExamFilterSelected ? (
                <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                    Silakan Pilih Kelas atau Mata Pelajaran Terlebih Dahulu
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Pilih dropdown di atas untuk memuat daftar paket soal Anda, atau klik <strong>"Buat Paket Ujian Baru"</strong> untuk menyusun soal baru.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredMyExams.map((ex) => {
                    const subCount = mySubmissions.filter(
                      (s) => String(s.exam_id) === String(ex.id)
                    ).length;
                    return (
                      <div
                        key={ex.id}
                        className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-indigo-300 shadow-sm space-y-3 transition"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-lg">
                                Kelas {ex.target_class}
                              </span>
                              <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 font-semibold text-xs rounded-lg">
                                {subCount} Siswa Selesai
                              </span>
                            </div>
                            <h3 className="font-bold text-slate-800 text-base mt-1.5">
                              {ex.title}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {ex.subject} • {ex.duration_minutes} Menit
                              {Array.isArray(ex.questions)
                                ? ` • ${ex.questions.length} Soal`
                                : ''}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <div className="text-right">
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                Token Ujian
                              </span>
                              <span className="px-3 py-1 bg-amber-100 text-amber-900 font-mono font-extrabold rounded-lg text-sm">
                                {ex.token}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={loadingExamId === ex.id}
                                onClick={() => handleOpenEditExam(ex)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-50"
                                title="Edit Soal / Pengaturan Ujian"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>
                                  {loadingExamId === ex.id ? 'Memuat...' : 'Edit'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={async () => {
                                  if (Array.isArray(ex.questions)) {
                                    setCloningExam(ex);
                                    return;
                                  }
                                  const { data, error } = await supabase
                                    .from('exams')
                                    .select('*')
                                    .eq('id', ex.id)
                                    .single();
                                  if (error || !data) {
                                    showToast(
                                      'Gagal memuat butir soal untuk diduplikat.',
                                      'error'
                                    );
                                    return;
                                  }
                                  setCloningExam(data);
                                }}
                                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                                title="Duplikat Paket Ujian"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>Duplikat</span>
                              </button>

                              <button
                                type="button"
                                disabled={deletingExamId === ex.id}
                                onClick={() => handleDeleteExam(ex)}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-50"
                                title="Hapus Paket Ujian"
                              >
                                {deletingExamId === ex.id ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {deletingExamId === ex.id ? 'Menghapus...' : 'Hapus'}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {filteredMyExams.length === 0 && (
                    <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                      Belum ada paket ujian yang Anda buat pada kelas atau mata pelajaran yang dipilih.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 2: JADWAL SELURUH UJIAN (Filter Tanggal Saja) */}
      {tab === 'all_schedules' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">
                  Jadwal Seluruh Pelaksanaan Ujian
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih tanggal pelaksanaan ujian untuk menampilkan rincian sesi, kelas, ruang, dan pengawas.
                </p>
              </div>
              {currentUser?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setShowAdminScheduleSection((v) => !v)}
                  className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition"
                >
                  {showAdminScheduleSection
                    ? 'Tutup Panel Kelola Jadwal Admin'
                    : 'Buka Panel Kelola Jadwal Admin'}
                </button>
              )}
            </div>

            {showAdminScheduleSection && currentUser?.role === 'admin' ? (
              <AdminScheduleSection
                schedules={safeSchedules}
                users={users}
                refreshData={refreshData}
                showToast={showToast}
              />
            ) : (
              <div className="max-w-md">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Pilih Tanggal Pelaksanaan Ujian
                </label>
                <select
                  value={allSchedDateFilter}
                  onChange={(e) => setAllSchedDateFilter(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                    !isAllSchedFilterSelected
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <option value="">-- Pilih Tanggal Ujian Terlebih Dahulu --</option>
                  {availableScheduleDates.map((dt) => (
                    <option key={dt} value={dt}>
                      {formatIndoDate(dt)}
                    </option>
                  ))}
                  <option value="ALL">Tampilkan Semua Tanggal</option>
                </select>
              </div>
            )}
          </div>

          {!showAdminScheduleSection && (
            <>
              {!isAllSchedFilterSelected ? (
                <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                    <Calendar className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                    Silakan Pilih Tanggal Ujian Terlebih Dahulu
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Klik dropdown <strong>"-- Pilih Tanggal Ujian Terlebih Dahulu --"</strong> di atas untuk melihat jadwal ujian.
                  </p>
                </div>
              ) : (
                <>
                  {filteredAllSchedules.map((sch) => (
                    <div
                      key={sch.id || sch.exam_date}
                      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                    >
                      <div className="bg-slate-800 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-sm">
                          {formatIndoDate(sch.exam_date)}
                        </span>
                        <span className="text-xs bg-white/15 px-2.5 py-1 rounded-lg">
                          {(sch.slots || []).length} Sesi Ujian
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                            <tr>
                              <th className="px-4 py-2.5">Sesi & Waktu</th>
                              <th className="px-4 py-2.5">Mata Pelajaran</th>
                              <th className="px-4 py-2.5">Kelas</th>
                              <th className="px-4 py-2.5">Ruang</th>
                              <th className="px-4 py-2.5">Pengawas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(sch.slots || []).map((slot, i) => (
                              <tr key={i} className="hover:bg-slate-50">
                                <td className="px-4 py-3 font-bold text-indigo-700">
                                  Sesi {slot.session || i + 1} (
                                  {slot.start_time || '-'} - {slot.end_time || '-'})
                                </td>
                                <td className="px-4 py-3 font-semibold text-slate-800">
                                  {slot.subject || '-'}
                                </td>
                                <td className="px-4 py-3 font-bold">
                                  {slot.class_name || slot.target_class || '-'}
                                </td>
                                <td className="px-4 py-3">{slot.room || '-'}</td>
                                <td className="px-4 py-3 font-medium text-slate-700">
                                  {slot.proctor_name || slot.teacher_name || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}

                  {filteredAllSchedules.length === 0 && (
                    <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                      Belum ada jadwal ujian pada tanggal yang dipilih.
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: JADWAL MENGAWAS SAYA (Filter Tanggal Saja) */}
      {tab === 'proctor_schedules' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">
                  Jadwal Mengawas Khusus: {currentUser?.name || 'Guru'}
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih tanggal mengawas untuk menampilkan sesi tugas pengawas Anda.
                </p>
              </div>
              {isProctorFilterSelected && myProctorSchedules.length > 0 && (
                <button
                  type="button"
                  onClick={handlePrintProctorSchedulePDF}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak PDF Jadwal Mengawas</span>
                </button>
              )}
            </div>

            <div className="max-w-md">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Pilih Tanggal Mengawas
              </label>
              <select
                value={proctorDateFilter}
                onChange={(e) => setProctorDateFilter(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                  !isProctorFilterSelected
                    ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                    : 'border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <option value="">-- Pilih Tanggal Mengawas Terlebih Dahulu --</option>
                {availableProctorDates.map((dt) => (
                  <option key={dt} value={dt}>
                    {formatIndoDate(dt)}
                  </option>
                ))}
                <option value="ALL">Tampilkan Semua Tanggal Mengawas</option>
              </select>
            </div>
          </div>

          {!isProctorFilterSelected ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Silakan Pilih Tanggal Mengawas Terlebih Dahulu
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik dropdown <strong>"-- Pilih Tanggal Mengawas Terlebih Dahulu --"</strong> di atas untuk memuat daftar sesi ruang tempat Anda bertugas mengawas.
              </p>
            </div>
          ) : (
            <>
              {myProctorSchedules.map((sch) => (
                <div
                  key={sch.id || sch.exam_date}
                  className="bg-white rounded-2xl border border-amber-300 shadow-sm overflow-hidden"
                >
                  <div className="bg-indigo-950 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm">
                      {formatIndoDate(sch.exam_date)}
                    </span>
                    <span className="text-xs bg-amber-400 text-slate-950 font-extrabold px-2.5 py-0.5 rounded-lg">
                      {sch.mySlots.length} Sesi Mengawas
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-amber-50 text-amber-950 uppercase border-b border-amber-200">
                        <tr>
                          <th className="px-4 py-2.5">Sesi & Waktu</th>
                          <th className="px-4 py-2.5">Mata Pelajaran</th>
                          <th className="px-4 py-2.5">Kelas</th>
                          <th className="px-4 py-2.5">Ruang Tugas</th>
                          <th className="px-4 py-2.5">Pengawas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sch.mySlots.map((slot, i) => (
                          <tr
                            key={i}
                            className="bg-amber-50/30 hover:bg-amber-50/70"
                          >
                            <td className="px-4 py-3 font-bold text-indigo-700">
                              Sesi {slot.session || i + 1} (
                              {slot.start_time || '-'} - {slot.end_time || '-'})
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {slot.subject || '-'}
                            </td>
                            <td className="px-4 py-3 font-bold">
                              {slot.class_name || slot.target_class || '-'}
                            </td>
                            <td className="px-4 py-3 font-bold text-emerald-700">
                              {slot.room || '-'}
                            </td>
                            <td className="px-4 py-3 font-bold text-slate-800">
                              {slot.proctor_name ||
                                slot.teacher_name ||
                                currentUser?.name ||
                                '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              {myProctorSchedules.length === 0 && (
                <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                  Tidak ada jadwal mengawas atas nama <b>{currentUser?.name || '-'}</b> pada tanggal yang dipilih.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 4: LIVE MONITORING (Guru dapat memantau seluruh mapel & dropdown aktif) */}
      {tab === 'live' && (
        <LiveMonitoringPanel
          exams={exams}
          schedules={safeSchedules}
          users={users}
          submissions={submissions}
          currentUser={liveMonitorViewerUser}
          refreshData={refreshData}
          showToast={showToast}
          allowFinishDisconnected={true}
          scoreFormulaMode="60_40_pg_first"
          computePgEssay6040={computePgEssay6040}
        />
      )}

      {/* TAB 5: NILAI & KOREKSI ESAI (Dibatasi hanya paket & nilai milik guru bersangkutan) */}
      {tab === 'grades' && (
        <div className="space-y-3">
          <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <span className="font-bold text-slate-700">Standar KKM Ketuntasan (Guru): </span>
              <span className="font-extrabold text-indigo-700">{teacherKkmValue}</span>
              <span className="text-slate-400 ml-1.5">(Tersimpan otomatis per paket/kelas/mapel)</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={teacherKkmDraft}
                onChange={(e) => setTeacherKkmDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveTeacherKkm(teacherKkmDraft);
                  }
                }}
                aria-label="Nilai KKM Guru"
                className="w-24 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-indigo-700 bg-white"
              />
              <button
                type="button"
                onClick={() => handleSaveTeacherKkm(teacherKkmDraft)}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition"
              >
                Simpan KKM
              </button>
            </div>
          </div>

          <GradesAndCorrectionPanel
            exams={myExams}
            myExams={myExams}
            mySubmissions={mySubmissions}
            users={users}
            kkm={teacherKkmValue}
            kkmThreshold={teacherKkmValue}
            onKkmChange={handleSaveTeacherKkm}
            onKkmScopeChange={(scope) =>
              setTeacherKkmScope((prev) => ({ ...prev, ...(scope || {}) }))
            }
            openEssayGradingModal={openEssayGradingModal}
            refreshData={refreshData}
            showToast={showToast}
            onSubmissionsLoaded={(rows) =>
              setLoadedGradesCount(Array.isArray(rows) ? rows.length : null)
            }
          />
        </div>
      )}

      {/* TAB 6: BERITA ACARA & ABSENSI */}
      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={safeSchedules}
          defaultProctorName={currentUser?.name || 'Pengawas Ruang'}
          showToast={showToast}
        />
      )}

      {/* TAB 7: E-RAPOR DINAS */}
      {tab === 'erapor' && (
        <ERaporDinasPanel
          currentUser={currentUser}
          users={users}
          exams={exams}
          submissions={submissions}
          showToast={showToast}
        />
      )}

      {/* MODAL KOREKSI ESAI */}
      {gradingSubmission && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Koreksi Jawaban Esai Siswa</h3>
                <p className="text-xs text-slate-300">
                  {gradingSubmission.exam?.title} ({gradingSubmission.exam?.subject})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGradingSubmission(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {(gradingSubmission.exam?.questions || []).filter(
                (q) => q.type === 'ESAI'
              ).length === 0 ? (
                <div className="space-y-3 bg-amber-50 p-4 rounded-2xl border border-amber-200">
                  <p className="text-xs text-amber-900 font-semibold">
                    Paket ini tidak memiliki butir bertipe ESAI, namun Anda dapat memasukkan skor esai manual (0 – 100):
                  </p>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={essayScoresInput._manual_essay ?? 0}
                    onChange={(e) =>
                      setEssayScoresInput({
                        ...essayScoresInput,
                        _manual_essay: Number(e.target.value),
                      })
                    }
                    className="w-36 px-3 py-2 rounded-xl border border-amber-300 font-bold text-sm"
                  />
                </div>
              ) : (
                (gradingSubmission.exam?.questions || [])
                  .filter((q) => q.type === 'ESAI')
                  .map((q, idx) => {
                    const maxPts = Number(q.points) || 0;
                    const studentAns =
                      gradingSubmission.sub?.answers?.[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-bold text-slate-800">
                            <span className="text-indigo-600 mr-1.5">
                              Esai #{idx + 1}:
                            </span>
                            <MathText text={q.question} />
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-extrabold shrink-0">
                            Maks: {maxPts} Poin
                          </span>
                        </div>

                        <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap">
                          <span className="text-[10px] font-extrabold uppercase text-slate-400 block mb-1">
                            Jawaban Siswa:
                          </span>
                          {studentAns ? (
                            studentAns
                          ) : (
                            <em className="text-slate-400">
                              (Siswa tidak mengisi jawaban)
                            </em>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <label className="text-xs font-bold text-slate-700">
                            Skor Diberikan (0 – {maxPts}):
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setEssayScoresInput({
                                  ...essayScoresInput,
                                  [q.id]: 0,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
                            >
                              0
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEssayScoresInput({
                                  ...essayScoresInput,
                                  [q.id]: Number((maxPts / 2).toFixed(2)),
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold"
                            >
                              Setengah ({Number((maxPts / 2).toFixed(2))})
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEssayScoresInput({
                                  ...essayScoresInput,
                                  [q.id]: maxPts,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                            >
                              Penuh ({maxPts})
                            </button>
                            <input
                              type="number"
                              min="0"
                              max={maxPts}
                              step="0.5"
                              value={essayScoresInput[q.id] ?? 0}
                              onChange={(e) =>
                                setEssayScoresInput({
                                  ...essayScoresInput,
                                  [q.id]: Number(e.target.value),
                                })
                              }
                              className="w-24 px-3 py-1.5 rounded-xl border border-indigo-300 bg-white font-extrabold text-sm text-indigo-900 text-center"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setGradingSubmission(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingEssay}
                onClick={handleSaveEssayGrades}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                {savingEssay ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{savingEssay ? 'Menyimpan...' : 'Simpan Nilai Final'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {cloningExam && (
        <CloneExamModal
          sourceExam={cloningExam}
          onClose={() => setCloningExam(null)}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}
    </div>
  );
}
```[cite: 17, 18]

---

## 2. File Utuh Halaman Admin (`AdminDashboard.jsx`)

```jsx
import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Users, Calendar, KeyRound, Award, FileText, Activity,
  UserPlus, FileSpreadsheet, Download, Upload, Camera, Trash2,
  Printer, RefreshCw, Copy, CreditCard, Edit3, UserCheck,
  BookOpen, AlertTriangle, TrendingUp, ArrowRightLeft, History
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { compressPhotoFile } from '../../utils/mediaUpload';
import TabButton from '../common/TabButton';
import LiveMonitoringPanel from '../shared/LiveMonitoringPanel';
import BeritaAcaraAttendancePanel from '../shared/BeritaAcaraAttendancePanel';
import CloneExamModal from '../shared/CloneExamModal';
import AdminScheduleSection from './AdminScheduleSection';
import ExamCardModal from './ExamCardModal';
import GradeAnalyticsPanel from '../shared/GradeAnalyticsPanel';
import {
  normalizeQuestionsScale100,
  calculateExamScores,
} from '../../utils/examHelpers';
import ERaporDinasPanel from '../shared/ERaporDinasPanel';

const KKM_STORAGE_PREFIX = 'cbt_admin_kkm_v1';

function normalizeKkmInput(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return Number(num.toFixed(2));
}

function getKkmStorageKey(className, subjectName) {
  const clsPart = className && className !== 'ALL' ? String(className).trim().toUpperCase() : 'ALL_CLASS';
  const subjPart = subjectName && subjectName !== 'ALL' ? String(subjectName).trim().toLowerCase() : 'ALL_SUBJECT';
  return `${KKM_STORAGE_PREFIX}::${clsPart}::${subjPart}`;
}

function readSavedKkm(className, subjectName) {
  try {
    if (!className) return null;
    const exactKey = getKkmStorageKey(className, subjectName);
    const rawExact = window.localStorage.getItem(exactKey);
    if (rawExact !== null) {
      const parsed = normalizeKkmInput(rawExact);
      if (parsed !== null) return parsed;
    }
    const classOnlyKey = getKkmStorageKey(className, 'ALL');
    const rawClass = window.localStorage.getItem(classOnlyKey);
    if (rawClass !== null) {
      const parsedClass = normalizeKkmInput(rawClass);
      if (parsedClass !== null) return parsedClass;
    }
    const globalKey = getKkmStorageKey('ALL', 'ALL');
    const rawGlobal = window.localStorage.getItem(globalKey);
    if (rawGlobal !== null) {
      const parsedGlobal = normalizeKkmInput(rawGlobal);
      if (parsedGlobal !== null) return parsedGlobal;
    }
  } catch {
    // Abaikan error akses localStorage
  }
  return null;
}

function writeSavedKkm(className, subjectName, value) {
  const norm = normalizeKkmInput(value);
  if (norm === null) return null;
  try {
    window.localStorage.setItem(getKkmStorageKey(className, subjectName), String(norm));
    if (!subjectName || subjectName === 'ALL') {
      window.localStorage.setItem(getKkmStorageKey(className, 'ALL'), String(norm));
    }
    if (!className || className === 'ALL') {
      window.localStorage.setItem(getKkmStorageKey('ALL', subjectName), String(norm));
    }
    window.localStorage.setItem(getKkmStorageKey('ALL', 'ALL'), String(norm));
  } catch {
    // Abaikan error akses localStorage
  }
  return norm;
}

export default function AdminDashboard({
  currentUser,
  users = [],
  exams = [],
  submissions = [],
  schedules = [],
  onImpersonateUser,
  refreshData,
  showToast,
}) {
  const [tab, setTab] = useState('users');

  const adminStats = useMemo(() => {
    const sourceSubmissions = submissions || [];
    const totalStudents = users.filter((u) => u.role === 'siswa').length;
    const totalStaff = users.filter((u) => u.role !== 'siswa').length;
    const totalExams = exams.length;
    const totalSchedules = schedules.length;
    const terminatedCount = sourceSubmissions.filter((s) => s.status === 'terminated').length;
    const retakeAllowedCount = sourceSubmissions.filter((s) => s.allow_retake).length;
    const validScores = sourceSubmissions
      .map((s) => Number(s.total_score))
      .filter((n) => Number.isFinite(n));
    const avgScore =
      validScores.length > 0
        ? (validScores.reduce((acc, v) => acc + v, 0) / validScores.length).toFixed(1)
        : '0.0';

    return {
      totalStudents,
      totalStaff,
      totalExams,
      totalSchedules,
      terminatedCount,
      retakeAllowedCount,
      totalSubmissions: sourceSubmissions.length,
      avgScore,
    };
  }, [users, exams, schedules, submissions]);

  const [form, setForm] = useState({
    name: '',
    username: '',
    password: '',
    role: 'siswa',
    class_name: '',
    exam_number: '',
  });
  const [editingUserId, setEditingUserId] = useState(null);
  const [submittingUser, setSubmittingUser] = useState(false);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [bulkDeletingUsers, setBulkDeletingUsers] = useState(false);

  const [roleFilter, setRoleFilter] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [searchUser, setSearchUser] = useState('');
  const [examCardModal, setExamCardModal] = useState(null);

  const availableClasses = [
    ...new Set(users.filter((u) => u.role === 'siswa').map((u) => u.class_name).filter(Boolean)),
  ].sort();

  const teacherUsers = useMemo(
    () => users.filter((u) => u.role === 'guru'),
    [users]
  );

  const [cloningExam, setCloningExam] = useState(null);
  const [deletingExamId, setDeletingExamId] = useState(null);
  const [tokenDateFilter, setTokenDateFilter] = useState('');
  const [tokenSessionFilter, setTokenSessionFilter] = useState('ALL');
  const [tokenClassFilter, setTokenClassFilter] = useState('');

  const [transferExamTarget, setTransferExamTarget] = useState(null);
  const [newOwnerTeacherId, setNewOwnerTeacherId] = useState('');
  const [keepQuestionsAndAnswersIntact, setKeepQuestionsAndAnswersIntact] = useState(true);
  const [recalculateSubmissionsOnTransfer, setRecalculateSubmissionsOnTransfer] = useState(false);
  const [transferringExamId, setTransferringExamId] = useState(null);

  const [tabCounts, setTabCounts] = useState({
    users: null,
    schedules: null,
    tokens: null,
    live: null,
    grades: null,
    berita_acara: null,
    login_history: null,
  });

  const [liveExamFilter, setLiveExamFilter] = useState('');
  const [beritaDateFilter, setBeritaDateFilter] = useState('');

  const [loginRoleFilter, setLoginRoleFilter] = useState('');
  const [loginSearch, setLoginSearch] = useState('');
  const [loginHistoryRows, setLoginHistoryRows] = useState([]);
  const [loadingLoginHistory, setLoadingLoginHistory] = useState(false);
  const [loginHistoryUnavailable, setLoginHistoryUnavailable] = useState(false);

  const [gradeClassFilter, setGradeClassFilter] = useState('');
  const [gradeSubjectFilter, setGradeSubjectFilter] = useState('ALL');
  const [gradeKkmThreshold, setGradeKkmThreshold] = useState(() => {
    const saved = readSavedKkm('', 'ALL');
    return saved !== null ? saved : 75;
  });
  const [kkmDraftInput, setKkmDraftInput] = useState(() => {
    const saved = readSavedKkm('', 'ALL');
    return String(saved !== null ? saved : 75);
  });

  useEffect(() => {
    if (!gradeClassFilter) return;
    const saved = readSavedKkm(gradeClassFilter, gradeSubjectFilter);
    const nextKkm = saved !== null ? saved : 75;
    setGradeKkmThreshold(nextKkm);
    setKkmDraftInput(String(nextKkm));
  }, [gradeClassFilter, gradeSubjectFilter]);

  const handleSaveKkmThreshold = () => {
    const normalized = normalizeKkmInput(kkmDraftInput);
    if (normalized === null) {
      showToast('Nilai KKM harus berupa angka antara 0 sampai 100.', 'error');
      return;
    }
    writeSavedKkm(gradeClassFilter || 'ALL', gradeSubjectFilter || 'ALL', normalized);
    setGradeKkmThreshold(normalized);
    setKkmDraftInput(String(normalized));
    showToast(
      `KKM ${normalized} disimpan${gradeClassFilter ? ` untuk Kelas ${gradeClassFilter}` : ''}${
        gradeSubjectFilter && gradeSubjectFilter !== 'ALL' ? ` (${gradeSubjectFilter})` : ''
      }.`
    );
  };
  const [recalculatingGrades, setRecalculatingGrades] = useState(false);
  const [fetchedAdminSubmissions, setFetchedAdminSubmissions] = useState([]);
  const [loadingAdminGrades, setLoadingAdminGrades] = useState(false);

  const isGradeClassSelected = Boolean(gradeClassFilter);

  const availableGradeClassSubjects = isGradeClassSelected
    ? [
        ...new Set(
          fetchedAdminSubmissions
            .map((sub) => exams.find((e) => String(e.id) === String(sub.exam_id))?.subject)
            .filter(Boolean)
        ),
      ].sort()
    : [];

  const filteredGradeSubmissions = isGradeClassSelected
    ? fetchedAdminSubmissions.filter((sub) => {
        const ex = exams.find((e) => String(e.id) === String(sub.exam_id));
        if (gradeSubjectFilter !== 'ALL' && ex?.subject !== gradeSubjectFilter) return false;
        return true;
      })
    : [];

  const loadAdminClassSubmissions = React.useCallback(async () => {
    if (!gradeClassFilter) {
      setFetchedAdminSubmissions([]);
      return;
    }

    setLoadingAdminGrades(true);
    try {
      const classStudentIds = users
        .filter(
          (u) =>
            u.role === 'siswa' &&
            String(u.class_name || '').trim().toUpperCase() === gradeClassFilter
        )
        .map((u) => u.id);

      if (classStudentIds.length === 0) {
        setFetchedAdminSubmissions([]);
        return;
      }

      const { data, error } = await supabase
        .from('submissions')
        .select(
          'id, exam_id, student_id, answers, pg_score, essay_score, essay_detail, total_score, is_essay_graded, status, termination_reason, violations, allow_retake, submitted_at'
        )
        .in('student_id', classStudentIds)
        .order('submitted_at', { ascending: false });

      if (error) {
        showToast(`Gagal menarik nilai kelas ${gradeClassFilter}: ${error.message}`, 'error');
        setFetchedAdminSubmissions([]);
      } else {
        setFetchedAdminSubmissions(data || []);
      }
    } finally {
      setLoadingAdminGrades(false);
    }
  }, [gradeClassFilter, users, showToast]);

  useEffect(() => {
    loadAdminClassSubmissions();
  }, [loadAdminClassSubmissions]);

  const loadLoginHistory = React.useCallback(async () => {
    if (tab !== 'login_history') return;
    setLoadingLoginHistory(true);
    try {
      const { data, error } = await supabase
        .from('login_logs')
        .select('id, user_id, username, role, logged_in_at')
        .order('logged_in_at', { ascending: false })
        .limit(200);

      if (error) {
        setLoginHistoryUnavailable(true);
        const fallbackRows = (users || [])
          .filter((u) => Boolean(u.last_login_at))
          .map((u) => ({
            id: `last_${u.id}`,
            user_id: u.id,
            username: u.username || '-',
            role: u.role || 'siswa',
            logged_in_at: u.last_login_at,
          }))
          .sort((a, b) => new Date(b.logged_in_at) - new Date(a.logged_in_at))
          .slice(0, 200);
        setLoginHistoryRows(fallbackRows);
      } else {
        setLoginHistoryUnavailable(false);
        setLoginHistoryRows(data || []);
      }
    } finally {
      setLoadingLoginHistory(false);
    }
  }, [tab, users]);

  useEffect(() => {
    loadLoginHistory();
  }, [loadLoginHistory]);

  const isLoginRoleFilterSelected = Boolean(loginRoleFilter);

  const filteredLoginHistory = useMemo(() => {
    if (!isLoginRoleFilterSelected) return [];
    const userMap = new Map((users || []).map((u) => [String(u.id), u]));
    const q = loginSearch.trim().toLowerCase();

    return loginHistoryRows
      .map((row) => {
        const matchedUser =
          userMap.get(String(row.user_id)) ||
          (users || []).find(
            (u) => String(u.username || '').toLowerCase() === String(row.username || '').toLowerCase()
          );
        const effectiveRole = row.role || matchedUser?.role || 'siswa';
        return {
          ...row,
          effectiveRole,
          userName: matchedUser?.name || row.username || '-',
          className: matchedUser?.class_name || '-',
        };
      })
      .filter((item) => {
        if (loginRoleFilter !== 'ALL' && item.effectiveRole !== loginRoleFilter) return false;
        if (!q) return true;
        return (
          String(item.userName || '').toLowerCase().includes(q) ||
          String(item.username || '').toLowerCase().includes(q) ||
          String(item.className || '').toLowerCase().includes(q)
        );
      });
  }, [isLoginRoleFilterSelected, loginHistoryRows, users, loginRoleFilter, loginSearch]);

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = isLoginRoleFilterSelected ? filteredLoginHistory.length : null;
      return prev.login_history === nextVal ? prev : { ...prev, login_history: nextVal };
    });
  }, [isLoginRoleFilterSelected, filteredLoginHistory.length]);

  const handleRecalculateClassGrades = async () => {
    if (!isGradeClassSelected || recalculatingGrades) return;
    if (filteredGradeSubmissions.length === 0) {
      showToast('Tidak ada data nilai pada kelas/mapel ini untuk dihitung ulang.', 'error');
      return;
    }

    const ok = window.confirm(
      `Hitung ulang ${filteredGradeSubmissions.length} data nilai siswa di Kelas ${gradeClassFilter}` +
        `${gradeSubjectFilter !== 'ALL' ? ` (Mapel: ${gradeSubjectFilter})` : ''} agar mengikuti skema baru (Objektif 100 + Esai 100, bobot akhir 60% Objektif + 40% Esai)?\n\n` +
        `Catatan: Skor esai yang sudah dikoreksi guru tetap dipertahankan.`
    );
    if (!ok) return;

    setRecalculatingGrades(true);
    try {
      const uniqueExamIds = [...new Set(filteredGradeSubmissions.map((s) => String(s.exam_id)))];
      const examQuestionsMap = {};

      for (const exId of uniqueExamIds) {
        const localEx = exams.find((e) => String(e.id) === exId);
        if (localEx && Array.isArray(localEx.questions)) {
          examQuestionsMap[exId] = normalizeQuestionsScale100(localEx.questions);
        } else {
          const { data } = await supabase
            .from('exams')
            .select('id, questions')
            .eq('id', exId)
            .single();
          if (data && Array.isArray(data.questions)) {
            examQuestionsMap[exId] = normalizeQuestionsScale100(data.questions);
          }
        }
      }

      let updatedCount = 0;
      const updatePromises = [];

      filteredGradeSubmissions.forEach((sub) => {
        const questions = examQuestionsMap[String(sub.exam_id)];
        if (!questions) return;

        const hasEssayQuestions = questions.some((q) => q.type === 'ESAI');
        const hasGradedDetail =
          sub.essay_detail && Object.keys(sub.essay_detail).length > 0;
        const effectiveEssayGraded = !hasEssayQuestions
          ? true
          : Boolean(sub.is_essay_graded) || Boolean(hasGradedDetail);

        const resScore = calculateExamScores(
          questions,
          sub.answers || {},
          sub.essay_detail || {},
          effectiveEssayGraded
        );

        const isChanged =
          Number(sub.pg_score) !== Number(resScore.pgScore) ||
          Number(sub.essay_score) !== Number(resScore.essayScore) ||
          Number(sub.total_score) !== Number(resScore.totalScore) ||
          Boolean(sub.is_essay_graded) !== effectiveEssayGraded;

        if (isChanged) {
          updatedCount += 1;
          updatePromises.push(
            supabase
              .from('submissions')
              .update({
                pg_score: resScore.pgScore,
                essay_score: resScore.essayScore,
                total_score: resScore.totalScore,
                is_essay_graded: effectiveEssayGraded,
              })
              .eq('id', sub.id)
          );
        }
      });

      if (updatePromises.length > 0) {
        await Promise.all(updatePromises);
      }

      showToast(
        updatedCount > 0
          ? `Berhasil menyelaraskan ${updatedCount} dari ${filteredGradeSubmissions.length} nilai siswa ke skema 60:40!`
          : `Seluruh ${filteredGradeSubmissions.length} nilai siswa sudah sesuai dengan skema 60:40.`
      );

      await loadAdminClassSubmissions();
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Gagal menghitung ulang nilai: ${err.message}`, 'error');
    } finally {
      setRecalculatingGrades(false);
    }
  };

  const computePgEssay6040 = React.useCallback((questions = [], answers = {}, essayDetail = {}, isEssayGraded = false) => {
    const qList = Array.isArray(questions) ? questions : [];
    const pgQuestions = qList.filter((q) => q.type !== 'ESAI');
    const essayQuestions = qList.filter((q) => q.type === 'ESAI');

    let pgCorrect = 0;
    pgQuestions.forEach((q) => {
      const userAns = answers?.[q.id];
      if (userAns !== undefined && userAns !== null && String(userAns).trim() !== '' && String(userAns) === String(q.correct_answer)) {
        pgCorrect += 1;
      }
    });
    const pgScore = pgQuestions.length > 0 ? Number(((pgCorrect / pgQuestions.length) * 100).toFixed(2)) : 100;

    let essayScore = 0;
    if (essayQuestions.length === 0) {
      essayScore = 100;
    } else if (essayDetail && typeof essayDetail === 'object' && Object.keys(essayDetail).length > 0) {
      const totalPts = essayQuestions.reduce((acc, q) => acc + (Number(q.points) > 0 ? Number(q.points) : 1), 0);
      const earnedPts = essayQuestions.reduce((acc, q) => {
        const raw = essayDetail[q.id];
        const num = typeof raw === 'object' && raw !== null ? Number(raw.score ?? raw.points ?? 0) : Number(raw ?? 0);
        return acc + (Number.isFinite(num) ? Math.max(0, num) : 0);
      }, 0);
      essayScore = totalPts > 0 ? Number(Math.min(100, (earnedPts / totalPts) * 100).toFixed(2)) : 0;
    }

    const hasPendingEssay = essayQuestions.length > 0 && !isEssayGraded;
    const finalScore = Number((0.6 * pgScore + 0.4 * essayScore).toFixed(2));

    return {
      pgScore,
      essayScore,
      finalScore,
      hasPendingEssay,
      statusLabel: hasPendingEssay ? 'Nilai Sementara' : 'Final',
    };
  }, []);

  const logoUrl = `${window.location.origin}/logo.png`;

  const buildPdfHeaderHtml = (subtitle) => `
    <div class="header-kop">
      <img src="${logoUrl}" alt="Logo Sekolah" class="kop-logo" onerror="this.style.display='none'" />
      <div class="kop-text">
        <h1>SMA IT RIJALUL GOD</h1>
        <p>${subtitle}</p>
      </div>
    </div>
  `;

  const sharedKopStyles = `
    .header-kop {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      border-bottom: 3px double #0f172a;
      padding-bottom: 10px;
      margin-bottom: 18px;
    }
    .kop-logo {
      width: 56px;
      height: 56px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .kop-text {
      text-align: center;
    }
    .kop-text h1 {
      margin: 0;
      font-size: 18px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #0f172a;
    }
    .kop-text p {
      margin: 4px 0 0 0;
      font-size: 12px;
      color: #475569;
    }
  `;

  const autoPrintScript = `
    <script>
      window.onload = function() {
        var imgs = document.images;
        var loaded = 0;
        if (!imgs || imgs.length === 0) {
          setTimeout(function() { window.print(); }, 250);
          return;
        }
        function checkDone() {
          loaded++;
          if (loaded >= imgs.length) {
            setTimeout(function() { window.print(); }, 250);
          }
        }
        for (var i = 0; i < imgs.length; i++) {
          if (imgs[i].complete) {
            checkDone();
          } else {
            imgs[i].onload = checkDone;
            imgs[i].onerror = checkDone;
          }
        }
      };
    </script>
  `;

  const formatIndoDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const isUserFilterSelected = Boolean(roleFilter);

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (submittingUser) return;
    setSubmittingUser(true);

    try {
      const payload = {
        name: form.name.trim(),
        username: form.username.trim(),
        password: form.password.trim(),
        role: form.role,
        class_name: form.role === 'siswa' ? form.class_name.trim().toUpperCase() : null,
        exam_number: form.role === 'siswa' ? form.exam_number.trim() : null,
      };

      let error = null;
      if (editingUserId) {
        const res = await supabase.from('users').update(payload).eq('id', editingUserId);
        error = res.error;
      } else {
        const res = await supabase.from('users').insert([payload]);
        error = res.error;
      }

      if (error) {
        showToast(`Gagal menyimpan akun: ${error.message}`, 'error');
      } else {
        showToast(editingUserId ? 'Data akun berhasil diperbarui!' : 'Akun baru berhasil ditambahkan!');
        setRoleFilter(payload.role);
        if (payload.role === 'siswa' && payload.class_name) {
          setClassFilter(payload.class_name);
        }
        setEditingUserId(null);
        setForm({ name: '', username: '', password: '', role: 'siswa', class_name: '', exam_number: '' });
        if (refreshData) await refreshData();
      }
    } finally {
      setSubmittingUser(false);
    }
  };

  const handleEditUserClick = (u) => {
    setEditingUserId(u.id);
    setForm({
      name: u.name || '',
      username: u.username || '',
      password: u.password || '',
      role: u.role || 'siswa',
      class_name: u.class_name || '',
      exam_number: u.exam_number || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteUser = async (id, name) => {
    if (!window.confirm(`Hapus akun "${name}"?`)) return;
    setDeletingUserId(id);
    try {
      const { error } = await supabase.from('users').delete().eq('id', id);
      if (error) {
        showToast(`Gagal menghapus akun: ${error.message}`, 'error');
      } else {
        setSelectedUserIds((prev) => prev.filter((item) => item !== id));
        showToast('Akun berhasil dihapus.');
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleBulkDeleteUsers = async () => {
    if (selectedUserIds.length === 0 || bulkDeletingUsers) return;
    if (
      !window.confirm(
        `PERINGATAN: Anda akan menghapus ${selectedUserIds.length} akun pengguna sekaligus secara permanen.\n\nLanjutkan hapus massal?`
      )
    ) {
      return;
    }

    setBulkDeletingUsers(true);
    try {
      const { error } = await supabase.from('users').delete().in('id', selectedUserIds);
      if (error) {
        showToast(`Gagal menghapus massal: ${error.message}`, 'error');
      } else {
        showToast(`Berhasil menghapus ${selectedUserIds.length} akun sekaligus!`);
        setSelectedUserIds([]);
        if (refreshData) await refreshData();
      }
    } finally {
      setBulkDeletingUsers(false);
    }
  };

  const downloadExcelTemplate = () => {
    const sampleData = [
      {
        no_peserta_ujian: '2026-10-001',
        nama: 'Ahmad Fauzi',
        username: '0091234561',
        password: '123',
        role: 'siswa',
        kelas: 'X-A',
      },
      {
        no_peserta_ujian: '2026-10-002',
        nama: 'Siti Aminah',
        username: '0091234562',
        password: '123',
        role: 'siswa',
        kelas: 'X-A',
      },
      {
        no_peserta_ujian: '',
        nama: 'Budi Santoso, S.Pd',
        username: 'guru_budi',
        password: '123',
        role: 'guru',
        kelas: '',
      },
      {
        no_peserta_ujian: '',
        nama: 'Kepala Sekolah',
        username: 'kepsek',
        password: '123',
        role: 'kepsek',
        kelas: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Akun');
    XLSX.writeFile(wb, 'Template_Import_Akun_Ujian.xlsx');
  };

  const handleExcelUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploadingExcel(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const data = XLSX.utils.sheet_to_json(wb.Sheets[wsname]);

        const validRoles = ['admin', 'guru', 'siswa', 'kepsek'];
        const formattedUsers = data
          .filter((row) => row.nama && row.username && row.password)
          .map((row) => {
            const rawRole = String(row.role || 'siswa').toLowerCase().trim();
            const role = validRoles.includes(rawRole) ? rawRole : 'siswa';
            const rawExamNum = row.no_peserta_ujian ?? row.no_peserta ?? row.exam_number ?? '';
            return {
              name: String(row.nama).trim(),
              username: String(row.username).trim(),
              password: String(row.password).trim(),
              role,
              class_name: role === 'siswa' ? String(row.kelas || '').trim().toUpperCase() : null,
              exam_number: role === 'siswa' && rawExamNum ? String(rawExamNum).trim() : null,
            };
          });

        if (formattedUsers.length === 0) {
          showToast('Format Excel tidak sesuai atau baris data kosong.', 'error');
          return;
        }

        const { error } = await supabase
          .from('users')
          .upsert(formattedUsers, { onConflict: 'username' });

        if (error) {
          showToast(`Gagal import Excel: ${error.message}`, 'error');
        } else {
          showToast(`Berhasil mengimport ${formattedUsers.length} akun!`);
          if (refreshData) await refreshData();
        }
      } catch (err) {
        showToast('Gagal membaca file Excel.', 'error');
      } finally {
        setUploadingExcel(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setUploadingExcel(false);
      showToast('Gagal membaca file dari perangkat.', 'error');
    };
    reader.readAsBinaryString(file);
  };

  const handleBulkPhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadingPhotos(true);
    let successCount = 0;
    let notFoundCount = 0;

    try {
      for (const file of files) {
        const baseName = file.name.replace(/\.[^/.]+$/, '').trim();
        const targetUser = users.find(
          (u) =>
            u.username.toLowerCase() === baseName.toLowerCase() ||
            (u.exam_number && u.exam_number.toLowerCase() === baseName.toLowerCase())
        );

        if (!targetUser) {
          notFoundCount += 1;
          continue;
        }

        try {
          const compressedUrl = await compressPhotoFile(file);
          const { error } = await supabase
            .from('users')
            .update({ photo_url: compressedUrl })
            .eq('id', targetUser.id);
          if (!error) successCount += 1;
        } catch (err) {}
      }

      if (successCount > 0) {
        showToast(
          `Berhasil memasang ${successCount} foto profil!${
            notFoundCount > 0 ? ` (${notFoundCount} file tidak cocok dengan username/no. peserta)` : ''
          }`
        );
        if (refreshData) await refreshData();
      } else {
        showToast('Tidak ada nama file foto yang cocok dengan username / nomor peserta akun.', 'error');
      }
    } finally {
      setUploadingPhotos(false);
      e.target.value = '';
    }
  };

  const filteredUsers = isUserFilterSelected
    ? users.filter((u) => {
        if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        if (roleFilter === 'siswa' && classFilter !== 'ALL' && u.class_name !== classFilter) return false;
        if (searchUser.trim()) {
          const q = searchUser.toLowerCase();
          const matchName = u.name?.toLowerCase().includes(q);
          const matchUser = u.username?.toLowerCase().includes(q);
          const matchExamNum = u.exam_number?.toLowerCase().includes(q);
          if (!matchName && !matchUser && !matchExamNum) return false;
        }
        return true;
      })
    : [];

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = isUserFilterSelected ? filteredUsers.length : null;
      return prev.users === nextVal ? prev : { ...prev, users: nextVal };
    });
  }, [isUserFilterSelected, filteredUsers.length]);

  const allFilteredSelected =
    filteredUsers.length > 0 && filteredUsers.every((u) => selectedUserIds.includes(u.id));

  const toggleSelectAllUsers = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredUsers.map((u) => u.id));
      setSelectedUserIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedUserIds, ...filteredUsers.map((u) => u.id)]);
      setSelectedUserIds(Array.from(merged));
    }
  };

  const toggleSelectSingleUser = (id) => {
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const openTransferExamModal = (ex) => {
    setTransferExamTarget(ex);
    setNewOwnerTeacherId(ex.teacher_id ? String(ex.teacher_id) : '');
    setKeepQuestionsAndAnswersIntact(true);
    setRecalculateSubmissionsOnTransfer(false);
  };

  const closeTransferExamModal = () => {
    if (transferringExamId) return;
    setTransferExamTarget(null);
    setNewOwnerTeacherId('');
    setKeepQuestionsAndAnswersIntact(true);
    setRecalculateSubmissionsOnTransfer(false);
  };

  const handleConfirmTransferExamOwner = async (e) => {
    e.preventDefault();
    if (!transferExamTarget || transferringExamId) return;

    if (!newOwnerTeacherId) {
      showToast('Pilih akun guru tujuan terlebih dahulu.', 'error');
      return;
    }

    if (String(transferExamTarget.teacher_id || '') === String(newOwnerTeacherId)) {
      showToast('Paket soal sudah dimiliki oleh akun guru tersebut.', 'error');
      return;
    }

    const targetTeacher = teacherUsers.find((u) => String(u.id) === String(newOwnerTeacherId));
    if (!targetTeacher) {
      showToast('Akun guru tujuan tidak ditemukan.', 'error');
      return;
    }

    setTransferringExamId(transferExamTarget.id);
    try {
      const { error: updateExamErr } = await supabase
        .from('exams')
        .update({ teacher_id: targetTeacher.id })
        .eq('id', transferExamTarget.id);

      if (updateExamErr) {
        showToast(`Gagal mengubah kepemilikan soal: ${updateExamErr.message}`, 'error');
        return;
      }

      let recalculatedCount = 0;
      if (recalculateSubmissionsOnTransfer) {
        const { data: examSubs, error: fetchSubsErr } = await supabase
          .from('submissions')
          .select('id, answers, essay_detail, is_essay_graded, pg_score, essay_score, total_score')
          .eq('exam_id', transferExamTarget.id);

        if (!fetchSubsErr && Array.isArray(examSubs) && examSubs.length > 0) {
          let sourceQuestions = Array.isArray(transferExamTarget.questions)
            ? transferExamTarget.questions
            : null;

          if (!sourceQuestions) {
            const { data: fullExam } = await supabase
              .from('exams')
              .select('questions')
              .eq('id', transferExamTarget.id)
              .single();
            if (Array.isArray(fullExam?.questions)) {
              sourceQuestions = fullExam.questions;
            }
          }

          if (sourceQuestions && sourceQuestions.length > 0) {
            const normalizedQ = normalizeQuestionsScale100(sourceQuestions);
            const hasEssayQ = normalizedQ.some((q) => q.type === 'ESAI');
            const updates = [];

            for (const sub of examSubs) {
              const hasDetail = sub.essay_detail && Object.keys(sub.essay_detail).length > 0;
              const effectiveGraded = !hasEssayQ
                ? true
                : Boolean(sub.is_essay_graded) || Boolean(hasDetail);

              const calc = calculateExamScores(
                normalizedQ,
                sub.answers || {},
                sub.essay_detail || {},
                effectiveGraded
              );

              if (
                Number(sub.pg_score) !== Number(calc.pgScore) ||
                Number(sub.essay_score) !== Number(calc.essayScore) ||
                Number(sub.total_score) !== Number(calc.totalScore) ||
                Boolean(sub.is_essay_graded) !== effectiveGraded
              ) {
                recalculatedCount += 1;
                updates.push(
                  supabase
                    .from('submissions')
                    .update({
                      pg_score: calc.pgScore,
                      essay_score: calc.essayScore,
                      total_score: calc.totalScore,
                      is_essay_graded: effectiveGraded,
                    })
                    .eq('id', sub.id)
                );
              }
            }

            if (updates.length > 0) {
              await Promise.all(updates);
            }
          }
        }
      }

      showToast(
        `Kepemilikan "${transferExamTarget.title}" dialihkan ke ${targetTeacher.name}. Soal & jawaban tetap utuh` +
          (recalculateSubmissionsOnTransfer
            ? ` (${recalculatedCount} nilai diperbarui).`
            : '.')
      );

      setTransferringExamId(null);
      closeTransferExamModal();
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Terjadi kesalahan saat mengalihkan kepemilikan: ${err.message}`, 'error');
    } finally {
      setTransferringExamId(null);
    }
  };

  const getExamScheduleMatch = (ex) => {
    const subjLower = String(ex.subject || '').trim().toLowerCase();
    const clsUpper = String(ex.target_class || '').trim().toUpperCase();

    for (const sch of schedules) {
      const slot = (sch.slots || []).find((sl) => {
        const sSubj = String(sl.subject || '').trim().toLowerCase();
        const sCls = String(sl.class_name || sl.target_class || '').trim().toUpperCase();
        return sSubj === subjLower && (!sCls || sCls === clsUpper);
      });
      if (slot) {
        return {
          exam_date: sch.exam_date,
          session: slot.session || 1,
          start_time: slot.start_time || '-',
          end_time: slot.end_time || '-',
          room: slot.room || '-',
          proctor_name: slot.proctor_name || '-',
        };
      }
    }
    return null;
  };

  const enrichedExams = exams.map((ex) => ({
    ...ex,
    scheduleMatch: getExamScheduleMatch(ex),
  }));

  const availableTokenDates = [
    ...new Set(schedules.map((s) => s.exam_date).filter(Boolean)),
  ].sort();

  const availableTokenClasses = [
    ...new Set(exams.map((e) => e.target_class).filter(Boolean)),
  ].sort();

  const availableTokenSessions = [
    ...new Set(
      schedules
        .filter((s) => !tokenDateFilter || tokenDateFilter === 'ALL' || s.exam_date === tokenDateFilter)
        .flatMap((s) =>
          (s.slots || []).map(
            (sl, i) => `Sesi ${sl.session || i + 1} (${sl.start_time || '-'} - ${sl.end_time || '-'})`
          )
        )
    ),
  ];

  const isTokenFilterSelected = Boolean(tokenDateFilter || tokenClassFilter);

  const filteredTokenExams = isTokenFilterSelected
    ? enrichedExams.filter((ex) => {
        if (tokenClassFilter && tokenClassFilter !== 'ALL' && ex.target_class !== tokenClassFilter) {
          return false;
        }
        if (tokenDateFilter && tokenDateFilter !== 'ALL') {
          if (tokenDateFilter === 'UNSCHEDULED') {
            if (ex.scheduleMatch) return false;
          } else if (ex.scheduleMatch?.exam_date !== tokenDateFilter) {
            return false;
          }
        }
        if (tokenSessionFilter !== 'ALL') {
          const slotLabel = ex.scheduleMatch
            ? `Sesi ${ex.scheduleMatch.session} (${ex.scheduleMatch.start_time} - ${ex.scheduleMatch.end_time})`
            : '';
          if (slotLabel !== tokenSessionFilter) return false;
        }
        return true;
      })
    : [];

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = isTokenFilterSelected ? filteredTokenExams.length : null;
      return prev.tokens === nextVal ? prev : { ...prev, tokens: nextVal };
    });
  }, [isTokenFilterSelected, filteredTokenExams.length]);

  const handlePrintTokenListPDF = () => {
    if (!isTokenFilterSelected) {
      showToast('Silakan pilih tanggal diujikan atau kelas terlebih dahulu sebelum mencetak PDF.', 'error');
      return;
    }
    if (filteredTokenExams.length === 0) {
      showToast('Tidak ada daftar paket soal / token pada filter saat ini untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = filteredTokenExams
      .map((ex, idx) => {
        const teacher = users.find((u) => u.id === ex.teacher_id);
        const timeText = ex.scheduleMatch
          ? `${formatIndoDate(ex.scheduleMatch.exam_date)}<br/><small>Sesi ${ex.scheduleMatch.session} (${ex.scheduleMatch.start_time} - ${ex.scheduleMatch.end_time})</small>`
          : '<em>Belum dijadwalkan</em>';

        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${ex.subject}</strong></td>
            <td>${ex.title}</td>
            <td style="text-align:center;">${ex.target_class}</td>
            <td>${teacher?.name || '-'}</td>
            <td>${timeText}</td>
            <td style="text-align:center;">${ex.duration_minutes} mnt / ${ex.questions?.length || 0} soal</td>
            <td style="text-align:center; font-family:monospace; font-size:14px; font-weight:bold; letter-spacing:1.5px; background:#fef3c7;">
              ${ex.token}
            </td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Daftar Token & Paket Soal Ujian</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #1e293b; }
          ${sharedKopStyles}
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 24px; }
          th, td { border: 1px solid #94a3b8; padding: 6px 8px; }
          th { background: #f1f5f9; text-align: center; }
          .footer { display: flex; justify-content: flex-end; font-size: 12px; margin-top: 20px; }
          .sign { text-align: center; width: 220px; }
          @media print { @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        ${buildPdfHeaderHtml('Daftar Token & Paket Soal Ujian Online (Pegangan Panitia & Pengawas)')}
        <table>
          <thead>
            <tr>
              <th>No</th>
              <th>Mata Pelajaran</th>
              <th>Judul Paket Ujian</th>
              <th>Kelas</th>
              <th>Guru Pembuat</th>
              <th>Waktu Diujikan</th>
              <th>Durasi & Soal</th>
              <th>Token Ujian</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="footer">
          <div class="sign">
            <p>Panitia Ujian Sekolah,</p>
            <br/><br/><br/>
            <p><strong><u>Administrator Ujian</u></strong></p>
          </div>
        </div>
        ${autoPrintScript}
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleDeleteExam = async (ex) => {
    if (!window.confirm(`Hapus paket soal "${ex.title}" beserta seluruh nilai terkait?`)) return;
    setDeletingExamId(ex.id);
    try {
      await supabase.from('submissions').delete().eq('exam_id', ex.id);
      const { error } = await supabase.from('exams').delete().eq('id', ex.id);
      if (error) {
        showToast(`Gagal menghapus paket ujian: ${error.message}`, 'error');
      } else {
        showToast('Paket ujian berhasil dihapus.');
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingExamId(null);
    }
  };

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = isGradeClassSelected ? filteredGradeSubmissions.length : null;
      return prev.grades === nextVal ? prev : { ...prev, grades: nextVal };
    });
  }, [isGradeClassSelected, filteredGradeSubmissions.length]);

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = liveExamFilter
        ? submissions.filter((s) =>
            liveExamFilter === 'ALL' ? true : String(s.exam_id) === String(liveExamFilter)
          ).length
        : null;
      return prev.live === nextVal ? prev : { ...prev, live: nextVal };
    });
  }, [liveExamFilter, submissions]);

  useEffect(() => {
    setTabCounts((prev) => {
      const nextVal = beritaDateFilter
        ? schedules.filter((sch) =>
            beritaDateFilter === 'ALL' ? true : sch.exam_date === beritaDateFilter
          ).length
        : null;
      return prev.berita_acara === nextVal ? prev : { ...prev, berita_acara: nextVal };
    });
  }, [beritaDateFilter, schedules]);

  const exportAllGradesToExcel = () => {
    if (!isGradeClassSelected) {
      showToast('Silakan pilih kelas terlebih dahulu sebelum mengunduh rekap nilai.', 'error');
      return;
    }
    if (filteredGradeSubmissions.length === 0) {
      showToast('Tidak ada data nilai pada filter yang dipilih.', 'error');
      return;
    }

    const sortedList = [...filteredGradeSubmissions].sort((a, b) => {
      const stuA = users.find((u) => String(u.id) === String(a.student_id));
      const stuB = users.find((u) => String(u.id) === String(b.student_id));
      const clsCompare = (stuA?.class_name || '').localeCompare(stuB?.class_name || '');
      if (clsCompare !== 0) return clsCompare;
      return (stuA?.name || '').localeCompare(stuB?.name || '');
    });

    const rows = sortedList.map((sub, idx) => {
      const stu = users.find((u) => String(u.id) === String(sub.student_id));
      const ex = exams.find((e) => String(e.id) === String(sub.exam_id));
      return {
        No: idx + 1,
        No_Peserta: stu?.exam_number || '-',
        NISN_Username: stu?.username || '-',
        Nama_Siswa: stu?.name || '-',
        Kelas: stu?.class_name || '-',
        Mata_Pelajaran: ex?.subject || '-',
        Judul_Ujian: ex?.title || '-',
        Skor_Auto: sub.pg_score,
        Skor_Esai: sub.essay_score,
        Nilai_Akhir: sub.total_score,
        Status_Nilai: sub.is_essay_graded ? 'Final' : 'Nilai Sementara',
        Status_Ujian: sub.status === 'terminated' ? 'Dihentikan (Pelanggaran)' : 'Selesai',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Nilai_Admin');
    XLSX.writeFile(wb, `Rekap_Nilai_${gradeClassFilter}_${gradeSubjectFilter}.xlsx`);
    showToast(`Berhasil mengunduh ${rows.length} baris rekap nilai!`);
  };

  const handlePrintRecapPDF = () => {
    if (!isGradeClassSelected) {
      showToast('Silakan pilih kelas terlebih dahulu sebelum mencetak PDF rekap nilai.', 'error');
      return;
    }
    if (filteredGradeSubmissions.length === 0) {
      showToast('Tidak ada data nilai pada filter yang dipilih untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const sorted = [...filteredGradeSubmissions].sort((a, b) => {
      const stuA = users.find((u) => String(u.id) === String(a.student_id));
      const stuB = users.find((u) => String(u.id) === String(b.student_id));
      return (stuA?.class_name || '').localeCompare(stuB?.class_name || '') || (stuA?.name || '').localeCompare(stuB?.name || '');
    });

    const rowsHtml = sorted
      .map((sub, idx) => {
        const stu = users.find((u) => String(u.id) === String(sub.student_id));
        const ex = exams.find((e) => String(e.id) === String(sub.exam_id));
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${stu?.exam_number || stu?.username || '-'}</td>
            <td>${stu?.name || '-'}</td>
            <td style="text-align:center;">${stu?.class_name || '-'}</td>
            <td>${ex?.subject || '-'}</td>
            <td>${ex?.title || '-'}</td>
            <td style="text-align:center;">${sub.pg_score}</td>
            <td style="text-align:center;">${sub.essay_score}</td>
            <td style="text-align:center; font-weight:bold;">${sub.total_score}</td>
            <td style="text-align:center;">${sub.is_essay_graded ? 'Final' : 'Nilai Sementara'}</td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rekap Nilai Seluruh Mapel - Admin</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #1e293b; }
          ${sharedKopStyles}
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 24px; }
          th, td { border: 1px solid #94a3b8; padding: 6px 8px; }
          th { background: #f1f5f9; text-align: center; }
          .footer { display: flex; justify-content: flex-end; font-size: 12px; margin-top: 20px; }
          .sign { text-align: center; width: 220px; }
          @media print { @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        ${buildPdfHeaderHtml(`Rekapitulasi Nilai Ujian Online (Kelas: ${gradeClassFilter} | Mapel: ${gradeSubjectFilter})`)}
        <table>
          <thead>
            <tr>
              <th>No</th>
              <th>No. Peserta</th>
              <th>Nama Siswa</th>
              <th>Kelas</th>
              <th>Mata Pelajaran</th>
              <th>Judul Ujian</th>
              <th>Auto</th>
              <th>Esai</th>
              <th>Nilai</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="footer">
          <div class="sign">
            <p>Panitia Ujian Sekolah,</p>
            <br/><br/><br/>
            <p><strong><u>Administrator Ujian</u></strong></p>
          </div>
        </div>
        ${autoPrintScript}
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Total Akun Terdaftar</p>
            <p className="text-xl font-extrabold text-slate-800">{adminStats.totalStudents} Siswa</p>
            <p className="text-[11px] text-slate-400">{adminStats.totalStaff} Guru / Kepsek / Admin</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Paket Soal & Jadwal</p>
            <p className="text-xl font-extrabold text-slate-800">{adminStats.totalExams} Paket Soal</p>
            <p className="text-[11px] text-slate-400">{adminStats.totalSchedules} Hari Ujian Terjadwal</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Pelanggaran & Ulang</p>
            <p className="text-xl font-extrabold text-rose-600">{adminStats.terminatedCount} Dihentikan</p>
            <p className="text-[11px] text-slate-400">{adminStats.retakeAllowedCount} Izin Ulang Aktif</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Nilai Masuk & Rata-Rata</p>
            <p className="text-xl font-extrabold text-emerald-700">{adminStats.totalSubmissions} Lembar</p>
            <p className="text-[11px] text-slate-400">Rata-rata global: {adminStats.avgScore}</p>
          </div>
        </div>
      </div>

      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton
          active={tab === 'users'}
          onClick={() => setTab('users')}
          icon={<Users className="w-4 h-4" />}
          label={tabCounts.users === null ? 'Kelola Akun' : `Kelola Akun (${tabCounts.users})`}
        />
        <TabButton
          active={tab === 'schedules'}
          onClick={() => setTab('schedules')}
          icon={<Calendar className="w-4 h-4" />}
          label={tabCounts.schedules === null ? 'Jadwal Ujian' : `Jadwal Ujian (${tabCounts.schedules})`}
        />
        <TabButton
          active={tab === 'tokens'}
          onClick={() => setTab('tokens')}
          icon={<KeyRound className="w-4 h-4" />}
          label={tabCounts.tokens === null ? 'Token & Paket Soal' : `Token & Paket Soal (${tabCounts.tokens})`}
        />
        <TabButton
          active={tab === 'live'}
          onClick={() => setTab('live')}
          icon={<Activity className="w-4 h-4" />}
          label={tabCounts.live === null ? 'Live Monitoring & Izin Ulang' : `Live Monitoring & Izin Ulang (${tabCounts.live})`}
        />
        <TabButton
          active={tab === 'grades'}
          onClick={() => setTab('grades')}
          icon={<Award className="w-4 h-4" />}
          label={tabCounts.grades === null ? 'Lihat Nilai' : `Lihat Nilai (${tabCounts.grades})`}
        />
        <TabButton
          active={tab === 'berita_acara'}
          onClick={() => setTab('berita_acara')}
          icon={<FileText className="w-4 h-4" />}
          label={tabCounts.berita_acara === null ? 'Berita Acara & Absensi' : `Berita Acara & Absensi (${tabCounts.berita_acara})`}
        />
        <TabButton
          active={tab === 'login_history'}
          onClick={() => setTab('login_history')}
          icon={<History className="w-4 h-4" />}
          label={tabCounts.login_history === null ? 'Riwayat Login' : `Riwayat Login (${tabCounts.login_history})`}
        />
        <TabButton
          active={tab === 'erapor'}
          onClick={() => setTab('erapor')}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          label="e-Rapor Dinas"
        />
      </div>

      {tab === 'users' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-800 flex items-center gap-2 text-base">
                <UserPlus className="w-5 h-5 text-indigo-600" />
                <span>{editingUserId ? 'Edit Data Akun Pengguna' : 'Tambah Akun Pengguna Baru'}</span>
              </h2>
              {editingUserId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingUserId(null);
                    setForm({ name: '', username: '', password: '', role: 'siswa', class_name: '', exam_number: '' });
                  }}
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSaveUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="text"
                required
                placeholder="Nama Lengkap"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Username / NISN"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
              >
                <option value="siswa">Siswa</option>
                <option value="guru">Guru</option>
                <option value="kepsek">Kepala Sekolah</option>
                <option value="admin">Admin</option>
              </select>

              {form.role === 'siswa' ? (
                <>
                  <input
                    type="text"
                    required
                    placeholder="Kelas (cth: X-A)"
                    value={form.class_name}
                    onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                  <input
                    type="text"
                    placeholder="No. Peserta Ujian"
                    value={form.exam_number}
                    onChange={(e) => setForm({ ...form, exam_number: e.target.value })}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </>
              ) : (
                <div className="lg:col-span-2 flex items-center text-xs text-slate-400 px-2">
                  *Kelas & No. Peserta khusus akun Siswa
                </div>
              )}

              <button
                type="submit"
                disabled={submittingUser}
                className="sm:col-span-2 lg:col-span-6 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold py-2.5 px-4 rounded-xl text-sm transition inline-flex items-center justify-center gap-2"
              >
                {submittingUser && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>
                  {submittingUser
                    ? 'Menyimpan Data Akun...'
                    : editingUserId
                    ? 'Simpan Perubahan Akun'
                    : 'Simpan Akun Baru'}
                </span>
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Import Massal Akun via Excel (.xlsx)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Kolom template: <b>no_peserta_ujian</b>, <b>nama</b>, <b>username</b>, <b>password</b>, <b>role</b> (siswa/guru/kepsek/admin), dan <b>kelas</b>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadExcelTemplate}
                  className="px-3.5 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Template Excel</span>
                </button>
                <label
                  className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 transition ${
                    uploadingExcel
                      ? 'bg-emerald-400 cursor-wait'
                      : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'
                  }`}
                >
                  {uploadingExcel ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingExcel ? 'Mengupload & Memproses...' : 'Upload File Excel'}</span>
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    disabled={uploadingExcel}
                    onChange={handleExcelUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Camera className="w-4 h-4 text-indigo-600" />
                  <span>Upload Massal Pas Foto Siswa / Guru</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Beri nama file foto sesuai <b>username</b> atau <b>no_peserta_ujian</b> (misal: <code>0091234561.jpg</code>), lalu pilih banyak file sekaligus.
                </p>
              </div>
              <div>
                <label
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    uploadingPhotos
                      ? 'bg-indigo-400 cursor-wait'
                      : 'bg-indigo-600 hover:bg-indigo-700 cursor-pointer'
                  }`}
                >
                  {uploadingPhotos ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingPhotos ? 'Mengompresi & Mengupload Foto...' : 'Pilih Banyak File Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingPhotos}
                    onChange={handleBulkPhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setClassFilter('ALL');
                    setSelectedUserIds([]);
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold outline-none transition ${
                    !isUserFilterSelected
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <option value="">-- Pilih Role Akun Terlebih Dahulu --</option>
                  <option value="siswa">Siswa ({users.filter((u) => u.role === 'siswa').length})</option>
                  <option value="guru">Guru ({users.filter((u) => u.role === 'guru').length})</option>
                  <option value="kepsek">Kepala Sekolah ({users.filter((u) => u.role === 'kepsek').length})</option>
                  <option value="admin">Admin ({users.filter((u) => u.role === 'admin').length})</option>
                  <option value="ALL">Tampilkan Semua Role ({users.length})</option>
                </select>

                {isUserFilterSelected && roleFilter === 'siswa' && (
                  <select
                    value={classFilter}
                    onChange={(e) => {
                      setClassFilter(e.target.value);
                      setSelectedUserIds([]);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
                  >
                    <option value="ALL">Semua Kelas Siswa</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        Kelas {cls}
                      </option>
                    ))}
                  </select>
                )}

                {isUserFilterSelected && (
                  <input
                    type="text"
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    placeholder="Cari nama / NISN / no. peserta..."
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs w-52"
                  />
                )}
              </div>

              {isUserFilterSelected && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedUserIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeletingUsers}
                      onClick={handleBulkDeleteUsers}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
                    >
                      {bulkDeletingUsers ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                      <span>
                        {bulkDeletingUsers
                          ? 'Menghapus Terpilih...'
                          : `Hapus Terpilih (${selectedUserIds.length})`}
                      </span>
                    </button>
                  )}

                  {filteredUsers.some((u) => u.role === 'siswa') && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetStudents = filteredUsers.filter((u) => u.role === 'siswa');
                        if (targetStudents.length === 0) {
                          showToast('Tidak ada akun siswa pada filter saat ini untuk dicetak kartunya.', 'error');
                          return;
                        }
                        setExamCardModal({
                          students: targetStudents,
                          title: classFilter !== 'ALL' ? `Kelas ${classFilter}` : 'Semua Kelas Terfilter',
                        });
                      }}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Cetak Kartu Ujian ({filteredUsers.filter((u) => u.role === 'siswa').length} Siswa)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {!isUserFilterSelected ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Silakan Pilih Role Akun Terlebih Dahulu
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik dropdown <strong>"-- Pilih Role Akun Terlebih Dahulu --"</strong> di atas (misal: <b>Siswa</b> lalu pilih kelas, atau <b>Guru</b>) untuk memuat daftar akun.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 w-10 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer relative">
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAllUsers}
                            title="Pilih Semua Akun di Halaman Ini"
                            className="peer appearance-none w-[18px] h-[18px] rounded-[6px] border-[1.5px] border-slate-400 bg-white checked:bg-indigo-600 checked:border-indigo-600 hover:border-indigo-500 transition-all cursor-pointer"
                          />
                          <svg
                            className="w-3 h-3 text-white pointer-events-none hidden peer-checked:block absolute"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="3.5 8.5 6.5 11.5 12.5 4.5" />
                          </svg>
                        </label>
                      </th>
                      <th className="px-4 py-3">Nama & No. Peserta</th>
                      <th className="px-4 py-3">Username</th>
                      <th className="px-4 py-3">Password</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => {
                      const isChecked = selectedUserIds.includes(u.id);
                      const isSelf = currentUser?.id === u.id;
                      return (
                        <tr key={u.id} className={isChecked ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                          <td className="px-4 py-3 text-center">
                            <label className="inline-flex items-center justify-center cursor-pointer relative">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectSingleUser(u.id)}
                                className="peer appearance-none w-[18px] h-[18px] rounded-[6px] border-[1.5px] border-slate-300 bg-white checked:bg-indigo-600 checked:border-indigo-600 hover:border-indigo-400 transition-all cursor-pointer"
                              />
                              <svg
                                className="w-3 h-3 text-white pointer-events-none hidden peer-checked:block absolute"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <polyline points="3.5 8.5 6.5 11.5 12.5 4.5" />
                              </svg>
                            </label>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {u.photo_url ? (
                                <img src={u.photo_url} alt={u.name} className="w-8 h-8 rounded-full object-cover border" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
                                  {u.name?.charAt(0)}
                                </div>
                              )}
                              <div>
                                <p className="font-bold text-slate-800">{u.name}</p>
                                {u.role === 'siswa' && (
                                  <p className="text-[11px] font-mono text-indigo-600">
                                    No. Peserta: {u.exam_number || '-'}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{u.username}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">{u.password}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                                u.role === 'admin'
                                  ? 'bg-rose-100 text-rose-700'
                                  : u.role === 'kepsek'
                                  ? 'bg-purple-100 text-purple-700'
                                  : u.role === 'guru'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-indigo-100 text-indigo-700'
                              }`}
                            >
                              {u.role === 'kepsek' ? 'Kepala Sekolah' : u.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-bold">{u.class_name || '-'}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {!isSelf && onImpersonateUser && (
                                <button
                                  type="button"
                                  onClick={() => onImpersonateUser(u)}
                                  title={`Masuk sebagai ${u.name}`}
                                  className="px-2 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Masuk</span>
                                </button>
                              )}
                              {u.role === 'siswa' && (
                                <button
                                  type="button"
                                  onClick={() => setExamCardModal({ students: [u], title: u.name })}
                                  title="Cetak Kartu Ujian Siswa Ini"
                                  className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleEditUserClick(u)}
                                title="Edit Akun"
                                className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingUserId === u.id}
                                onClick={() => handleDeleteUser(u.id, u.name)}
                                title="Hapus Akun"
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-50"
                              >
                                {deletingUserId === u.id ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan="7" className="text-center py-8 text-slate-400">
                          Tidak ada akun yang cocok dengan filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'schedules' && (
        <AdminScheduleSection
          schedules={schedules}
          users={users}
          refreshData={refreshData}
          showToast={showToast}
          onScheduleCountChange={(count) =>
            setTabCounts((prev) => (prev.schedules === count ? prev : { ...prev, schedules: count }))
          }
        />
      )}

      {tab === 'tokens' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">Daftar Paket Soal & Token Ujian</h2>
                <p className="text-xs text-slate-500">
                  Pilih tanggal pelaksanaan ujian atau kelas terlebih dahulu untuk menampilkan daftar paket soal, pemilik guru, dan token.
                </p>
              </div>
              {isTokenFilterSelected && (
                <button
                  type="button"
                  onClick={handlePrintTokenListPDF}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak PDF Daftar Token ({filteredTokenExams.length})</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  1. Pilih Tanggal Diujikan (Wajib)
                </label>
                <select
                  value={tokenDateFilter}
                  onChange={(e) => {
                    setTokenDateFilter(e.target.value);
                    setTokenSessionFilter('ALL');
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold outline-none transition ${
                    !isTokenFilterSelected
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <option value="">-- Pilih Tanggal Diujikan --</option>
                  {availableTokenDates.map((dt) => (
                    <option key={dt} value={dt}>
                      {formatIndoDate(dt)}
                    </option>
                  ))}
                  <option value="UNSCHEDULED">Belum Masuk Jadwal</option>
                  <option value="ALL">Semua Tanggal ({exams.length})</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  2. Atau Pilih Kelas Tujuan
                </label>
                <select
                  value={tokenClassFilter}
                  onChange={(e) => setTokenClassFilter(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold outline-none transition ${
                    !isTokenFilterSelected
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <option value="">-- Pilih Kelas --</option>
                  {availableTokenClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Kelas {cls}
                    </option>
                  ))}
                  <option value="ALL">Semua Kelas</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  3. Filter Sesi / Jam Ujian
                </label>
                <select
                  disabled={!isTokenFilterSelected}
                  value={tokenSessionFilter}
                  onChange={(e) => setTokenSessionFilter(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold ${
                    !isTokenFilterSelected
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  {!isTokenFilterSelected ? (
                    <option value="ALL">Pilih tanggal atau kelas dulu...</option>
                  ) : (
                    <>
                      <option value="ALL">Semua Sesi & Waktu</option>
                      {availableTokenSessions.map((sessLabel) => (
                        <option key={sessLabel} value={sessLabel}>
                          {sessLabel}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>
            </div>
          </div>

          {!isTokenFilterSelected ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <KeyRound className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Silakan Pilih Tanggal Diujikan atau Kelas Terlebih Dahulu
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik dropdown <strong>"-- Pilih Tanggal Diujikan --"</strong> atau <strong>"-- Pilih Kelas --"</strong> di atas untuk memuat daftar paket soal beserta token ujiannya.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">No</th>
                      <th className="px-4 py-3">Mata Pelajaran & Paket Ujian</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Pemilik (Guru)</th>
                      <th className="px-4 py-3">Waktu Diujikan</th>
                      <th className="px-4 py-3">Durasi / Soal</th>
                      <th className="px-4 py-3 text-center">Token Ujian</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTokenExams.map((ex, idx) => {
                      const teacher = users.find((u) => String(u.id) === String(ex.teacher_id));
                      return (
                        <tr key={ex.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 text-center text-xs font-bold text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-3">
                            <span className="text-[11px] font-bold text-indigo-600 uppercase block">{ex.subject}</span>
                            <span className="font-bold text-slate-800 text-xs sm:text-sm">{ex.title}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-lg">
                              {ex.target_class}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 font-semibold">
                            {teacher?.name || <span className="text-rose-600 italic">Belum terhubung</span>}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {ex.scheduleMatch ? (
                              <div>
                                <p className="font-bold text-slate-800">{formatIndoDate(ex.scheduleMatch.exam_date)}</p>
                                <p className="text-indigo-600 font-semibold">
                                  Sesi {ex.scheduleMatch.session} ({ex.scheduleMatch.start_time} - {ex.scheduleMatch.end_time})
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Belum terjadwal</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {ex.duration_minutes} Menit • <b>{ex.questions?.length || 0}</b> Soal
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="px-3 py-1 bg-amber-100 border border-amber-300 text-amber-950 font-mono font-extrabold rounded-lg text-sm tracking-widest">
                              {ex.token}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                              <button
                                type="button"
                                onClick={() => openTransferExamModal(ex)}
                                title="Ubah Kepemilikan Soal ke Akun Guru Lain (Soal & Jawaban Tetap Aman)"
                                className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Ubah Guru</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setCloningExam(ex)}
                                title="Duplikat Paket Ujian"
                                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>Duplikat</span>
                              </button>
                              <button
                                type="button"
                                disabled={deletingExamId === ex.id}
                                onClick={() => handleDeleteExam(ex)}
                                title="Hapus Paket Ujian"
                                className="p-1.5 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white rounded-lg disabled:opacity-50 transition"
                              >
                                {deletingExamId === ex.id ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredTokenExams.length === 0 && (
                      <tr>
                        <td colSpan="8" className="text-center py-8 text-slate-400">
                          Tidak ada paket ujian / token pada filter waktu atau kelas yang dipilih.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'live' && (
        <LiveMonitoringPanel
          exams={exams}
          schedules={schedules}
          users={users}
          submissions={submissions}
          currentUser={currentUser}
          refreshData={refreshData}
          showToast={showToast}
          allowFinishDisconnected={true}
          scoreFormulaMode="60_40_pg_first"
          computePgEssay6040={computePgEssay6040}
        />
      )}

      {tab === 'grades' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">Lihat Nilai & Grafik Analisis Ujian</h2>
                <p className="text-xs text-slate-500">
                  Pilih kelas terlebih dahulu untuk menampilkan grafik sebaran nilai, daftar nilai, dan ekspor PDF / Excel.
                </p>
              </div>
             
              {isGradeClassSelected && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={recalculatingGrades || filteredGradeSubmissions.length === 0}
                    onClick={handleRecalculateClassGrades}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm transition"
                    title="Hitung ulang nilai lama agar mengikuti skema skala 100 & bobot 60% Objektif + 40% Esai"
                  >
                    <RefreshCw className={`w-4 h-4 ${recalculatingGrades ? 'animate-spin' : ''}`} />
                    <span>
                      {recalculatingGrades ? 'Menghitung Ulang...' : 'Hitung Ulang (60:40)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintRecapPDF}
                    className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak PDF Rekap</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportAllGradesToExcel}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Download Excel ({filteredGradeSubmissions.length})</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  1. Pilih Kelas Tujuan (Wajib)
                </label>
                <select
                  value={gradeClassFilter}
                  onChange={(e) => {
                    setGradeClassFilter(e.target.value);
                    setGradeSubjectFilter('ALL');
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                    !isGradeClassSelected
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <option value="">-- Pilih Kelas Terlebih Dahulu --</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Kelas {cls}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  2. Filter Mata Pelajaran
                </label>
                <select
                  disabled={!isGradeClassSelected}
                  value={gradeSubjectFilter}
                  onChange={(e) => setGradeSubjectFilter(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                    !isGradeClassSelected
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  {!isGradeClassSelected ? (
                    <option value="ALL">Pilih kelas terlebih dahulu...</option>
                  ) : (
                    <>
                      <option value="ALL">Semua Mata Pelajaran (Kelas {gradeClassFilter})</option>
                      {availableGradeClassSubjects.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  3. Standar KKM Ketuntasan (Aktif: {gradeKkmThreshold})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    disabled={!isGradeClassSelected}
                    value={kkmDraftInput}
                    onChange={(e) => setKkmDraftInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && isGradeClassSelected) {
                        e.preventDefault();
                        handleSaveKkmThreshold();
                      }
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                      !isGradeClassSelected
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 text-indigo-700 bg-white'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={!isGradeClassSelected}
                    onClick={handleSaveKkmThreshold}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-bold shrink-0 transition ${
                      !isGradeClassSelected
                        ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                    }`}
                  >
                    Simpan KKM
                  </button>
                </div>
              </div>
            </div>
          </div>

          {!isGradeClassSelected ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <Award className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Silakan Pilih Kelas Terlebih Dahulu
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik dropdown <strong>"-- Pilih Kelas Terlebih Dahulu --"</strong> pada bagian filter di atas untuk menampilkan grafik analisis & rekap nilai siswa kelas tersebut.
              </p>
            </div>
          ) : loadingAdminGrades ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
              <RefreshCw className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600">
                Menarik data nilai seluruh mata pelajaran Kelas {gradeClassFilter}...
              </p>
            </div>
          ) : (
            <>
              <GradeAnalyticsPanel
                filteredSubmissions={filteredGradeSubmissions}
                allSubmissions={submissions || fetchedAdminSubmissions}
                users={users}
                exams={exams}
                selectedClass={gradeClassFilter}
                selectedSubject={gradeSubjectFilter}
                kkm={gradeKkmThreshold}
              />

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <tr>
                        <th className="px-4 py-3">Siswa & No. Peserta</th>
                        <th className="px-4 py-3">Kelas</th>
                        <th className="px-4 py-3">Mata Pelajaran & Ujian</th>
                        <th className="px-4 py-3">Skor Auto / Esai</th>
                        <th className="px-4 py-3">Nilai Akhir</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredGradeSubmissions.map((sub) => {
                        const stu = users.find((u) => String(u.id) === String(sub.student_id));
                        const ex = exams.find((e) => String(e.id) === String(sub.exam_id));
                        return (
                          <tr key={sub.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3.5">
                              <p className="font-bold text-slate-800">{stu?.name || '-'}</p>
                              <p className="text-[11px] text-slate-500">No. Peserta: {stu?.exam_number || stu?.username || '-'}</p>
                            </td>
                            <td className="px-4 py-3.5 text-xs font-bold text-slate-700">{stu?.class_name || '-'}</td>
                            <td className="px-4 py-3.5">
                              <span className="text-[11px] font-bold text-indigo-600 uppercase block">{ex?.subject}</span>
                              <span className="text-slate-700 text-xs">{ex?.title}</span>
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              Auto: <b>{sub.pg_score}</b> | Esai: <b>{sub.essay_score}</b>
                            </td>
                            <td className="px-4 py-3.5 font-extrabold text-indigo-700 text-base">{sub.total_score}</td>
                            <td className="px-4 py-3.5">
                              {sub.is_essay_graded ? (
                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-[11px] font-bold">
                                  Final
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[11px] font-bold">
                                  Nilai Sementara
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredGradeSubmissions.length === 0 && (
                        <tr>
                          <td colSpan="6" className="text-center py-8 text-slate-400">
                            Tidak ada data nilai ujian pada kelas <b>{gradeClassFilter}</b> dengan filter yang dipilih.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName="Panitia Ujian"
          showToast={showToast}
        />
      )}

      {tab === 'login_history' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">Riwayat Login Masuk Sistem</h2>
                <p className="text-xs text-slate-500">
                  Catatan waktu masuk akun ke sistem (khusus riwayat login, bukan riwayat aksi). Pilih role terlebih dahulu.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingLoginHistory}
                onClick={loadLoginHistory}
                className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLoginHistory ? 'animate-spin' : ''}`} />
                <span>{loadingLoginHistory ? 'Memuat...' : 'Muat Ulang'}</span>
              </button>
            </div>

            {loginHistoryUnavailable && (
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Tabel <code>login_logs</code> belum tersedia — menampilkan waktu login terakhir (<code>last_login_at</code>) dari data pengguna.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={loginRoleFilter}
                onChange={(e) => setLoginRoleFilter(e.target.value)}
                className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none transition ${
                  !isLoginRoleFilterSelected
                    ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                    : 'border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <option value="">-- Pilih Role Terlebih Dahulu --</option>
                <option value="siswa">Siswa</option>
                <option value="guru">Guru</option>
                <option value="kepsek">Kepala Sekolah</option>
                <option value="admin">Admin</option>
                <option value="ALL">Semua Role</option>
              </select>

              {isLoginRoleFilterSelected && (
                <input
                  type="text"
                  value={loginSearch}
                  onChange={(e) => setLoginSearch(e.target.value)}
                  placeholder="Cari nama / username / kelas..."
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm w-full sm:w-64"
                />
              )}
            </div>
          </div>

          {!isLoginRoleFilterSelected ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <History className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Silakan Pilih Role Terlebih Dahulu
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pilih role pada dropdown di atas (<strong>Siswa</strong>, <strong>Guru</strong>, <strong>Kepala Sekolah</strong>, atau <strong>Admin</strong>) untuk melihat riwayat masuk sistem.
              </p>
            </div>
          ) : loadingLoginHistory ? (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600">Memuat riwayat login...</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">No</th>
                      <th className="px-4 py-3">Pengguna</th>
                      <th className="px-4 py-3">Username</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Waktu Login</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLoginHistory.map((item, idx) => {
                      const dt = item.logged_in_at ? new Date(item.logged_in_at) : null;
                      const formattedTime =
                        dt && !Number.isNaN(dt.getTime())
                          ? dt.toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })
                          : '-';

                      return (
                        <tr key={item.id || idx} className="hover:bg-slate-50">
                          <td className="px-4 py-3 text-center text-xs font-bold text-slate-400">{idx + 1}</td>
                          <td className="px-4 py-3 font-bold text-slate-800">{item.userName}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.username || '-'}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                                item.effectiveRole === 'admin'
                                  ? 'bg-rose-100 text-rose-700'
                                  : item.effectiveRole === 'kepsek'
                                  ? 'bg-purple-100 text-purple-700'
                                  : item.effectiveRole === 'guru'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-indigo-100 text-indigo-700'
                              }`}
                            >
                              {item.effectiveRole === 'kepsek' ? 'Kepala Sekolah' : item.effectiveRole}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-bold text-slate-700">{item.className}</td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700">{formattedTime}</td>
                        </tr>
                      );
                    })}
                    {filteredLoginHistory.length === 0 && (
                      <tr>
                        <td colSpan="6" className="text-center py-8 text-slate-400 text-xs">
                          Belum ada riwayat login untuk role yang dipilih.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 8: E-RAPOR DINAS */}
      {tab === 'erapor' && (
        <ERaporDinasPanel
          currentUser={currentUser}
          users={users}
          exams={exams}
          submissions={submissions}
          showToast={showToast}
        />
      )}

      {transferExamTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5" />
                <h3 className="font-bold text-sm sm:text-base">Ubah Kepemilikan Paket Soal</h3>
              </div>
              <button
                type="button"
                disabled={Boolean(transferringExamId)}
                onClick={closeTransferExamModal}
                className="text-white/80 hover:text-white text-xs font-bold px-2 py-1 rounded-lg"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleConfirmTransferExamOwner} className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs space-y-1">
                <p className="text-[11px] font-bold uppercase text-indigo-600">
                  {transferExamTarget.subject || 'Mata Pelajaran'} • Kelas {transferExamTarget.target_class || '-'}
                </p>
                <p className="font-extrabold text-slate-800 text-sm">{transferExamTarget.title}</p>
                <p className="text-slate-600">
                  Pemilik saat ini:{' '}
                  <b>
                    {users.find((u) => String(u.id) === String(transferExamTarget.teacher_id))?.name ||
                      'Belum terhubung'}
                  </b>{' '}
                  • Jumlah soal: <b>{transferExamTarget.questions?.length || 0}</b>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Pilih Akun Guru Pemilik Baru
                </label>
                <select
                  required
                  value={newOwnerTeacherId}
                  onChange={(e) => setNewOwnerTeacherId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
                >
                  <option value="">-- Pilih Guru Tujuan --</option>
                  {teacherUsers.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.username})
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 space-y-2.5 text-xs text-slate-700">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepQuestionsAndAnswersIntact}
                    onChange={(e) => setKeepQuestionsAndAnswersIntact(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600"
                  />
                  <span>
                    <b>Pertahankan butir soal, kunci jawaban, & jawaban siswa yang sudah masuk</b> (hanya memperbarui relasi kepemilikan paket soal di database tanpa menghapus atau mengacak ulang soal/jawaban).
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1 border-t border-amber-200/70">
                  <input
                    type="checkbox"
                    checked={recalculateSubmissionsOnTransfer}
                    onChange={(e) => setRecalculateSubmissionsOnTransfer(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600"
                  />
                  <span>
                    <b>Sinkronkan ulang skor nilai siswa yang sudah masuk</b> berdasarkan soal & kunci jawaban yang tersimpan (opsional; biarkan nonaktif jika nilai siswa sudah sesuai dan ingin menghemat query database).
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={Boolean(transferringExamId)}
                  onClick={closeTransferExamModal}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={Boolean(transferringExamId) || !newOwnerTeacherId}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm"
                >
                  {transferringExamId && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>
                    {transferringExamId ? 'Mengalihkan Kepemilikan...' : 'Simpan Kepemilikan Baru'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {examCardModal && (
        <ExamCardModal
          students={examCardModal.students}
          title={examCardModal.title}
          onClose={() => setExamCardModal(null)}
        />
      )}

      {cloningExam && (
        <CloneExamModal
          sourceExam={cloningExam}
          onClose={() => setCloningExam(null)}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}
    </div>
  );
}
```[cite: 17, 19]

Jika ingin membatasi akses edit nilai/wali kelas khusus untuk peran tertentu atau menambahkan tombol ekspor rekap satu kelas sekaligus di `ERaporDinasPanel.jsx`, beri tahu saja agar bisa disesuaikan.
