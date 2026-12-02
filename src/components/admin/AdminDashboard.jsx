import React, { useState, useMemo, useCallback } from 'react';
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
import CloneExamModal from '../shared/CloneExamModal';
import LiveMonitoringPanel from '../shared/LiveMonitoringPanel';
import BeritaAcaraAttendancePanel from '../shared/BeritaAcaraAttendancePanel';
import GradesAndCorrectionPanel from './GradesAndCorrectionPanel';
import AdminScheduleSection from '../admin/AdminScheduleSection';

const EMPTY_FORM = {
  id: null,
  title: '',
  subject: '',
  target_class: '',
  duration_minutes: 60,
  token: '',
};

export default function TeacherDashboard({
  currentUser,
  exams = [],
  submissions = [],
  users = [],
  schedules = [],
  refreshData,
  showToast,
}) {
  // Tab utama: exams (Bank Soal & Buat Paket) | all_schedules | proctor_schedules | live | grades | berita_acara
  const [tab, setTab] = useState('exams');

  // State Gabungan Bank Soal & Buat/Edit Paket Ujian
  const [isEditingExam, setIsEditingExam] = useState(false);
  const [examForm, setExamForm] = useState(EMPTY_FORM);
  const [questions, setQuestions] = useState([]);
  const [savingExam, setSavingExam] = useState(false);
  const [loadingExamId, setLoadingExamId] = useState(null);
  const [deletingExamId, setDeletingExamId] = useState(null);
  const [cloningExam, setCloningExam] = useState(null);

  // Filter Bank Soal Saya (angka & daftar baru muncul setelah dropdown dipilih)
  const [myExamClassFilter, setMyExamClassFilter] = useState('');
  const [myExamSubjectFilter, setMyExamSubjectFilter] = useState('');

  // Filter Jadwal Seluruh Ujian & Jadwal Mengawas Saya (WAJIB pilih Tanggal terlebih dahulu)
  const [allSchedDateFilter, setAllSchedDateFilter] = useState('');
  const [allSchedDayFilter, setAllSchedDayFilter] = useState('ALL');
  const [allSchedClassFilter, setAllSchedClassFilter] = useState('ALL');
  const [allSchedRoomFilter, setAllSchedRoomFilter] = useState('ALL');
  const [showAdminScheduleSection, setShowAdminScheduleSection] = useState(false);

  const [proctorDateFilter, setProctorDateFilter] = useState('');
  const [proctorDayFilter, setProctorDayFilter] = useState('ALL');

  // State Nilai & Koreksi Esai (angka banner baru muncul setelah data/filter dimuat lewat dropdown)
  const [loadedGradesCount, setLoadedGradesCount] = useState(null);
  const [gradingSubmission, setGradingSubmission] = useState(null);
  const [essayScoresInput, setEssayScoresInput] = useState({});
  const [savingEssay, setSavingEssay] = useState(false);

  // Formula penilaian PG (0-100), Esai (0-100), dan akumulasi 60% PG + 40% Esai (selaras dengan AdminDashboard)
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

  // Paket ujian & submission milik guru
  const myExams = useMemo(
    () =>
      exams.filter(
        (e) =>
          String(e.teacher_id) === String(currentUser.id) ||
          currentUser.role === 'admin'
      ),
    [exams, currentUser]
  );

  const mySubmissions = useMemo(
    () =>
      submissions.filter((s) =>
        myExams.some((e) => String(e.id) === String(s.exam_id))
      ),
    [submissions, myExams]
  );

  // Filter Bank Soal (angka tab & kartu baru muncul setelah pilih Kelas / Mata Pelajaran)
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

  // Handler Buat / Edit / Hapus Paket Ujian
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
        teacher_id: currentUser.id,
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
    const relatedCount = submissions.filter(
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

  // Helpers Tanggal & Jadwal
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

  const getDayName = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('id-ID', { weekday: 'long' });
  };

  const availableScheduleDates = useMemo(
    () => [...new Set(schedules.map((s) => s.exam_date).filter(Boolean))].sort(),
    [schedules]
  );

  const availableScheduleDays = useMemo(
    () => [...new Set(schedules.map((s) => getDayName(s.exam_date)).filter(Boolean))],
    [schedules]
  );

  const isMyProctorSlot = (slot) => {
    const proctor = String(slot.proctor_name || slot.teacher_name || '')
      .trim()
      .toLowerCase();
    const myName = String(currentUser.name || '').trim().toLowerCase();
    return Boolean(
      proctor &&
        myName &&
        (proctor === myName || proctor.includes(myName) || myName.includes(proctor))
    );
  };

  // Jadwal Seluruh Ujian (WAJIB pilih Tanggal terlebih dahulu + filter Hari, Kelas, Ruang)
  const isAllSchedFilterSelected = Boolean(allSchedDateFilter);

  const baseDateDaySchedules = useMemo(() => {
    if (!isAllSchedFilterSelected) return [];
    return schedules.filter((sch) => {
      if (allSchedDateFilter !== 'ALL' && sch.exam_date !== allSchedDateFilter)
        return false;
      if (
        allSchedDayFilter !== 'ALL' &&
        getDayName(sch.exam_date) !== allSchedDayFilter
      )
        return false;
      return true;
    });
  }, [schedules, isAllSchedFilterSelected, allSchedDateFilter, allSchedDayFilter]);

  const availableAllSchedClasses = useMemo(
    () =>
      [
        ...new Set(
          baseDateDaySchedules.flatMap((sch) =>
            (sch.slots || [])
              .map((sl) => sl.class_name || sl.target_class)
              .filter(Boolean)
          )
        ),
      ].sort(),
    [baseDateDaySchedules]
  );

  const availableAllSchedRooms = useMemo(
    () =>
      [
        ...new Set(
          baseDateDaySchedules.flatMap((sch) =>
            (sch.slots || []).map((sl) => sl.room).filter(Boolean)
          )
        ),
      ].sort(),
    [baseDateDaySchedules]
  );

  const filteredAllSchedules = useMemo(() => {
    if (!isAllSchedFilterSelected) return [];
    return baseDateDaySchedules
      .map((sch) => ({
        ...sch,
        slots: (sch.slots || []).filter((sl) => {
          const clsVal = sl.class_name || sl.target_class || '';
          const rmVal = sl.room || '';
          if (allSchedClassFilter !== 'ALL' && clsVal !== allSchedClassFilter)
            return false;
          if (allSchedRoomFilter !== 'ALL' && rmVal !== allSchedRoomFilter)
            return false;
          return true;
        }),
      }))
      .filter((sch) => sch.slots.length > 0);
  }, [
    isAllSchedFilterSelected,
    baseDateDaySchedules,
    allSchedClassFilter,
    allSchedRoomFilter,
  ]);

  const filteredAllSchedSessionsCount = useMemo(
    () =>
      filteredAllSchedules.reduce(
        (sum, sch) => sum + (sch.slots || []).length,
        0
      ),
    [filteredAllSchedules]
  );

  // Jadwal Mengawas Saya (WAJIB pilih Tanggal terlebih dahulu)
  const allMyProctorDays = useMemo(
    () =>
      schedules
        .map((sch) => ({
          ...sch,
          mySlots: (sch.slots || []).filter((sl) => isMyProctorSlot(sl)),
        }))
        .filter((sch) => sch.mySlots.length > 0),
    [schedules, currentUser.name]
  );

  const availableProctorDates = useMemo(
    () => [...new Set(allMyProctorDays.map((s) => s.exam_date).filter(Boolean))].sort(),
    [allMyProctorDays]
  );

  const availableProctorDays = useMemo(
    () =>
      [
        ...new Set(
          allMyProctorDays.map((s) => getDayName(s.exam_date)).filter(Boolean)
        ),
      ],
    [allMyProctorDays]
  );

  const isProctorFilterSelected = Boolean(proctorDateFilter);

  const myProctorSchedules = useMemo(() => {
    if (!isProctorFilterSelected) return [];
    return allMyProctorDays.filter((sch) => {
      if (proctorDateFilter !== 'ALL' && sch.exam_date !== proctorDateFilter)
        return false;
      if (
        proctorDayFilter !== 'ALL' &&
        getDayName(sch.exam_date) !== proctorDayFilter
      )
        return false;
      return true;
    });
  }, [isProctorFilterSelected, allMyProctorDays, proctorDateFilter, proctorDayFilter]);

  const filteredProctorSessionsCount = useMemo(
    () =>
      myProctorSchedules.reduce(
        (sum, sch) => sum + (sch.mySlots || []).length,
        0
      ),
    [myProctorSchedules]
  );

  // Modal Koreksi Esai (selaras dengan TeacherDashboard (19))
  const openEssayGradingModal = async (sub, preloadedExam = null) => {
    let examObj =
      preloadedExam || exams.find((e) => String(e.id) === String(sub.exam_id));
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

  // Cetak PDF Jadwal Mengawas Saya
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
        <title>Jadwal Mengawas Ujian - ${currentUser.name}</title>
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
          <div>Nama Pengawas Ruang: <strong>${currentUser.name}</strong></div>
          <div>Tanggal Cetak: <strong>${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</strong></div>
        </div>

        ${daysHtml}

        <div class="footer">
          <div class="sign">
            <p>Pengawas Ruang Ujian,</p>
            <br/><br/><br/>
            <p><strong><u>${currentUser.name}</u></strong></p>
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
      {/* NAVIGASI TAB (Angka badge hanya muncul setelah user memilih data lewat dropdown) */}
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
            isAllSchedFilterSelected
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
            isProctorFilterSelected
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
      </div>

      {/* GABUNGAN TAB BANK SOAL & BUAT/EDIT PAKET UJIAN */}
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
                      Pilih kelas atau mata pelajaran terlebih dahulu melalui dropdown untuk menampilkan data, atau klik tombol untuk membuat paket baru.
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
                      1. Pilih Kelas Tujuan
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
                      {availableMyExamClasses.length > 0 && (
                        <option value="ALL">Tampilkan Semua Kelas</option>
                      )}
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
                      {availableMyExamSubjects.length > 0 && (
                        <option value="ALL">Semua Mata Pelajaran</option>
                      )}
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
                    Klik dropdown di atas untuk memuat daftar paket soal dan token ujian Anda, atau klik <strong>"Buat Paket Ujian Baru"</strong>.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredMyExams.map((ex) => {
                    const subCount = submissions.filter(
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
                      Belum ada paket ujian pada kelas atau mata pelajaran yang dipilih.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* 2. JADWAL SELURUH UJIAN (WAJIB PILIH TANGGAL TERLEBIH DAHULU + POLA ADMIN) */}
      {tab === 'all_schedules' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">
                  Jadwal Seluruh Pelaksanaan Ujian
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih tanggal pelaksanaan ujian terlebih dahulu untuk menampilkan rincian sesi, kelas, ruang, dan pengawas.
                </p>
              </div>
              {currentUser.role === 'admin' && (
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

            {showAdminScheduleSection && currentUser.role === 'admin' ? (
              <AdminScheduleSection
                schedules={schedules}
                users={users}
                refreshData={refreshData}
                showToast={showToast}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    1. Pilih Tanggal Pelaksanaan (Wajib)
                  </label>
                  <select
                    value={allSchedDateFilter}
                    onChange={(e) => {
                      setAllSchedDateFilter(e.target.value);
                      setAllSchedClassFilter('ALL');
                      setAllSchedRoomFilter('ALL');
                    }}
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
                    {availableScheduleDates.length > 0 && (
                      <option value="ALL">Tampilkan Semua Tanggal</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    2. Filter Hari
                  </label>
                  <select
                    disabled={!isAllSchedFilterSelected}
                    value={allSchedDayFilter}
                    onChange={(e) => setAllSchedDayFilter(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                      !isAllSchedFilterSelected
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    {!isAllSchedFilterSelected ? (
                      <option value="ALL">Pilih tanggal terlebih dahulu...</option>
                    ) : (
                      <>
                        <option value="ALL">Semua Hari</option>
                        {availableScheduleDays.map((day) => (
                          <option key={day} value={day}>
                            {day}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    3. Filter Kelas
                  </label>
                  <select
                    disabled={!isAllSchedFilterSelected}
                    value={allSchedClassFilter}
                    onChange={(e) => setAllSchedClassFilter(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                      !isAllSchedFilterSelected
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    {!isAllSchedFilterSelected ? (
                      <option value="ALL">Pilih tanggal terlebih dahulu...</option>
                    ) : (
                      <>
                        <option value="ALL">Semua Kelas</option>
                        {availableAllSchedClasses.map((cls) => (
                          <option key={cls} value={cls}>
                            Kelas {cls}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    4. Filter Ruang
                  </label>
                  <select
                    disabled={!isAllSchedFilterSelected}
                    value={allSchedRoomFilter}
                    onChange={(e) => setAllSchedRoomFilter(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                      !isAllSchedFilterSelected
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    {!isAllSchedFilterSelected ? (
                      <option value="ALL">Pilih tanggal terlebih dahulu...</option>
                    ) : (
                      <>
                        <option value="ALL">Semua Ruang</option>
                        {availableAllSchedRooms.map((rm) => (
                          <option key={rm} value={rm}>
                            {rm}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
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
                    Klik dropdown <strong>"-- Pilih Tanggal Ujian Terlebih Dahulu --"</strong> di atas untuk melihat rincian sesi, ruang, dan pengawas ujian.
                  </p>
                </div>
              ) : (
                <>
                  {filteredAllSchedules.map((sch) => (
                    <div
                      key={sch.id}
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
                                  {slot.proctor_name || '-'}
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
                      Belum ada jadwal ujian pada filter yang dipilih.
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* 3. JADWAL MENGAWAS SAYA (WAJIB PILIH TANGGAL TERLEBIH DAHULU) */}
      {tab === 'proctor_schedules' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">
                  Jadwal Mengawas Khusus: {currentUser.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih tanggal mengawas terlebih dahulu untuk menampilkan sesi tugas pengawas Anda.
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  1. Pilih Tanggal Mengawas (Wajib)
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
                  {availableProctorDates.length > 0 && (
                    <option value="ALL">Tampilkan Semua Tanggal Mengawas</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  2. Filter Hari Mengawas
                </label>
                <select
                  disabled={!isProctorFilterSelected}
                  value={proctorDayFilter}
                  onChange={(e) => setProctorDayFilter(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold ${
                    !isProctorFilterSelected
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  {!isProctorFilterSelected ? (
                    <option value="ALL">Pilih tanggal terlebih dahulu...</option>
                  ) : (
                    <>
                      <option value="ALL">Semua Hari</option>
                      {availableProctorDays.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>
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
                  key={sch.id}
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
                              {slot.proctor_name || currentUser.name}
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
                  Tidak ada jadwal mengawas atas nama <b>{currentUser.name}</b> pada filter yang dipilih.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. LIVE MONITORING */}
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

      {/* 5. NILAI DAN KOREKSI ESAI */}
      {tab === 'grades' && (
        <GradesAndCorrectionPanel
          exams={exams}
          myExams={myExams}
          mySubmissions={mySubmissions}
          users={users}
          openEssayGradingModal={openEssayGradingModal}
          refreshData={refreshData}
          showToast={showToast}
          onSubmissionsLoaded={(rows) =>
            setLoadedGradesCount(Array.isArray(rows) ? rows.length : null)
          }
        />
      )}

      {/* 6. BERITA ACARA DAN ABSENSI */}
      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName={currentUser.name}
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

      {/* MODAL DUPLIKAT PAKET SOAL */}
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
