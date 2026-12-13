import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Award,
  CheckCircle2,
  Search,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

function normalizeClassName(val) {
  return String(val || '').trim().toUpperCase();
}

function normalizeKey(val) {
  return String(val ?? '').trim().toLowerCase();
}

function normalizeSemesterKey(val) {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return '';
  if (['1', 'ganjil', 'gasal', 'odd', 'smt 1', 'semester 1'].includes(s)) {
    return '1';
  }
  if (['2', 'genap', 'even', 'smt 2', 'semester 2'].includes(s)) {
    return '2';
  }
  return s;
}

function formatExtracurriculars(raw) {
  if (!raw) return '-';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '[]' || trimmed === '{}') return '-';
    try {
      const parsed = JSON.parse(trimmed);
      return formatExtracurriculars(parsed);
    } catch {
      return trimmed;
    }
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) return '-';
    const items = raw
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const name =
            item.name || item.nama || item.extracurricular || item.ekskul || '';
          const desc =
            item.predicate ||
            item.predikat ||
            item.grade ||
            item.nilai ||
            item.description ||
            item.keterangan ||
            '';
          if (name && desc) return `${name} (${desc})`;
          return name || desc || '';
        }
        return '';
      })
      .filter(Boolean);
    return items.length > 0 ? items.join(', ') : '-';
  }
  if (typeof raw === 'object') {
    const items = Object.entries(raw)
      .filter(
        ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
      )
      .map(([k, v]) =>
        typeof v === 'boolean' ? (v ? k : '') : `${k}: ${v}`
      )
      .filter(Boolean);
    return items.length > 0 ? items.join(', ') : '-';
  }
  return String(raw);
}

function formatP5Dimensions(rawDim) {
  if (!rawDim) return '';
  let parsed = rawDim;
  if (typeof rawDim === 'string') {
    const trimmed = rawDim.trim();
    if (!trimmed || trimmed === '[]' || trimmed === '{}') return '';
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return '';
    return parsed
      .map((d) => {
        if (typeof d === 'string') return d.trim();
        if (d && typeof d === 'object') {
          const dimName =
            d.dimension || d.dimensi || d.name || d.nama || d.element || '';
          const pred =
            d.predicate_code ||
            d.predicate ||
            d.predikat ||
            d.score ||
            d.capaian ||
            '';
          if (dimName && pred) return `${dimName}: ${pred}`;
          return dimName || pred || '';
        }
        return '';
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof parsed === 'object') {
    return Object.entries(parsed)
      .filter(
        ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
      )
      .map(
        ([k, v]) =>
          `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`
      )
      .join('; ');
  }
  return String(parsed);
}

function summarizeP5Row(row) {
  const dimSummary = formatP5Dimensions(row.dimensions);
  const predicate =
    row.predicate_code ||
    row.achievement_level ||
    row.predicate ||
    (dimSummary ? 'Terisi' : '-');

  const notesParts = [
    row.process_note || row.notes || '',
    dimSummary ? `Dimensi: ${dimSummary}` : '',
  ].filter(Boolean);

  return {
    project_title: row.project_title || row.project_theme || '-',
    project_theme: row.project_theme || '-',
    record_type: row.record_type || '-',
    achievement_level: predicate,
    notes: notesParts.length > 0 ? notesParts.join(' • ') : '-',
  };
}

export default function ReportLedgerPrintPanel({
  users = [],
  showToast = () => {},
}) {
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState('Ganjil');
  const [selectedClass, setSelectedClass] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortByRank, setSortByRank] = useState(true);

  const [loadingLedger, setLoadingLedger] = useState(false);
  const [gradeRows, setGradeRows] = useState([]);
  const [homeroomMap, setHomeroomMap] = useState({});
  const [p5Map, setP5Map] = useState({});

  const studentList = useMemo(() => {
    const list = Array.isArray(users) ? users : [];
    return list
      .filter((u) => String(u.role || '').toLowerCase() === 'siswa')
      .map((u) => ({
        ...u,
        class_name: normalizeClassName(u.class_name),
      }));
  }, [users]);

  const availableClasses = useMemo(() => {
    const setCls = new Set(
      studentList.map((s) => s.class_name).filter(Boolean)
    );
    return [...setCls].sort();
  }, [studentList]);

  useEffect(() => {
    if (!selectedClass && availableClasses.length > 0) {
      setSelectedClass(availableClasses[0]);
    }
  }, [availableClasses, selectedClass]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    const clsUpper = normalizeClassName(selectedClass);
    const q = searchQuery.trim().toLowerCase();
    return studentList
      .filter((s) => s.class_name === clsUpper)
      .filter((s) => {
        if (!q) return true;
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.username || '').toLowerCase().includes(q) ||
          String(s.exam_number || '').toLowerCase().includes(q) ||
          String(s.nisn || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [studentList, selectedClass, searchQuery]);

  const loadLedgerData = useCallback(async () => {
    if (!selectedClass) {
      setGradeRows([]);
      setHomeroomMap({});
      setP5Map({});
      return;
    }

    setLoadingLedger(true);
    const clsUpper = normalizeClassName(selectedClass);
    const targetSemesterKey = normalizeSemesterKey(semester);

    try {
      const targetStudents = studentList.filter(
        (s) => s.class_name === clsUpper
      );

      const aliasToCanonicalId = new Map();
      const candidateStudentKeys = new Set();

      targetStudents.forEach((s) => {
        const canonical = String(s.id);
        [s.id, s.username, s.nisn].forEach((val) => {
          if (val !== null && val !== undefined && String(val).trim() !== '') {
            const rawStr = String(val).trim();
            candidateStudentKeys.add(rawStr);
            aliasToCanonicalId.set(normalizeKey(rawStr), canonical);
          }
        });
      });

      const resolveStudentKey = (rawStudentId) => {
        const key = normalizeKey(rawStudentId);
        return aliasToCanonicalId.get(key) || String(rawStudentId || '');
      };

      const studentKeyArray = [...candidateStudentKeys];

      const [homeroomRes, p5Res, reportGradesRes, submissionsRes] =
        await Promise.all([
          supabase
            .from('report_homeroom_records')
            .select('*')
            .eq('academic_year', academicYear),
          supabase
            .from('report_p5_records')
            .select('*')
            .eq('academic_year', academicYear),
          studentKeyArray.length > 0
            ? supabase
                .from('report_grades')
                .select('*')
                .in('student_id', studentKeyArray)
            : Promise.resolve({ data: [], error: null }),
          studentKeyArray.length > 0
            ? supabase
                .from('submissions')
                .select(
                  'id, exam_id, student_id, total_score, pg_score, essay_score'
                )
                .in('student_id', studentKeyArray)
            : Promise.resolve({ data: [], error: null }),
        ]);

      const matchesPeriodAndClass = (row) => {
        const sameClass = normalizeClassName(row.class_name) === clsUpper;
        const rowSemKey = normalizeSemesterKey(row.semester);
        const sameSemester =
          !targetSemesterKey || !rowSemKey || rowSemKey === targetSemesterKey;
        return sameClass && sameSemester;
      };

      const nextHomeroom = {};
      if (!homeroomRes.error && Array.isArray(homeroomRes.data)) {
        homeroomRes.data.filter(matchesPeriodAndClass).forEach((row) => {
          const canonicalId = resolveStudentKey(row.student_id);
          nextHomeroom[canonicalId] = {
            sick_days: Number(row.sick_days ?? 0),
            permit_days: Number(row.permit_days ?? 0),
            alpha_days: Number(row.alpha_days ?? row.absent_days ?? 0),
            extracurricular: formatExtracurriculars(
              row.extracurriculars ?? row.extracurricular
            ),
            homeroom_note: row.homeroom_note || '-',
            promotion_status: row.promotion_status || 'Naik Kelas / Lulus',
          };
        });
      }
      setHomeroomMap(nextHomeroom);

      const nextP5 = {};
      if (!p5Res.error && Array.isArray(p5Res.data)) {
        const groupedP5 = new Map();
        p5Res.data.filter(matchesPeriodAndClass).forEach((row) => {
          const canonicalId = resolveStudentKey(row.student_id);
          const list = groupedP5.get(canonicalId) || [];
          list.push(summarizeP5Row(row));
          groupedP5.set(canonicalId, list);
        });

        groupedP5.forEach((items, canonicalId) => {
          const titles = [
            ...new Set(
              items.map((i) => i.project_title).filter((t) => t && t !== '-')
            ),
          ];
          const predicates = [
            ...new Set(
              items
                .map((i) => i.achievement_level)
                .filter((p) => p && p !== '-')
            ),
          ];
          const notes = [
            ...new Set(
              items.map((i) => i.notes).filter((n) => n && n !== '-')
            ),
          ];

          nextP5[canonicalId] = {
            project_title: titles.length > 0 ? titles.join(', ') : '-',
            achievement_level:
              predicates.length > 0 ? predicates.join(', ') : '-',
            notes: notes.length > 0 ? notes.join(' | ') : '-',
          };
        });
      }
      setP5Map(nextP5);

      const normalizedGrades = (rows) =>
        (Array.isArray(rows) ? rows : []).map((g) => ({
          ...g,
          student_id: resolveStudentKey(g.student_id),
        }));

      if (
        !reportGradesRes.error &&
        Array.isArray(reportGradesRes.data) &&
        reportGradesRes.data.length > 0
      ) {
        const filteredGrades = reportGradesRes.data.filter((g) => {
          const sameYear = !g.academic_year || g.academic_year === academicYear;
          const gSemKey = normalizeSemesterKey(g.semester);
          const sameSem =
            !targetSemesterKey || !gSemKey || gSemKey === targetSemesterKey;
          return sameYear && sameSem;
        });
        setGradeRows(
          normalizedGrades(
            filteredGrades.length > 0 ? filteredGrades : reportGradesRes.data
          )
        );
      } else if (!submissionsRes.error && Array.isArray(submissionsRes.data)) {
        setGradeRows(normalizedGrades(submissionsRes.data));
      } else {
        setGradeRows([]);
      }
    } catch (err) {
      showToast(`Gagal memuat leger rapor: ${err.message}`, 'error');
    } finally {
      setLoadingLedger(false);
    }
  }, [selectedClass, academicYear, semester, studentList, showToast]);

  useEffect(() => {
    loadLedgerData();
  }, [loadLedgerData]);

  const enrichedLedgerRows = useMemo(() => {
    const baseRows = classStudents.map((stu, idx) => {
      const sid = String(stu.id);
      const hr = homeroomMap[sid] || {
        sick_days: 0,
        permit_days: 0,
        alpha_days: 0,
        extracurricular: '-',
        homeroom_note: '-',
        promotion_status: 'Naik Kelas / Lulus',
      };
      const p5 = p5Map[sid] || {
        project_title: '-',
        achievement_level: '-',
        notes: '-',
      };

      const stuGrades = gradeRows.filter((g) => String(g.student_id) === sid);
      const numericScores = stuGrades
        .map((g) =>
          Number(g.final_score ?? g.total_score ?? g.score ?? NaN)
        )
        .filter((n) => Number.isFinite(n));

      const avgScore =
        numericScores.length > 0
          ? Number(
              (
                numericScores.reduce((acc, v) => acc + v, 0) /
                numericScores.length
              ).toFixed(2)
            )
          : null;

      return {
        no: idx + 1,
        student: stu,
        avgScore,
        gradeCount: numericScores.length,
        homeroom: hr,
        p5,
      };
    });

    const rankedByScore = [...baseRows].sort((a, b) => {
      const aVal = a.avgScore !== null ? a.avgScore : -Infinity;
      const bVal = b.avgScore !== null ? b.avgScore : -Infinity;
      if (bVal !== aVal) return bVal - aVal;
      return String(a.student.name || '').localeCompare(
        String(b.student.name || '')
      );
    });

    const rankByStudentId = new Map();
    let currentRank = 0;
    rankedByScore.forEach((item, index) => {
      if (item.avgScore === null) {
        rankByStudentId.set(String(item.student.id), null);
        return;
      }
      if (index === 0) {
        currentRank = 1;
      } else {
        const prev = rankedByScore[index - 1];
        if (prev.avgScore !== item.avgScore) {
          currentRank = index + 1;
        }
      }
      rankByStudentId.set(String(item.student.id), currentRank);
    });

    const withRank = baseRows.map((row) => ({
      ...row,
      rank: rankByStudentId.get(String(row.student.id)) ?? null,
    }));

    const ordered = sortByRank
      ? [...withRank].sort((a, b) => {
          const aRank = a.rank ?? Number.MAX_SAFE_INTEGER;
          const bRank = b.rank ?? Number.MAX_SAFE_INTEGER;
          if (aRank !== bRank) return aRank - bRank;
          return String(a.student.name || '').localeCompare(
            String(b.student.name || '')
          );
        })
      : withRank;

    return ordered.map((row, idx) => ({
      ...row,
      no: idx + 1,
    }));
  }, [classStudents, homeroomMap, p5Map, gradeRows, sortByRank]);

  const handleExportExcel = () => {
    if (!selectedClass || enrichedLedgerRows.length === 0) {
      showToast('Tidak ada data leger untuk diunduh.', 'error');
      return;
    }

    const exportData = enrichedLedgerRows.map((row) => ({
      No: row.no,
      Ranking: row.rank ?? '-',
      No_Peserta: row.student.exam_number || '-',
      NISN_Username: row.student.username || '-',
      Nama_Siswa: row.student.name || '-',
      Kelas: normalizeClassName(selectedClass),
      Tahun_Ajaran: academicYear,
      Semester: semester,
      Rata_Rata_Nilai: row.avgScore !== null ? row.avgScore : '-',
      Sakit: row.homeroom.sick_days,
      Izin: row.homeroom.permit_days,
      Alpha: row.homeroom.alpha_days,
      Ekstrakurikuler: row.homeroom.extracurricular,
      Catatan_Wali_Kelas: row.homeroom.homeroom_note,
      Keterangan: row.homeroom.promotion_status,
      Projek_P5: row.p5.project_title,
      Capaian_P5: row.p5.achievement_level,
      Catatan_P5: row.p5.notes,
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leger_Rapor');
    XLSX.writeFile(
      wb,
      `Leger_Rapor_${normalizeClassName(selectedClass)}_${semester}.xlsx`
    );
    showToast('File Excel Leger Rapor berhasil diunduh!');
  };

  const handlePrintLedgerPDF = () => {
    if (!selectedClass || enrichedLedgerRows.length === 0) {
      showToast('Tidak ada data leger untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=1050,height=740');
    if (!printWindow) {
      showToast(
        'Pop-up diblokir browser. Izinkan pop-up untuk mencetak.',
        'error'
      );
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const clsUpper = normalizeClassName(selectedClass);

    const rowsHtml = enrichedLedgerRows
      .map(
        (r) => `
        <tr>
          <td style="text-align:center;">${r.no}</td>
          <td style="text-align:center; font-weight:bold;">${r.rank ? '#' + r.rank : '-'}</td>
          <td>${r.student.exam_number || r.student.username || '-'}</td>
          <td><strong>${r.student.name || '-'}</strong></td>
          <td style="text-align:center; font-weight:bold;">${r.avgScore !== null ? r.avgScore : '-'}</td>
          <td style="text-align:center;">${r.homeroom.sick_days}</td>
          <td style="text-align:center;">${r.homeroom.permit_days}</td>
          <td style="text-align:center;">${r.homeroom.alpha_days}</td>
          <td>${r.homeroom.extracurricular || '-'}</td>
          <td>${r.homeroom.homeroom_note || '-'}</td>
          <td style="text-align:center; font-weight:bold;">${r.p5.achievement_level || '-'}</td>
          <td>${r.homeroom.promotion_status || '-'}</td>
        </tr>
      `
      )
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Leger Rapor Kelas ${clsUpper}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #0f172a; }
          .kop { display: flex; align-items: center; justify-content: center; gap: 14px; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop img { width: 52px; height: 52px; object-fit: contain; }
          .kop h1 { margin: 0; font-size: 17px; text-transform: uppercase; }
          .kop p { margin: 3px 0 0 0; font-size: 12px; color: #475569; }
          table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
          th, td { border: 1px solid #94a3b8; padding: 5px 7px; }
          th { background: #f1f5f9; text-align: center; }
          @media print { @page { size: landscape; margin: 10mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
          <div style="text-align:center;">
            <h1>SMA IT RIJALUL GOD</h1>
            <p>Leger Nilai, Kehadiran, Catatan Wali Kelas & Capaian Projek (Kelas ${clsUpper} • ${academicYear} • ${semester})</p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>No</th>
              <th>Rank</th>
              <th>No. Peserta</th>
              <th>Nama Siswa</th>
              <th>Rata-Rata</th>
              <th>S</th>
              <th>I</th>
              <th>A</th>
              <th>Ekstrakurikuler</th>
              <th>Catatan Wali Kelas</th>
              <th>P5</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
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

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-600" />
            <span>Leger Rapor, Kehadiran & Capaian Projek (P5)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap gabungan nilai, kehadiran, catatan wali kelas (<code>report_homeroom_records</code>), dan capaian projek (<code>report_p5_records</code>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingLedger || !selectedClass}
            onClick={loadLedgerData}
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingLedger ? 'animate-spin' : ''}`}
            />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            disabled={!selectedClass || enrichedLedgerRows.length === 0}
            onClick={handlePrintLedgerPDF}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak PDF Leger</span>
          </button>
          <button
            type="button"
            disabled={!selectedClass || enrichedLedgerRows.length === 0}
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Tahun Ajaran
          </label>
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            <option value="2025/2026">2025/2026</option>
            <option value="2026/2027">2026/2027</option>
            <option value="2027/2028">2027/2028</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Semester
          </label>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Kelas
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-indigo-700"
          >
            <option value="">-- Pilih Kelas --</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Cari Siswa
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Nama / NISN / No. Peserta..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs sm:text-sm"
            />
          </div>
        </div>
      </div>

      {/* Bar Indikator & Mode Urutan */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 rounded-xl border border-slate-200 text-xs">
        <span className="text-slate-600">
          Mode urutan saat ini:{' '}
          <b>
            {sortByRank
              ? 'Ranking Tertinggi (1 → dst.)'
              : 'Abjad Nama Siswa (A–Z)'}
          </b>
        </span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => setSortByRank(true)}
            className={`px-3 py-1 rounded-md font-bold transition ${
              sortByRank
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Urut Ranking
          </button>
          <button
            type="button"
            onClick={() => setSortByRank(false)}
            className={`px-3 py-1 rounded-md font-bold transition ${
              !sortByRank
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Urut Nama
          </button>
        </div>
      </div>

      {/* Tabel Leger */}
      {!selectedClass ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center text-xs sm:text-sm text-slate-500">
          Pilih kelas terlebih dahulu untuk menampilkan leger rapor.
        </div>
      ) : loadingLedger ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
          <p className="text-xs font-bold text-slate-600">
            Menyusun data leger rapor kelas {selectedClass}...
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase border-b border-slate-200">
              <tr>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-3 py-3 w-20 text-center">Ranking</th>
                <th className="px-3 py-3">Siswa</th>
                <th className="px-3 py-3 text-center">Rata-Rata</th>
                <th className="px-2 py-3 text-center">S / I / A</th>
                <th className="px-3 py-3">Ekskul & Catatan Wali Kelas</th>
                <th className="px-3 py-3 text-center">Capaian P5</th>
                <th className="px-3 py-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {enrichedLedgerRows.map((row) => (
                <tr
                  key={row.student.id}
                  className="hover:bg-slate-50/70 align-top"
                >
                  <td className="px-3 py-3 text-center text-xs font-bold text-slate-400">
                    {row.no}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {row.rank === 1 ? (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-extrabold text-xs">
                        #1
                      </span>
                    ) : row.rank === 2 ? (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-200 text-slate-800 border border-slate-300 font-extrabold text-xs">
                        #2
                      </span>
                    ) : row.rank === 3 ? (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 border border-orange-300 font-extrabold text-xs">
                        #3
                      </span>
                    ) : row.rank ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold text-xs">
                        #{row.rank}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">-</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-bold text-slate-800">{row.student.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {row.student.exam_number || row.student.username || '-'}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-center font-extrabold text-indigo-700">
                    {row.avgScore !== null ? row.avgScore : '-'}
                  </td>
                  <td className="px-2 py-3 text-center text-xs font-mono font-bold text-slate-700">
                    {row.homeroom.sick_days} / {row.homeroom.permit_days} /{' '}
                    {row.homeroom.alpha_days}
                  </td>
                  <td className="px-3 py-3 text-xs space-y-0.5">
                    <p className="font-semibold text-slate-700">
                      Ekskul:{' '}
                      <span className="font-normal">
                        {row.homeroom.extracurricular || '-'}
                      </span>
                    </p>
                    <p className="text-slate-600">
                      Catatan: {row.homeroom.homeroom_note || '-'}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-extrabold text-xs">
                      {row.p5.achievement_level || '-'}
                    </span>
                    {row.p5.project_title && row.p5.project_title !== '-' && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        {row.p5.project_title}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs font-semibold text-slate-700">
                    {row.homeroom.promotion_status || 'Naik Kelas / Lulus'}
                  </td>
                </tr>
              ))}
              {enrichedLedgerRows.length === 0 && (
                <tr>
                  <td
                    colSpan="8"
                    className="text-center py-8 text-slate-400 text-xs"
                  >
                    Tidak ada data siswa pada kelas {selectedClass}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>
          Leger otomatis menggabungkan rekap kehadiran & catatan wali kelas, capaian P5/kokurikuler, serta nilai rapor/ujian.
        </span>
      </div>
    </div>
  );
}
