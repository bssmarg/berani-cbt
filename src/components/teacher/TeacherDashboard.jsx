import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BookOpen,
  PlusCircle,
  Activity,
  Award,
  FileText,
  CalendarDays,
  RefreshCw,
  Edit2,
  Copy,
  Trash2,
  XCircle,
  Upload,
  CheckCircle2,
  FileSpreadsheet,
  Printer,
  Eye,
  Save,
} from 'lucide-react';
import {
  supabase,
  generateToken,
  compressQuestionImage,
  readQuestionAudioFile,
} from '../../lib/supabase';
import { TabButton } from '../common/UIElements';
import LiveMonitoringPanel from '../common/LiveMonitoringPanel';
import BeritaAcaraAttendancePanel from '../common/BeritaAcaraAttendancePanel';
import CloneExamModal from '../common/CloneExamModal';

export default function TeacherDashboard({
  user,
  users = [],
  exams,
  submissions,
  schedules = [],
  refreshData,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState('my_exams');
  const [examForm, setExamForm] = useState({
    title: '',
    subject: '',
    target_class: '',
    duration_minutes: 60,
    token: generateToken(),
  });
  const [questions, setQuestions] = useState([]);
  const [qDraft, setQDraft] = useState({
    type: 'PG',
    text: '',
    image: '',
    audio: '',
    audioMaxPlays: 2,
    points: 10,
    options: ['', '', '', ''],
    correctAnswer: 'A',
    statements: [
      { text: '', answer: 'BENAR' },
      { text: '', answer: 'SALAH' },
    ],
    pairs: [
      { left: '', right: '' },
      { left: '', right: '' },
    ],
  });
  const [editingQIndex, setEditingQIndex] = useState(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  const [editingExamId, setEditingExamId] = useState(null);
  const [cloningExam, setCloningExam] = useState(null);

  const [gradingSub, setGradingSub] = useState(null);
  const [essayScores, setEssayScores] = useState({});

  const myExams = exams.filter((e) => e.teacher_id === user.id);
  const myExamIds = myExams.map((e) => e.id);
  const mySubmissions = submissions.filter((s) => myExamIds.includes(s.exam_id));

  const myProctorDuties = [];
  schedules.forEach((sched) => {
    (sched.slots || []).forEach((sl) => {
      if (sl.proctor_id === user.id) {
        myProctorDuties.push({
          schedule_id: sched.id,
          exam_date: sched.exam_date,
          target_classes: sched.target_classes,
          notes: sched.notes,
          ...sl,
        });
      }
    });
  });
  myProctorDuties.sort((a, b) => a.exam_date.localeCompare(b.exam_date) || a.start_time.localeCompare(b.start_time));

  const [selectedRaporExamId, setSelectedRaporExamId] = useState('ALL');
  const [selectedRaporClass, setSelectedRaporClass] = useState('ALL');

  const availableRaporClasses = Array.from(
    new Set([
      ...myExams.map((e) => e.target_class?.toUpperCase()).filter(Boolean),
      ...mySubmissions.map((s) => s.class_name?.toUpperCase()).filter(Boolean),
    ])
  ).sort();

  const filteredRaporSubmissions = mySubmissions.filter((sub) => {
    const matchExam = selectedRaporExamId === 'ALL' || sub.exam_id === selectedRaporExamId;
    const matchClass =
      selectedRaporClass === 'ALL' || sub.class_name?.toUpperCase() === selectedRaporClass;
    return matchExam && matchClass;
  });

  const handleExportRaporExcel = () => {
    if (filteredRaporSubmissions.length === 0) {
      showToast('Tidak ada data nilai pada filter saat ini untuk diekspor.', 'error');
      return;
    }

    const rows = filteredRaporSubmissions.map((sub, idx) => {
      const ex = myExams.find((e) => e.id === sub.exam_id);
      return {
        No: idx + 1,
        Nama_Siswa: sub.student_name,
        Kelas: sub.class_name || '-',
        Mata_Pelajaran: ex?.subject || '-',
        Judul_Ujian: ex?.title || '-',
        Nilai_Akhir: Number(sub.total_score ?? 0),
        Status_Ujian: sub.status === 'terminated' ? 'Dihentikan (Pelanggaran)' : 'Selesai',
        Jumlah_Pelanggaran: sub.violations?.length || 0,
        Waktu_Kumpul: sub.submitted_at ? new Date(sub.submitted_at).toLocaleString('id-ID') : '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rapor_Nilai');
    const examLabel =
      selectedRaporExamId === 'ALL'
        ? 'Semua_Ujian'
        : (myExams.find((e) => e.id === selectedRaporExamId)?.subject || 'Mapel').replace(/\s+/g, '_');
    const classLabel = selectedRaporClass === 'ALL' ? 'Semua_Kelas' : selectedRaporClass;
    XLSX.writeFile(wb, `Rapor_Nilai_${examLabel}_${classLabel}.xlsx`);
    showToast('File Excel Rapor Nilai berhasil diunduh!');
  };

  const handlePrintRaporPDF = () => {
    if (filteredRaporSubmissions.length === 0) {
      showToast('Tidak ada data nilai pada filter saat ini untuk dicetak.', 'error');
      return;
    }

    const selectedExamObj =
      selectedRaporExamId === 'ALL' ? null : myExams.find((e) => e.id === selectedRaporExamId);

    const scores = filteredRaporSubmissions.map((s) => Number(s.total_score ?? 0));
    const avgScore = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2);
    const maxScore = Math.max(...scores);
    const minScore = Math.min(...scores);

    const printWindow = window.open('', '_blank', 'width=950,height=720');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = filteredRaporSubmissions
      .map((sub, idx) => {
        const ex = myExams.find((e) => e.id === sub.exam_id);
        const statusText = sub.status === 'terminated' ? 'Dihentikan' : 'Selesai';
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${sub.student_name}</td>
            <td style="text-align:center;">${sub.class_name || '-'}</td>
            <td>${ex?.subject || '-'}</td>
            <td>${ex?.title || '-'}</td>
            <td style="text-align:center; font-weight:bold;">${sub.total_score}</td>
            <td style="text-align:center;">${statusText}</td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rapor Hasil Ujian - ${selectedExamObj ? selectedExamObj.title : 'Rekapitulasi'}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 28px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
          .kop h1 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop p { margin: 4px 0 0 0; font-size: 13px; color: #334155; }
          .meta { display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 14px; background: #f8fafc; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 6px; }
          .meta div p { margin: 3px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #334155; padding: 7px 9px; }
          th { background-color: #f1f5f9; font-weight: bold; text-transform: uppercase; font-size: 11px; }
          .stats { margin-top: 14px; font-size: 12.5px; display: flex; gap: 24px; font-weight: bold; }
          .footer { margin-top: 34px; display: flex; justify-content: flex-end; }
          .ttd { text-align: center; width: 230px; font-size: 12.5px; }
          @media print {
            body { padding: 0; }
            @page { size: A4 portrait; margin: 14mm; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>Laporan Hasil Evaluasi / Rapor Ujian Online</h1>
          <p>Dokumen Resmi Rekapitulasi Nilai Peserta Didik</p>
        </div>
        <div class="meta">
          <div>
            <p><strong>Guru Pengampu:</strong> ${user.name}</p>
            <p><strong>Mata Pelajaran:</strong> ${selectedExamObj ? selectedExamObj.subject : 'Semua Mata Pelajaran'}</p>
            <p><strong>Paket Ujian:</strong> ${selectedExamObj ? selectedExamObj.title : 'Semua Paket Ujian'}</p>
          </div>
          <div>
            <p><strong>Kelas:</strong> ${selectedRaporClass === 'ALL' ? 'Semua Kelas' : selectedRaporClass}</p>
            <p><strong>Jumlah Peserta:</strong> ${filteredRaporSubmissions.length} Siswa</p>
            <p><strong>Tanggal Cetak:</strong> ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th>Nama Siswa</th>
              <th style="width:70px;">Kelas</th>
              <th>Mata Pelajaran</th>
              <th>Judul Ujian</th>
              <th style="width:65px;">Nilai</th>
              <th style="width:90px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <div class="stats">
          <span>Rata-Rata Kelas: ${avgScore}</span>
          <span>Nilai Tertinggi: ${maxScore}</span>
          <span>Nilai Terendah: ${minScore}</span>
        </div>
        <div class="footer">
          <div class="ttd">
            <p>Mengetahui,<br/>Guru Mata Pelajaran</p>
            <br/><br/><br/>
            <p><strong><u>${user.name}</u></strong></p>
          </div>
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const resetQDraft = () => {
    setQDraft({
      type: 'PG',
      text: '',
      image: '',
      audio: '',
      audioMaxPlays: 2,
      points: 10,
      options: ['', '', '', ''],
      correctAnswer: 'A',
      statements: [
        { text: '', answer: 'BENAR' },
        { text: '', answer: 'SALAH' },
      ],
      pairs: [
        { left: '', right: '' },
        { left: '', right: '' },
      ],
    });
    setEditingQIndex(null);
  };

  const resetExamEditor = () => {
    setEditingExamId(null);
    setExamForm({
      title: '',
      subject: '',
      target_class: '',
      duration_minutes: 60,
      token: generateToken(),
    });
    setQuestions([]);
    resetQDraft();
  };

  const handleStartEditExam = (ex) => {
    setEditingExamId(ex.id);
    setExamForm({
      title: ex.title || '',
      subject: ex.subject || '',
      target_class: ex.target_class || '',
      duration_minutes: ex.duration_minutes || 60,
      token: ex.token || generateToken(),
    });
    const clonedQuestions = JSON.parse(JSON.stringify(ex.questions || []));
    setQuestions(clonedQuestions);
    resetQDraft();
    setActiveTab('create_exam');
  };

  const handleEditQuestionItem = (idx) => {
    const targetQ = questions[idx];
    if (!targetQ) return;
    setEditingQIndex(idx);

    const normalizedStatements =
      targetQ.type === 'BS'
        ? Array.isArray(targetQ.statements) && targetQ.statements.length > 0
          ? targetQ.statements.map((s) => ({ ...s }))
          : [{ text: targetQ.text || '', answer: targetQ.correctAnswer || 'BENAR' }]
        : [
            { text: '', answer: 'BENAR' },
            { text: '', answer: 'SALAH' },
          ];

    setQDraft({
      type: targetQ.type || 'PG',
      text: targetQ.text || '',
      image: targetQ.image || '',
      audio: targetQ.audio || '',
      audioMaxPlays: targetQ.audioMaxPlays ?? 2,
      points: targetQ.points || 10,
      options: targetQ.options ? [...targetQ.options] : ['', '', '', ''],
      correctAnswer: targetQ.correctAnswer || 'A',
      statements: normalizedStatements,
      pairs: targetQ.pairs
        ? targetQ.pairs.map((p) => ({ ...p }))
        : [
            { left: '', right: '' },
            { left: '', right: '' },
          ],
    });
  };

  const handleCancelEditQuestionItem = () => {
    resetQDraft();
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const publicOrDataUrl = await compressQuestionImage(file, 800, 'image/jpeg', 'questions');
      setQDraft((prev) => ({ ...prev, image: publicOrDataUrl }));
      showToast('Gambar soal berhasil diunggah & dikompresi!');
    } catch (err) {
      showToast('Gagal memproses gambar.', 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleAudioUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAudio(true);
    try {
      const audioUrl = await readQuestionAudioFile(file);
      setQDraft((prev) => ({ ...prev, audio: audioUrl }));
      showToast('File audio listening berhasil diunggah!');
    } catch (err) {
      showToast(err.message || 'Gagal memproses file audio.', 'error');
    } finally {
      setUploadingAudio(false);
      e.target.value = '';
    }
  };

  const handleAddQuestion = () => {
    if (!qDraft.text.trim()) {
      showToast('Teks pertanyaan tidak boleh kosong!', 'error');
      return;
    }

    if (qDraft.type === 'BS') {
      const validStatements = qDraft.statements.filter((s) => s.text.trim() !== '');
      if (validStatements.length === 0) {
        showToast('Minimal isi 1 pernyataan untuk soal Benar/Salah!', 'error');
        return;
      }
    }

    if (qDraft.type === 'MENJODOHKAN') {
      const validPairs = qDraft.pairs.filter((p) => p.left.trim() !== '' && p.right.trim() !== '');
      if (validPairs.length < 2) {
        showToast('Minimal isi 2 pasangan untuk soal Menjodohkan!', 'error');
        return;
      }
    }

    const existingId = editingQIndex !== null ? questions[editingQIndex]?.id : null;
    const newQ = {
      id: existingId || `q_${Date.now()}`,
      type: qDraft.type,
      text: qDraft.text.trim(),
      image: qDraft.image || null,
      audio: qDraft.audio?.trim() || null,
      audioMaxPlays: qDraft.audio?.trim() ? Number(qDraft.audioMaxPlays) || 0 : 0,
      points: Number(qDraft.points) || 10,
      options: qDraft.type === 'PG' ? [...qDraft.options] : null,
      correctAnswer: qDraft.type === 'PG' ? qDraft.correctAnswer : null,
      statements:
        qDraft.type === 'BS'
          ? qDraft.statements
              .filter((s) => s.text.trim() !== '')
              .map((s) => ({ text: s.text.trim(), answer: s.answer }))
          : null,
      pairs:
        qDraft.type === 'MENJODOHKAN'
          ? qDraft.pairs
              .filter((p) => p.left.trim() !== '' && p.right.trim() !== '')
              .map((p) => ({ left: p.left.trim(), right: p.right.trim() }))
          : null,
    };

    if (editingQIndex !== null) {
      setQuestions((prev) => prev.map((item, i) => (i === editingQIndex ? newQ : item)));
      showToast(`Soal nomor ${editingQIndex + 1} berhasil diperbarui!`);
    } else {
      setQuestions((prev) => [...prev, newQ]);
      showToast('Soal berhasil ditambahkan ke daftar!');
    }
    resetQDraft();
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!examForm.title || !examForm.subject || !examForm.target_class || questions.length === 0) {
      showToast('Lengkapi identitas ujian dan tambahkan minimal 1 soal!', 'error');
      return;
    }

    const payload = {
      title: examForm.title.trim(),
      subject: examForm.subject.trim(),
      target_class: examForm.target_class.trim().toUpperCase(),
      duration_minutes: Number(examForm.duration_minutes) || 60,
      token: examForm.token.trim().toUpperCase(),
      teacher_id: user.id,
      questions,
    };

    if (editingExamId) {
      const { error } = await supabase.from('exams').update(payload).eq('id', editingExamId);

      if (error) {
        showToast(`Gagal memperbarui ujian: ${error.message}`, 'error');
      } else {
        showToast('Perubahan paket ujian & soal berhasil disimpan!');
        resetExamEditor();
        setActiveTab('my_exams');
        refreshData();
      }
    } else {
      const { error } = await supabase.from('exams').insert([payload]);

      if (error) {
        showToast(`Gagal menyimpan ujian: ${error.message}`, 'error');
      } else {
        showToast('Paket ujian berhasil diterbitkan!');
        resetExamEditor();
        setActiveTab('my_exams');
        refreshData();
      }
    }
  };

  const handleDeleteMyExam = async (ex) => {
    if (!window.confirm(`Hapus paket ujian "${ex.title}" (${ex.target_class}) secara permanen?`)) return;
    const { error } = await supabase.from('exams').delete().eq('id', ex.id);
    if (error) {
      showToast(`Gagal menghapus ujian: ${error.message}`, 'error');
    } else {
      showToast('Paket ujian berhasil dihapus.');
      if (editingExamId === ex.id) resetExamEditor();
      refreshData();
    }
  };

  const openEssayGrading = (sub) => {
    setGradingSub(sub);
    setEssayScores(sub.essay_scores || {});
  };

  const saveEssayGrading = async () => {
    if (!gradingSub) return;
    const exam = myExams.find((e) => e.id === gradingSub.exam_id);
    if (!exam) return;

    const essaySum = Object.values(essayScores).reduce((acc, val) => acc + (Number(val) || 0), 0);
    const newTotal = Number(gradingSub.auto_score || 0) + essaySum;

    const { error } = await supabase
      .from('submissions')
      .update({
        essay_scores: essayScores,
        total_score: newTotal,
        status: 'graded',
      })
      .eq('id', gradingSub.id);

    if (!error) {
      showToast(`Nilai akhir ${gradingSub.student_name} berhasil diperbarui (${newTotal} poin)!`);
      setGradingSub(null);
      refreshData();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-2 overflow-x-auto pb-1">
        <TabButton
          active={activeTab === 'my_exams'}
          onClick={() => setActiveTab('my_exams')}
          icon={<BookOpen className="w-4 h-4" />}
          label={`Bank Ujian Saya (${myExams.length})`}
        />
        <TabButton
          active={activeTab === 'create_exam'}
          onClick={() => {
            if (activeTab !== 'create_exam' && !editingExamId) {
              resetExamEditor();
            }
            setActiveTab('create_exam');
          }}
          icon={<PlusCircle className="w-4 h-4" />}
          label={editingExamId ? 'Edit Paket Ujian' : 'Buat Ujian Baru'}
        />
        <TabButton
          active={activeTab === 'live'}
          onClick={() => setActiveTab('live')}
          icon={<Activity className="w-4 h-4" />}
          label="Live Monitoring & Waktu"
        />
        <TabButton
          active={activeTab === 'results'}
          onClick={() => setActiveTab('results')}
          icon={<Award className="w-4 h-4" />}
          label={`Rapor & Koreksi (${mySubmissions.length})`}
        />
        <TabButton
          active={activeTab === 'berita_acara'}
          onClick={() => setActiveTab('berita_acara')}
          icon={<FileText className="w-4 h-4" />}
          label="Berita Acara & Absensi"
        />
        <TabButton
          active={activeTab === 'proctor_schedule'}
          onClick={() => setActiveTab('proctor_schedule')}
          icon={<CalendarDays className="w-4 h-4" />}
          label={`Jadwal Mengawas (${myProctorDuties.length})`}
        />
      </div>

      {activeTab === 'live' && (
        <LiveMonitoringPanel
          exams={myExams}
          users={users}
          submissions={submissions}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {activeTab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={myExams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName={user.name}
          showToast={showToast}
        />
      )}

      {activeTab === 'proctor_schedule' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800">Jadwal Tugas Mengawas Ujian Anda</h2>
                <p className="text-xs text-slate-500">
                  Daftar sesi ujian di mana Anda ditugaskan oleh Admin sebagai Pengawas Ruang.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full">
              Total Tugas: {myProctorDuties.length} Sesi
            </span>
          </div>

          {myProctorDuties.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
              Belum ada jadwal tugas mengawas ruang ujian yang ditetapkan Admin untuk akun Anda.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Hari & Tanggal</th>
                      <th className="px-4 py-3">Sesi & Waktu</th>
                      <th className="px-4 py-3">Mata Pelajaran</th>
                      <th className="px-4 py-3">Kelas Peserta</th>
                      <th className="px-4 py-3">Token Ujian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myProctorDuties.map((duty, i) => {
                      const linkedExam = exams.find((e) => e.id === duty.exam_id);
                      const dateIndo = new Date(`${duty.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      });
                      const isToday = duty.exam_date === new Date().toISOString().split('T')[0];

                      return (
                        <tr key={`${duty.schedule_id}_${duty.id || i}`} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-800">{dateIndo}</p>
                            {isToday && (
                              <span className="inline-block mt-0.5 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-extrabold rounded">
                                HARI INI
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-bold text-indigo-700 block">{duty.session_label}</span>
                            <span className="font-mono text-xs text-slate-600">
                              {duty.start_time} - {duty.end_time} WIB
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-800">{duty.subject}</td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 font-bold rounded-md text-xs">
                              {duty.target_classes || 'SEMUA'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {linkedExam ? (
                              <span className="px-2.5 py-1 bg-amber-100 text-amber-800 font-mono font-extrabold text-xs rounded-lg">
                                {linkedExam.token}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">Sesuai Paket Guru</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'my_exams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {myExams.length === 0 ? (
            <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400">
              Belum ada paket ujian. Klik tab <b>Buat Ujian Baru</b> untuk memulai.
            </div>
          ) : (
            myExams.map((ex) => (
              <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-lg">
                      Kelas {ex.target_class}
                    </span>
                    <span className="px-2.5 py-1 bg-amber-100 text-amber-800 font-mono font-extrabold text-xs rounded-lg">
                      TOKEN: {ex.token}
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-800 text-lg leading-snug">{ex.title}</h3>
                  <p className="text-sm text-slate-500 mt-1">{ex.subject}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{ex.questions?.length || 0} Butir Soal</span>
                    <span>{ex.duration_minutes} Menit</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEditExam(ex)}
                      className="flex-1 py-2 px-3 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Paket & Soal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloningExam(ex)}
                      className="p-2 bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white rounded-xl transition"
                      title="Duplikat Paket Ujian ke Kelas Lain"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMyExam(ex)}
                      className="p-2 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white rounded-xl transition"
                      title="Hapus Paket Ujian"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'create_exam' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            {editingExamId && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 block">
                    Mode Edit Paket Ujian
                  </span>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Anda sedang mengubah paket <b>{examForm.title}</b>. Jangan lupa klik simpan di bagian bawah.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetExamEditor();
                    setActiveTab('my_exams');
                  }}
                  className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold shrink-0"
                >
                  Batal Edit
                </button>
              </div>
            )}

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <h2 className="font-bold text-slate-800">
                1. Identitas Paket Ujian {editingExamId && '(Edit)'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Judul Ujian</label>
                  <input
                    type="text"
                    value={examForm.title}
                    onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                    placeholder="Contoh: Penilaian Tengah Semester Ganjil"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Mata Pelajaran</label>
                  <input
                    type="text"
                    value={examForm.subject}
                    onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}
                    placeholder="Contoh: IPA Terpadu"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Target Kelas</label>
                  <input
                    type="text"
                    value={examForm.target_class}
                    onChange={(e) => setExamForm({ ...examForm, target_class: e.target.value })}
                    placeholder="Contoh: VII-A"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Durasi (Menit)</label>
                  <input
                    type="number"
                    min="5"
                    value={examForm.duration_minutes}
                    onChange={(e) => setExamForm({ ...examForm, duration_minutes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Token Ujian</label>
                  <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <span className="font-mono font-bold text-amber-800 text-sm flex-1">{examForm.token}</span>
                    <button
                      type="button"
                      onClick={() => setExamForm({ ...examForm, token: generateToken() })}
                      className="text-amber-700 hover:text-amber-900"
                      title="Acak Token Baru"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className={`bg-white p-5 rounded-2xl border shadow-sm space-y-4 ${editingQIndex !== null ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-800">
                  {editingQIndex !== null
                    ? `2. Edit Butir Soal #${editingQIndex + 1}`
                    : '2. Tambah Butir Soal Baru'}
                </h2>
                {editingQIndex !== null && (
                  <button
                    type="button"
                    onClick={handleCancelEditQuestionItem}
                    className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Batal Edit Soal</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tipe Soal</label>
                  <select
                    value={qDraft.type}
                    onChange={(e) => setQDraft({ ...qDraft, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                  >
                    <option value="PG">Pilihan Ganda</option>
                    <option value="BS">Benar / Salah (Kompleks)</option>
                    <option value="MENJODOHKAN">Menjodohkan (Tarik Garis)</option>
                    <option value="ESSAY">Uraian / Essay</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Bobot Poin</label>
                  <input
                    type="number"
                    min="1"
                    value={qDraft.points}
                    onChange={(e) => setQDraft({ ...qDraft, points: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {qDraft.type === 'BS' ? 'Teks Stimulus / Pengantar Pernyataan' : 'Teks Pertanyaan'}
                </label>
                <textarea
                  rows="3"
                  value={qDraft.text}
                  onChange={(e) => setQDraft({ ...qDraft, text: e.target.value })}
                  placeholder={
                    qDraft.type === 'BS'
                      ? 'Contoh: Perhatikan pernyataan berikut mengenai sistem tata surya, lalu tentukan Benar atau Salah!'
                      : 'Tulis pertanyaan di sini...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Gambar Soal (Opsional)</label>
                <div className="flex items-center gap-3">
                  <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingImg ? 'Mengompres...' : 'Unggah Gambar'}</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                  {qDraft.image && (
                    <button
                      type="button"
                      onClick={() => setQDraft({ ...qDraft, image: '' })}
                      className="text-xs text-rose-600 font-semibold"
                    >
                      Hapus Gambar
                    </button>
                  )}
                </div>
                {qDraft.image && (
                  <img src={qDraft.image} alt="Preview" className="mt-2 max-h-36 rounded-xl border border-slate-200" />
                )}
              </div>

              <div className="bg-indigo-50/60 p-3 rounded-xl border border-indigo-100 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-indigo-900">
                    Audio Listening / Simakan (Opsional)
                  </label>
                  <span className="text-[10px] font-semibold text-indigo-600">MP3 / WAV / OGG (Maks 8 MB)</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-2 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAudio ? 'Memuat Audio...' : 'Unggah File Audio'}</span>
                    <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
                  </label>
                  <span className="text-[11px] text-slate-400">atau</span>
                  <input
                    type="text"
                    value={qDraft.audio?.startsWith('data:') ? '' : qDraft.audio || ''}
                    onChange={(e) => setQDraft({ ...qDraft, audio: e.target.value })}
                    placeholder="Tempel link URL file audio (.mp3)..."
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                </div>

                {qDraft.audio && (
                  <div className="space-y-2 pt-1">
                    <audio controls src={qDraft.audio} className="w-full h-9" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">Batas Putar Siswa:</span>
                        <select
                          value={qDraft.audioMaxPlays ?? 2}
                          onChange={(e) => setQDraft({ ...qDraft, audioMaxPlays: Number(e.target.value) })}
                          className="px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                        >
                          <option value={1}>Maksimal 1x Putar</option>
                          <option value={2}>Maksimal 2x Putar</option>
                          <option value={3}>Maksimal 3x Putar</option>
                          <option value={0}>Bebas (Tanpa Batas)</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQDraft({ ...qDraft, audio: '' })}
                        className="text-xs text-rose-600 font-bold hover:underline"
                      >
                        Hapus Audio
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {qDraft.type === 'PG' && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-600">Opsi Jawaban & Kunci</label>
                  {['A', 'B', 'C', 'D'].map((letter, idx) => (
                    <div key={letter} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctPG"
                        checked={qDraft.correctAnswer === letter}
                        onChange={() => setQDraft({ ...qDraft, correctAnswer: letter })}
                        className="w-4 h-4 text-indigo-600"
                      />
                      <span className="font-bold text-xs w-5">{letter}.</span>
                      <input
                        type="text"
                        value={qDraft.options[idx]}
                        onChange={(e) => {
                          const updated = [...qDraft.options];
                          updated[idx] = e.target.value;
                          setQDraft({ ...qDraft, options: updated });
                        }}
                        placeholder={`Teks opsi ${letter}`}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  ))}
                </div>
              )}

              {qDraft.type === 'BS' && (
                <div className="space-y-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">
                      Daftar Pernyataan & Kunci (Benar / Salah)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setQDraft({
                          ...qDraft,
                          statements: [...qDraft.statements, { text: '', answer: 'BENAR' }],
                        })
                      }
                      className="text-xs text-indigo-600 font-bold hover:underline"
                    >
                      + Tambah Pernyataan
                    </button>
                  </div>

                  {qDraft.statements.map((st, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-400 w-5">{idx + 1}.</span>
                      <input
                        type="text"
                        value={st.text}
                        onChange={(e) => {
                          const updated = [...qDraft.statements];
                          updated[idx] = { ...updated[idx], text: e.target.value };
                          setQDraft({ ...qDraft, statements: updated });
                        }}
                        placeholder={`Isi pernyataan ke-${idx + 1}`}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <select
                        value={st.answer}
                        onChange={(e) => {
                          const updated = [...qDraft.statements];
                          updated[idx] = { ...updated[idx], answer: e.target.value };
                          setQDraft({ ...qDraft, statements: updated });
                        }}
                        className={`px-2 py-1.5 rounded-lg border text-xs font-bold ${
                          st.answer === 'BENAR'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                            : 'bg-rose-50 text-rose-700 border-rose-300'
                        }`}
                      >
                        <option value="BENAR">BENAR</option>
                        <option value="SALAH">SALAH</option>
                      </select>
                      {qDraft.statements.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQDraft({
                              ...qDraft,
                              statements: qDraft.statements.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Hapus Pernyataan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {qDraft.type === 'MENJODOHKAN' && (
                <div className="space-y-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">
                      Pasangan Pernyataan (Kiri ↔ Kanan)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setQDraft({ ...qDraft, pairs: [...qDraft.pairs, { left: '', right: '' }] })
                      }
                      className="text-xs text-indigo-600 font-bold hover:underline"
                    >
                      + Tambah Baris
                    </button>
                  </div>

                  {qDraft.pairs.map((p, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-400 w-4">{idx + 1}.</span>
                      <input
                        type="text"
                        value={p.left}
                        onChange={(e) => {
                          const updated = [...qDraft.pairs];
                          updated[idx] = { ...updated[idx], left: e.target.value };
                          setQDraft({ ...qDraft, pairs: updated });
                        }}
                        placeholder="Pernyataan Kiri"
                        className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <span className="text-slate-400 text-xs">↔</span>
                      <input
                        type="text"
                        value={p.right}
                        onChange={(e) => {
                          const updated = [...qDraft.pairs];
                          updated[idx] = { ...updated[idx], right: e.target.value };
                          setQDraft({ ...qDraft, pairs: updated });
                        }}
                        placeholder="Pasangan Kanan"
                        className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      {qDraft.pairs.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQDraft({
                              ...qDraft,
                              pairs: qDraft.pairs.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Hapus Baris"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleAddQuestion}
                className={`w-full py-2.5 text-white font-bold rounded-xl text-sm transition ${
                  editingQIndex !== null
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-slate-800 hover:bg-slate-900'
                }`}
              >
                {editingQIndex !== null
                  ? `Simpan Perubahan Soal #${editingQIndex + 1}`
                  : '+ Masukkan ke Daftar Soal'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-800">Daftar Soal Siap Ujian ({questions.length} Butir)</h2>
                <span className="text-xs font-bold text-indigo-600">
                  Total Poin: {questions.reduce((acc, q) => acc + Number(q.points), 0)}
                </span>
              </div>

              {questions.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-xl">
                  Belum ada soal yang ditambahkan.
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className={`p-4 rounded-xl border flex justify-between gap-3 transition ${
                        editingQIndex === idx
                          ? 'bg-amber-50/70 border-amber-400'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 bg-indigo-600 text-white text-xs font-bold rounded">
                            #{idx + 1} • {q.type}
                          </span>
                          <span className="text-xs font-bold text-slate-500">({q.points} Poin)</span>
                          {q.audio && (
                            <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded">
                              🔊 Audio ({q.audioMaxPlays > 0 ? `Maks ${q.audioMaxPlays}x` : 'Bebas'})
                            </span>
                          )}
                          {q.type === 'PG' && (
                            <span className="text-xs font-bold text-emerald-600">Kunci: {q.correctAnswer}</span>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 font-medium">{q.text}</p>
                        {q.image && <img src={q.image} alt="" className="max-h-24 rounded-lg border" />}
                        {q.audio && <audio controls src={q.audio} className="h-8 w-full max-w-xs" />}

                        {q.type === 'BS' && Array.isArray(q.statements) && (
                          <div className="mt-1 space-y-1 text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                            {q.statements.map((st, sIdx) => (
                              <div key={sIdx} className="flex items-center justify-between gap-2">
                                <span>{sIdx + 1}. {st.text}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                    st.answer === 'BENAR'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {st.answer}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {q.type === 'MENJODOHKAN' && Array.isArray(q.pairs) && (
                          <div className="mt-1 space-y-1 text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                            {q.pairs.map((pr, pIdx) => (
                              <div key={pIdx}>
                                {pIdx + 1}. <b>{pr.left}</b> ↔ <b>{pr.right}</b>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditQuestionItem(idx)}
                          className="p-1.5 text-indigo-600 hover:bg-indigo-100 rounded-lg transition"
                          title="Edit Soal Ini"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingQIndex === idx) resetQDraft();
                            setQuestions(questions.filter((_, i) => i !== idx));
                          }}
                          className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition"
                          title="Hapus Soal Ini"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveExam}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-100 transition flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {editingExamId ? 'Simpan Perubahan Paket Ujian' : 'Terbitkan Paket Ujian Sekarang'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'results' && (
        <div className="space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Filter Paket Ujian</label>
                <select
                  value={selectedRaporExamId}
                  onChange={(e) => setSelectedRaporExamId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 bg-white"
                >
                  <option value="ALL">Semua Paket Ujian ({myExams.length})</option>
                  {myExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.subject} — {ex.title} ({ex.target_class})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Filter Kelas</label>
                <select
                  value={selectedRaporClass}
                  onChange={(e) => setSelectedRaporClass(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 bg-white"
                >
                  <option value="ALL">Semua Kelas</option>
                  {availableRaporClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Kelas {cls}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportRaporExcel}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={handlePrintRaporPDF}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / Unduh PDF</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-bold text-slate-800">
                Rapor Nilai Siswa & Koreksi Essay ({filteredRaporSubmissions.length} Data)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Siswa</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Paket Ujian</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Nilai Total</th>
                    <th className="px-4 py-3 text-right">Koreksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRaporSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="text-center py-8 text-slate-400">
                        Belum ada data nilai siswa untuk filter yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    filteredRaporSubmissions.map((sub) => {
                      const exam = myExams.find((e) => e.id === sub.exam_id);
                      const hasEssay = exam?.questions?.some((q) => q.type === 'ESSAY');
                      return (
                        <tr key={sub.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-semibold">{sub.student_name}</td>
                          <td className="px-4 py-3">{sub.class_name}</td>
                          <td className="px-4 py-3">{exam?.title || '-'}</td>
                          <td className="px-4 py-3">
                            {sub.status === 'terminated' ? (
                              <span className="px-2 py-0.5 bg-rose-100 text-rose-700 rounded text-xs font-bold">
                                Dihentikan
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded text-xs font-bold">
                                Selesai
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-extrabold text-indigo-600 text-base">{sub.total_score}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => openEssayGrading(sub)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-600 hover:text-white text-slate-700 text-xs font-bold rounded-lg inline-flex items-center gap-1 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{hasEssay ? 'Koreksi Essay' : 'Detail'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {gradingSub && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 bg-indigo-950 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg">Lembar Jawaban: {gradingSub.student_name}</h3>
                <p className="text-xs text-indigo-300">Skor Otomatis (PG/BS/Jodohkan): {gradingSub.auto_score} Poin</p>
              </div>
              <button onClick={() => setGradingSub(null)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {myExams
                .find((e) => e.id === gradingSub.exam_id)
                ?.questions?.map((q, idx) => {
                  const studentAns = gradingSub.answers?.[q.id];
                  return (
                    <div key={q.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-indigo-600">Soal #{idx + 1} ({q.type})</span>
                        <span className="text-slate-500">Maksimal: {q.points} Poin</span>
                      </div>
                      <p className="text-sm font-medium text-slate-800">{q.text}</p>

                      {q.type === 'BS' && Array.isArray(q.statements) ? (
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                          <span className="text-slate-400 font-semibold block">Rincian Jawaban Benar/Salah:</span>
                          {q.statements.map((st, sIdx) => {
                            const ansVal = studentAns?.[sIdx] || 'Tidak dijawab';
                            const isCorrect = ansVal === st.answer;
                            return (
                              <div key={sIdx} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                                <span>{sIdx + 1}. {st.text}</span>
                                <span className={`font-bold ${isCorrect ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  Siswa: {ansVal} (Kunci: {st.answer})
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : q.type === 'MENJODOHKAN' && Array.isArray(q.pairs) ? (
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                          <span className="text-slate-400 font-semibold block">Rincian Pasangan Garis Siswa:</span>
                          {q.pairs.map((pr, pIdx) => {
                            const ansVal = studentAns?.[pIdx] || 'Tidak dihubungkan';
                            const isCorrect = ansVal === pr.right;
                            return (
                              <div key={pIdx} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                                <span>{pIdx + 1}. <b>{pr.left}</b></span>
                                <span className={`font-bold ${isCorrect ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  → {ansVal} {!isCorrect && `(Kunci: ${pr.right})`}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-sm">
                          <span className="text-xs text-slate-400 block mb-1">Jawaban Siswa:</span>
                          <p className="font-semibold text-slate-800 whitespace-pre-wrap">
                            {typeof studentAns === 'object' ? JSON.stringify(studentAns) : studentAns || '(Tidak dijawab)'}
                          </p>
                        </div>
                      )}

                      {q.type === 'ESSAY' && (
                        <div className="flex items-center justify-end gap-2 pt-2">
                          <label className="text-xs font-bold text-slate-600">Beri Skor Essay:</label>
                          <input
                            type="number"
                            min="0"
                            max={q.points}
                            value={essayScores[q.id] ?? ''}
                            onChange={(e) => setEssayScores({ ...essayScores, [q.id]: e.target.value })}
                            className="w-24 px-3 py-1.5 rounded-lg border border-indigo-300 text-sm font-bold text-right"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button onClick={() => setGradingSub(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600">
                Tutup
              </button>
              <button
                onClick={saveEssayGrading}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Nilai Akhir</span>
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
