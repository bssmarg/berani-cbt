import React, { useState, useMemo } from 'react';
import {
  Printer,
  FileSpreadsheet,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  UserCheck,
  SlidersHorizontal,
  Layers,
  PenLine,
} from 'lucide-react';
import * as XLSX from 'xlsx';

const DOC_TYPES = [
  {
    id: 'dokumen_pelengkap',
    label: 'Dokumen Pelengkap',
    shortDesc: 'Sampul rapor, identitas satuan pendidikan & peserta didik, serta keterangan pindah sekolah',
    icon: ClipboardCheck,
  },
  {
    id: 'nilai_rapor',
    label: 'Nilai Rapor (Kurikulum Merdeka)',
    shortDesc: 'Laporan Hasil Belajar, Ekstrakurikuler, Ketidakhadiran, Catatan Wali Kelas, Kenaikan & TTD',
    icon: BookOpen,
  },
  {
    id: 'kokurikuler',
    label: 'Kokurikuler / Projek',
    shortDesc: 'Rapor Projek / Kokurikuler: deskripsi projek, matriks capaian (MB/SB/BSH/SAB), catatan & TTD',
    icon: Sparkles,
  },
];

const SUBJECT_GROUPS = [
  { id: 'umum', label: 'Kelompok Mata Pelajaran Umum' },
  { id: 'pilihan', label: 'Kelompok Mata Pelajaran Pilihan / Kejuruan & Mulok' },
];

const DEFAULT_PILIHAN_KEYWORDS = [
  'kimia',
  'fisika',
  'biologi',
  'ekonomi',
  'sosiologi',
  'geografi',
  'informatika',
  'tik',
  'prakarya',
  'mulok',
  'sunda',
  'bahasa daerah',
];

function inferSubjectGroup(subjectName) {
  const s = String(subjectName || '').trim().toLowerCase();
  if (DEFAULT_PILIHAN_KEYWORDS.some((kw) => s.includes(kw))) {
    return 'pilihan';
  }
  return 'umum';
}

export const ROLE_MENU_TABS = {
  guru: [
    { id: 'wali_kelas', label: 'Tab Wali Kelas' },
    { id: 'input_rapor', label: 'Tab Input Rapor' },
    { id: 'cetak_rapor', label: 'Cetak Rapor' },
    { id: 'leger_rapor', label: 'Leger Rapor' },
  ],
  admin: [
    { id: 'kelola_rapor', label: 'Kelola Rapor' },
    { id: 'cetak_rapor', label: 'Cetak Rapor' },
    { id: 'leger_rapor', label: 'Leger Rapor' },
  ],
};

function getPredicateShort(score, kktp = 75) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '-';
  if (n >= 90) return 'Sangat Baik';
  if (n >= 80) return 'Baik';
  if (n >= kktp) return 'Cukup';
  return 'Perlu Bimbingan';
}

function getCapaianDeskripsi(subject, score, kktp = 75) {
  const n = Number(score);
  const subj = subject || 'mata pelajaran';
  if (!Number.isFinite(n)) {
    return `Belum terdapat capaian asesmen sumatif pada mata pelajaran ${subj}.`;
  }
  if (n >= 90) {
    return `Menunjukkan penguasaan yang sangat baik dan mampu menganalisis serta menerapkan konsep ${subj} secara mandiri dan konsisten.`;
  }
  if (n >= 80) {
    return `Menunjukkan penguasaan yang baik dalam memahami, mengolah, dan menerapkan materi ${subj} pada berbagai permasalahan.`;
  }
  if (n >= kktp) {
    return `Mencapai kriteria ketercapaian pada ${subj}; perlu penguatan lanjutan pada beberapa pokok bahasan tertentu.`;
  }
  return `Perlu bimbingan dan pendampingan terarah untuk mencapai kompetensi dasar pada mata pelajaran ${subj}.`;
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
  roleMode = 'wali_kelas',
  activeMenuTab,
  onSelectMenuTab,
}) {
  const rawRole = String(roleMode || currentUser?.role || 'guru').toLowerCase();
  const normalizedRole =
    rawRole === 'admin' || rawRole === 'superadmin' ? 'admin' : 'guru';

  const menuTabs = ROLE_MENU_TABS[normalizedRole] || ROLE_MENU_TABS.guru;
  const [internalTab, setInternalTab] = useState(menuTabs[0]?.id || 'cetak_rapor');
  const currentMenuTab = activeMenuTab || internalTab;

  const handleTabChange = (tabId) => {
    setInternalTab(tabId);
    if (typeof onSelectMenuTab === 'function') {
      onSelectMenuTab(tabId);
    }
  };

  const [docType, setDocType] = useState('nilai_rapor');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('ALL');
  const [selectedSubject, setSelectedSubject] = useState('ALL');
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);

  // Pengelompokan mapel: map subjectLower -> 'umum' | 'pilihan'
  const [subjectGroupOverrides, setSubjectGroupOverrides] = useState({});

  // Nilai non-akhir & penyesuaian nilai akhir:
  // key: `${studentId}::${subjectLower}` -> { nonFinalScore: string|number, adjustment: string|number, finalOverride: string|number }
  const [gradeAdjustmentsMap, setGradeAdjustmentsMap] = useState({});
  const [activeEditorStudentId, setActiveEditorStudentId] = useState('');

  const [schoolName, setSchoolName] = useState('SMA IT RIJALUL GOD');
  const [npsn, setNpsn] = useState('-');
  const [schoolAddress, setSchoolAddress] = useState('Kabupaten Garut, Jawa Barat');
  const [semesterLabel, setSemesterLabel] = useState('1 (Ganjil)');
  const [schoolYear, setSchoolYear] = useState('2026/2027');
  const [faseLabel, setFaseLabel] = useState('E');
  const [kktpValue, setKktpValue] = useState(75);
  const [ketKenaikan, setKetKenaikan] = useState('Naik ke kelas XI');
  const [titimangsa, setTitimangsa] = useState('Garut, 05 Desember 2026');

  const [principalName, setPrincipalName] = useState('Kepala Sekolah');
  const [principalNip, setPrincipalNip] = useState('-');
  const [homeroomName, setHomeroomName] = useState(currentUser?.name || 'Wali Kelas');
  const [homeroomNip, setHomeroomNip] = useState('-');

  const [kokurikulerTitle, setKokurikulerTitle] = useState(
    'Gaya Hidup Berkelanjutan & Literasi Sains Lingkungan'
  );
  const [kokurikulerDesc, setKokurikulerDesc] = useState(
    'Melalui kegiatan projek kokurikuler ini, peserta didik berlatih mengamati isu lingkungan sekitar, merancang solusi berbasis sains, berkolaborasi dalam kelompok, serta merefleksikan aksi nyata secara bertanggung jawab.'
  );
  const [kokurikulerDimensi, setKokurikulerDimensi] = useState(
    'Bernalar Kritis & Gotong Royong'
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

  const getSubjectGroupId = (subjName) => {
    const key = String(subjName || '').trim().toLowerCase();
    return subjectGroupOverrides[key] || inferSubjectGroup(subjName);
  };

  const handleChangeSubjectGroup = (subjName, groupId) => {
    const key = String(subjName || '').trim().toLowerCase();
    setSubjectGroupOverrides((prev) => ({
      ...prev,
      [key]: groupId,
    }));
  };

  const getAdjustmentEntry = (studentId, subjName) => {
    const key = `${String(studentId)}::${String(subjName || '').trim().toLowerCase()}`;
    return gradeAdjustmentsMap[key] || {
      nonFinalScore: '',
      adjustment: '',
      finalOverride: '',
    };
  };

  const updateAdjustmentEntry = (studentId, subjName, patch) => {
    const key = `${String(studentId)}::${String(subjName || '').trim().toLowerCase()}`;
    setGradeAdjustmentsMap((prev) => {
      const current = prev[key] || {
        nonFinalScore: '',
        adjustment: '',
        finalOverride: '',
      };
      return {
        ...prev,
        [key]: {
          ...current,
          ...patch,
        },
      };
    });
  };

  const computeEffectiveSubjectScore = (studentId, subjName, baseExamScore) => {
    const entry = getAdjustmentEntry(studentId, subjName);
    const hasExam = Number.isFinite(Number(baseExamScore));
    const examNum = hasExam ? Number(baseExamScore) : null;

    const hasNonFinal =
      entry.nonFinalScore !== '' &&
      entry.nonFinalScore !== null &&
      Number.isFinite(Number(entry.nonFinalScore));
    const nonFinalNum = hasNonFinal ? Number(entry.nonFinalScore) : null;

    // Jika ada nilai ujian & nilai non-akhir: gabungan seimbang (50% non-akhir + 50% ujian)
    // Jika hanya ada nilai non-akhir: pakai nilai non-akhir
    // Jika hanya ada nilai ujian: pakai nilai ujian
    let combinedScore = null;
    if (examNum !== null && nonFinalNum !== null) {
      combinedScore = Number((0.5 * nonFinalNum + 0.5 * examNum).toFixed(2));
    } else if (nonFinalNum !== null) {
      combinedScore = Number(nonFinalNum.toFixed(2));
    } else if (examNum !== null) {
      combinedScore = Number(examNum.toFixed(2));
    }

    const hasAdj =
      entry.adjustment !== '' &&
      entry.adjustment !== null &&
      Number.isFinite(Number(entry.adjustment));
    const adjNum = hasAdj ? Number(entry.adjustment) : 0;

    let computedFinal =
      combinedScore !== null
        ? Number(Math.min(100, Math.max(0, combinedScore + adjNum)).toFixed(2))
        : hasAdj
        ? Number(Math.min(100, Math.max(0, adjNum)).toFixed(2))
        : null;

    const hasOverride =
      entry.finalOverride !== '' &&
      entry.finalOverride !== null &&
      Number.isFinite(Number(entry.finalOverride));
    const finalScore = hasOverride
      ? Number(Math.min(100, Math.max(0, Number(entry.finalOverride))).toFixed(2))
      : computedFinal;

    return {
      examScore: examNum,
      nonFinalScore: nonFinalNum,
      adjustment: adjNum,
      hasOverride,
      finalScore,
    };
  };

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

  const nilaiRaporStudentBlocks = useMemo(() => {
    const kktpNum = Number(kktpValue) || 75;
    const subjectsToInclude =
      selectedSubject && selectedSubject !== 'ALL'
        ? availableSubjects.filter(
            (s) => s.toLowerCase() === selectedSubject.toLowerCase()
          )
        : availableSubjects;

    return targetStudents.map((stu, idx) => {
      const stuSubs = filteredSubmissions.filter(
        (s) => String(s.student_id) === String(stu.id)
      );

      const bestExamBySubject = new Map();
      stuSubs.forEach((sub) => {
        const ex = (Array.isArray(exams) ? exams : []).find(
          (e) => String(e.id) === String(sub.exam_id)
        );
        const subjName = String(ex?.subject || 'Mata Pelajaran').trim();
        const candidateScore = Number(sub.total_score ?? 0);
        const prevBest = bestExamBySubject.get(subjName);
        if (!prevBest || candidateScore >= Number(prevBest ?? -1)) {
          bestExamBySubject.set(
            subjName,
            Number.isFinite(candidateScore) ? candidateScore : 0
          );
        }
      });

      const subjNamesUnion = new Set([
        ...subjectsToInclude,
        ...Array.from(bestExamBySubject.keys()),
      ]);

      const allSubjectRows = Array.from(subjNamesUnion)
        .filter((subjName) => {
          if (!selectedSubject || selectedSubject === 'ALL') return true;
          return subjName.toLowerCase() === selectedSubject.toLowerCase();
        })
        .map((subjName) => {
          const calc = computeEffectiveSubjectScore(
            stu.id,
            subjName,
            bestExamBySubject.get(subjName)
          );
          const groupId = getSubjectGroupId(subjName);
          const groupMeta =
            SUBJECT_GROUPS.find((g) => g.id === groupId) || SUBJECT_GROUPS[0];
          const displayScore =
            calc.finalScore !== null ? calc.finalScore : '-';

          return {
            subject: subjName,
            groupId,
            groupLabel: groupMeta.label,
            examScore: calc.examScore !== null ? calc.examScore : '-',
            nonFinalScore: calc.nonFinalScore !== null ? calc.nonFinalScore : '-',
            adjustment: calc.adjustment,
            hasOverride: calc.hasOverride,
            score: displayScore,
            numericScore: calc.finalScore,
            predicate:
              calc.finalScore !== null
                ? getPredicateShort(calc.finalScore, kktpNum)
                : '-',
            capaian: getCapaianDeskripsi(subjName, calc.finalScore, kktpNum),
          };
        });

      const groupedSections = SUBJECT_GROUPS.map((grp) => {
        const rowsInGroup = allSubjectRows.filter((r) => r.groupId === grp.id);
        const validNums = rowsInGroup
          .map((r) => r.numericScore)
          .filter((n) => typeof n === 'number' && Number.isFinite(n));
        const grpAvg =
          validNums.length > 0
            ? (
                validNums.reduce((a, b) => a + b, 0) / validNums.length
              ).toFixed(2)
            : '-';
        return {
          groupId: grp.id,
          groupLabel: grp.label,
          rows: rowsInGroup,
          avgScore: grpAvg,
        };
      });

      const allValidNums = allSubjectRows
        .map((r) => r.numericScore)
        .filter((n) => typeof n === 'number' && Number.isFinite(n));
      const avgScore =
        allValidNums.length > 0
          ? Number(
              (
                allValidNums.reduce((acc, n) => acc + n, 0) /
                allValidNums.length
              ).toFixed(2)
            )
          : null;

      const catatanWali =
        kokurikulerNotesMap[`wali_${stu.id}`] ??
        'Pertahankan semangat belajar, kedisiplinan, dan keaktifan di kelas; terus tingkatkan capaian pada semester berikutnya.';

      return {
        no: idx + 1,
        student: stu,
        subjectRows: allSubjectRows,
        groupedSections,
        avgScore: avgScore !== null ? avgScore.toFixed(2) : '-',
        avgPredicate:
          avgScore !== null ? getPredicateShort(avgScore, kktpNum) : '-',
        catatanWali,
      };
    });
  }, [
    targetStudents,
    filteredSubmissions,
    exams,
    availableSubjects,
    selectedSubject,
    kktpValue,
    kokurikulerNotesMap,
    subjectGroupOverrides,
    gradeAdjustmentsMap,
  ]);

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
          : 82;

      let level = 'BSH';
      if (avg >= 90) level = 'SAB';
      else if (avg >= 80) level = 'BSH';
      else if (avg >= 75) level = 'SB';
      else level = 'MB';

      const levelLabel =
        level === 'SAB'
          ? 'Sangat Berkembang (SAB)'
          : level === 'BSH'
          ? 'Berkembang Sesuai Harapan (BSH)'
          : level === 'SB'
          ? 'Sedang Berkembang (SB)'
          : 'Mulai Berkembang (MB)';

      const catatan =
        kokurikulerNotesMap[stu.id] ??
        `Dalam mengerjakan projek "${kokurikulerTitle}", peserta didik menunjukkan sikap kolaboratif, menyusun gagasan dengan runtut, serta berperan aktif dalam kegiatan kelompok.`;

      return {
        no: idx + 1,
        student: stu,
        name: stu.name || '-',
        nisn: stu.username || '-',
        className: stu.class_name || '-',
        level,
        levelLabel,
        catatan,
      };
    });
  }, [targetStudents, filteredSubmissions, kokurikulerTitle, kokurikulerNotesMap]);

  const legerRows = useMemo(() => {
    return nilaiRaporStudentBlocks.map((blk) => {
      const scoreMap = {};
      blk.subjectRows.forEach((sr) => {
        scoreMap[sr.subject] = sr.score;
      });
      return {
        no: blk.no,
        name: blk.student.name || '-',
        nisn: blk.student.username || '-',
        className: blk.student.class_name || '-',
        scoreMap,
        avgScore: blk.avgScore,
        avgPredicate: blk.avgPredicate,
      };
    });
  }, [nilaiRaporStudentBlocks]);

  const activeDocMeta =
    DOC_TYPES.find((d) => d.id === docType) || DOC_TYPES[0];

  const buildPrintCss = () => `
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      color: #0f172a;
      font-size: 9.5pt;
      line-height: 1.4;
      margin: 0;
      padding: 14px;
      background: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet-page {
      page-break-after: always;
    }
    .sheet-page:last-child {
      page-break-after: auto;
    }

    /* Sampul & Kop Modern */
    .cover-box {
      border: 2px solid #1e3a8a;
      border-radius: 12px;
      padding: 36px 28px;
      text-align: center;
      min-height: 820px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: linear-gradient(180deg, #eff6ff 0%, #ffffff 35%, #ffffff 100%);
    }
    .cover-badge {
      display: inline-block;
      background: #1e3a8a;
      color: #ffffff;
      font-size: 8.5pt;
      font-weight: bold;
      letter-spacing: 1px;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 10px;
      text-transform: uppercase;
    }
    .cover-title { font-size: 17pt; font-weight: 800; color: #0f172a; margin: 6px 0; }
    .cover-sub { font-size: 12pt; font-weight: 700; color: #1e40af; margin: 4px 0 22px 0; }
    .cover-logo { width: 92px; height: 92px; object-fit: contain; margin: 14px auto; }
    .cover-field-box {
      border: 1.5px solid #93c5fd;
      background: #f8fafc;
      border-radius: 8px;
      padding: 10px 16px;
      margin: 8px auto 14px auto;
      max-width: 380px;
      font-weight: 700;
      font-size: 11pt;
      color: #0f172a;
    }
    .cover-footer {
      font-size: 10pt;
      font-weight: 700;
      color: #1e3a8a;
      border-top: 1px solid #cbd5e1;
      padding-top: 14px;
      margin-top: 24px;
    }

    .modern-header-card {
      border: 1px solid #cbd5e1;
      border-top: 4px solid #1e40af;
      border-radius: 8px;
      background: #f8fafc;
      padding: 8px 12px;
      margin-bottom: 10px;
    }
    .header-block-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.4pt;
    }
    .header-block-table td {
      padding: 2px 4px;
      vertical-align: top;
    }

    .section-banner {
      text-align: center;
      font-weight: 800;
      font-size: 10pt;
      letter-spacing: 0.6px;
      margin: 10px 0 7px 0;
      padding: 5px 10px;
      background: #eff6ff;
      color: #1e3a8a;
      border-left: 4px solid #1e40af;
      border-right: 4px solid #1e40af;
      border-radius: 4px;
      text-transform: uppercase;
    }

    .grid-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 8.2pt;
    }
    .grid-table th,
    .grid-table td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      vertical-align: top;
    }
    .grid-table th {
      background-color: #1e3a8a;
      color: #ffffff;
      font-weight: 700;
      text-align: center;
    }
    .grid-table tbody tr:nth-child(even) td {
      background-color: #fafbfd;
    }
    .group-row td {
      background-color: #e0e7ff !important;
      color: #1e1b4b;
      font-weight: 700;
      font-size: 8.2pt;
    }
    .score-pill {
      display: inline-block;
      background: #eef2ff;
      color: #3730a3;
      border: 1px solid #c7d2fe;
      border-radius: 5px;
      padding: 1px 6px;
      font-weight: 800;
    }

    .sub-box-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      font-size: 8.2pt;
    }
    .sub-box-table th,
    .sub-box-table td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      vertical-align: top;
    }
    .sub-box-table th {
      background-color: #f1f5f9;
      color: #0f172a;
      text-align: center;
      font-weight: 700;
    }
    .two-col-wrap {
      display: flex;
      gap: 10px;
      margin-bottom: 8px;
    }
    .two-col-left { width: 34%; }
    .two-col-right { width: 66%; }

    .ttd-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
      font-size: 8.4pt;
      page-break-inside: avoid;
    }
    .ttd-table td {
      width: 33.33%;
      text-align: center;
      vertical-align: top;
      padding: 4px 6px;
    }
    .ttd-gap { height: 46px; }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #0f172a; }
    .ttd-nip { font-size: 7.8pt; color: #475569; }
    .check-mark {
      font-weight: 800;
      font-size: 11pt;
      text-align: center;
      color: #1e40af;
    }

    .projek-intro {
      font-size: 8.5pt;
      margin-bottom: 9px;
      padding: 7px 10px;
      background: #f8fafc;
      border-left: 3px solid #3b82f6;
      border-radius: 4px;
      text-align: justify;
    }
    .projek-heading {
      font-weight: 700;
      font-size: 9.2pt;
      color: #1e3a8a;
      margin: 8px 0 4px 0;
    }

    @media print {
      body { padding: 0; }
      .cover-box { min-height: 255mm; }
      @page { size: A4 portrait; margin: 12mm; }
    }
  `;

  const buildStudentMiniHeader = (stu) => `
    <div class="modern-header-card">
      <table class="header-block-table">
        <tr>
          <td style="width:15%;">Nama Peserta Didik</td>
          <td style="width:2%;">:</td>
          <td style="width:35%;"><strong>${escapeHtml(stu.name || '-')}</strong></td>
          <td style="width:14%;">Kelas</td>
          <td style="width:2%;">:</td>
          <td style="width:32%;"><strong>${escapeHtml(stu.class_name || '-')}</strong></td>
        </tr>
        <tr>
          <td>NIS / NISN</td>
          <td>:</td>
          <td>${escapeHtml(stu.username || '-')}</td>
          <td>Fase</td>
          <td>:</td>
          <td>${escapeHtml(faseLabel)}</td>
        </tr>
        <tr>
          <td>Satuan Pendidikan</td>
          <td>:</td>
          <td>${escapeHtml(schoolName)}</td>
          <td>Semester</td>
          <td>:</td>
          <td>${escapeHtml(semesterLabel)}</td>
        </tr>
        <tr>
          <td>Alamat</td>
          <td>:</td>
          <td>${escapeHtml(schoolAddress)}</td>
          <td>Tahun Ajaran</td>
          <td>:</td>
          <td>${escapeHtml(schoolYear)}</td>
        </tr>
      </table>
    </div>
  `;

  const buildThreeColSignatures = () => `
    <table class="ttd-table">
      <tr>
        <td>
          Orang Tua / Wali Murid
          <div class="ttd-gap"></div>
          ( .............................................. )
        </td>
        <td>
          Kepala Sekolah
          <div class="ttd-gap"></div>
          <span class="ttd-name">${escapeHtml(principalName)}</span><br/>
          <span class="ttd-nip">NIP. ${escapeHtml(principalNip)}</span>
        </td>
        <td>
          ${escapeHtml(titimangsa)}<br/>
          Wali Kelas
          <div class="ttd-gap"></div>
          <span class="ttd-name">${escapeHtml(homeroomName)}</span><br/>
          <span class="ttd-nip">NIP. ${escapeHtml(homeroomNip)}</span>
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

    const win = window.open('', '_blank', 'width=1020,height=740');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    let pagesHtml = '';

    if (docType === 'dokumen_pelengkap') {
      pagesHtml = targetStudents
        .map((stu) => {
          const pel = docPelengkapRows.find(
            (r) => String(r.student.id) === String(stu.id)
          );
          return `
            <div class="sheet-page">
              <div class="cover-box">
                <div>
                  <div class="cover-badge">Kurikulum Merdeka</div>
                  <div class="cover-title">RAPOR PESERTA DIDIK</div>
                  <div class="cover-sub">SEKOLAH MENENGAH ATAS (SMA)</div>
                  <img src="${logoUrl}" alt="Logo" class="cover-logo" onerror="this.style.display='none'" />
                  <div style="font-size:9pt; color:#475569; margin-top:8px;">Nama Peserta Didik</div>
                  <div class="cover-field-box">${escapeHtml(stu.name || '-')}</div>
                  <div style="font-size:9pt; color:#475569; margin-top:8px;">NIS / NISN</div>
                  <div class="cover-field-box">${escapeHtml(stu.username || '-')}</div>
                </div>
                <div class="cover-footer">
                  ${escapeHtml(schoolName)} • TAHUN AJARAN ${escapeHtml(schoolYear)}
                </div>
              </div>
            </div>

            <div class="sheet-page">
              <div class="section-banner">IDENTITAS SATUAN PENDIDIKAN &amp; PESERTA DIDIK</div>
              <table class="grid-table">
                <thead>
                  <tr>
                    <th style="width:36px;">No</th>
                    <th style="width:210px;">Uraian Data</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="text-align:center;">1</td>
                    <td><strong>Nama Satuan Pendidikan</strong></td>
                    <td>${escapeHtml(schoolName)}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">2</td>
                    <td><strong>NPSN</strong></td>
                    <td>${escapeHtml(npsn)}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">3</td>
                    <td><strong>Alamat Satuan Pendidikan</strong></td>
                    <td>${escapeHtml(schoolAddress)}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">4</td>
                    <td><strong>Nama Peserta Didik</strong></td>
                    <td><strong>${escapeHtml(stu.name || '-')}</strong></td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">5</td>
                    <td><strong>NIS / NISN</strong></td>
                    <td>${escapeHtml(stu.username || '-')}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">6</td>
                    <td><strong>Kelas / Fase</strong></td>
                    <td>${escapeHtml(stu.class_name || '-')} / Fase ${escapeHtml(faseLabel)}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">7</td>
                    <td><strong>Nomor Peserta Ujian</strong></td>
                    <td>${escapeHtml(stu.exam_number || '-')}</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">8</td>
                    <td><strong>Kelengkapan Berkas &amp; Nilai</strong></td>
                    <td>${escapeHtml(pel?.itemsText || '-')} (${escapeHtml(pel?.statusLabel || '-')})</td>
                  </tr>
                </tbody>
              </table>

              <div class="section-banner">KETERANGAN PINDAH SEKOLAH</div>
              <table class="grid-table">
                <thead>
                  <tr>
                    <th style="width:80px;">Tanggal</th>
                    <th style="width:90px;">Kelas yang Ditinggalkan</th>
                    <th>Sebab-sebab Keluar atau Atas Permintaan (Tertulis)</th>
                    <th style="width:175px;">Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style="height:64px;">
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                  </tr>
                </tbody>
              </table>

              ${buildThreeColSignatures()}
            </div>
          `;
        })
        .join('');
    } else if (docType === 'nilai_rapor') {
      pagesHtml = nilaiRaporStudentBlocks
        .map((blk) => {
          const stu = blk.student;
          let runningNo = 0;

          const groupedHtml = blk.groupedSections
            .filter((sec) => sec.rows.length > 0)
            .map((sec) => {
              const rowsHtml = sec.rows
                .map((sr) => {
                  runningNo += 1;
                  return `
                    <tr>
                      <td style="text-align:center;">${runningNo}</td>
                      <td><strong>${escapeHtml(sr.subject)}</strong></td>
                      <td style="text-align:center;"><span class="score-pill">${escapeHtml(String(sr.score))}</span></td>
                      <td>${escapeHtml(sr.capaian)}</td>
                    </tr>
                  `;
                })
                .join('');

              return `
                <tr class="group-row">
                  <td colspan="4">${escapeHtml(sec.groupLabel)} (Rata-Rata Kelompok: ${escapeHtml(String(sec.avgScore))})</td>
                </tr>
                ${rowsHtml}
              `;
            })
            .join('');

          const tableBodyHtml =
            groupedHtml ||
            `
              <tr>
                <td colspan="4" style="text-align:center; color:#64748b; padding:10px;">
                  Belum ada nilai mata pelajaran yang terekam pada filter saat ini.
                </td>
              </tr>
            `;

          return `
            <div class="sheet-page">
              ${buildStudentMiniHeader(stu)}

              <div class="section-banner">LAPORAN HASIL BELAJAR</div>
              <table class="grid-table">
                <thead>
                  <tr>
                    <th style="width:34px;">No</th>
                    <th style="width:155px;">Mata Pelajaran</th>
                    <th style="width:62px;">Nilai Akhir</th>
                    <th>Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr class="group-row">
                    <td colspan="4">Rata-Rata Keseluruhan: ${escapeHtml(blk.avgScore)} (${escapeHtml(blk.avgPredicate)})</td>
                  </tr>
                  ${tableBodyHtml}
                </tbody>
              </table>

              <table class="grid-table">
                <thead>
                  <tr>
                    <th style="width:34px;">No</th>
                    <th style="width:155px;">Ekstrakurikuler</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="text-align:center;">1</td>
                    <td>Pramuka / Kepramukaan</td>
                    <td>Mengikuti kegiatan kepramukaan dan kerja sama regu dengan baik.</td>
                  </tr>
                  <tr>
                    <td style="text-align:center;">2</td>
                    <td>Olahraga / Badminton</td>
                    <td>Berpartisipasi aktif dalam latihan kebugaran dan sportivitas tim.</td>
                  </tr>
                </tbody>
              </table>

              <div class="two-col-wrap">
                <div class="two-col-left">
                  <table class="sub-box-table" style="margin-bottom:0;">
                    <thead>
                      <tr>
                        <th colspan="2">Ketidakhadiran</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Sakit</td>
                        <td style="width:65px; text-align:center;">0 hari</td>
                      </tr>
                      <tr>
                        <td>Izin</td>
                        <td style="text-align:center;">0 hari</td>
                      </tr>
                      <tr>
                        <td>Tanpa Keterangan</td>
                        <td style="text-align:center;">0 hari</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div class="two-col-right">
                  <table class="sub-box-table" style="margin-bottom:0;">
                    <thead>
                      <tr>
                        <th>Catatan Wali Kelas</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style="height:64px;">
                        <td>${escapeHtml(blk.catatanWali)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <table class="sub-box-table">
                <tbody>
                  <tr>
                    <td style="text-align:center; font-weight:700; background:#f8fafc;">
                      Keterangan Kenaikan Kelas : ${escapeHtml(ketKenaikan)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <table class="sub-box-table">
                <thead>
                  <tr>
                    <th>Tanggapan Orang Tua / Wali Murid</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style="height:36px;">
                    <td></td>
                  </tr>
                </tbody>
              </table>

              ${buildThreeColSignatures()}
            </div>
          `;
        })
        .join('');
    } else {
      pagesHtml = kokurikulerRows
        .map((kr) => {
          const stu = kr.student;
          const mark = (code) => (kr.level === code ? '✓' : '');
          return `
            <div class="sheet-page">
              ${buildStudentMiniHeader(stu)}

              <div class="section-banner">RAPOR PROJEK / KOKURIKULER</div>
              <div class="projek-intro">
                ${escapeHtml(kokurikulerDesc)}
              </div>

              <div class="projek-heading">Projek 1 | ${escapeHtml(kokurikulerTitle)}</div>
              <table class="grid-table">
                <thead>
                  <tr>
                    <th rowspan="2">Dimensi &amp; Elemen (${escapeHtml(kokurikulerDimensi)})</th>
                    <th style="width:62px;">Mulai Berkembang</th>
                    <th style="width:62px;">Sedang Berkembang</th>
                    <th style="width:74px;">Berkembang Sesuai Harapan</th>
                    <th style="width:62px;">Sangat Berkembang</th>
                  </tr>
                  <tr>
                    <th style="font-size:7.5pt;">MB</th>
                    <th style="font-size:7.5pt;">SB</th>
                    <th style="font-size:7.5pt;">BSH</th>
                    <th style="font-size:7.5pt;">SAB</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Capaian Perkembangan:</strong> ${escapeHtml(kr.levelLabel)}<br/>
                      Menunjukkan kemampuan mengenali masalah, mengolah informasi, bekerja sama dalam kelompok, serta menyampaikan hasil kegiatan secara terstruktur.
                    </td>
                    <td class="check-mark">${mark('MB')}</td>
                    <td class="check-mark">${mark('SB')}</td>
                    <td class="check-mark">${mark('BSH')}</td>
                    <td class="check-mark">${mark('SAB')}</td>
                  </tr>
                </tbody>
              </table>

              <table class="sub-box-table">
                <thead>
                  <tr>
                    <th style="text-align:left;">Catatan Proses</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style="height:56px;">
                    <td>${escapeHtml(kr.catatan)}</td>
                  </tr>
                </tbody>
              </table>

              <p style="font-size:7.8pt; color:#475569; margin:4px 0 8px 0;">
                <strong>Keterangan:</strong> MB = Mulai Berkembang • SB = Sedang Berkembang • BSH = Berkembang Sesuai Harapan • SAB = Sangat Berkembang.
              </p>

              ${buildThreeColSignatures()}
            </div>
          `;
        })
        .join('');
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Cetak Rapor ${escapeHtml(activeDocMeta.label)} - ${escapeHtml(selectedClass)}</title>
        <style>${buildPrintCss()}</style>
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
            Nama_Peserta_Didik: blk.student.name || '-',
            NIS_NISN: blk.student.username || '-',
            Kelas: blk.student.class_name || '-',
            Fase: faseLabel,
            Kelompok_Mapel: '-',
            Mata_Pelajaran: '-',
            Nilai_Ujian: '-',
            Nilai_Non_Akhir: '-',
            Penyesuaian: 0,
            Nilai_Akhir: '-',
            Capaian_Kompetensi: 'Belum ada nilai masuk',
          });
        } else {
          blk.subjectRows.forEach((sr) => {
            rows.push({
              No: blk.no,
              Nama_Peserta_Didik: blk.student.name || '-',
              NIS_NISN: blk.student.username || '-',
              Kelas: blk.student.class_name || '-',
              Fase: faseLabel,
              Kelompok_Mapel: sr.groupLabel,
              Mata_Pelajaran: sr.subject,
              Nilai_Ujian: sr.examScore,
              Nilai_Non_Akhir: sr.nonFinalScore,
              Penyesuaian: sr.adjustment,
              Nilai_Akhir: sr.score,
              Capaian_Kompetensi: sr.capaian,
            });
          });
        }
      });
    } else if (docType === 'kokurikuler') {
      sheetName = 'Kokurikuler';
      rows = kokurikulerRows.map((kr) => ({
        No: kr.no,
        Nama_Peserta_Didik: kr.name,
        NIS_NISN: kr.nisn,
        Kelas: kr.className,
        Fase: faseLabel,
        Projek: kokurikulerTitle,
        Capaian: kr.levelLabel,
        Catatan_Proses: kr.catatan,
      }));
    } else {
      sheetName = 'Dokumen_Pelengkap';
      rows = docPelengkapRows.map((r) => ({
        No: r.no,
        No_Peserta: r.examNumber,
        NIS_NISN: r.nisn,
        Nama_Peserta_Didik: r.name,
        Kelas: r.className,
        Kelengkapan_Data: r.itemsText,
        Status: r.statusLabel,
      }));
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `Cetak_Rapor_${docType}_${selectedClass}.xlsx`);
    showToast(`File Excel ${activeDocMeta.label} berhasil diunduh.`);
  };

  const ActiveIcon = activeDocMeta.icon;
  const activeEditorBlock =
    nilaiRaporStudentBlocks.find(
      (b) => String(b.student.id) === String(activeEditorStudentId)
    ) || nilaiRaporStudentBlocks[0] || null;

  return (
    <div className="space-y-4">
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-1.5">
        {menuTabs.map((tab, index) => {
          const isActive = currentMenuTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition inline-flex items-center gap-1.5 ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="opacity-80">{index + 1}.</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {currentMenuTab === 'leger_rapor' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-800 text-base">
                Leger Rapor Peserta Didik
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekap nilai akhir seluruh mata pelajaran dan rata-rata per peserta didik.
              </p>
            </div>
            <div className="w-full sm:w-60">
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setSelectedStudentId('ALL');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white text-slate-800"
              >
                <option value="">-- Pilih Kelas --</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
                <option value="ALL">Semua Kelas ({students.length} Siswa)</option>
              </select>
            </div>
          </div>

          {!selectedClass ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Pilih kelas terlebih dahulu untuk menampilkan Leger Rapor.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border border-slate-200">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">No</th>
                    <th className="px-3 py-2.5">Nama Peserta Didik</th>
                    <th className="px-3 py-2.5">Kelas</th>
                    {availableSubjects.map((subj) => (
                      <th key={subj} className="px-3 py-2.5 text-center">
                        {subj}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-center">Rata-Rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {legerRows.map((row) => (
                    <tr key={`${row.no}_${row.name}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 text-center text-slate-500">{row.no}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-800">{row.name}</td>
                      <td className="px-3 py-2.5 font-bold">{row.className}</td>
                      {availableSubjects.map((subj) => (
                        <td key={subj} className="px-3 py-2.5 text-center font-semibold">
                          {row.scoreMap[subj] ?? '-'}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-center font-extrabold text-indigo-700">
                        {row.avgScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : currentMenuTab !== 'cetak_rapor' ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <h2 className="font-bold text-slate-800 text-base">
            {menuTabs.find((t, i) => t.id === currentMenuTab)?.label || 'Menu Rapor'}
          </h2>
          <p className="text-xs text-slate-500">
            Gunakan tombol tab di bagian atas untuk berpindah ke <strong>Cetak Rapor</strong> atau <strong>Leger Rapor</strong>.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-800 text-base">
                  Cetak Rapor — Format Kurikulum Merdeka
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih jenis dokumen, kelas, dan siswa lalu cetak PDF atau unduh Excel di bagian bawah.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedConfig((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showAdvancedConfig ? 'Sembunyikan Pengaturan' : 'Pengaturan Sekolah & TTD'}</span>
              </button>
            </div>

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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  1. Pilih Kelas
                </label>
                <select
                  value={selectedClass}
                  onChange={(e) => {
                    setSelectedClass(e.target.value);
                    setSelectedStudentId('ALL');
                    setSelectedSubject('ALL');
                    setActiveEditorStudentId('');
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none ${
                    !selectedClass
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 bg-white text-slate-800'
                  }`}
                >
                  <option value="">-- Pilih Kelas --</option>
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
                  2. Pilih Siswa
                </label>
                <select
                  disabled={!selectedClass}
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="ALL">Semua Siswa ({classStudents.length})</option>
                  {classStudents.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.name} ({stu.class_name || '-'})
                    </option>
                  ))}
                </select>
              </div>

              {docType === 'nilai_rapor' ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    3. Mata Pelajaran
                  </label>
                  <select
                    disabled={!selectedClass}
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
              ) : docType === 'kokurikuler' ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    3. Judul Projek
                  </label>
                  <input
                    type="text"
                    value={kokurikulerTitle}
                    onChange={(e) => setKokurikulerTitle(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    3. Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    value={schoolYear}
                    onChange={(e) => setSchoolYear(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white text-slate-800"
                  />
                </div>
              )}
            </div>

            {showAdvancedConfig && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Satuan Pendidikan &amp; NPSN
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={npsn}
                      onChange={(e) => setNpsn(e.target.value)}
                      placeholder="NPSN"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Semester, Fase &amp; KKTP
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={semesterLabel}
                      onChange={(e) => setSemesterLabel(e.target.value)}
                      placeholder="1 (Ganjil)"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={faseLabel}
                      onChange={(e) => setFaseLabel(e.target.value)}
                      placeholder="Fase E"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={kktpValue}
                      onChange={(e) => setKktpValue(e.target.value)}
                      placeholder="75"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Wali Kelas &amp; NIP
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={homeroomName}
                      onChange={(e) => setHomeroomName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={homeroomNip}
                      onChange={(e) => setHomeroomNip(e.target.value)}
                      placeholder="NIP"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Kepala Sekolah &amp; NIP
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={principalNip}
                      onChange={(e) => setPrincipalNip(e.target.value)}
                      placeholder="NIP"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Alamat Sekolah
                  </label>
                  <input
                    type="text"
                    value={schoolAddress}
                    onChange={(e) => setSchoolAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tempat &amp; Tanggal TTD
                  </label>
                  <input
                    type="text"
                    value={titimangsa}
                    onChange={(e) => setTitimangsa(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Keterangan Kenaikan Kelas
                  </label>
                  <input
                    type="text"
                    value={ketKenaikan}
                    onChange={(e) => setKetKenaikan(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Dimensi Projek
                  </label>
                  <input
                    type="text"
                    value={kokurikulerDimensi}
                    onChange={(e) => setKokurikulerDimensi(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>
              </div>
            )}
          </div>

          {!selectedClass ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <ActiveIcon className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Pilih Kelas Terlebih Dahulu untuk Memuat {activeDocMeta.label}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pilih kelas dan siswa untuk melihat pratinjau lalu cetak PDF atau ekspor Excel di bagian bawah.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {docType === 'nilai_rapor' && (
                <>
                  {/* 1. Pengaturan Kelompok Mata Pelajaran */}
                  {availableSubjects.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-indigo-600" />
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                          Pengelompokan Mata Pelajaran di Nilai Rapor
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {availableSubjects.map((subj) => {
                          const grpVal = getSubjectGroupId(subj);
                          return (
                            <div
                              key={subj}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70"
                            >
                              <span className="text-xs font-bold text-slate-800 truncate">
                                {subj}
                              </span>
                              <select
                                value={grpVal}
                                onChange={(e) =>
                                  handleChangeSubjectGroup(subj, e.target.value)
                                }
                                className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-indigo-800"
                              >
                                <option value="umum">Mapel Umum</option>
                                <option value="pilihan">Mapel Pilihan / Mulok</option>
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 2. Input Nilai Non-Akhir & Penyesuaian Nilai Akhir */}
                  {nilaiRaporStudentBlocks.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PenLine className="w-4 h-4 text-indigo-600" />
                          <div>
                            <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                              Input Nilai Non-Akhir &amp; Penyesuaian Nilai Akhir
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              Isi nilai non-akhir (formatif/tugas), koreksi (+/-), atau nilai akhir manual. Perubahan langsung memperbarui nilai rapor, Excel, dan cetak PDF.
                            </p>
                          </div>
                        </div>

                        <div className="w-full sm:w-64">
                          <select
                            value={activeEditorBlock?.student?.id || ''}
                            onChange={(e) => setActiveEditorStudentId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                          >
                            {nilaiRaporStudentBlocks.map((b) => (
                              <option key={b.student.id} value={b.student.id}>
                                {b.no}. {b.student.name} ({b.student.class_name || '-'})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {activeEditorBlock && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border border-slate-200">
                            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2">Mata Pelajaran</th>
                                <th className="px-3 py-2 text-center">Nilai Ujian</th>
                                <th className="px-3 py-2 text-center">Nilai Non-Akhir</th>
                                <th className="px-3 py-2 text-center">Koreksi (+/-)</th>
                                <th className="px-3 py-2 text-center">Nilai Akhir Manual</th>
                                <th className="px-3 py-2 text-center">Hasil Akhir</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeEditorBlock.subjectRows.map((sr) => {
                                const entry = getAdjustmentEntry(
                                  activeEditorBlock.student.id,
                                  sr.subject
                                );
                                return (
                                  <tr key={sr.subject} className="hover:bg-slate-50">
                                    <td className="px-3 py-2 font-bold text-slate-800">
                                      {sr.subject}
                                    </td>
                                    <td className="px-3 py-2 text-center font-semibold text-slate-600">
                                      {sr.examScore}
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        placeholder="0-100"
                                        value={entry.nonFinalScore}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { nonFinalScore: e.target.value }
                                          )
                                        }
                                        className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="-50"
                                        max="50"
                                        step="0.5"
                                        placeholder="+/-"
                                        value={entry.adjustment}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { adjustment: e.target.value }
                                          )
                                        }
                                        className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        placeholder="Opsional"
                                        value={entry.finalOverride}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { finalOverride: e.target.value }
                                          )
                                        }
                                        className="w-24 px-2 py-1 rounded-lg border border-indigo-300 text-center text-xs font-bold text-indigo-900"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center font-extrabold text-indigo-700">
                                      {sr.score}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pratinjau Nilai Rapor per Siswa dengan Kelompok Mapel */}
                  {nilaiRaporStudentBlocks.map((blk) => (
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
                            • Kelas {blk.student.class_name || '-'} • Fase {faseLabel} • NIS/NISN: {blk.student.username || '-'}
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
                              <th className="px-4 py-2.5">Capaian Kompetensi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {blk.groupedSections.some((s) => s.rows.length > 0) ? (
                              blk.groupedSections
                                .filter((sec) => sec.rows.length > 0)
                                .map((sec) => (
                                  <React.Fragment key={sec.groupId}>
                                    <tr className="bg-indigo-50/60">
                                      <td
                                        colSpan="4"
                                        className="px-4 py-2 text-xs font-extrabold text-indigo-950"
                                      >
                                        {sec.groupLabel} — Rata-Rata: {sec.avgScore}
                                      </td>
                                    </tr>
                                    {sec.rows.map((sr, i) => (
                                      <tr key={sr.subject} className="hover:bg-slate-50">
                                        <td className="px-4 py-2.5 text-center text-slate-500">
                                          {i + 1}
                                        </td>
                                        <td className="px-4 py-2.5 font-bold text-slate-800">
                                          {sr.subject}
                                        </td>
                                        <td className="px-4 py-2.5 text-center font-extrabold text-indigo-700">
                                          {sr.score}
                                        </td>
                                        <td className="px-4 py-2.5 text-xs text-slate-600">
                                          {sr.capaian}
                                        </td>
                                      </tr>
                                    ))}
                                  </React.Fragment>
                                ))
                            ) : (
                              <tr>
                                <td colSpan="4" className="px-4 py-6 text-center text-xs text-slate-400">
                                  Belum ada nilai mata pelajaran yang masuk.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </>
              )}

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
                          <th className="px-4 py-3">Nama Peserta Didik</th>
                          <th className="px-4 py-3">Kelas</th>
                          <th className="px-4 py-3 text-center">Capaian (MB/SB/BSH/SAB)</th>
                          <th className="px-4 py-3">Catatan Proses (Dapat Diedit)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kokurikulerRows.map((r) => (
                          <tr key={r.student.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                            <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                            <td className="px-4 py-3 font-bold">{r.className}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                                {r.levelLabel}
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
                          <th className="px-4 py-3">NIS / NISN</th>
                          <th className="px-4 py-3">Nama Peserta Didik</th>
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

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF ({activeDocMeta.label})</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
