import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus, Upload, Download,
  FileSpreadsheet, CheckCircle2, XCircle,
  Key, Trash2, BookOpen,
  Edit3, Printer, Image as ImageIcon,
  Calendar, Activity, Eye, Copy, Volume2, FileText
} from 'lucide-react';
import {
  supabase,
  generateToken,
  compressQuestionImage,
  readQuestionAudioFile,
  calculateAutoQuestionScore
} from '../../lib/supabase';
import { TabButton, StudentQuestionAudioPlayer } from '../common/UIElements';
import CloneExamModal from '../common/CloneExamModal';
import BeritaAcaraAttendancePanel from '../common/BeritaAcaraAttendancePanel';
import LiveMonitoringPanel from '../common/LiveMonitoringPanel';

// ============================================================================
// 3. DASHBOARD GURU (Buat Soal PG/BS/Menjodohkan/Esai + Gambar + Excel + Penilaian)
// ============================================================================
export default function TeacherDashboard({ user, exams, users, submissions, schedules = [], refreshData, showToast }) {
  const [tab, setTab] = useState('list'); // list | create | proctor_schedule | live | berita_acara | results
  const [editingExamId, setEditingExamId] = useState(null);
  const [previewExam, setPreviewExam] = useState(null);
  const [previewAnswers, setPreviewAnswers] = useState({});
  const [previewAudioCounts, setPreviewAudioCounts] = useState({});
  const [cloningExam, setCloningExam] = useState(null);

  const [examMeta, setExamMeta] = useState({
    title: '',
    subject: '',
    target_class: '',
    duration_minutes: 60,
    token: generateToken(),
  });

  const [questions, setQuestions] = useState([
    {
      id: 'q1',
      type: 'PG',
      question: '',
      image: null,
      audio: null,
      audioMaxPlays: 0,
      options: { A: '', B: '', C: '', D: '' },
      correctAnswer: 'A',
      points: 10,
    },
  ]);

  const [selectedExamResult, setSelectedExamResult] = useState(exams[0]?.id || '');
  const [gradingSub, setGradingSub] = useState(null);
  const [essayScoresInput, setEssayScoresInput] = useState({});

  const resetExamForm = () => {
    setEditingExamId(null);
    setExamMeta({
      title: '',
      subject: '',
      target_class: '',
      duration_minutes: 60,
      token: generateToken(),
    });
    setQuestions([
      {
        id: 'q1',
        type: 'PG',
        question: '',
        image: null,
        audio: null,
        audioMaxPlays: 0,
        options: { A: '', B: '', C: '', D: '' },
        correctAnswer: 'A',
        points: 10,
      },
    ]);
  };

  const handleStartCreateNew = () => {
    resetExamForm();
    setTab('create');
  };

  const handleStartEditExam = (exam) => {
    setEditingExamId(exam.id);
    setExamMeta({
      title: exam.title || '',
      subject: exam.subject || '',
      target_class: exam.target_class || '',
      duration_minutes: exam.duration_minutes || 60,
      token: exam.token || generateToken(),
    });

    const clonedQuestions =
      exam.questions && exam.questions.length > 0
        ? JSON.parse(JSON.stringify(exam.questions))
        : [
            {
              id: 'q1',
              type: 'PG',
              question: '',
              image: null,
              audio: null,
              audioMaxPlays: 0,
              options: { A: '', B: '', C: '', D: '' },
              correctAnswer: 'A',
              points: 10,
            },
          ];

    setQuestions(clonedQuestions);
    setTab('create');
  };

  const handleDeleteExam = async (exam) => {
    const confirmed = window.confirm(
      `Hapus permanen paket ujian "${exam.title}" (Kelas ${exam.target_class})?\nSemua hasil ujian siswa pada paket ini juga akan ikut terhapus.`
    );
    if (!confirmed) return;

    const { error } = await supabase.from('exams').delete().eq('id', exam.id);
    if (error) {
      showToast(`Gagal menghapus paket ujian: ${error.message}`, 'error');
    } else {
      showToast('Paket ujian berhasil dihapus!');
      if (editingExamId === exam.id) {
        resetExamForm();
      }
      refreshData();
    }
  };

  const handleAddQuestion = (type) => {
    const newId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (type === 'PG') {
      setQuestions([
        ...questions,
        {
          id: newId,
          type: 'PG',
          question: '',
          image: null,
          audio: null,
          audioMaxPlays: 0,
          options: { A: '', B: '', C: '', D: '' },
          correctAnswer: 'A',
          points: 10,
        },
      ]);
    } else if (type === 'BS') {
      setQuestions([
        ...questions,
        {
          id: newId,
          type: 'BS',
          question: '',
          image: null,
          audio: null,
          audioMaxPlays: 0,
          correctAnswer: 'BENAR',
          points: 10,
        },
      ]);
    } else if (type === 'BS_GROUP') {
      const ts = Date.now();
      const batch = Array.from({ length: 5 }, (_, i) => ({
        id: `q_${ts}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'BS',
        question: '',
        image: null,
        audio: null,
        audioMaxPlays: 0,
        correctAnswer: 'BENAR',
        points: 2,
      }));
      setQuestions([...questions, ...batch]);
      showToast('5 soal Benar/Salah ditambahkan (akan digabung otomatis menjadi 1 tabel di layar siswa).');
    } else if (type === 'MENJODOHKAN') {
      setQuestions([
        ...questions,
        {
          id: newId,
          type: 'MENJODOHKAN',
          question: 'Pasangkan pernyataan di sebelah kiri dengan pasangan yang tepat di sebelah kanan!',
          image: null,
          audio: null,
          audioMaxPlays: 0,
          pairs: [
            { left: '', right: '' },
            { left: '', right: '' },
            { left: '', right: '' },
          ],
          points: 15,
        },
      ]);
    } else {
      setQuestions([
        ...questions,
        {
          id: newId,
          type: 'ESAI',
          question: '',
          image: null,
          audio: null,
          audioMaxPlays: 0,
          points: 20,
        },
      ]);
    }
  };

  const updateQuestionField = (index, field, value) => {
    const updated = [...questions];
    updated[index][field] = value;
    setQuestions(updated);
  };

  const updateOptionField = (index, optKey, value) => {
    const updated = [...questions];
    updated[index].options[optKey] = value;
    setQuestions(updated);
  };

  const handleImageUpload = async (index, file) => {
    if (!file) return;
    try {
      const compressedBase64 = await compressQuestionImage(file, 800);
      updateQuestionField(index, 'image', compressedBase64);
      showToast('Gambar berhasil dilampirkan & dikompresi.');
    } catch (err) {
      showToast('Gagal memproses gambar.', 'error');
    }
  };

  const handleAudioUpload = async (index, file) => {
    if (!file) return;
    try {
      const audioDataUrl = await readQuestionAudioFile(file);
      updateQuestionField(index, 'audio', audioDataUrl);
      showToast('Audio soal berhasil dilampirkan!');
    } catch (err) {
      showToast(err.message || 'Gagal memproses file audio.', 'error');
    }
  };

  const updateMatchingPair = (qIndex, pairIndex, side, value) => {
    const updated = [...questions];
    updated[qIndex].pairs[pairIndex][side] = value;
    setQuestions(updated);
  };

  const addMatchingPairRow = (qIndex) => {
    const updated = [...questions];
    updated[qIndex].pairs.push({ left: '', right: '' });
    setQuestions(updated);
  };

  const removeMatchingPairRow = (qIndex, pairIndex) => {
    const updated = [...questions];
    if (updated[qIndex].pairs.length <= 2) {
      showToast('Minimal harus ada 2 baris pasangan untuk soal menjodohkan.', 'error');
      return;
    }
    updated[qIndex].pairs.splice(pairIndex, 1);
    setQuestions(updated);
  };

  const removeQuestion = (index) => {
    if (questions.length === 1) return;
    setQuestions(questions.filter((_, i) => i !== index));
  };

  const downloadQuestionExcelTemplate = () => {
    const sheet1Data = [
      {
        tipe: 'PG',
        pertanyaan: 'Ibu kota negara Indonesia yang baru adalah...',
        opsi_a: 'Jakarta',
        opsi_b: 'Nusantara',
        opsi_c: 'Bandung',
        opsi_d: 'Surabaya',
        kunci_jawaban: 'B',
        poin: 10,
      },
      {
        tipe: 'ESAI',
        pertanyaan: 'Jelaskan secara singkat proses terjadinya hujan!',
        opsi_a: '',
        opsi_b: '',
        opsi_c: '',
        opsi_d: '',
        kunci_jawaban: '',
        poin: 20,
      },
    ];

    const sheet2Data = [
      {
        pernyataan: 'Matahari terbit dari sebelah timur.',
        kunci_jawaban: 'BENAR',
        poin: 2,
      },
      {
        pernyataan: 'Air mendidih pada suhu 50 derajat Celcius.',
        kunci_jawaban: 'SALAH',
        poin: 2,
      },
      {
        pernyataan: 'Indonesia terletak di benua Asia.',
        kunci_jawaban: 'BENAR',
        poin: 2,
      },
    ];

    const sheet3Data = [
      {
        nomor_paket: 1,
        instruksi_soal: 'Pasangkan nama ibu kota provinsi berikut dengan tepat!',
        poin_total: 15,
        kiri: 'Jawa Barat',
        kanan: 'Bandung',
      },
      {
        nomor_paket: 1,
        instruksi_soal: '',
        poin_total: '',
        kiri: 'Jawa Timur',
        kanan: 'Surabaya',
      },
      {
        nomor_paket: 1,
        instruksi_soal: '',
        poin_total: '',
        kiri: 'Sumatera Utara',
        kanan: 'Medan',
      },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1Data), 'PG_ESAI');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2Data), 'BENAR_SALAH');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet3Data), 'MENJODOHKAN');
    XLSX.writeFile(wb, 'Template_Bank_Soal_Lengkap_3_Sheet.xlsx');
  };

  const handleQuestionExcelImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const imported = [];
        const baseTs = Date.now();

        const sheet1Name = wb.SheetNames.find((n) => n.toUpperCase().includes('PG')) || wb.SheetNames[0];
        if (sheet1Name) {
          const rows1 = XLSX.utils.sheet_to_json(wb.Sheets[sheet1Name]);
          rows1.forEach((row, idx) => {
            if (!row.pertanyaan) return;
            const rawTipe = String(row.tipe || 'PG').trim().toUpperCase();
            if (rawTipe === 'BS') {
              const rawKey = String(row.kunci_jawaban || 'BENAR').trim().toUpperCase();
              imported.push({
                id: `q_imp1_${baseTs}_${idx}`,
                type: 'BS',
                question: String(row.pertanyaan),
                image: null,
                audio: null,
                audioMaxPlays: 0,
                correctAnswer: rawKey === 'SALAH' || rawKey === 'S' || rawKey === 'FALSE' ? 'SALAH' : 'BENAR',
                points: Number(row.poin) || 5,
              });
            } else if (rawTipe === 'ESAI') {
              imported.push({
                id: `q_imp1_${baseTs}_${idx}`,
                type: 'ESAI',
                question: String(row.pertanyaan),
                image: null,
                audio: null,
                audioMaxPlays: 0,
                points: Number(row.poin) || 20,
              });
            } else {
              imported.push({
                id: `q_imp1_${baseTs}_${idx}`,
                type: 'PG',
                question: String(row.pertanyaan),
                image: null,
                audio: null,
                audioMaxPlays: 0,
                options: {
                  A: String(row.opsi_a || ''),
                  B: String(row.opsi_b || ''),
                  C: String(row.opsi_c || ''),
                  D: String(row.opsi_d || ''),
                },
                correctAnswer: String(row.kunci_jawaban || 'A').trim().toUpperCase(),
                points: Number(row.poin) || 10,
              });
            }
          });
        }

        const sheet2Name = wb.SheetNames.find(
          (n) => n.toUpperCase().includes('BENAR') || n.toUpperCase() === 'BS'
        );
        if (sheet2Name) {
          const rows2 = XLSX.utils.sheet_to_json(wb.Sheets[sheet2Name]);
          rows2.forEach((row, idx) => {
            const stmtText = row.pernyataan || row.pertanyaan;
            if (!stmtText) return;
            const rawKey = String(row.kunci_jawaban || 'BENAR').trim().toUpperCase();
            imported.push({
              id: `q_imp2_${baseTs}_${idx}`,
              type: 'BS',
              question: String(stmtText),
              image: null,
              audio: null,
              audioMaxPlays: 0,
              correctAnswer: rawKey === 'SALAH' || rawKey === 'S' || rawKey === 'FALSE' ? 'SALAH' : 'BENAR',
              points: Number(row.poin) || 2,
            });
          });
        }

        const sheet3Name = wb.SheetNames.find(
          (n) => n.toUpperCase().includes('JODOH') || n.toUpperCase().includes('MATCH')
        );
        if (sheet3Name) {
          const rows3 = XLSX.utils.sheet_to_json(wb.Sheets[sheet3Name]);
          const groups = {};
          rows3.forEach((row) => {
            if (!row.kiri && !row.kanan) return;
            const pkgNum = String(row.nomor_paket || '1').trim();
            if (!groups[pkgNum]) {
              groups[pkgNum] = {
                instruction:
                  String(row.instruksi_soal || '').trim() ||
                  'Pasangkan pernyataan di sebelah kiri dengan pasangan yang tepat di sebelah kanan!',
                points: Number(row.poin_total) || 15,
                pairs: [],
              };
            } else {
              if (row.instruksi_soal && String(row.instruksi_soal).trim()) {
                groups[pkgNum].instruction = String(row.instruksi_soal).trim();
              }
              if (row.poin_total && Number(row.poin_total) > 0) {
                groups[pkgNum].points = Number(row.poin_total);
              }
            }
            groups[pkgNum].pairs.push({
              left: String(row.kiri || '').trim(),
              right: String(row.kanan || '').trim(),
            });
          });

          Object.entries(groups).forEach(([pkgKey, grp], idx) => {
            if (grp.pairs.length >= 2) {
              imported.push({
                id: `q_imp3_${baseTs}_${pkgKey}_${idx}`,
                type: 'MENJODOHKAN',
                question: grp.instruction,
                image: null,
                audio: null,
                audioMaxPlays: 0,
                pairs: grp.pairs,
                points: grp.points,
              });
            }
          });
        }

        if (imported.length === 0) {
          showToast('Tidak ada soal valid ditemukan di dalam 3 sheet Excel.', 'error');
          return;
        }

        const cleanCurrent = questions.filter((q) => {
          if (q.type === 'MENJODOHKAN') return q.pairs?.some((p) => p.left.trim() || p.right.trim());
          return q.question.trim() !== '';
        });
        setQuestions([...cleanCurrent, ...imported]);
        showToast(
          `Berhasil mengimpor ${imported.length} soal (PG/Esai, Benar/Salah & Menjodohkan) dari Excel!`
        );
      } catch (err) {
        showToast('Gagal membaca file Excel soal.', 'error');
      }
      e.target.value = '';
    };
    reader.readAsBinaryString(file);
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!examMeta.title || !examMeta.subject || !examMeta.target_class) {
      showToast('Lengkapi Judul, Mata Pelajaran, dan Target Kelas!', 'error');
      return;
    }

    const payload = {
      title: examMeta.title.trim(),
      subject: examMeta.subject.trim(),
      target_class: examMeta.target_class.trim().toUpperCase(),
      duration_minutes: Number(examMeta.duration_minutes) || 60,
      token: examMeta.token.trim().toUpperCase(),
      teacher_id: user.id,
      questions,
    };

    if (editingExamId) {
      const { error } = await supabase.from('exams').update(payload).eq('id', editingExamId);
      if (error) {
        showToast(`Gagal memperbarui paket ujian: ${error.message}`, 'error');
      } else {
        showToast('Perubahan paket soal berhasil disimpan!');
        resetExamForm();
        setTab('list');
        refreshData();
      }
    } else {
      const { error } = await supabase.from('exams').insert([payload]);
      if (error) {
        showToast(`Gagal menyimpan paket ujian: ${error.message}`, 'error');
      } else {
        showToast(`Paket ujian berhasil diterbitkan! Token Ujian: ${payload.token}`);
        resetExamForm();
        setTab('list');
        refreshData();
      }
    }
  };

  const openEssayGradingModal = (sub, examObj) => {
    setGradingSub({ sub, exam: examObj });
    setEssayScoresInput(sub.essay_scores || {});
  };

  const handleSaveEssayGrading = async () => {
    if (!gradingSub) return;
    const { sub, exam } = gradingSub;

    let totalEssayScore = 0;
    exam.questions.forEach((q) => {
      if (q.type === 'ESAI') {
        totalEssayScore += Number(essayScoresInput[q.id] || 0);
      }
    });

    const newTotalScore = Number(sub.pg_score || 0) + totalEssayScore;

    const { error } = await supabase
      .from('submissions')
      .update({
        essay_scores: essayScoresInput,
        essay_score: totalEssayScore,
        total_score: newTotalScore,
        is_essay_graded: true,
      })
      .eq('id', sub.id);

    if (!error) {
      showToast('Nilai esai berhasil disimpan & total skor diperbarui!');
      setGradingSub(null);
      refreshData();
    }
  };

  const activeExamResultObj = exams.find((e) => e.id === selectedExamResult) || exams[0];
  const filteredSubmissions = submissions.filter((s) => s.exam_id === activeExamResultObj?.id);

  const exportResultsPDF = () => {
    if (!activeExamResultObj) return;
    const printWindow = window.open('', '_blank', 'width=950,height=720');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = filteredSubmissions
      .map((s, idx) => {
        const stu = users.find((u) => u.id === s.student_id);
        const statusText =
          s.status === 'terminated' ? 'Dihentikan (Pelanggaran 3x)' : 'Selesai Normal';
        const statusColor = s.status === 'terminated' ? '#b91c1c' : '#15803d';
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${stu?.name || '-'}</td>
            <td style="text-align:center;">${stu?.username || '-'}</td>
            <td style="text-align:center;">${stu?.class_name || '-'}</td>
            <td style="text-align:center;">${s.pg_score ?? 0}</td>
            <td style="text-align:center;">${s.essay_score ?? 0}</td>
            <td style="text-align:center; font-weight:bold; font-size:13px;">${s.total_score ?? 0}</td>
            <td style="text-align:center; color:${statusColor}; font-weight:bold;">${statusText}</td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Laporan Hasil Ujian - ${activeExamResultObj.title}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 28px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop p { margin: 0; font-size: 12px; color: #475569; }
          .meta { width: 100%; margin-bottom: 16px; font-size: 12.5px; border-collapse: collapse; }
          .meta td { padding: 3px 6px; }
          table.data { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
          table.data th, table.data td { border: 1px solid #334155; padding: 7px 9px; }
          table.data th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
          .footer-ttd { margin-top: 36px; display: flex; justify-content: flex-end; }
          .ttd-box { text-align: center; width: 230px; font-size: 12.5px; }
          @media print {
            @page { size: A4 portrait; margin: 15mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <p>Laporan Rekapitulasi Nilai Ujian Online • Dicetak pada ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</p>
        </div>

        <table class="meta">
          <tr>
            <td style="width:150px;"><strong>Judul Ujian</strong></td>
            <td>: ${activeExamResultObj.title}</td>
            <td style="width:140px;"><strong>Target Kelas</strong></td>
            <td>: ${activeExamResultObj.target_class}</td>
          </tr>
          <tr>
            <td><strong>Mata Pelajaran</strong></td>
            <td>: ${activeExamResultObj.subject}</td>
            <td><strong>Token Ujian</strong></td>
            <td>: ${activeExamResultObj.token}</td>
          </tr>
          <tr>
            <td><strong>Guru Pengampu</strong></td>
            <td>: ${user.name}</td>
            <td><strong>Jumlah Peserta</strong></td>
            <td>: ${filteredSubmissions.length} Siswa</td>
          </tr>
        </table>

        <table class="data">
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th>Nama Siswa</th>
              <th>NISN / Username</th>
              <th>Kelas</th>
              <th>Skor Otomatis</th>
              <th>Skor Esai</th>
              <th>Nilai Akhir</th>
              <th>Status Ujian</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="8" style="text-align:center;">Belum ada data peserta ujian</td></tr>'}
          </tbody>
        </table>

        <div class="footer-ttd">
          <div class="ttd-box">
            <p>Mengetahui,<br/>Guru Mata Pelajaran</p>
            <br/><br/><br/>
            <p><strong><u>${user.name}</u></strong></p>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const printSingleStudentReport = (sub, examObj) => {
    const stu = users.find((u) => u.id === sub.student_id);
    const printWindow = window.open('', '_blank', 'width=900,height=750');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak laporan siswa.', 'error');
      return;
    }

    const questionsHtml = (examObj.questions || [])
      .map((q, idx) => {
        const stuAns = sub.answers?.[q.id];
        let isCorrect = false;
        let stuAnsDisplay = '-';
        let keyDisplay = '-';
        let earnedScore = 0;

        if (q.type === 'PG') {
          isCorrect = stuAns === q.correctAnswer;
          earnedScore = isCorrect ? Number(q.points) || 10 : 0;
          stuAnsDisplay = stuAns ? `${stuAns}. ${q.options?.[stuAns] || ''}` : '<em>Tidak dijawab</em>';
          keyDisplay = `${q.correctAnswer}. ${q.options?.[q.correctAnswer] || ''}`;
        } else if (q.type === 'BS') {
          if (Array.isArray(q.statements) && q.statements.length > 0) {
            earnedScore = calculateAutoQuestionScore(q, stuAns);
            isCorrect = earnedScore === (Number(q.points) || 10);
            stuAnsDisplay = q.statements
              .map((st, sIdx) => `${sIdx + 1}. ${st.text}: <b>${stuAns?.[sIdx] || '-'}</b>`)
              .join('<br/>');
            keyDisplay = q.statements
              .map((st, sIdx) => `${sIdx + 1}. <b>${st.answer}</b>`)
              .join('<br/>');
          } else {
            isCorrect = stuAns === q.correctAnswer;
            earnedScore = isCorrect ? Number(q.points) || 10 : 0;
            stuAnsDisplay = stuAns || '<em>Tidak dijawab</em>';
            keyDisplay = q.correctAnswer || '-';
          }
        } else if (q.type === 'MENJODOHKAN') {
          earnedScore = calculateAutoQuestionScore(q, stuAns);
          isCorrect = earnedScore === (Number(q.points) || 15);
          stuAnsDisplay = (q.pairs || [])
            .map((p, pIdx) => `${p.left} → <b>${stuAns?.[pIdx] || '-'}</b>`)
            .join('<br/>');
          keyDisplay = (q.pairs || [])
            .map((p) => `${p.left} → <b>${p.right}</b>`)
            .join('<br/>');
        } else {
          earnedScore = Number(sub.essay_scores?.[q.id] || 0);
          isCorrect = earnedScore > 0;
          stuAnsDisplay = stuAns ? String(stuAns).replace(/\n/g, '<br/>') : '<em>Tidak dijawab</em>';
          keyDisplay = '<em>Dinilai Manual oleh Guru</em>';
        }

        const badgeColor =
          q.type === 'ESAI'
            ? '#1d4ed8'
            : isCorrect
            ? '#15803d'
            : earnedScore > 0
            ? '#b45309'
            : '#b91c1c';
        const badgeText =
          q.type === 'ESAI'
            ? `Esai (${earnedScore}/${q.points} Poin)`
            : isCorrect
            ? `Benar (+${earnedScore})`
            : earnedScore > 0
            ? `Sebagian (+${earnedScore}/${q.points})`
            : `Salah (0/${q.points})`;

        return `
          <div class="q-item">
            <div class="q-header">
              <span><strong>Soal No. ${idx + 1}</strong> [${q.type}]</span>
              <span style="color:${badgeColor}; font-weight:bold;">${badgeText}</span>
            </div>
            <div class="q-text">${q.question}</div>
            ${q.image ? `<img src="${q.image}" style="max-height:140px; margin:6px 0; border-radius:4px;" />` : ''}
            <table class="ans-table">
              <tr>
                <td style="width:50%; background:#f8fafc;">
                  <strong>Jawaban Siswa:</strong><br/>${stuAnsDisplay}
                </td>
                <td style="width:50%; background:#f0fdf4;">
                  <strong>Kunci / Acuan:</strong><br/>${keyDisplay}
                </td>
              </tr>
            </table>
          </div>
        `;
      })
      .join('');

    const violationsHtml =
      sub.violations && sub.violations.length > 0
        ? `
        <div class="violation-box">
          <strong>Catatan Pengawasan (Pelanggaran Tercatat: ${sub.violations.length}x):</strong>
          <ul>
            ${sub.violations.map((v) => `<li>[${v.time}] ${v.reason}</li>`).join('')}
          </ul>
        </div>
      `
        : '<p style="font-size:12px; color:#15803d;"><strong>Catatan Pengawasan:</strong> Ujian diselesaikan dengan tertib (0 pelanggaran).</p>';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rapor Ujian Siswa - ${stu?.name || 'Siswa'}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; font-size: 12.5px; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 17px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 11.5px; color: #475569; }
          .info-grid { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
          .info-grid td { padding: 4px 6px; border: 1px solid #cbd5e1; }
          .score-summary { display: flex; gap: 12px; margin-bottom: 16px; }
          .score-card { flex: 1; border: 1px solid #94a3b8; border-radius: 6px; padding: 8px 12px; text-align: center; background: #f8fafc; }
          .score-card .num { font-size: 18px; font-weight: bold; color: #1e1b4b; }
          .q-item { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
          .q-header { display: flex; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 6px; font-size: 12px; }
          .q-text { margin-bottom: 8px; line-height: 1.45; }
          .ans-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          .ans-table td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
          .violation-box { border: 1px solid #fca5a5; background: #fef2f2; padding: 8px 12px; border-radius: 6px; margin-bottom: 14px; color: #991b1b; }
          .violation-box ul { margin: 4px 0 0 18px; padding: 0; }
          .footer-ttd { margin-top: 28px; display: flex; justify-content: space-between; page-break-inside: avoid; }
          .ttd-box { text-align: center; width: 210px; }
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <p>Laporan Hasil Evaluasi & Lembar Jawaban Siswa</p>
        </div>

        <table class="info-grid">
          <tr>
            <td style="width:140px; background:#f8fafc;"><strong>Nama Siswa</strong></td>
            <td>${stu?.name || '-'}</td>
            <td style="width:140px; background:#f8fafc;"><strong>Mata Pelajaran</strong></td>
            <td>${examObj.subject}</td>
          </tr>
          <tr>
            <td style="background:#f8fafc;"><strong>NISN / Username</strong></td>
            <td>${stu?.username || '-'}</td>
            <td style="background:#f8fafc;"><strong>Judul Ujian</strong></td>
            <td>${examObj.title}</td>
          </tr>
          <tr>
            <td style="background:#f8fafc;"><strong>Kelas</strong></td>
            <td>${stu?.class_name || '-'}</td>
            <td style="background:#f8fafc;"><strong>Waktu Kumpul</strong></td>
            <td>${sub.submitted_at ? new Date(sub.submitted_at).toLocaleString('id-ID') : '-'}</td>
          </tr>
        </table>

        <div class="score-summary">
          <div class="score-card">
            <div>Skor Otomatis (PG/BS/Jodoh)</div>
            <div class="num">${sub.pg_score ?? 0}</div>
          </div>
          <div class="score-card">
            <div>Skor Uraian / Esai</div>
            <div class="num">${sub.essay_score ?? 0}</div>
          </div>
          <div class="score-card" style="background:#eef2ff; border-color:#6366f1;">
            <div><strong>NILAI AKHIR TOTAL</strong></div>
            <div class="num" style="color:#4338ca;">${sub.total_score ?? 0}</div>
          </div>
        </div>

        ${violationsHtml}

        <h3 style="margin:14px 0 8px 0; font-size:13.5px; border-bottom:1px solid #cbd5e1; padding-bottom:4px;">Rincian Jawaban Per Butir Soal</h3>
        ${questionsHtml}

        <div class="footer-ttd">
          <div class="ttd-box">
            <p>Orang Tua / Wali Siswa,</p>
            <br/><br/><br/>
            <p>( .................................... )</p>
          </div>
          <div class="ttd-box">
            <p>Guru Mata Pelajaran,</p>
            <br/><br/><br/>
            <p><strong><u>${user.name}</u></strong></p>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Daftar jadwal mengawas khusus untuk guru yang sedang login
  const myProctorSlots = schedules.flatMap((sched) =>
    (sched.slots || [])
      .filter((sl) => sl.proctor_id === user.id)
      .map((sl) => {
        const liveExam = exams.find((ex) => ex.id === sl.exam_id);
        return {
          ...sl,
          exam_date: sched.exam_date,
          liveToken: liveExam?.token || sl.token || '-',
          liveSubject: liveExam?.subject || sl.subject || '-',
          liveTitle: liveExam?.title || sl.exam_title || '-',
          liveClass: liveExam?.target_class || sl.target_class || '-',
        };
      })
  );

  const printMyProctorSchedulePDF = () => {
    if (myProctorSlots.length === 0) {
      showToast('Anda belum memiliki jadwal mengawas yang ditugaskan Admin.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=920,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = myProctorSlots
      .map((sl, idx) => {
        const indoDate = new Date(`${sl.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });

        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${indoDate}</td>
            <td style="text-align:center; font-weight:bold;">${sl.start_time} - ${sl.end_time} WIB</td>
            <td><strong>${sl.liveSubject}</strong><br/><span style="font-size:10.5px; color:#475569;">${sl.liveTitle}</span></td>
            <td style="text-align:center; font-weight:bold;">${sl.liveClass}</td>
            <td style="text-align:center;"><span class="token-box">${sl.liveToken}</span></td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Mengawas Ujian - ${user.name}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 16px; text-transform: uppercase; }
          .kop h2 { margin: 0 0 4px 0; font-size: 14px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 11.5px; color: #475569; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
          th, td { border: 1px solid #475569; padding: 7px 9px; vertical-align: middle; }
          th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
          .token-box {
            font-family: 'Courier New', monospace;
            font-weight: 800;
            font-size: 13px;
            letter-spacing: 1.5px;
            background: #fef3c7;
            border: 1px solid #f59e0b;
            padding: 2px 7px;
            border-radius: 4px;
            color: #78350f;
          }
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <h2>Jadwal Tugas Mengawas Ujian & Token Ruang</h2>
          <p>Nama Pengawas: <strong>${user.name}</strong> • Dicetak pada ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:175px;">Hari / Tanggal</th>
              <th style="width:115px;">Waktu</th>
              <th>Mata Pelajaran & Paket Soal</th>
              <th style="width:75px;">Kelas</th>
              <th style="width:105px;">Token Ujian</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton active={tab === 'list'} onClick={() => setTab('list')} icon={<BookOpen className="w-4 h-4" />} label={`Bank Soal Saya (${exams.length})`} />
        <TabButton
          active={tab === 'create'}
          onClick={handleStartCreateNew}
          icon={editingExamId ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          label={editingExamId ? 'Sedang Edit Soal' : 'Buat Paket Soal Baru'}
        />
        <TabButton
          active={tab === 'proctor_schedule'}
          onClick={() => setTab('proctor_schedule')}
          icon={<Calendar className="w-4 h-4" />}
          label={`Jadwal Mengawas (${myProctorSlots.length})`}
        />
        <TabButton
          active={tab === 'live'}
          onClick={() => setTab('live')}
          icon={<Activity className="w-4 h-4" />}
          label="Live Monitoring"
        />
        <TabButton
          active={tab === 'berita_acara'}
          onClick={() => setTab('berita_acara')}
          icon={<FileText className="w-4 h-4" />}
          label="Berita Acara & Absensi"
        />
        <TabButton active={tab === 'results'} onClick={() => setTab('results')} icon={<CheckCircle2 className="w-4 h-4" />} label="Hasil & Koreksi Esai" />
      </div>

      {/* TAB 1: DAFTAR PAKET UJIAN */}
      {tab === 'list' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {exams.map((ex) => (
            <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg">{ex.target_class}</span>
                  <span className="text-xs font-semibold text-slate-400">{ex.duration_minutes} Menit</span>
                </div>
                <h3 className="font-bold text-slate-800 text-base">{ex.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ex.subject} • {ex.questions?.length || 0} Butir Soal
                </p>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between">
                <span className="text-xs font-bold text-amber-800">TOKEN UJIAN:</span>
                <span className="font-mono font-extrabold text-amber-900 text-base tracking-widest">{ex.token}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam(ex);
                    setPreviewAnswers({});
                    setPreviewAudioCounts({});
                  }}
                  className="py-2 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-xs font-bold flex items-center justify-center gap-1 transition"
                  title="Simulasi Tampilan Siswa"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Pratinjau</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEditExam(ex)}
                  className="py-2 px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-bold flex items-center justify-center gap-1 transition"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCloningExam(ex)}
                  className="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white text-xs font-bold flex items-center justify-center gap-1 transition"
                  title="Duplikat Paket ke Kelas Lain"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplikat</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteExam(ex)}
                className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Paket Soal</span>
              </button>
            </div>
          ))}
          {exams.length === 0 && (
            <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400">
              Belum ada paket ujian. Klik tab <b>"Buat Paket Soal Baru"</b> untuk memulai.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BUAT / EDIT PAKET SOAL */}
      {tab === 'create' && (
        <form onSubmit={handleSaveExam} className="space-y-6">
          {editingExamId && (
            <div className="bg-amber-50 border border-amber-300 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-900">
                <Edit3 className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Mode Edit Paket Soal: {examMeta.title}</p>
                  <p className="text-xs text-amber-700">Anda sedang menyunting soal yang sudah ada. Klik "Simpan Perubahan Soal" di bawah jika selesai.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetExamForm();
                  setTab('list');
                }}
                className="px-3.5 py-2 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-bold rounded-xl transition"
              >
                Batal Edit
              </button>
            </div>
          )}

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-800">{editingExamId ? '1. Edit Informasi Ujian' : '1. Informasi Ujian'}</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadQuestionExcelTemplate}
                  className="px-3 py-1.5 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Template Excel Soal</span>
                </button>
                <label className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Soal Excel</span>
                  <input type="file" accept=".xlsx, .xls" onChange={handleQuestionExcelImport} className="hidden" />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Judul Ujian</label>
                <input
                  type="text"
                  required
                  value={examMeta.title}
                  onChange={(e) => setExamMeta({ ...examMeta, title: e.target.value })}
                  placeholder="PAS Ganjil Matematika"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  value={examMeta.subject}
                  onChange={(e) => setExamMeta({ ...examMeta, subject: e.target.value })}
                  placeholder="Matematika"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Target Kelas</label>
                <input
                  type="text"
                  required
                  value={examMeta.target_class}
                  onChange={(e) => setExamMeta({ ...examMeta, target_class: e.target.value })}
                  placeholder="VII-A"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Durasi (Menit) & Token</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="5"
                    required
                    value={examMeta.duration_minutes}
                    onChange={(e) => setExamMeta({ ...examMeta, duration_minutes: e.target.value })}
                    className="w-1/2 px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                  <input
                    type="text"
                    readOnly
                    value={examMeta.token}
                    className="w-1/2 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-mono font-bold text-center text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-800">2. Daftar Butir Soal ({questions.length} Soal)</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleAddQuestion('PG')}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl"
                >
                  + Pilihan Ganda
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('BS')}
                  className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl"
                >
                  + Benar / Salah
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('BS_GROUP')}
                  className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl"
                  title="Tambahkan 5 nomor Benar/Salah sekaligus yang otomatis digabung menjadi 1 tabel di layar siswa"
                >
                  + 5 Benar/Salah (1 Tabel)
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('MENJODOHKAN')}
                  className="px-3 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-xl"
                >
                  + Menjodohkan
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('ESAI')}
                  className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl"
                >
                  + Soal Esai
                </button>
              </div>
            </div>

            {questions.map((q, idx) => (
              <div key={q.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        q.type === 'PG'
                          ? 'bg-indigo-100 text-indigo-700'
                          : q.type === 'BS'
                          ? 'bg-amber-100 text-amber-800'
                          : q.type === 'MENJODOHKAN'
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-purple-100 text-purple-700'
                      }`}
                    >
                      {q.type === 'PG'
                        ? 'Pilihan Ganda'
                        : q.type === 'BS'
                        ? 'Benar / Salah'
                        : q.type === 'MENJODOHKAN'
                        ? 'Menjodohkan (Tarik Garis)'
                        : 'Uraian / Esai'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-500 font-semibold">Poin:</span>
                      <input
                        type="number"
                        min="1"
                        value={q.points}
                        onChange={(e) => updateQuestionField(idx, 'points', Number(e.target.value))}
                        className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-center font-bold"
                      />
                    </div>
                    {questions.length > 1 && (
                      <button type="button" onClick={() => removeQuestion(idx)} className="text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  rows="2"
                  required
                  value={q.question}
                  onChange={(e) => updateQuestionField(idx, 'question', e.target.value)}
                  placeholder={
                    q.type === 'BS'
                      ? 'Tuliskan pernyataan Benar/Salah di sini...'
                      : q.type === 'MENJODOHKAN'
                      ? 'Tuliskan instruksi soal menjodohkan di sini...'
                      : 'Tuliskan teks pertanyaan di sini...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />

                {/* Lampiran Gambar & Audio Listening */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
                      <ImageIcon className="w-4 h-4 text-indigo-600" />
                      <span>{q.image ? 'Ganti Gambar Soal' : 'Sisipkan Gambar (Opsional)'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(idx, e.target.files[0])}
                        className="hidden"
                      />
                    </label>
                    {q.image && (
                      <button
                        type="button"
                        onClick={() => updateQuestionField(idx, 'image', null)}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        Hapus Gambar
                      </button>
                    )}

                    <label className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
                      <Volume2 className="w-4 h-4 text-indigo-600" />
                      <span>{q.audio ? 'Ganti Audio MP3' : 'Upload Audio Listening (Maks 8 MB)'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={(e) => handleAudioUpload(idx, e.target.files[0])}
                        className="hidden"
                      />
                    </label>
                    {q.audio && (
                      <button
                        type="button"
                        onClick={() => updateQuestionField(idx, 'audio', null)}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        Hapus Audio
                      </button>
                    )}
                  </div>

                  {/* Input URL Audio Eksternal + Batas Pemutaran */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Atau Tempel Link/URL File Audio (.mp3 / .ogg) dari Internet:
                      </label>
                      <input
                        type="url"
                        value={q.audio && !q.audio.startsWith('data:') ? q.audio : ''}
                        onChange={(e) => updateQuestionField(idx, 'audio', e.target.value.trim() || null)}
                        placeholder="https://contoh.com/audio-listening.mp3"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Batas Putar Siswa (0 = Bebas):
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={q.audioMaxPlays || 0}
                        onChange={(e) => updateQuestionField(idx, 'audioMaxPlays', Number(e.target.value) || 0)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white text-center"
                      />
                    </div>
                  </div>

                  {q.audio && (
                    <div className="p-2.5 bg-indigo-50/60 border border-indigo-200 rounded-xl">
                      <audio controls src={q.audio} className="w-full h-9" />
                    </div>
                  )}
                </div>

                {q.image && (
                  <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 inline-block">
                    <img src={q.image} alt="Lampiran Soal" className="max-h-48 rounded-lg object-contain" />
                  </div>
                )}

                {q.type === 'PG' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {['A', 'B', 'C', 'D'].map((optKey) => (
                      <div key={optKey} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQuestionField(idx, 'correctAnswer', optKey)}
                          className={`w-9 h-9 rounded-xl font-bold text-xs shrink-0 transition ${
                            q.correctAnswer === optKey
                              ? 'bg-emerald-600 text-white shadow-md'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                          title="Klik untuk menjadikan Kunci Jawaban"
                        >
                          {optKey}
                        </button>
                        <input
                          type="text"
                          required
                          value={q.options[optKey]}
                          onChange={(e) => updateOptionField(idx, optKey, e.target.value)}
                          placeholder={`Jawaban opsi ${optKey}`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {q.type === 'BS' && (
                  <div className="space-y-2.5">
                    {Array.isArray(q.statements) && q.statements.length > 0 ? (
                      <div className="border border-amber-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-amber-50 text-amber-900">
                            <tr>
                              <th className="px-3 py-2 w-10 text-center">No</th>
                              <th className="px-3 py-2">Pernyataan</th>
                              <th className="px-3 py-2 w-40 text-center">Kunci</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-amber-100">
                            {q.statements.map((st, sIdx) => (
                              <tr key={sIdx}>
                                <td className="px-3 py-2 text-center font-bold">{sIdx + 1}</td>
                                <td className="px-3 py-2">
                                  <input
                                    type="text"
                                    required
                                    value={st.text}
                                    onChange={(e) => {
                                      const updated = [...questions];
                                      updated[idx].statements[sIdx].text = e.target.value;
                                      setQuestions(updated);
                                    }}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                                  />
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <div className="inline-flex rounded-lg overflow-hidden border border-slate-300">
                                    {['BENAR', 'SALAH'].map((choice) => (
                                      <button
                                        key={choice}
                                        type="button"
                                        onClick={() => {
                                          const updated = [...questions];
                                          updated[idx].statements[sIdx].answer = choice;
                                          setQuestions(updated);
                                        }}
                                        className={`px-2.5 py-1 text-[11px] font-bold ${
                                          st.answer === choice
                                            ? choice === 'BENAR'
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-rose-600 text-white'
                                            : 'bg-white text-slate-600'
                                        }`}
                                      >
                                        {choice}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/70 border border-amber-200 p-3 rounded-xl">
                        <span className="text-xs font-bold text-amber-900">
                          Kunci Jawaban Nomor {idx + 1} (Otomatis digabung jadi 1 tabel jika berurutan dengan soal BS lain):
                        </span>
                        <div className="inline-flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                          {['BENAR', 'SALAH'].map((choice) => (
                            <button
                              key={choice}
                              type="button"
                              onClick={() => updateQuestionField(idx, 'correctAnswer', choice)}
                              className={`px-4 py-1.5 text-xs font-extrabold transition ${
                                (q.correctAnswer || 'BENAR') === choice
                                  ? choice === 'BENAR'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                  : 'bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {choice}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {q.type === 'MENJODOHKAN' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-teal-800">
                        Daftar Pasangan Benar (Sisi kanan akan diacak otomatis saat ujian siswa):
                      </span>
                      <button
                        type="button"
                        onClick={() => addMatchingPairRow(idx)}
                        className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-bold rounded-lg"
                      >
                        + Tambah Pasangan
                      </button>
                    </div>
                    <div className="space-y-2">
                      {(q.pairs || []).map((pair, pIdx) => (
                        <div key={pIdx} className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-5">
                            <input
                              type="text"
                              required
                              value={pair.left}
                              onChange={(e) => updateMatchingPair(idx, pIdx, 'left', e.target.value)}
                              placeholder={`Item Kiri ${pIdx + 1}`}
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                            />
                          </div>
                          <div className="col-span-1 text-center font-bold text-teal-600">⇄</div>
                          <div className="col-span-5">
                            <input
                              type="text"
                              required
                              value={pair.right}
                              onChange={(e) => updateMatchingPair(idx, pIdx, 'right', e.target.value)}
                              placeholder={`Pasangan Kanan ${pIdx + 1}`}
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-teal-50/40"
                            />
                          </div>
                          <div className="col-span-1 text-right">
                            <button
                              type="button"
                              onClick={() => removeMatchingPairRow(idx, pIdx)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                              title="Hapus Baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow-lg shadow-indigo-200 transition"
          >
            {editingExamId ? 'Simpan Perubahan Paket Soal' : 'Simpan & Terbitkan Paket Ujian'}
          </button>
        </form>
      )}

      {/* TAB JADWAL MENGAWAS GURU */}
      {tab === 'proctor_schedule' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-800">Jadwal Mengawas & Token Ujian Anda</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daftar sesi ujian yang ditugaskan kepada <b>{user.name}</b> sebagai pengawas ruang beserta token aktifnya.
              </p>
            </div>
            <button
              type="button"
              onClick={printMyProctorSchedulePDF}
              disabled={myProctorSlots.length === 0}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF Jadwal Saya</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3">Hari & Tanggal</th>
                  <th className="px-4 py-3">Jam Pelaksanaan</th>
                  <th className="px-4 py-3">Mata Pelajaran & Paket</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Token Ruang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myProctorSlots.map((sl, idx) => {
                  const indoDate = new Date(`${sl.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  });
                  return (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3.5 font-semibold text-slate-800">{indoDate}</td>
                      <td className="px-4 py-3.5">
                        <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-bold rounded-lg text-xs">
                          {sl.start_time} - {sl.end_time} WIB
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{sl.liveSubject}</p>
                        <p className="text-xs text-slate-500">{sl.liveTitle}</p>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-700">{sl.liveClass}</td>
                      <td className="px-4 py-3.5">
                        <span className="px-3 py-1.5 bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold tracking-widest rounded-xl text-sm">
                          {sl.liveToken}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {myProctorSlots.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center py-10 text-slate-400">
                      Belum ada jadwal mengawas yang ditetapkan oleh Admin untuk akun Anda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB LIVE MONITORING & TAMBAHAN WAKTU */}
      {tab === 'live' && (
        <LiveMonitoringPanel
          exams={exams}
          users={users}
          submissions={submissions}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {/* TAB BERITA ACARA & ABSENSI OTOMATIS */}
      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName={user.name}
          showToast={showToast}
        />
      )}

      {/* TAB 3: HASIL UJIAN, KOREKSI ESAI & EXPORT PDF */}
      {tab === 'results' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <select
              value={activeExamResultObj?.id || ''}
              onChange={(e) => setSelectedExamResult(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.target_class})
                </option>
              ))}
            </select>

            <button
              onClick={exportResultsPDF}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              <span>Download Rekap Nilai PDF</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">Skor Otomatis</th>
                  <th className="px-4 py-3">Skor Esai</th>
                  <th className="px-4 py-3">Nilai Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Koreksi & Rapor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubmissions.map((sub) => {
                  const stu = users.find((u) => u.id === sub.student_id);
                  const hasEssay = activeExamResultObj?.questions?.some((q) => q.type === 'ESAI');
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{stu?.name || 'Siswa'}</p>
                        <p className="text-xs text-slate-500">{stu?.class_name}</p>
                      </td>
                      <td className="px-4 py-3.5 font-semibold">{sub.pg_score}</td>
                      <td className="px-4 py-3.5 font-semibold">
                        {hasEssay ? (sub.is_essay_graded ? sub.essay_score : 'Belum Dinilai') : '-'}
                      </td>
                      <td className="px-4 py-3.5 font-extrabold text-indigo-700 text-base">{sub.total_score}</td>
                      <td className="px-4 py-3.5">
                        {sub.status === 'terminated' ? (
                          <span className="px-2.5 py-1 bg-rose-100 text-rose-700 rounded-full text-xs font-bold">
                            Dihentikan (Pelanggaran)
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-700 rounded-full text-xs font-bold">
                            Selesai
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {hasEssay && (
                            <button
                              onClick={() => openEssayGradingModal(sub, activeExamResultObj)}
                              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl"
                            >
                              Nilai Esai
                            </button>
                          )}
                          <button
                            onClick={() => printSingleStudentReport(sub, activeExamResultObj)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1"
                            title="Cetak / Simpan PDF Laporan Hasil Individu Siswa"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Rapor PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredSubmissions.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-slate-400">
                      Belum ada siswa yang mengumpulkan ujian ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL KOREKSI ESAI */}
      {gradingSub && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 bg-purple-700 text-white flex justify-between items-center">
              <h3 className="font-bold">Penilaian Jawaban Esai</h3>
              <button onClick={() => setGradingSub(null)}>
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {gradingSub.exam.questions
                .filter((q) => q.type === 'ESAI')
                .map((q, idx) => (
                  <div key={q.id} className="p-4 rounded-2xl border border-slate-200 space-y-2.5">
                    <p className="text-xs font-bold text-purple-700">
                      Soal Esai #{idx + 1} (Maksimal {q.points} Poin)
                    </p>
                    <p className="text-sm font-semibold text-slate-800">{q.question}</p>
                    {q.image && <img src={q.image} alt="Soal" className="max-h-36 rounded-lg border" />}
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-sm text-slate-700 whitespace-pre-wrap">
                      {gradingSub.sub.answers?.[q.id] || <em className="text-slate-400">Siswa tidak menjawab.</em>}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <label className="text-xs font-bold text-slate-600">Beri Nilai:</label>
                      <input
                        type="number"
                        min="0"
                        max={q.points}
                        value={essayScoresInput[q.id] ?? ''}
                        onChange={(e) => setEssayScoresInput({ ...essayScoresInput, [q.id]: e.target.value })}
                        className="w-24 px-3 py-1.5 border border-purple-300 rounded-xl text-sm font-bold text-center"
                      />
                    </div>
                  </div>
                ))}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button onClick={() => setGradingSub(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">
                Batal
              </button>
              <button
                onClick={handleSaveEssayGrading}
                className="px-5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold"
              >
                Simpan Nilai Esai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU / SIMULASI SOAL GURU */}
      {previewExam && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-slate-100 w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 bg-indigo-950 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Eye className="w-5 h-5 text-sky-400 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm sm:text-base">
                    Mode Pratinjau Ujian (Simulasi Tampilan Layar Siswa)
                  </h3>
                  <p className="text-[11px] text-indigo-300">
                    {previewExam.title} • {previewExam.subject} • Kelas {previewExam.target_class} ({previewExam.questions?.length || 0} Soal)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewExam(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {(previewExam.questions || []).map((q, idx) => (
                <div key={q.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="px-3 py-1 bg-indigo-50 text-indigo-700 font-extrabold text-xs rounded-lg">
                      Soal No. {idx + 1} ({q.type})
                    </span>
                    <span className="text-xs font-bold text-slate-500">Bobot: {q.points} Poin</span>
                  </div>

                  <p className="text-sm sm:text-base font-medium text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {q.question}
                  </p>

                  {q.image && (
                    <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 inline-block">
                      <img src={q.image} alt="Gambar Soal" className="max-h-56 rounded-lg object-contain" />
                    </div>
                  )}

                  {q.audio && (
                    <StudentQuestionAudioPlayer
                      audioSrc={q.audio}
                      maxPlays={q.audioMaxPlays || 0}
                      playCount={previewAudioCounts[q.id] || 0}
                      onPlayIncrement={() =>
                        setPreviewAudioCounts((prev) => ({
                          ...prev,
                          [q.id]: (prev[q.id] || 0) + 1,
                        }))
                      }
                    />
                  )}

                  {q.type === 'PG' && (
                    <div className="space-y-2">
                      {['A', 'B', 'C', 'D'].map((opt) => {
                        const isSelected = previewAnswers[q.id] === opt;
                        const isCorrectKey = q.correctAnswer === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setPreviewAnswers({ ...previewAnswers, [q.id]: opt })}
                            className={`w-full text-left p-3 rounded-xl border-2 flex items-center justify-between gap-3 transition ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-50/70'
                                : 'border-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                                  isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {opt}
                              </span>
                              <span className="text-sm text-slate-800">{q.options?.[opt]}</span>
                            </div>
                            {isCorrectKey && (
                              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-extrabold rounded">
                                KUNCI
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'BS' && (
                    <div className="flex items-center justify-between bg-amber-50/50 border border-amber-200 p-3 rounded-xl">
                      <span className="text-xs font-bold text-emerald-700">
                        Kunci Jawaban: {q.correctAnswer || 'BENAR'}
                      </span>
                      <div className="inline-flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                        {['BENAR', 'SALAH'].map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setPreviewAnswers({ ...previewAnswers, [q.id]: ch })}
                            className={`px-4 py-1.5 text-xs font-extrabold ${
                              previewAnswers[q.id] === ch
                                ? ch === 'BENAR'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-600 text-white'
                                : 'bg-white text-slate-600'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {q.type === 'MENJODOHKAN' && (
                    <div className="border border-teal-200 rounded-xl overflow-hidden text-xs">
                      <div className="bg-teal-50 px-3 py-2 font-bold text-teal-900">
                        Daftar Pasangan Kunci ({(q.pairs || []).length} Baris):
                      </div>
                      <div className="divide-y divide-teal-100">
                        {(q.pairs || []).map((p, pIdx) => (
                          <div key={pIdx} className="px-3 py-2 flex items-center justify-between gap-2 bg-white">
                            <span className="font-semibold text-slate-800">{p.left}</span>
                            <span className="text-teal-600 font-bold">⇄</span>
                            <span className="font-bold text-teal-800">{p.right}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {q.type === 'ESAI' && (
                    <textarea
                      rows="3"
                      value={previewAnswers[q.id] || ''}
                      onChange={(e) => setPreviewAnswers({ ...previewAnswers, [q.id]: e.target.value })}
                      placeholder="Kotak jawaban esai siswa..."
                      className="w-full p-3 rounded-xl border border-slate-300 text-sm"
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white flex items-center justify-between">
              <span className="text-xs text-slate-500">
                * Jawaban simulasi tidak disimpan ke database.
              </span>
              <button
                type="button"
                onClick={() => setPreviewExam(null)}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DUPLIKAT PAKET UJIAN */}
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
