import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  BookOpen, Plus, Trash2, Save, RefreshCw, DownloadCloud, Sparkles, Calculator, CheckCircle2, Download, Upload
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const META_CACHE_KEY = 'erapor_sma_meta_v2';
const GB_CACHE_PREFIX = 'erapor_sma_gb_v2_';

function readSessionJson(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSessionJson(key, val) {
  try {
    sessionStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Abaikan jika storage penuh
  }
}

export default function TeacherReportGradebookPanel({
  currentUser,
  users = [],
  exams = [],
  submissions = [],
  showToast,
}) {
  const initialMeta = useMemo(() => readSessionJson(META_CACHE_KEY), []);

  const [settings, setSettings] = useState(
    initialMeta?.settings || {
      academic_year: '2026/2027',
      semester: '1',
      weight_slm: 50,
      weight_sts: 25,
      weight_sas: 25,
    }
  );
  const [subjects, setSubjects] = useState(initialMeta?.subjects || []);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const [tps, setTps] = useState([]);
  const [newTpCode, setNewTpCode] = useState('TP 1');
  const [newTpDesc, setNewTpDesc] = useState('');
  const [addingTp, setAddingTp] = useState(false);

  const [gradeRows, setGradeRows] = useState({});
  const [syncingBg, setSyncingBg] = useState(false);
  const [savingGrades, setSavingGrades] = useState(false);

  const [cbtModalOpen, setCbtModalOpen] = useState(false);
  const [selectedCbtExamId, setSelectedCbtExamId] = useState('');
  const [targetScoreColumn, setTargetScoreColumn] = useState('STS');

  const availableClasses = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      if (u.role === 'siswa' && u.class_name) {
        set.add(String(u.class_name).trim().toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [users]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return users
      .filter(
        (u) =>
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === selectedClass
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [users, selectedClass]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => String(s.id) === String(selectedSubjectId)) || null,
    [subjects, selectedSubjectId]
  );

  // 1. Metadata Settings & Mapel
  useEffect(() => {
    let active = true;
    const initMeta = async () => {
      const [cfgRes, subjsRes] = await Promise.all([
        supabase
          .from('report_settings')
          .select('academic_year,semester,weight_slm,weight_sts,weight_sas')
          .eq('id', 1)
          .maybeSingle(),
        supabase
          .from('report_subjects')
          .select('id,code,name,kktp,sort_order,is_active')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
      ]);
      if (!active) return;
      const nextCfg = cfgRes.data || settings;
      const nextSubjs = subjsRes.data || [];
      writeSessionJson(META_CACHE_KEY, { settings: nextCfg, subjects: nextSubjs });
      setSettings(nextCfg);
      setSubjects(nextSubjs);
    };
    initMeta();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const computeStudentSummary = (row, tpList, cfg) => {
    const wSlm = Number(cfg?.weight_slm ?? 50);
    const wSts = Number(cfg?.weight_sts ?? 25);
    const wSas = Number(cfg?.weight_sas ?? 25);

    const slmEntries = tpList
      .map((tp) => {
        const raw = row.slm_scores?.[tp.id];
        const num = raw === '' || raw === null || raw === undefined ? null : Number(raw);
        return { tp, score: Number.isFinite(num) ? num : null };
      })
      .filter((item) => item.score !== null);

    const avgSlm =
      slmEntries.length > 0
        ? slmEntries.reduce((acc, cur) => acc + cur.score, 0) / slmEntries.length
        : null;

    const sts =
      row.sts_score === '' || row.sts_score === null || row.sts_score === undefined
        ? null
        : Number(row.sts_score);
    const sas =
      row.sas_score === '' || row.sas_score === null || row.sas_score === undefined
        ? null
        : Number(row.sas_score);

    let weightedSum = 0;
    let totalWeightUsed = 0;

    if (avgSlm !== null && wSlm > 0) {
      weightedSum += avgSlm * wSlm;
      totalWeightUsed += wSlm;
    }
    if (Number.isFinite(sts) && wSts > 0) {
      weightedSum += sts * wSts;
      totalWeightUsed += wSts;
    }
    if (Number.isFinite(sas) && wSas > 0) {
      weightedSum += sas * wSas;
      totalWeightUsed += wSas;
    }

    const finalScore =
      totalWeightUsed > 0 ? Math.round((weightedSum / totalWeightUsed) * 100) / 100 : null;

    let highestDesc = row.highest_desc || '';
    let lowestDesc = row.lowest_desc || '';

    if (!row.manualDesc && slmEntries.length > 0) {
      const sorted = [...slmEntries].sort((a, b) => b.score - a.score);
      const top = sorted[0];
      const bottom = sorted[sorted.length - 1];

      const cleanTopText = top.tp.tp_description.replace(/\.$/, '');
      highestDesc = `Menunjukkan penguasaan yang baik dalam ${cleanTopText.charAt(0).toLowerCase() + cleanTopText.slice(1)}.`;

      if (sorted.length > 1 && bottom.score < top.score) {
        const cleanBotText = bottom.tp.tp_description.replace(/\.$/, '');
        lowestDesc = `Perlu pendampingan dan bimbingan dalam ${cleanBotText.charAt(0).toLowerCase() + cleanBotText.slice(1)}.`;
      } else {
        lowestDesc = 'Perlu mempertahankan konsistensi belajar pada seluruh tujuan pembelajaran.';
      }
    }

    return { finalScore, highestDesc, lowestDesc };
  };

  // 2. Non-Blocking 0ms Render
  useEffect(() => {
    if (!selectedClass || !selectedSubjectId) return;
    let cancelled = false;

    const ay = settings?.academic_year || '2026/2027';
    const sem = String(settings?.semester || '1');
    const subjIdStr = String(selectedSubjectId);
    const cacheKey = `${GB_CACHE_PREFIX}${ay}_${sem}_${selectedClass}_${subjIdStr}`;

    const cached = readSessionJson(cacheKey);
    if (cached) {
      setTps(cached.tps || []);
      setNewTpCode(`TP ${(cached.tps || []).length + 1}`);
      setGradeRows(cached.gradeRows || {});
    } else {
      const emptyRows = {};
      classStudents.forEach((st) => {
        emptyRows[String(st.id)] = {
          slm_scores: {},
          sts_score: '',
          sas_score: '',
          final_score: '',
          highest_desc: '',
          lowest_desc: '',
          manualDesc: false,
        };
      });
      setTps([]);
      setNewTpCode('TP 1');
      setGradeRows(emptyRows);
    }

    const fetchFresh = async () => {
      setSyncingBg(true);
      try {
        const [tpRes, gradeRes] = await Promise.all([
          supabase
            .from('report_tps')
            .select('id,tp_code,tp_description,sort_order')
            .eq('academic_year', ay)
            .eq('semester', sem)
            .eq('class_name', selectedClass)
            .eq('subject_id', subjIdStr)
            .order('sort_order', { ascending: true }),
          supabase
            .from('report_grades')
            .select('student_id,slm_scores,sts_score,sas_score,final_score,highest_desc,lowest_desc')
            .eq('academic_year', ay)
            .eq('semester', sem)
            .eq('class_name', selectedClass)
            .eq('subject_id', subjIdStr),
        ]);

        if (cancelled) return;
        if (tpRes.error) showToast?.(`Gagal memuat TP: ${tpRes.error.message}`, 'error');
        if (gradeRes.error) showToast?.(`Gagal memuat nilai: ${gradeRes.error.message}`, 'error');

        const loadedTps = tpRes.data || [];
        const existingMap = {};
        (gradeRes.data || []).forEach((g) => {
          existingMap[String(g.student_id)] = g;
        });

        const freshRows = {};
        classStudents.forEach((st) => {
          const ex = existingMap[String(st.id)];
          const baseRow = {
            slm_scores: ex?.slm_scores || {},
            sts_score: ex?.sts_score ?? '',
            sas_score: ex?.sas_score ?? '',
            highest_desc: ex?.highest_desc || '',
            lowest_desc: ex?.lowest_desc || '',
            manualDesc: Boolean(ex?.highest_desc || ex?.lowest_desc),
          };
          const calc = computeStudentSummary(baseRow, loadedTps, settings);
          freshRows[String(st.id)] = {
            ...baseRow,
            final_score: ex?.final_score ?? calc.finalScore ?? '',
            highest_desc: ex?.highest_desc || calc.highestDesc,
            lowest_desc: ex?.lowest_desc || calc.lowestDesc,
          };
        });

        setTps(loadedTps);
        setNewTpCode(`TP ${loadedTps.length + 1}`);
        setGradeRows(freshRows);
        writeSessionJson(cacheKey, { tps: loadedTps, gradeRows: freshRows });
      } finally {
        if (!cancelled) setSyncingBg(false);
      }
    };

    fetchFresh();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, selectedSubjectId, settings?.academic_year, settings?.semester, classStudents.length]);

  const updateCurrentCache = (nextTps, nextRows) => {
    if (!selectedClass || !selectedSubjectId) return;
    const cacheKey = `${GB_CACHE_PREFIX}${settings?.academic_year || '2026/2027'}_${String(settings?.semester || '1')}_${selectedClass}_${String(selectedSubjectId)}`;
    writeSessionJson(cacheKey, { tps: nextTps, gradeRows: nextRows });
  };

  // --- TEMPLATE & IMPORT EXCEL UNTUK NILAI TP, STS & SAS ---
  const handleDownloadGradebookTemplate = () => {
    if (!selectedClass || !selectedSubjectId || classStudents.length === 0) return;

    const rows = classStudents.map((st, idx) => {
      const r = gradeRows[String(st.id)] || {};
      const base = {
        no: idx + 1,
        username_akun: st.username,
        nama_siswa: st.name,
      };
      tps.forEach((tp) => {
        base[tp.tp_code] = r.slm_scores?.[tp.id] ?? '';
      });
      base.STS = r.sts_score ?? '';
      base.SAS = r.sas_score ?? '';
      return base;
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const sheetSafeName = `${selectedSubject?.code || 'Nilai'}_${selectedClass}`.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetSafeName);
    XLSX.writeFile(
      wb,
      `Template_Nilai_${(selectedSubject?.name || 'Mapel').replace(/\s+/g, '_')}_Kelas_${selectedClass}.xlsx`
    );
  };

  const handleImportGradebookExcel = (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClass || !selectedSubjectId) return;

    const parseScore = (val) => {
      if (val === '' || val === null || val === undefined) return '';
      const num = Number(String(val).replace(',', '.'));
      if (!Number.isFinite(num)) return '';
      return Math.min(100, Math.max(0, num));
    };

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });

        let matchedCount = 0;
        setGradeRows((prev) => {
          const next = { ...prev };
          rows.forEach((row) => {
            const uname = String(row.username_akun || '').trim().toLowerCase();
            const sname = String(row.nama_siswa || '').trim().toLowerCase();
            const matched = classStudents.find(
              (st) =>
                (uname && String(st.username || '').trim().toLowerCase() === uname) ||
                (sname && String(st.name || '').trim().toLowerCase() === sname)
            );
            if (!matched) return;

            const sid = String(matched.id);
            const current = next[sid] || {
              slm_scores: {},
              sts_score: '',
              sas_score: '',
              highest_desc: '',
              lowest_desc: '',
              manualDesc: false,
            };

            const nextSlm = { ...(current.slm_scores || {}) };
            let hasTpChange = false;
            tps.forEach((tp) => {
              if (Object.prototype.hasOwnProperty.call(row, tp.tp_code)) {
                nextSlm[tp.id] = parseScore(row[tp.tp_code]);
                hasTpChange = true;
              }
            });

            const stsRaw = row.STS !== undefined ? row.STS : row.sts;
            const sasRaw = row.SAS !== undefined ? row.SAS : row.sas;

            const updatedRow = {
              ...current,
              slm_scores: nextSlm,
              sts_score: stsRaw !== undefined ? parseScore(stsRaw) : current.sts_score,
              sas_score: sasRaw !== undefined ? parseScore(sasRaw) : current.sas_score,
              manualDesc: hasTpChange ? false : current.manualDesc,
            };

            const calc = computeStudentSummary(updatedRow, tps, settings);
            next[sid] = {
              ...updatedRow,
              final_score: calc.finalScore ?? '',
              highest_desc: calc.highestDesc,
              lowest_desc: calc.lowestDesc,
            };
            matchedCount++;
          });
          return next;
        });

        showToast?.(
          `Berhasil mengimpor nilai ${matchedCount} siswa dari Excel! Klik "Simpan Semua Nilai" untuk menyimpan ke database.`
        );
      } catch {
        showToast?.('Format file Excel nilai tidak valid.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleAddTp = async (e) => {
    e.preventDefault();
    if (!newTpDesc.trim() || !selectedClass || !selectedSubjectId) return;
    setAddingTp(true);
    try {
      const payload = {
        academic_year: settings?.academic_year || '2026/2027',
        semester: String(settings?.semester || '1'),
        class_name: selectedClass,
        subject_id: String(selectedSubjectId),
        tp_code: newTpCode.trim() || `TP ${tps.length + 1}`,
        tp_description: newTpDesc.trim(),
        sort_order: tps.length + 1,
      };
      const { data, error } = await supabase
        .from('report_tps')
        .insert([payload])
        .select('id,tp_code,tp_description,sort_order')
        .single();

      if (error) {
        showToast?.(`Gagal menambah TP: ${error.message}`, 'error');
      } else if (data) {
        const nextTps = [...tps, data];
        setTps(nextTps);
        setNewTpCode(`TP ${nextTps.length + 1}`);
        setNewTpDesc('');
        updateCurrentCache(nextTps, gradeRows);
        showToast?.(`${data.tp_code} berhasil ditambahkan!`);
      }
    } finally {
      setAddingTp(false);
    }
  };

  const handleDeleteTp = async (tpId) => {
    if (!window.confirm('Hapus Tujuan Pembelajaran ini? Nilai pada kolom TP ini juga akan terlepas.')) return;
    const { error } = await supabase.from('report_tps').delete().eq('id', tpId);
    if (error) {
      showToast?.(`Gagal menghapus TP: ${error.message}`, 'error');
      return;
    }
    const nextTps = tps.filter((t) => t.id !== tpId);
    setTps(nextTps);
    setGradeRows((prev) => {
      const updated = { ...prev };
      Object.keys(updated).forEach((sid) => {
        const nextSlm = { ...(updated[sid].slm_scores || {}) };
        delete nextSlm[tpId];
        const nextRow = { ...updated[sid], slm_scores: nextSlm, manualDesc: false };
        const calc = computeStudentSummary(nextRow, nextTps, settings);
        updated[sid] = {
          ...nextRow,
          final_score: calc.finalScore ?? '',
          highest_desc: calc.highestDesc,
          lowest_desc: calc.lowestDesc,
        };
      });
      updateCurrentCache(nextTps, updated);
      return updated;
    });
    showToast?.('TP berhasil dihapus.');
  };

  const updateStudentScore = (studentId, field, value, tpId = null) => {
    setGradeRows((prev) => {
      const current = prev[studentId] || {
        slm_scores: {},
        sts_score: '',
        sas_score: '',
        highest_desc: '',
        lowest_desc: '',
        manualDesc: false,
      };

      let nextRow;
      if (field === 'SLM' && tpId) {
        nextRow = {
          ...current,
          slm_scores: { ...current.slm_scores, [tpId]: value },
          manualDesc: false,
        };
      } else if (field === 'STS') {
        nextRow = { ...current, sts_score: value };
      } else if (field === 'SAS') {
        nextRow = { ...current, sas_score: value };
      } else if (field === 'HIGHEST_DESC') {
        nextRow = { ...current, highest_desc: value, manualDesc: true };
        return { ...prev, [studentId]: nextRow };
      } else if (field === 'LOWEST_DESC') {
        nextRow = { ...current, lowest_desc: value, manualDesc: true };
        return { ...prev, [studentId]: nextRow };
      } else {
        nextRow = current;
      }

      const calc = computeStudentSummary(nextRow, tps, settings);
      return {
        ...prev,
        [studentId]: {
          ...nextRow,
          final_score: calc.finalScore ?? '',
          highest_desc: calc.highestDesc,
          lowest_desc: calc.lowestDesc,
        },
      };
    });
  };

  const handleRegenerateAllDescriptions = () => {
    if (tps.length === 0) {
      showToast?.('Tambahkan minimal 1 Tujuan Pembelajaran (TP) terlebih dahulu agar deskripsi otomatis bisa dibuat.', 'error');
      return;
    }
    setGradeRows((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((sid) => {
        const base = { ...next[sid], manualDesc: false };
        const calc = computeStudentSummary(base, tps, settings);
        next[sid] = {
          ...base,
          final_score: calc.finalScore ?? '',
          highest_desc: calc.highestDesc,
          lowest_desc: calc.lowestDesc,
        };
      });
      return next;
    });
    showToast?.('Seluruh deskripsi capaian kompetensi berhasil diperbarui otomatis dari nilai TP!');
  };

  const matchingCbtExams = useMemo(() => {
    if (!selectedClass) return [];
    return exams.filter((ex) => {
      const target = String(ex.target_class || '').trim().toUpperCase();
      return target === selectedClass || target === 'ALL' || target.includes(selectedClass);
    });
  }, [exams, selectedClass]);

  const handleImportFromCbt = () => {
    if (!selectedCbtExamId) {
      showToast?.('Pilih paket ujian CBT sumber terlebih dahulu.', 'error');
      return;
    }
    const examSubs = (submissions || []).filter((s) => String(s.exam_id) === String(selectedCbtExamId));
    if (examSubs.length === 0) {
      showToast?.('Belum ada nilai siswa yang masuk pada paket ujian CBT tersebut.', 'error');
      return;
    }

    // Ambil nilai terbaik per siswa jika ada lebih dari 1 submission
    const bestScoreByStudent = new Map();
    examSubs.forEach((s) => {
      if (s.total_score === null || s.total_score === undefined) return;
      const num = Number(s.total_score);
      if (!Number.isFinite(num)) return;
      const sid = String(s.student_id);
      if (!bestScoreByStudent.has(sid) || num > bestScoreByStudent.get(sid)) {
        bestScoreByStudent.set(sid, num);
      }
    });

    let importedCount = 0;
    setGradeRows((prev) => {
      const next = { ...prev };
      classStudents.forEach((st) => {
        const sid = String(st.id);
        if (!bestScoreByStudent.has(sid)) return;
        const scoreVal = bestScoreByStudent.get(sid);

        const current = next[sid] || {
          slm_scores: {},
          sts_score: '',
          sas_score: '',
          highest_desc: '',
          lowest_desc: '',
          manualDesc: false,
        };

        let updatedRow;
        if (targetScoreColumn === 'STS') {
          updatedRow = { ...current, sts_score: scoreVal };
        } else if (targetScoreColumn === 'SAS') {
          updatedRow = { ...current, sas_score: scoreVal };
        } else {
          updatedRow = {
            ...current,
            slm_scores: { ...current.slm_scores, [targetScoreColumn]: scoreVal },
            manualDesc: false,
          };
        }

        const calc = computeStudentSummary(updatedRow, tps, settings);
        next[sid] = {
          ...updatedRow,
          final_score: calc.finalScore ?? '',
          highest_desc: calc.highestDesc,
          lowest_desc: calc.lowestDesc,
        };
        importedCount++;
      });
      return next;
    });

    setCbtModalOpen(false);
    showToast?.(`Berhasil menarik ${importedCount} nilai ujian CBT! Jangan lupa klik "Simpan Semua Nilai".`);
  };

  const handleSaveAllGrades = async () => {
    if (!selectedClass || !selectedSubjectId) return;
    setSavingGrades(true);
    try {
      const ay = settings?.academic_year || '2026/2027';
      const sem = String(settings?.semester || '1');

      const payloads = classStudents.map((st) => {
        const r = gradeRows[String(st.id)] || {};
        const calc = computeStudentSummary(r, tps, settings);
        return {
          academic_year: ay,
          semester: sem,
          class_name: selectedClass,
          subject_id: String(selectedSubjectId),
          student_id: String(st.id),
          teacher_id: String(currentUser?.id || ''),
          slm_scores: r.slm_scores || {},
          sts_score: r.sts_score === '' || r.sts_score === null ? null : Number(r.sts_score),
          sas_score: r.sas_score === '' || r.sas_score === null ? null : Number(r.sas_score),
          final_score: calc.finalScore,
          highest_desc: r.highest_desc || '',
          lowest_desc: r.lowest_desc || '',
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('report_grades')
        .upsert(payloads, { onConflict: 'academic_year,semester,class_name,subject_id,student_id' });

      if (error) {
        showToast?.(`Gagal menyimpan buku nilai: ${error.message}`, 'error');
      } else {
        updateCurrentCache(tps, gradeRows);
        showToast?.(`Buku nilai ${selectedSubject?.name || ''} kelas ${selectedClass} berhasil disimpan!`);
      }
    } finally {
      setSavingGrades(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base flex items-center gap-2">
                <span>Buku Nilai Guru Mata Pelajaran (Kurikulum Merdeka)</span>
                {syncingBg && (
                  <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Sinkron...
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500">
                Tahun Ajaran <b>{settings?.academic_year || '-'}</b> • Semester <b>{settings?.semester || '-'}</b> •
                Proporsi Bobot: <b>SLM {settings?.weight_slm ?? 50}% : STS {settings?.weight_sts ?? 25}% : SAS {settings?.weight_sas ?? 25}%</b>
              </p>
            </div>
          </div>

          {selectedClass && selectedSubjectId && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadGradebookTemplate}
                className="px-3 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5"
                title="Unduh Template Excel Nilai TP, STS, dan SAS"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Template Excel</span>
              </button>
              <label
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Unggah File Excel Nilai TP, STS, dan SAS"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Excel</span>
                <input type="file" accept=".xlsx, .xls" onChange={handleImportGradebookExcel} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => setCbtModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs"
              >
                <DownloadCloud className="w-4 h-4" />
                <span>Tarik Nilai CBT</span>
              </button>
              <button
                type="button"
                onClick={handleRegenerateAllDescriptions}
                className="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-sky-600" />
                <span>Generate Deskripsi</span>
              </button>
              <button
                type="button"
                disabled={savingGrades}
                onClick={handleSaveAllGrades}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                {savingGrades ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{savingGrades ? 'Menyimpan...' : 'Simpan Semua Nilai'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">1. Pilih Kelas / Rombel</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold"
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
            <label className="block text-[11px] font-bold text-slate-600 mb-1">2. Pilih Mata Pelajaran</label>
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold"
            >
              <option value="">-- Pilih Mata Pelajaran --</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.name} (KKTP: {subj.kktp})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!selectedClass || !selectedSubjectId ? (
        <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <Calculator className="w-8 h-8 text-indigo-500 mx-auto" />
          <h3 className="font-bold text-slate-800 text-sm">Pilih Kelas dan Mata Pelajaran</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Pilih kelas dan mata pelajaran di atas untuk mengelola Tujuan Pembelajaran (TP), mengimpor nilai Excel, menarik skor ujian CBT, dan mengisi nilai rapor siswa.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">
                Daftar Tujuan Pembelajaran (TP) — {selectedSubject?.name} ({selectedClass})
              </h3>
              <p className="text-[11px] text-slate-500">
                Setiap TP otomatis menjadi kolom nilai Sumatif Lingkup Materi (SLM), kolom pada Template Excel, dan bahan penyusun deskripsi rapor otomatis.
              </p>
            </div>

            <form onSubmit={handleAddTp} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newTpCode}
                onChange={(e) => setNewTpCode(e.target.value)}
                placeholder="Kode (TP 1)"
                className="sm:w-28 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              />
              <input
                type="text"
                required
                value={newTpDesc}
                onChange={(e) => setNewTpDesc(e.target.value)}
                placeholder="Contoh: Menganalisis struktur dan kaidah kebahasaan teks eksposisi secara kritis"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="submit"
                disabled={addingTp}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{addingTp ? 'Menambah...' : 'Tambah TP'}</span>
              </button>
            </form>

            {tps.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {tps.map((tp) => (
                  <div
                    key={tp.id}
                    className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs"
                  >
                    <span className="font-extrabold text-indigo-800">{tp.tp_code}:</span>
                    <span className="text-slate-700">{tp.tp_description}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTp(tp.id)}
                      className="text-rose-500 hover:text-rose-700 p-0.5"
                      title="Hapus TP"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800 text-white uppercase">
                <tr>
                  <th className="px-3 py-3 w-10 text-center">No</th>
                  <th className="px-3 py-3 min-w-[180px]">Nama Peserta Didik</th>
                  {tps.map((tp) => (
                    <th key={tp.id} className="px-2 py-3 w-20 text-center bg-indigo-900" title={tp.tp_description}>
                      {tp.tp_code}
                    </th>
                  ))}
                  <th className="px-2 py-3 w-20 text-center bg-sky-900">STS</th>
                  <th className="px-2 py-3 w-20 text-center bg-teal-900">SAS</th>
                  <th className="px-3 py-3 w-24 text-center bg-emerald-900">Nilai Akhir</th>
                  <th className="px-3 py-3 min-w-[240px]">Deskripsi Capaian Tertinggi</th>
                  <th className="px-3 py-3 min-w-[240px]">Deskripsi Perlu Bimbingan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.map((st, idx) => {
                  const r = gradeRows[String(st.id)] || { slm_scores: {} };
                  const kktp = Number(selectedSubject?.kktp ?? 75);
                  const finalNum = r.final_score !== '' && r.final_score !== null ? Number(r.final_score) : null;
                  const isBelowKktp = finalNum !== null && finalNum < kktp;

                  return (
                    <tr key={st.id} className="hover:bg-slate-50 align-top">
                      <td className="px-3 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-800">{st.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{st.username}</div>
                      </td>

                      {tps.map((tp) => (
                        <td key={tp.id} className="px-2 py-2.5 text-center bg-indigo-50/30">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={r.slm_scores?.[tp.id] ?? ''}
                            onChange={(e) => updateStudentScore(String(st.id), 'SLM', e.target.value, tp.id)}
                            className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold focus:border-indigo-500 outline-none"
                          />
                        </td>
                      ))}

                      <td className="px-2 py-2.5 text-center bg-sky-50/30">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={r.sts_score ?? ''}
                          onChange={(e) => updateStudentScore(String(st.id), 'STS', e.target.value)}
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold focus:border-sky-500 outline-none"
                        />
                      </td>

                      <td className="px-2 py-2.5 text-center bg-teal-50/30">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={r.sas_score ?? ''}
                          onChange={(e) => updateStudentScore(String(st.id), 'SAS', e.target.value)}
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold focus:border-teal-500 outline-none"
                        />
                      </td>

                      <td className="px-3 py-2.5 text-center bg-emerald-50/40">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg font-extrabold text-sm ${
                            finalNum === null
                              ? 'text-slate-400'
                              : isBelowKktp
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {finalNum !== null ? finalNum : '-'}
                        </span>
                      </td>

                      <td className="px-3 py-2">
                        <textarea
                          rows="2"
                          value={r.highest_desc || ''}
                          onChange={(e) => updateStudentScore(String(st.id), 'HIGHEST_DESC', e.target.value)}
                          placeholder="Deskripsi capaian tertinggi..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] leading-snug"
                        />
                      </td>

                      <td className="px-3 py-2">
                        <textarea
                          rows="2"
                          value={r.lowest_desc || ''}
                          onChange={(e) => updateStudentScore(String(st.id), 'LOWEST_DESC', e.target.value)}
                          placeholder="Deskripsi perlu bimbingan..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] leading-snug"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {cbtModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                <DownloadCloud className="w-5 h-5 text-amber-500" />
                <span>Tarik Nilai dari Ujian Online (CBT)</span>
              </h3>
              <button
                type="button"
                onClick={() => setCbtModalOpen(false)}
                className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold"
              >
                Tutup
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  1. Pilih Paket Ujian CBT Sumber (Kelas {selectedClass})
                </label>
                <select
                  value={selectedCbtExamId}
                  onChange={(e) => setSelectedCbtExamId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  <option value="">-- Pilih Paket Ujian CBT --</option>
                  {matchingCbtExams.map((ex) => {
                    const count = (submissions || []).filter((s) => String(s.exam_id) === String(ex.id)).length;
                    return (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.subject}) — {count} nilai terkumpul
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  2. Masukkan Nilai ke Kolom Rapor:
                </label>
                <select
                  value={targetScoreColumn}
                  onChange={(e) => setTargetScoreColumn(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  <option value="STS">Sumatif Tengah Semester (STS / PTS)</option>
                  <option value="SAS">Sumatif Akhir Semester (SAS / PAS)</option>
                  {tps.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.tp_code} — {tp.tp_description.slice(0, 50)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCbtModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleImportFromCbt}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Tarik Nilai Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
