import React, { useState, useMemo } from 'react';
import {
  Printer,
  FileSpreadsheet,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import * as XLSX from 'xlsx';

const DOC_TYPES = [
  {
    id: 'dokumen_pelengkap',
    label: 'Dokumen Pelengkap',
    shortDesc: 'Lampiran kelengkapan identitas peserta didik, berkas/foto, kehadiran/status, & administrasi rapor',
    icon: ClipboardCheck,
  },
  {
    id: 'nilai_rapor',
    label: 'Nilai Rapor (Kurikulum Merdeka)',
    shortDesc: 'Lembar rapor intrakurikuler per mata pelajaran: Nilai Akhir, Predikat/KKTP, & Capaian Kompetensi',
    icon: BookOpen,
  },
  {
    id: 'kokurikuler',
    label: 'Kokurikuler / Projek',
    shortDesc: 'Lembar rapor kokurikuler: Judul Projek, Dimensi/Capaian, & Catatan Proses',
    icon: Sparkles,
  },
];

function getPredicate(score, kktp = 75) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '-';
  if (n >= 90) return 'Sangat Baik (A)';
  if (n >= 80) return 'Baik (B)';
  if (n >= kktp) return 'Cukup / Tercapai (C)';
  return 'Perlu Bimbingan (D)';
}

function getCapaianDeskripsi(subject, score, kktp = 75) {
  const n = Number(score);
  const subj = subject || 'mata pelajaran';
  if (!Number.isFinite(n)) {
    return `Belum terdapat data asesmen sumatif pada mata pelajaran ${subj}.`;
  }
  if (n >= 90) {
    return `Menunjukkan pemahaman sangat mendalam dan mampu menerapkan konsep ${subj} secara mandiri pada berbagai konteks.`;
  }
  if (n >= 80) {
    return `Menguasai kompetensi inti ${subj} dengan baik dan mampu menyelesaikan tugas/asesmen dengan tepat.`;
  }
  if (n >= kktp) {
    return `Mencapai kriteria ketercapaian pada ${subj}; perlu penguatan lanjutan pada materi tertentu.`;
  }
  return `Belum mencapai kriteria ketercapaian pada ${subj}; memerlukan bimbingan dan pendampingan terarah.`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function ERaporDinasPanel({
  currentUser = {},
  users = [],
  exams = [],
  submissions = [],
  showToast = () => {},
}) {
  const [docType, setDocType] = useState('nilai_rapor');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('ALL');
  const [selectedSubject, setSelectedSubject] = useState('ALL');
  const [semesterLabel, setSemesterLabel] = useState('Ganjil (Semester 1) • Tahun Ajaran 2026/2027');
  const [faseLabel, setFaseLabel] = useState('Fase E');
  const [kktpValue, setKktpValue] = useState(75);
  const [principalName, setPrincipalName] = useState('Kepala Sekolah');
  const [principalNip, setPrincipalNip] = useState('-');
  const [homeroomName, setHomeroomName] = useState(currentUser?.name || 'Wali Kelas');
  const [homeroomNip, setHomeroomNip] = useState('-');
  const [kokurikulerTitle, setKokurikulerTitle] = useState(
    'Gaya Hidup Berkelanjutan & Literasi Sains Lingkungan'
  );
  const [kokurikulerDimensi, setKokurikulerDimensi] = useState(
    'Beriman & Bertakwa, Bernalar Kritis, Gotong Royong'
  );
  const [kokurikulerNotesMap, setKokurikulerNotesMap] = useState({});

  const students = useMemo(
    () => (Array.isArray(users) ? users.filter((u) => u.role === 'siswa') : []),
    [users]
  );

  const availableClasses = useMemo(
    () =>
      [
        ...new Set(
          students
            .map((s) => String(s.class_name || '').trim().toUpperCase())
            .filter(Boolean)
        ),
      ].sort(),
    [students]
  );

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    const list =
      selectedClass === 'ALL'
        ? students
        : students.filter(
            (s) =>
              String(s.class_name || '').trim().toUpperCase() ===
              selectedClass.toUpperCase()
          );
    return [...list].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [students, selectedClass]);

  const targetStudents = useMemo(() => {
    if (!selectedStudentId || selectedStudentId === 'ALL') return classStudents;
    return classStudents.filter((s) => String(s.id) === String(selectedStudentId));
  }, [classStudents, selectedStudentId]);

  const targetStudentIds = useMemo(
    () => new Set(targetStudents.map((s) => String(s.id))),
    [targetStudents]
  );

  const relevantSubmissions = useMemo(
    () =>
      (Array.isArray(submissions) ? submissions : []).filter((sub) =>
        targetStudentIds.has(String(sub.student_id))
      ),
    [submissions, targetStudentIds]
  );

  const availableSubjects = useMemo(() => {
    const subjSet = new Set();
    (Array.isArray(exams) ? exams : []).forEach((ex) => {
      if (ex?.subject) subjSet.add(String(ex.subject).trim());
    });
    relevantSubmissions.forEach((sub) => {
      const ex = (Array.isArray(exams) ? exams : []).find(
        (e) => String(e.id) === String(sub.exam_id)
      );
      if (ex?.subject) subjSet.add(String(ex.subject).trim());
    });
    return [...subjSet].sort();
  }, [exams, relevantSubmissions]);

  const filteredSubmissions = useMemo(() => {
    if (!selectedSubject || selectedSubject === 'ALL') return relevantSubmissions;
    return relevantSubmissions.filter((sub) => {
      const ex = (Array.isArray(exams) ? exams : []).find(
        (e) => String(e.id) === String(sub.exam_id)
      );
      return (
        String(ex?.subject || '').trim().toLowerCase() ===
        selectedSubject.toLowerCase()
      );
    });
  }, [relevantSubmissions, exams, selectedSubject]);

  // 1. Data Dokumen Pelengkap
  const docPelengkapRows = useMemo(() => {
    return targetStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );
      const hasPhoto = Boolean(stu.photo_url);
      const hasExamNum = Boolean(stu.exam_number);
      const hasSubmission = stuSubs.length > 0;
      const allGraded =
        hasSubmission && stuSubs.every((s) => Boolean(s.is_essay_graded));

      const items = [];
      if (hasExamNum) items.push(`No. Peserta (${stu.exam_number})`);
      if (hasPhoto) items.push('Pas Foto');
      if (hasSubmission) items.push(`${stuSubs.length} Nilai Masuk`);

      const isComplete = hasExamNum && hasPhoto && hasSubmission;
      return {
        no: idx + 1,
        student: stu,
        examNumber: stu.exam_number || '-',
        nisn: stu.username || '-',
        name: stu.name || '-',
        className: stu.class_name || '-',
        itemsText: items.length > 0 ? items.join(' • ') : 'Belum ada kelengkapan',
        statusLabel: isComplete
          ? allGraded
            ? 'Lengkap & Final'
            : 'Lengkap (Menunggu Final)'
          : 'Perlu Dilengkapi',
        isComplete,
      };
    });
  }, [targetStudents, filteredSubmissions]);

  // 2. Data Nilai Rapor Kurikulum Merdeka (per siswa & per mapel)
  const nilaiRaporStudentBlocks = useMemo(() => {
    const kktpNum = Number(kktpValue) || 75;
    return targetStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );

      // Kelompokkan berdasarkan mata pelajaran (ambil nilai tertinggi/terbaru per mapel)
      const bySubjectMap = new Map();
      stuSubs.forEach((sub) => {
        const ex = (Array.isArray(exams) ? exams : []).find(
          (e) => String(e.id) === String(sub.exam_id)
        );
        const subjName = String(ex?.subject || 'Mata Pelajaran').trim();
        const existing = bySubjectMap.get(subjName);
        const candidateScore = Number(sub.total_score ?? 0);
        if (!existing || candidateScore >= Number(existing.score ?? -1)) {
          bySubjectMap.set(subjName, {
            subject: subjName,
            examTitle: ex?.title || '-',
            score: Number.isFinite(candidateScore) ? candidateScore : 0,
            predicate: getPredicate(candidateScore, kktpNum),
            capaian: getCapaianDeskripsi(subjName, candidateScore, kktpNum),
          });
        }
      });

      const subjectRows = Array.from(bySubjectMap.values());
      const avgScore =
        subjectRows.length > 0
          ? Number(
              (
                subjectRows.reduce((acc, r) => acc + r.score, 0) /
                subjectRows.length
              ).toFixed(2)
            )
          : null;

      return {
        no: idx + 1,
        student: stu,
        subjectRows,
        avgScore: avgScore !== null ? avgScore.toFixed(2) : '-',
        avgPredicate: avgScore !== null ? getPredicate(avgScore, kktpNum) : '-',
      };
    });
  }, [targetStudents, filteredSubmissions, exams, kktpValue]);

  // 3. Data Kokurikuler / Projek
  const kokurikulerRows = useMemo(() => {
    return targetStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );
      const scores = stuSubs
        .map((s) => Number(s.total_score))
        .filter((n) => Number.isFinite(n));
      const avg =
        scores.length > 0
          ? scores.reduce((a, b) => a + b, 0) / scores.length
          : 78;

      const capaian =
        avg >= 85
          ? 'Sangat Berkembang (SB)'
          : avg >= 75
          ? 'Berkembang Sesuai Harapan (BSH)'
          : 'Mulai Berkembang (MB)';

      const catatan =
        kokurikulerNotesMap[stu.id] ??
        `Aktif berpartisipasi dalam projek "${kokurikulerTitle}" dan menunjukkan komitmen kerja sama tim.`;

      return {
        no: idx + 1,
        student: stu,
        name: stu.name || '-',
        nisn: stu.username || '-',
        className: stu.class_name || '-',
        projectTitle: kokurikulerTitle,
        dimensi: kokurikulerDimensi,
        capaian,
        catatan,
      };
    });
  }, [
    targetStudents,
    filteredSubmissions,
    kokurikulerTitle,
    kokurikulerDimensi,
    kokurikulerNotesMap,
  ]);

  const activeDocMeta =
    DOC_TYPES.find((d) => d.id === docType) || DOC_TYPES[0];

  const buildRaporCss = () => `
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Georgia, serif;
      padding: 20px;
      color: #111827;
      font-size: 11.5px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .page-sheet {
      page-break-after: always;
    }
    .page-sheet:last-child {
      page-break-after: auto;
    }
    .kop-rapor {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 2.5px solid #111827;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .kop-rapor img {
      width: 56px;
      height: 56px;
      object-fit: contain;
    }
    .kop-center {
      flex: 1;
      text-align: center;
    }
    .kop-center .school-name {
      font-size: 16px;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin: 0;
    }
    .kop-center .doc-heading {
      font-size: 13px;
      font-weight: bold;
      text-transform: uppercase;
      margin: 2px 0;
    }
    .kop-center .doc-sub {
      font-size: 11px;
      color: #374151;
      margin: 0;
    }
    .identitas-box {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: 11px;
    }
    .identitas-box td {
      padding: 3px 6px;
      vertical-align: top;
    }
    .identitas-label {
      width: 120px;
      font-weight: bold;
    }
    .identitas-sep {
      width: 10px;
    }
    .rapor-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 11px;
    }
    .rapor-table th,
    .rapor-table td {
      border: 1px solid #1f2937;
      padding: 6px 8px;
      vertical-align: top;
    }
    .rapor-table th {
      background-color: #f3f4f6;
      font-weight: bold;
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 2px 6px;
      border: 1px solid #4b5563;
      border-radius: 3px;
      font-size: 10px;
      font-weight: bold;
    }
    .badge-ok { background: #ecfdf5; color: #065f46; border-color: #059669; }
    .badge-warn { background: #fffbeb; color: #92400e; border-color: #d97706; }
    .badge-info { background: #eff6ff; color: #1e40af; border-color: #2563eb; }
    .ttd-grid {
      width: 100%;
      margin-top: 20px;
      border-collapse: collapse;
      font-size: 11px;
      page-break-inside: avoid;
    }
    .ttd-grid td {
      width: 33.33%;
      text-align: center;
      vertical-align: top;
      padding: 4px 8px;
    }
    .ttd-space {
      height: 56px;
    }
    .ttd-name {
      font-weight: bold;
      text-decoration: underline;
    }
    @media print {
      body { padding: 0; }
      @page { size: A4 portrait; margin: 14mm 14mm 14mm 14mm; }
    }
  `;

  const buildSignaturesHtml = () => `
    <table class="ttd-grid">
      <tr>
        <td>
          Mengetahui,<br/>
          Orang Tua / Wali Peserta Didik
          <div class="ttd-space"></div>
          ( ........................................... )
        </td>
        <td>
          <br/>
          Wali Kelas
          <div class="ttd-space"></div>
          <span class="ttd-name">${escapeHtml(homeroomName)}</span><br/>
          NIP/NUPTK: ${escapeHtml(homeroomNip)}
        </td>
        <td>
          Mengesahkan,<br/>
          Kepala Sekolah
          <div class="ttd-space"></div>
          <span class="ttd-name">${escapeHtml(principalName)}</span><br/>
          NIP/NUPTK: ${escapeHtml(principalNip)}
        </td>
      </tr>
    </table>
  `;

  const handlePrintPdf = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mencetak PDF.', 'error');
      return;
    }
    if (targetStudents.length === 0) {
      showToast('Tidak ada data siswa untuk dicetak.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const classDisplay =
      selectedClass === 'ALL' ? 'Semua Kelas' : `Kelas ${selectedClass}`;
    const studentScopeLabel =
      selectedStudentId === 'ALL'
        ? `Seluruh Siswa (${targetStudents.length} Siswa)`
        : targetStudents[0]?.name || 'Siswa Terpilih';

    let pagesBodyHtml = '';

    if (docType === 'nilai_rapor') {
      pagesBodyHtml = nilaiRaporStudentBlocks
        .map((blk) => {
          const stu = blk.student;
          const rowsHtml =
            blk.subjectRows.length > 0
              ? blk.subjectRows
                  .map(
                    (sr, i) => `
                  <tr>
                    <td style="text-align:center;">${i + 1}</td>
                    <td><strong>${escapeHtml(sr.subject)}</strong></td>
                    <td style="text-align:center; font-weight:bold;">${escapeHtml(String(sr.score))}</td>
                    <td style="text-align:center;">${escapeHtml(sr.predicate)}</td>
                    <td>${escapeHtml(sr.capaian)}</td>
                  </tr>
                `
                  )
                  .join('')
              : `
                <tr>
                  <td colspan="5" style="text-align:center; color:#6b7280; padding:12px;">
                    Belum ada nilai mata pelajaran yang terekam pada filter saat ini.
                  </td>
                </tr>
              `;

          return `
            <div class="page-sheet">
              <div class="kop-rapor">
                <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
                <div class="kop-center">
                  <p class="school-name">SMA IT RIJALUL GOD</p>
                  <p class="doc-heading">LAPORAN HASIL BELAJAR PESERTA DIDIK (RAPOR KURIKULUM MERDEKA)</p>
                  <p class="doc-sub">Semester: ${escapeHtml(semesterLabel)} • KKTP Acuan: ${escapeHtml(String(kktpValue))}</p>
                </div>
              </div>

              <table class="identitas-box">
                <tr>
                  <td class="identitas-label">Nama Peserta Didik</td>
                  <td class="identitas-sep">:</td>
                  <td><strong>${escapeHtml(stu.name || '-')}</strong></td>
                  <td class="identitas-label">Kelas / Fase</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(stu.class_name || '-')} / ${escapeHtml(faseLabel)}</td>
                </tr>
                <tr>
                  <td class="identitas-label">NISN / Username</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(stu.username || '-')}</td>
                  <td class="identitas-label">No. Peserta Ujian</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(stu.exam_number || '-')}</td>
                </tr>
              </table>

              <table class="rapor-table">
                <thead>
                  <tr>
                    <th style="width:38px;">No</th>
                    <th style="width:155px;">Mata Pelajaran</th>
                    <th style="width:68px;">Nilai Akhir</th>
                    <th style="width:125px;">Predikat / Ketercapaian</th>
                    <th>Capaian Kompetensi (Deskripsi)</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                  <tr>
                    <td colspan="2" style="text-align:right; font-weight:bold;">Rata-Rata Capaian Nilai</td>
                    <td style="text-align:center; font-weight:bold;">${escapeHtml(blk.avgScore)}</td>
                    <td style="text-align:center; font-weight:bold;">${escapeHtml(blk.avgPredicate)}</td>
                    <td><em>Diperoleh dari rata-rata nilai akhir mata pelajaran yang terdata.</em></td>
                  </tr>
                </tbody>
              </table>

              ${buildSignaturesHtml()}
            </div>
          `;
        })
        .join('');
    } else if (docType === 'kokurikuler') {
      pagesBodyHtml = kokurikulerRows
        .map((kr) => {
          const stu = kr.student;
          return `
            <div class="page-sheet">
              <div class="kop-rapor">
                <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
                <div class="kop-center">
                  <p class="school-name">SMA IT RIJALUL GOD</p>
                  <p class="doc-heading">RAPOR KOKURIKULER & PROJEK PENGUATAN KARAKTER</p>
                  <p class="doc-sub">Semester: ${escapeHtml(semesterLabel)} • ${escapeHtml(faseLabel)}</p>
                </div>
              </div>

              <table class="identitas-box">
                <tr>
                  <td class="identitas-label">Nama Peserta Didik</td>
                  <td class="identitas-sep">:</td>
                  <td><strong>${escapeHtml(kr.name)}</strong></td>
                  <td class="identitas-label">Kelas / Fase</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(kr.className)} / ${escapeHtml(faseLabel)}</td>
                </tr>
                <tr>
                  <td class="identitas-label">NISN / Username</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(kr.nisn)}</td>
                  <td class="identitas-label">No. Peserta</td>
                  <td class="identitas-sep">:</td>
                  <td>${escapeHtml(stu.exam_number || '-')}</td>
                </tr>
              </table>

              <table class="rapor-table">
                <thead>
                  <tr>
                    <th style="width:170px;">Judul / Tema Projek</th>
                    <th style="width:175px;">Dimensi & Elemen</th>
                    <th style="width:130px;">Capaian</th>
                    <th>Catatan Proses & Perkembangan Siswa</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>${escapeHtml(kr.projectTitle)}</strong></td>
                    <td>${escapeHtml(kr.dimensi)}</td>
                    <td style="text-align:center;">
                      <span class="badge badge-info">${escapeHtml(kr.capaian)}</span>
                    </td>
                    <td>${escapeHtml(kr.catatan)}</td>
                  </tr>
                </tbody>
              </table>

              <p style="font-size:10.5px; color:#374151; margin-top:6px;">
                <strong>Keterangan Capaian:</strong> SB = Sangat Berkembang • BSH = Berkembang Sesuai Harapan • MB = Mulai Berkembang.
              </p>

              ${buildSignaturesHtml()}
            </div>
          `;
        })
        .join('');
    } else {
      // Dokumen Pelengkap (lampiran rekap kelengkapan administrasi)
      const rowsHtml = docPelengkapRows
        .map(
          (r) => `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td style="text-align:center;">${escapeHtml(r.examNumber)}</td>
            <td style="text-align:center;">${escapeHtml(r.nisn)}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center;">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.itemsText)}</td>
            <td style="text-align:center;">
              <span class="badge ${r.isComplete ? 'badge-ok' : 'badge-warn'}">
                ${escapeHtml(r.statusLabel)}
              </span>
            </td>
          </tr>
        `
        )
        .join('');

      pagesBodyHtml = `
        <div class="page-sheet">
          <div class="kop-rapor">
            <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
            <div class="kop-center">
              <p class="school-name">SMA IT RIJALUL GOD</p>
              <p class="doc-heading">LAMPIRAN DOKUMEN PELENGKAP ADMINISTRASI RAPOR</p>
              <p class="doc-sub">Cakupan: ${escapeHtml(classDisplay)} • ${escapeHtml(studentScopeLabel)} • ${escapeHtml(semesterLabel)}</p>
            </div>
          </div>

          <table class="rapor-table">
            <thead>
              <tr>
                <th style="width:38px;">No</th>
                <th style="width:105px;">No. Peserta</th>
                <th style="width:105px;">NISN / Akun</th>
                <th>Nama Peserta Didik</th>
                <th style="width:65px;">Kelas</th>
                <th>Kelengkapan Berkas / Data</th>
                <th style="width:130px;">Status</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>

          ${buildSignaturesHtml()}
        </div>
      `;
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>PDF ${escapeHtml(activeDocMeta.label)} - ${escapeHtml(classDisplay)}</title>
        <style>${buildRaporCss()}</style>
      </head>
      <body>
        ${pagesBodyHtml}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `);
    win.document.close();
  };

  const handleExportExcel = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mengunduh Excel.', 'error');
      return;
    }
    if (targetStudents.length === 0) {
      showToast('Tidak ada data siswa untuk diekspor.', 'error');
      return;
    }

    let rows = [];
    let sheetName = 'Rapor_KM';

    if (docType === 'nilai_rapor') {
      sheetName = 'Nilai_Rapor_KM';
      nilaiRaporStudentBlocks.forEach((blk) => {
        if (blk.subjectRows.length === 0) {
          rows.push({
            No: blk.no,
            Nama_Siswa: blk.student.name || '-',
            NISN: blk.student.username || '-',
            Kelas: blk.student.class_name || '-',
            Fase: faseLabel,
            Mata_Pelajaran: '-',
            Nilai_Akhir: '-',
            Predikat: '-',
            Capaian_Kompetensi: 'Belum ada nilai masuk',
          });
        } else {
          blk.subjectRows.forEach((sr) => {
            rows.push({
              No: blk.no,
              Nama_Siswa: blk.student.name || '-',
              NISN: blk.student.username || '-',
              Kelas: blk.student.class_name || '-',
              Fase: faseLabel,
              Mata_Pelajaran: sr.subject,
              Nilai_Akhir: sr.score,
              Predikat: sr.predicate,
              Capaian_Kompetensi: sr.capaian,
            });
          });
        }
      });
    } else if (docType === 'kokurikuler') {
      sheetName = 'Kokurikuler';
      rows = kokurikulerRows.map((kr) => ({
        No: kr.no,
        Nama_Siswa: kr.name,
        NISN: kr.nisn,
        Kelas: kr.className,
        Fase: faseLabel,
        Judul_Projek: kr.projectTitle,
        Dimensi: kr.dimensi,
        Capaian: kr.capaian,
        Catatan_Proses: kr.catatan,
      }));
    } else {
      sheetName = 'Dokumen_Pelengkap';
      rows = docPelengkapRows.map((r) => ({
        No: r.no,
        No_Peserta: r.examNumber,
        NISN: r.nisn,
        Nama_Siswa: r.name,
        Kelas: r.className,
        Kelengkapan_Data: r.itemsText,
        Status: r.statusLabel,
      }));
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `Rapor_${docType}_${selectedClass}.xlsx`);
    showToast(`File Excel ${activeDocMeta.label} berhasil diunduh.`);
  };

  const ActiveIcon = activeDocMeta.icon;

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-800 text-base">
              e-Rapor Dinas — Format Kurikulum Merdeka
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cetak PDF rapor per siswa (1 siswa per halaman A4) dengan blok identitas rapor, predikat/capaian kompetensi, serta tanda tangan Orang Tua, Wali Kelas, dan Kepala Sekolah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF ({activeDocMeta.label})</span>
            </button>
          </div>
        </div>

        {/* Pilihan Jenis Dokumen */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {DOC_TYPES.map((item) => {
            const IconComp = item.icon;
            const active = docType === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDocType(item.id)}
                className={`text-left p-3.5 rounded-2xl border transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <IconComp
                    className={`w-4 h-4 ${
                      active ? 'text-indigo-700' : 'text-slate-500'
                    }`}
                  />
                  <span
                    className={`text-xs font-extrabold ${
                      active ? 'text-indigo-900' : 'text-slate-800'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  {item.shortDesc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Filter Kelas, Siswa, Mapel & Fase */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              1. Pilih Kelas (Wajib)
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedStudentId('ALL');
                setSelectedSubject('ALL');
              }}
              className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none ${
                !selectedClass
                  ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                  : 'border-slate-300 bg-white text-slate-800'
              }`}
            >
              <option value="">-- Pilih Kelas Terlebih Dahulu --</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
              <option value="ALL">Semua Kelas ({students.length} Siswa)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              2. Pilih Siswa (1 Siswa atau Semua)
            </label>
            <select
              disabled={!selectedClass}
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="ALL">Semua Siswa di Kelas ({classStudents.length})</option>
              {classStudents.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.name} ({stu.class_name || '-'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              3. Filter Mata Pelajaran
            </label>
            <select
              disabled={!selectedClass || docType === 'kokurikuler'}
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
            >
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
              4. Fase & KKTP Acuan
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={faseLabel}
                onChange={(e) => setFaseLabel(e.target.value)}
                placeholder="Fase E"
                className="w-full px-2.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
              />
              <input
                type="number"
                min="0"
                max="100"
                value={kktpValue}
                onChange={(e) => setKktpValue(e.target.value)}
                placeholder="KKTP 75"
                className="w-full px-2.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
              />
            </div>
          </div>
        </div>

        {/* Pengaturan Identitas Rapor & Penandatangan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Semester & Tahun Ajaran
            </label>
            <input
              type="text"
              value={semesterLabel}
              onChange={(e) => setSemesterLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Nama Wali Kelas (NIP/NUPTK)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={homeroomName}
                onChange={(e) => setHomeroomName(e.target.value)}
                placeholder="Wali Kelas"
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
              <input
                type="text"
                value={homeroomNip}
                onChange={(e) => setHomeroomNip(e.target.value)}
                placeholder="NIP/NUPTK"
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Nama Kepala Sekolah (NIP/NUPTK)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="Kepala Sekolah"
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
              <input
                type="text"
                value={principalNip}
                onChange={(e) => setPrincipalNip(e.target.value)}
                placeholder="NIP/NUPTK"
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>
          </div>
          {docType === 'kokurikuler' ? (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Judul Projek Kokurikuler
              </label>
              <input
                type="text"
                value={kokurikulerTitle}
                onChange={(e) => setKokurikulerTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>
          ) : (
            <div className="flex items-end">
              <p className="text-[11px] text-slate-500 pb-2">
                Mode cetak: <strong>{targetStudents.length} lembar</strong> siswa siap dicetak (A4).
              </p>
            </div>
          )}
        </div>

        {docType === 'kokurikuler' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Dimensi & Elemen Kokurikuler
            </label>
            <input
              type="text"
              value={kokurikulerDimensi}
              onChange={(e) => setKokurikulerDimensi(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
            />
          </div>
        )}
      </div>

      {/* Pratinjau Sesuai Jenis Dokumen */}
      {!selectedClass ? (
        <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <ActiveIcon className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-slate-800 text-sm sm:text-base">
            Pilih Kelas Terlebih Dahulu untuk Memuat {activeDocMeta.label}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Setelah kelas dipilih, Anda bisa memilih satu siswa atau seluruh kelas lalu mencetak PDF rapor dengan format Kurikulum Merdeka.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {docType === 'nilai_rapor' &&
            nilaiRaporStudentBlocks.map((blk) => (
              <div
                key={blk.student.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold text-slate-800">
                      {blk.no}. {blk.student.name || '-'}
                    </span>
                    <span className="text-xs text-slate-500 ml-2">
                      • Kelas {blk.student.class_name || '-'} ({faseLabel}) • NISN: {blk.student.username || '-'}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-indigo-700">
                    Rata-Rata: {blk.avgScore} ({blk.avgPredicate})
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50/70 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 w-12 text-center">No</th>
                        <th className="px-4 py-2.5">Mata Pelajaran</th>
                        <th className="px-4 py-2.5 text-center">Nilai Akhir</th>
                        <th className="px-4 py-2.5 text-center">Predikat</th>
                        <th className="px-4 py-2.5">Capaian Kompetensi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {blk.subjectRows.length > 0 ? (
                        blk.subjectRows.map((sr, i) => (
                          <tr key={sr.subject} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 text-center text-slate-500">{i + 1}</td>
                            <td className="px-4 py-2.5 font-bold text-slate-800">{sr.subject}</td>
                            <td className="px-4 py-2.5 text-center font-extrabold text-indigo-700">
                              {sr.score}
                            </td>
                            <td className="px-4 py-2.5 text-center text-xs font-bold text-slate-700">
                              {sr.predicate}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">{sr.capaian}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="5" className="px-4 py-6 text-center text-xs text-slate-400">
                            Belum ada nilai mata pelajaran yang masuk.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

          {docType === 'kokurikuler' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800 uppercase">
                  Pratinjau Kokurikuler / Projek ({targetStudents.length} Siswa)
                </span>
                <span className="text-xs text-slate-500">Fase: {faseLabel}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">No</th>
                      <th className="px-4 py-3">Nama Siswa</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Judul Projek</th>
                      <th className="px-4 py-3 text-center">Capaian</th>
                      <th className="px-4 py-3">Catatan Proses (Dapat Diedit)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kokurikulerRows.map((r) => (
                      <tr key={r.student.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                        <td className="px-4 py-3 font-bold">{r.className}</td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                          {r.projectTitle}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                            {r.capaian}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            value={r.catatan}
                            onChange={(e) =>
                              setKokurikulerNotesMap((prev) => ({
                                ...prev,
                                [r.student.id]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {docType === 'dokumen_pelengkap' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800 uppercase">
                  Pratinjau Dokumen Pelengkap ({targetStudents.length} Siswa)
                </span>
                <UserCheck className="w-4 h-4 text-indigo-700" />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">No</th>
                      <th className="px-4 py-3">No. Peserta</th>
                      <th className="px-4 py-3">NISN / Akun</th>
                      <th className="px-4 py-3">Nama Siswa</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Kelengkapan Berkas / Data</th>
                      <th className="px-4 py-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {docPelengkapRows.map((r) => (
                      <tr key={r.student.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                        <td className="px-4 py-3 font-mono text-xs">{r.examNumber}</td>
                        <td className="px-4 py-3 font-mono text-xs">{r.nisn}</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                        <td className="px-4 py-3 font-bold">{r.className}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{r.itemsText}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              r.isComplete
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {r.statusLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
