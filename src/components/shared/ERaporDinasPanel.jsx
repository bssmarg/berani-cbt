import React, { useState, useMemo } from 'react';
import {
  Printer,
  FileSpreadsheet,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import * as XLSX from 'xlsx';

const DOC_TYPES = [
  {
    id: 'dokumen_pelengkap',
    label: 'Dokumen Pelengkap',
    shortDesc: 'Rekap kelengkapan data peserta, berkas/foto, status ujian, & administrasi rapor',
    icon: ClipboardCheck,
  },
  {
    id: 'nilai_rapor',
    label: 'Nilai Rapor',
    shortDesc: 'Rekap nilai rapor akademik siswa per mata pelajaran, rata-rata, & predikat',
    icon: BookOpen,
  },
  {
    id: 'kokurikuler',
    label: 'Kokurikuler',
    shortDesc: 'Lembar rekap kegiatan kokurikuler / projek siswa, capaian, & catatan pembina',
    icon: Sparkles,
  },
];

function getPredicate(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '-';
  if (n >= 90) return 'A (Sangat Baik)';
  if (n >= 80) return 'B (Baik)';
  if (n >= 75) return 'C (Cukup)';
  return 'D (Perlu Bimbingan)';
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
  const [docType, setDocType] = useState('dokumen_pelengkap');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('ALL');
  const [semesterLabel, setSemesterLabel] = useState('Ganjil Tahun Pelajaran 2026/2027');
  const [kokurikulerTheme, setKokurikulerTheme] = useState(
    'Penguatan Karakter, Literasi Saintek, & Kepemimpinan Siswa'
  );
  const [kokurikulerNotesMap, setKokurikulerNotesMap] = useState({});

  const students = useMemo(
    () => (Array.isArray(users) ? users.filter((u) => u.role === 'siswa') : []),
    [users]
  );

  const availableClasses = useMemo(
    () =>
      [...new Set(students.map((s) => String(s.class_name || '').trim().toUpperCase()).filter(Boolean))].sort(),
    [students]
  );

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    const list =
      selectedClass === 'ALL'
        ? students
        : students.filter(
            (s) => String(s.class_name || '').trim().toUpperCase() === selectedClass.toUpperCase()
          );
    return [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [students, selectedClass]);

  const classStudentIds = useMemo(
    () => new Set(classStudents.map((s) => String(s.id))),
    [classStudents]
  );

  const classSubmissions = useMemo(
    () =>
      (Array.isArray(submissions) ? submissions : []).filter((sub) =>
        classStudentIds.has(String(sub.student_id))
      ),
    [submissions, classStudentIds]
  );

  const availableSubjects = useMemo(() => {
    const subjSet = new Set();
    classSubmissions.forEach((sub) => {
      const ex = (Array.isArray(exams) ? exams : []).find(
        (e) => String(e.id) === String(sub.exam_id)
      );
      if (ex?.subject) subjSet.add(String(ex.subject).trim());
    });
    return [...subjSet].sort();
  }, [classSubmissions, exams]);

  const filteredSubmissions = useMemo(() => {
    if (!selectedSubject || selectedSubject === 'ALL') return classSubmissions;
    return classSubmissions.filter((sub) => {
      const ex = (Array.isArray(exams) ? exams : []).find(
        (e) => String(e.id) === String(sub.exam_id)
      );
      return String(ex?.subject || '').trim().toLowerCase() === selectedSubject.toLowerCase();
    });
  }, [classSubmissions, exams, selectedSubject]);

  // Data khusus 1: Dokumen Pelengkap (kelengkapan berkas/foto/peserta & status administrasi)
  const docPelengkapRows = useMemo(() => {
    return classStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );
      const hasPhoto = Boolean(stu.photo_url);
      const hasExamNum = Boolean(stu.exam_number);
      const hasSubmission = stuSubs.length > 0;
      const allGraded =
        hasSubmission && stuSubs.every((s) => Boolean(s.is_essay_graded));

      const checklistItems = [];
      if (hasExamNum) checklistItems.push('No. Peserta');
      if (hasPhoto) checklistItems.push('Pas Foto');
      if (hasSubmission) checklistItems.push(`${stuSubs.length} Data Nilai`);

      const isComplete = hasExamNum && hasPhoto && hasSubmission;
      return {
        no: idx + 1,
        student: stu,
        examNumber: stu.exam_number || '-',
        username: stu.username || '-',
        name: stu.name || '-',
        className: stu.class_name || '-',
        submissionsCount: stuSubs.length,
        checklistText: checklistItems.length > 0 ? checklistItems.join(', ') : 'Belum Lengkap',
        statusLabel: isComplete
          ? allGraded
            ? 'Lengkap & Final'
            : 'Lengkap (Menunggu Final)'
          : 'Perlu Dilengkapi',
        isComplete,
      };
    });
  }, [classStudents, filteredSubmissions]);

  // Data khusus 2: Nilai Rapor (rekap capaian nilai per siswa, rata-rata, dan predikat)
  const nilaiRaporRows = useMemo(() => {
    return classStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );
      const scores = stuSubs
        .map((s) => Number(s.total_score))
        .filter((n) => Number.isFinite(n));
      const avgScore =
        scores.length > 0
          ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2))
          : null;

      const mapelBreakdown = stuSubs
        .map((s) => {
          const ex = (Array.isArray(exams) ? exams : []).find(
            (e) => String(e.id) === String(s.exam_id)
          );
          const subj = ex?.subject || 'Mapel';
          return `${subj}: ${Number(s.total_score ?? 0)}`;
        })
        .join(' | ');

      return {
        no: idx + 1,
        student: stu,
        nisn: stu.username || '-',
        name: stu.name || '-',
        className: stu.class_name || '-',
        mapelBreakdown: mapelBreakdown || 'Belum ada nilai masuk',
        avgScore: avgScore !== null ? avgScore.toFixed(2) : '-',
        predicate: avgScore !== null ? getPredicate(avgScore) : '-',
      };
    });
  }, [classStudents, filteredSubmissions, exams]);

  // Data khusus 3: Kokurikuler (kegiatan kokurikuler / projek & capaian karakter siswa)
  const kokurikulerRows = useMemo(() => {
    return classStudents.map((stu, idx) => {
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

      const defaultCapaian =
        avg >= 85
          ? 'Sangat Berkembang (Aktif & Mandiri)'
          : avg >= 75
          ? 'Berkembang Sesuai Harapan'
          : 'Mulai Berkembang (Perlu Pendampingan)';

      const customNote =
        kokurikulerNotesMap[stu.id] ??
        `Mengikuti kegiatan ${kokurikulerTheme} secara tertib.`;

      return {
        no: idx + 1,
        student: stu,
        name: stu.name || '-',
        className: stu.class_name || '-',
        activityName: kokurikulerTheme,
        capaian: defaultCapaian,
        catatan: customNote,
      };
    });
  }, [classStudents, filteredSubmissions, kokurikulerTheme, kokurikulerNotesMap]);

  const activeDocMeta =
    DOC_TYPES.find((d) => d.id === docType) || DOC_TYPES[0];

  const handleExportExcel = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mengunduh Excel.', 'error');
      return;
    }
    if (classStudents.length === 0) {
      showToast('Tidak ada data siswa pada kelas yang dipilih.', 'error');
      return;
    }

    let rows = [];
    let sheetName = 'eRapor';

    if (docType === 'dokumen_pelengkap') {
      sheetName = 'Dokumen_Pelengkap';
      rows = docPelengkapRows.map((r) => ({
        No: r.no,
        No_Peserta: r.examNumber,
        NISN_Username: r.username,
        Nama_Siswa: r.name,
        Kelas: r.className,
        Kelengkapan_Data: r.checklistText,
        Jumlah_Data_Nilai: r.submissionsCount,
        Status_Administrasi: r.statusLabel,
      }));
    } else if (docType === 'nilai_rapor') {
      sheetName = 'Nilai_Rapor';
      rows = nilaiRaporRows.map((r) => ({
        No: r.no,
        NISN_Username: r.nisn,
        Nama_Siswa: r.name,
        Kelas: r.className,
        Rincian_Mata_Pelajaran: r.mapelBreakdown,
        Rata_Rata_Nilai: r.avgScore,
        Predikat: r.predicate,
      }));
    } else {
      sheetName = 'Kokurikuler';
      rows = kokurikulerRows.map((r) => ({
        No: r.no,
        Nama_Siswa: r.name,
        Kelas: r.className,
        Topik_Kokurikuler: r.activityName,
        Capaian_Dimensi: r.capaian,
        Catatan_Pembina: r.catatan,
      }));
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `eRapor_${docType}_${selectedClass}.xlsx`);
    showToast(`File Excel ${activeDocMeta.label} berhasil diunduh.`);
  };

  const handlePrintPerStudentPdf = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mencetak PDF per siswa.', 'error');
      return;
    }
    if (classStudents.length === 0) {
      showToast('Tidak ada data siswa untuk dicetak.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const subjectLabel = selectedSubject === 'ALL' ? 'Semua Mata Pelajaran' : selectedSubject;

    const pagesHtml = classStudents
      .map((stu, idx) => {
        const stuSubs = filteredSubmissions.filter(
          (s) => String(s.student_id) === String(stu.id)
        );
        const pelengkap = docPelengkapRows.find(
          (r) => String(r.student.id) === String(stu.id)
        );
        const nilaiRapor = nilaiRaporRows.find(
          (r) => String(r.student.id) === String(stu.id)
        );
        const kokur = kokurikulerRows.find(
          (r) => String(r.student.id) === String(stu.id)
        );

        let sheetTitle = '';
        let bodyContentHtml = '';

        if (docType === 'dokumen_pelengkap') {
          sheetTitle = 'LEMBAR VERIFIKASI DOKUMEN PELENGKAP PESERTA DIDIK';
          const items = [
            { label: 'Nomor Peserta Ujian', val: stu.exam_number || 'Belum terisi', ok: Boolean(stu.exam_number) },
            { label: 'NISN / Akun Login', val: stu.username || '-', ok: Boolean(stu.username) },
            { label: 'Pas Foto Profil', val: stu.photo_url ? 'Tersedia' : 'Belum diupload', ok: Boolean(stu.photo_url) },
            {
              label: `Data Nilai (${subjectLabel})`,
              val: stuSubs.length > 0 ? `${stuSubs.length} data tersimpan` : 'Belum ada nilai',
              ok: stuSubs.length > 0,
            },
          ];

          bodyContentHtml = `
            <table class="detail-table">
              <thead>
                <tr>
                  <th style="width:45px;">No</th>
                  <th>Komponen Kelengkapan</th>
                  <th style="width:190px;">Keterangan / Data</th>
                  <th style="width:130px;">Status</th>
                </tr>
              </thead>
              <tbody>
                ${items
                  .map(
                    (it, i) => `
                  <tr>
                    <td style="text-align:center;">${i + 1}</td>
                    <td><strong>${escapeHtml(it.label)}</strong></td>
                    <td>${escapeHtml(it.val)}</td>
                    <td style="text-align:center;">
                      <span class="badge ${it.ok ? 'badge-ok' : 'badge-warn'}">
                        ${it.ok ? 'Terpenuhi' : 'Belum Lengkap'}
                      </span>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
            <div class="note-box">
              <strong>Status Administrasi Akhir:</strong> ${escapeHtml(pelengkap?.statusLabel || 'Perlu Dilengkapi')}
            </div>
          `;
        } else if (docType === 'nilai_rapor') {
          sheetTitle = 'LAPORAN CAPAIAN NILAI RAPOR AKADEMIK PESERTA DIDIK';
          const mapelRowsHtml =
            stuSubs.length > 0
              ? stuSubs
                  .map((s, i) => {
                    const ex = (Array.isArray(exams) ? exams : []).find(
                      (e) => String(e.id) === String(s.exam_id)
                    );
                    const totalVal = Number(s.total_score ?? 0);
                    return `
                    <tr>
                      <td style="text-align:center;">${i + 1}</td>
                      <td><strong>${escapeHtml(ex?.subject || 'Mata Pelajaran')}</strong></td>
                      <td>${escapeHtml(ex?.title || '-')}</td>
                      <td style="text-align:center;">${escapeHtml(String(s.pg_score ?? '-'))}</td>
                      <td style="text-align:center;">${escapeHtml(String(s.essay_score ?? '-'))}</td>
                      <td style="text-align:center; font-weight:bold; color:#1d4ed8;">${escapeHtml(String(totalVal))}</td>
                      <td style="text-align:center;">${escapeHtml(getPredicate(totalVal))}</td>
                    </tr>
                  `;
                  })
                  .join('')
              : `
                <tr>
                  <td colspan="7" style="text-align:center; color:#64748b; padding:14px;">
                    Belum ada data nilai pada filter yang dipilih.
                  </td>
                </tr>
              `;

          bodyContentHtml = `
            <table class="detail-table">
              <thead>
                <tr>
                  <th style="width:40px;">No</th>
                  <th>Mata Pelajaran</th>
                  <th>Paket / Materi Ujian</th>
                  <th style="width:65px;">Objektif</th>
                  <th style="width:65px;">Esai</th>
                  <th style="width:75px;">Nilai Akhir</th>
                  <th style="width:125px;">Predikat</th>
                </tr>
              </thead>
              <tbody>${mapelRowsHtml}</tbody>
            </table>
            <div class="summary-grid">
              <div class="summary-card">
                <span>Rata-Rata Nilai</span>
                <strong>${escapeHtml(nilaiRapor?.avgScore || '-')}</strong>
              </div>
              <div class="summary-card">
                <span>Predikat Keseluruhan</span>
                <strong>${escapeHtml(nilaiRapor?.predicate || '-')}</strong>
              </div>
            </div>
          `;
        } else {
          sheetTitle = 'CATATAN KOKURIKULER & PROJEK PESERTA DIDIK';
          bodyContentHtml = `
            <table class="detail-table">
              <thead>
                <tr>
                  <th style="width:180px;">Aspek Kokurikuler</th>
                  <th>Uraian / Penilaian Peserta Didik</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Kegiatan / Tema</strong></td>
                  <td>${escapeHtml(kokur?.activityName || kokurikulerTheme)}</td>
                </tr>
                <tr>
                  <td><strong>Capaian Perkembangan</strong></td>
                  <td><span class="badge badge-info">${escapeHtml(kokur?.capaian || '-')}</span></td>
                </tr>
                <tr>
                  <td><strong>Catatan Pembina</strong></td>
                  <td style="min-height:70px;">${escapeHtml(kokur?.catatan || '-')}</td>
                </tr>
              </tbody>
            </table>
          `;
        }

        return `
          <section class="student-page ${idx < classStudents.length - 1 ? 'page-break' : ''}">
            <div class="kop">
              <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
              <div class="kop-text">
                <h1>SMA IT RIJALUL GOD</h1>
                <h2>${escapeHtml(sheetTitle)}</h2>
                <p>${escapeHtml(semesterLabel)}</p>
              </div>
            </div>

            <div class="student-bio">
              <div><strong>Nama Peserta Didik:</strong> ${escapeHtml(stu.name || '-')}</div>
              <div><strong>Kelas:</strong> ${escapeHtml(stu.class_name || '-')}</div>
              <div><strong>NISN / Akun:</strong> ${escapeHtml(stu.username || '-')}</div>
              <div><strong>No. Peserta:</strong> ${escapeHtml(stu.exam_number || '-')}</div>
            </div>

            ${bodyContentHtml}

            <div class="sign-wrap">
              <div class="sign-box">
                <p>Wali Kelas / Petugas,</p>
                <br/><br/><br/>
                <p><strong><u>${escapeHtml(currentUser?.name || 'Administrator / Guru')}</u></strong></p>
              </div>
            </div>
          </section>
        `;
      })
      .join('');

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Cetak PDF per Siswa (${escapeHtml(activeDocMeta.label)}) - ${escapeHtml(selectedClass)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            padding: 20px;
            color: #0f172a;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .student-page { margin-bottom: 24px; }
          .page-break { page-break-after: always; }
          .kop {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            border-bottom: 3px double #0f172a;
            padding-bottom: 10px;
            margin-bottom: 14px;
          }
          .kop img { width: 52px; height: 52px; object-fit: contain; }
          .kop-text { text-align: center; }
          .kop-text h1 { margin: 0; font-size: 16px; text-transform: uppercase; }
          .kop-text h2 { margin: 3px 0 0 0; font-size: 12.5px; color: #1e3a8a; }
          .kop-text p { margin: 2px 0 0 0; font-size: 11px; color: #475569; }
          .student-bio {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px 16px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 10px 14px;
            font-size: 11.5px;
            margin-bottom: 14px;
          }
          .detail-table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 14px; }
          .detail-table th, .detail-table td { border: 1px solid #94a3b8; padding: 7px 9px; vertical-align: top; }
          .detail-table th { background: #e2e8f0; text-align: center; font-size: 10.5px; }
          .note-box {
            background: #f1f5f9;
            border-left: 4px solid #1e40af;
            padding: 9px 12px;
            font-size: 11.5px;
            border-radius: 6px;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            margin-top: 10px;
          }
          .summary-card {
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            border-radius: 8px;
            padding: 10px 12px;
            font-size: 11.5px;
          }
          .summary-card span { display: block; color: #475569; font-size: 10.5px; }
          .summary-card strong { font-size: 14px; color: #0f172a; margin-top: 2px; display: block; }
          .badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: bold;
          }
          .badge-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
          .badge-warn { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
          .badge-info { background: #e0e7ff; color: #1e40af; border: 1px solid #a5b4fc; }
          .sign-wrap { display: flex; justify-content: flex-end; margin-top: 24px; font-size: 11.5px; }
          .sign-box { width: 220px; text-align: center; }
          @media print {
            body { padding: 0; }
            .student-page { margin-bottom: 0; }
            @page { margin: 12mm; }
          }
        </style>
      </head>
      <body>
        ${pagesHtml}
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

  const handlePrintPdf = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mencetak PDF.', 'error');
      return;
    }
    if (classStudents.length === 0) {
      showToast('Tidak ada data siswa untuk dicetak.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const classLabel = selectedClass === 'ALL' ? 'Semua Kelas' : `Kelas ${selectedClass}`;
    const subjectLabel = selectedSubject === 'ALL' ? 'Semua Mata Pelajaran' : selectedSubject;

    let docTitle = '';
    let docSubtitle = '';
    let tableHeadHtml = '';
    let tableBodyHtml = '';
    let summaryBoxHtml = '';

    if (docType === 'dokumen_pelengkap') {
      docTitle = 'LAMPIRAN DOKUMEN PELENGKAP ADMINISTRASI RAPOR & UJIAN';
      docSubtitle = `Daftar Kelengkapan Data Peserta, Berkas/Foto, & Status Administrasi • ${escapeHtml(semesterLabel)}`;
      const completeCount = docPelengkapRows.filter((r) => r.isComplete).length;
      summaryBoxHtml = `
        <div class="meta-strip">
          <div><strong>Kelas:</strong> ${escapeHtml(classLabel)}</div>
          <div><strong>Cakupan Mapel:</strong> ${escapeHtml(subjectLabel)}</div>
          <div><strong>Kelengkapan:</strong> ${completeCount} / ${docPelengkapRows.length} Siswa Lengkap</div>
        </div>
      `;
      tableHeadHtml = `
        <tr>
          <th style="width:42px;">No</th>
          <th style="width:115px;">No. Peserta</th>
          <th style="width:115px;">NISN / Akun</th>
          <th>Nama Peserta Didik</th>
          <th style="width:75px;">Kelas</th>
          <th>Item Data Terpenuhi</th>
          <th style="width:140px;">Status Administrasi</th>
        </tr>
      `;
      tableBodyHtml = docPelengkapRows
        .map(
          (r) => `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td style="text-align:center; font-family:monospace;">${escapeHtml(r.examNumber)}</td>
            <td style="text-align:center; font-family:monospace;">${escapeHtml(r.username)}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center;">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.checklistText)}</td>
            <td style="text-align:center;">
              <span class="badge ${r.isComplete ? 'badge-ok' : 'badge-warn'}">
                ${escapeHtml(r.statusLabel)}
              </span>
            </td>
          </tr>
        `
        )
        .join('');
    } else if (docType === 'nilai_rapor') {
      docTitle = 'REKAPITULASI CAPAIAN NILAI RAPOR AKADEMIK SISWA';
      docSubtitle = `Format Nilai Rapor, Rincian Mata Pelajaran, Rata-Rata, & Predikat • ${escapeHtml(semesterLabel)}`;
      const validAvgs = nilaiRaporRows
        .map((r) => Number(r.avgScore))
        .filter((n) => Number.isFinite(n));
      const classMean =
        validAvgs.length > 0
          ? (validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length).toFixed(2)
          : '-';
      summaryBoxHtml = `
        <div class="meta-strip">
          <div><strong>Kelas:</strong> ${escapeHtml(classLabel)}</div>
          <div><strong>Mata Pelajaran:</strong> ${escapeHtml(subjectLabel)}</div>
          <div><strong>Rata-Rata Kelas:</strong> ${escapeHtml(String(classMean))}</div>
        </div>
      `;
      tableHeadHtml = `
        <tr>
          <th style="width:42px;">No</th>
          <th style="width:115px;">NISN / Akun</th>
          <th>Nama Peserta Didik</th>
          <th style="width:75px;">Kelas</th>
          <th>Rincian Capaian per Mata Pelajaran</th>
          <th style="width:85px;">Rata-Rata</th>
          <th style="width:135px;">Predikat</th>
        </tr>
      `;
      tableBodyHtml = nilaiRaporRows
        .map(
          (r) => `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td style="text-align:center; font-family:monospace;">${escapeHtml(r.nisn)}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center;">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.mapelBreakdown)}</td>
            <td style="text-align:center; font-weight:bold; color:#1d4ed8;">${escapeHtml(r.avgScore)}</td>
            <td style="text-align:center;">${escapeHtml(r.predicate)}</td>
          </tr>
        `
        )
        .join('');
    } else {
      docTitle = 'LEMBAR PENILAIAN KEGIATAN KOKURIKULER & PROJEK SISWA';
      docSubtitle = `Rekap Kegiatan Kokurikuler, Capaian Dimensi, & Catatan Pembina • ${escapeHtml(semesterLabel)}`;
      summaryBoxHtml = `
        <div class="meta-strip">
          <div><strong>Kelas:</strong> ${escapeHtml(classLabel)}</div>
          <div><strong>Fokus Kokurikuler:</strong> ${escapeHtml(kokurikulerTheme)}</div>
          <div><strong>Jumlah Siswa:</strong> ${kokurikulerRows.length} Orang</div>
        </div>
      `;
      tableHeadHtml = `
        <tr>
          <th style="width:42px;">No</th>
          <th style="width:190px;">Nama Peserta Didik</th>
          <th style="width:75px;">Kelas</th>
          <th style="width:170px;">Kegiatan Kokurikuler</th>
          <th style="width:155px;">Capaian</th>
          <th>Catatan Pembina / Pendamping</th>
        </tr>
      `;
      tableBodyHtml = kokurikulerRows
        .map(
          (r) => `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center;">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.activityName)}</td>
            <td style="text-align:center;"><span class="badge badge-info">${escapeHtml(r.capaian)}</span></td>
            <td>${escapeHtml(r.catatan)}</td>
          </tr>
        `
        )
        .join('');
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(docTitle)} - ${escapeHtml(classLabel)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            padding: 22px;
            color: #0f172a;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .kop {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            border-bottom: 3px double #0f172a;
            padding-bottom: 10px;
            margin-bottom: 14px;
          }
          .kop img { width: 54px; height: 54px; object-fit: contain; }
          .kop-text { text-align: center; }
          .kop-text h1 { margin: 0; font-size: 16px; text-transform: uppercase; }
          .kop-text h2 { margin: 3px 0 0 0; font-size: 13px; color: #1e3a8a; }
          .kop-text p { margin: 2px 0 0 0; font-size: 11px; color: #475569; }
          .meta-strip {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            gap: 10px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 8px 12px;
            font-size: 11.5px;
            margin-bottom: 14px;
          }
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 22px; }
          th, td { border: 1px solid #94a3b8; padding: 6px 8px; vertical-align: top; }
          th { background: #e2e8f0; color: #0f172a; text-align: center; font-size: 10.5px; }
          .badge {
            display: inline-block;
            padding: 2px 7px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: bold;
          }
          .badge-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
          .badge-warn { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
          .badge-info { background: #e0e7ff; color: #1e40af; border: 1px solid #a5b4fc; }
          .sign-wrap {
            display: flex;
            justify-content: flex-end;
            margin-top: 24px;
            font-size: 11.5px;
            page-break-inside: avoid;
          }
          .sign-box { width: 220px; text-align: center; }
          @media print { body { padding: 0; } @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
          <div class="kop-text">
            <h1>SMA IT RIJALUL GOD</h1>
            <h2>${escapeHtml(docTitle)}</h2>
            <p>${docSubtitle}</p>
          </div>
        </div>
        ${summaryBoxHtml}
        <table>
          <thead>${tableHeadHtml}</thead>
          <tbody>${tableBodyHtml}</tbody>
        </table>
        <div class="sign-wrap">
          <div class="sign-box">
            <p>Petugas / Wali Kelas,</p>
            <br/><br/><br/>
            <p><strong><u>${escapeHtml(currentUser?.name || 'Administrator / Guru')}</u></strong></p>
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
    win.document.close();
  };

  const ActiveIcon = activeDocMeta.icon;

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-800 text-base">
              e-Rapor Dinas — Dokumen Pelengkap, Nilai Rapor & Kokurikuler
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap jenis dokumen memiliki struktur kolom, isi tabel, dan format cetak PDF yang berbeda sesuai kebutuhannya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Download Excel</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF ({activeDocMeta.label})</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPerStudentPdf}
              className="px-3.5 py-2 rounded-xl border border-indigo-600 text-indigo-700 hover:bg-indigo-50 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>PDF per Siswa</span>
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

        {/* Filter Kelas, Mapel & Semester */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              1. Pilih Kelas (Wajib)
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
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
              2. Filter Mata Pelajaran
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
              3. Periode / Semester
            </label>
            <input
              type="text"
              value={semesterLabel}
              onChange={(e) => setSemesterLabel(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
            />
          </div>
        </div>

        {docType === 'kokurikuler' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Tema / Kegiatan Kokurikuler
            </label>
            <input
              type="text"
              value={kokurikulerTheme}
              onChange={(e) => setKokurikulerTheme(e.target.value)}
              placeholder="Contoh: Projek Penguatan Profil Pelajar / Kegiatan Kokurikuler"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
            />
          </div>
        )}
      </div>

      {/* Preview Konten Sesuai Jenis Dokumen */}
      {!selectedClass ? (
        <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <ActiveIcon className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-slate-800 text-sm sm:text-base">
            Pilih Kelas Terlebih Dahulu untuk Memuat {activeDocMeta.label}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Setelah kelas dipilih, tabel pratinjau dan cetakan PDF akan menyesuaikan format khusus <strong>{activeDocMeta.label}</strong>.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ActiveIcon className="w-4 h-4 text-indigo-700" />
              <span className="text-xs font-extrabold text-slate-800 uppercase">
                Pratinjau Format: {activeDocMeta.label}
              </span>
            </div>
            <span className="text-xs font-bold text-slate-500">
              {classStudents.length} Siswa
            </span>
          </div>

          <div className="overflow-x-auto">
            {docType === 'dokumen_pelengkap' && (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3">No. Peserta</th>
                    <th className="px-4 py-3">NISN / Akun</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Kelengkapan Item</th>
                    <th className="px-4 py-3 text-center">Status Administrasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docPelengkapRows.map((r) => (
                    <tr key={r.student.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.examNumber}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.username}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                      <td className="px-4 py-3 font-bold">{r.className}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">{r.checklistText}</td>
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
            )}

            {docType === 'nilai_rapor' && (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3">NISN / Akun</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Rincian Mata Pelajaran</th>
                    <th className="px-4 py-3 text-center">Rata-Rata</th>
                    <th className="px-4 py-3 text-center">Predikat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nilaiRaporRows.map((r) => (
                    <tr key={r.student.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.nisn}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                      <td className="px-4 py-3 font-bold">{r.className}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">{r.mapelBreakdown}</td>
                      <td className="px-4 py-3 text-center font-extrabold text-indigo-700">
                        {r.avgScore}
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-bold text-slate-700">
                        {r.predicate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {docType === 'kokurikuler' && (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Kegiatan Kokurikuler</th>
                    <th className="px-4 py-3 text-center">Capaian</th>
                    <th className="px-4 py-3">Catatan Pembina (Dapat Diedit)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kokurikulerRows.map((r) => (
                    <tr key={r.student.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                      <td className="px-4 py-3 font-bold">{r.className}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                        {r.activityName}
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
            )}
          </div>
        </div>
      )}
    </div>
  );
}
