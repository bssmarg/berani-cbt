import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardCheck,
  Award,
  Sparkles,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

const PREDICATE_OPTIONS = [
  { code: 'SB', label: 'Sangat Baik (SB)' },
  { code: 'BSH', label: 'Berkembang Sesuai Harapan (BSH)' },
  { code: 'B', label: 'Baik (B)' },
  { code: 'MB', label: 'Mulai Berkembang (MB)' },
];

const PROMOTION_OPTIONS = [
  'Naik ke Kelas XI',
  'Naik ke Kelas XII',
  'Lulus',
  'Tinggal di Kelas',
  'Belum Ditetapkan',
];

function parseDayCount(val, fallback = 0) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(String(val).trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function normalizeClassToken(val) {
  return String(val || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function doesSubjectApplyToClass(subj, className) {
  const cls = normalizeClassToken(className);
  if (!cls) return true;

  let targetClasses = [];
  if (Array.isArray(subj?.target_classes)) {
    targetClasses = subj.target_classes;
  } else if (typeof subj?.target_classes === 'string' && subj.target_classes.trim()) {
    try {
      const parsed = JSON.parse(subj.target_classes);
      if (Array.isArray(parsed)) targetClasses = parsed;
    } catch {
      targetClasses = subj.target_classes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  const normalizedClasses = targetClasses
    .map((c) => normalizeClassToken(c))
    .filter(Boolean);

  if (normalizedClasses.length > 0) {
    return normalizedClasses.includes(cls);
  }

  const rawGrades = String(subj?.target_grades || '').trim().toUpperCase();
  if (!rawGrades) return true;

  const gradeTokens = rawGrades
    .split(/[,;/|\s]+/)
    .map((g) => g.trim())
    .filter(Boolean);

  if (gradeTokens.length === 0) return true;

  const prefixMatch = cls.match(/^(12|11|10|XII|XI|X)\b/i);
  const token = prefixMatch ? prefixMatch[1].toUpperCase() : cls.split('.')[0];

  const romanToArabic = { X: '10', XI: '11', XII: '12' };
  const arabicToRoman = { '10': 'X', '11': 'XI', '12': 'XII' };

  const candidates = new Set([token]);
  if (romanToArabic[token]) candidates.add(romanToArabic[token]);
  if (arabicToRoman[token]) candidates.add(arabicToRoman[token]);

  return gradeTokens.some((g) => candidates.has(g));
}

export default function ReportHomeroomModule({
  currentUser,
  users = [],
  assignedClasses = [],
  showToast,
}) {
  const [subTab, setSubTab] = useState('homeroom'); // 'homeroom' | 'cocurricular' | 'checklist'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const homeroomFileInputRef = useRef(null);
  const cocoFileInputRef = useRef(null);

  const [period, setPeriod] = useState({
    academic_year: '2026/2027',
    semester: 'Ganjil',
    cocurricular_mode: 'kokurikuler_2025',
    allow_homeroom_input: true,
  });

  const [selectedClass, setSelectedClass] = useState('');
  const [homeroomRows, setHomeroomRows] = useState([]);
  const [cocurricularRows, setCocurricularRows] = useState([]);
  const [activeSubjects, setActiveSubjects] = useState([]);
  const [classGrades, setClassGrades] = useState([]);
  const [classAssignments, setClassAssignments] = useState([]);

  const [cucoForm, setCucoForm] = useState({
    studentId: '',
    recordType: 'kokurikuler',
    projectTheme: '',
    projectTitle: '',
    predicateCode: 'SB',
    processNote: '',
  });

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') {
      showToast(msg, type);
    }
  };

  const classOptions = useMemo(() => {
    if (Array.isArray(assignedClasses) && assignedClasses.length > 0) {
      return [...new Set(assignedClasses.map((c) => String(c).trim().toUpperCase()))].sort();
    }
    const list = (users || [])
      .filter((u) => u.role === 'siswa' && u.class_name)
      .map((u) => String(u.class_name).trim().toUpperCase());
    return [...new Set(list)].sort();
  }, [assignedClasses, users]);

  useEffect(() => {
    if (classOptions.length === 1 && !selectedClass) {
      setSelectedClass(classOptions[0]);
    } else if (
      selectedClass &&
      classOptions.length > 0 &&
      !classOptions.includes(selectedClass)
    ) {
      setSelectedClass(classOptions[0]);
    }
  }, [classOptions, selectedClass]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    const targetCls = normalizeClassToken(selectedClass);
    return (users || [])
      .filter(
        (u) =>
          u.role === 'siswa' &&
          normalizeClassToken(u.class_name) === targetCls
      )
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [users, selectedClass]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data: setData }, { data: subjData }] = await Promise.all([
          supabase
            .from('report_settings')
            .select('academic_year, semester, cocurricular_mode, allow_homeroom_input')
            .order('id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('report_subjects')
            .select('id, code, name, report_label, target_grades, target_classes, report_sort_order, is_active')
            .order('report_sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true }),
        ]);

        if (!active) return;
        if (setData) {
          setPeriod({
            academic_year: setData.academic_year || '2026/2027',
            semester: setData.semester || 'Ganjil',
            cocurricular_mode: setData.cocurricular_mode || 'kokurikuler_2025',
            allow_homeroom_input: setData.allow_homeroom_input !== false,
          });
          setCucoForm((prev) => ({
            ...prev,
            recordType: setData.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler',
          }));
        }
        setActiveSubjects((subjData || []).filter((s) => s.is_active !== false));
      } catch (err) {
        notify(`Gagal memuat pengaturan periode: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadClassHomeroomData = async () => {
    if (!selectedClass) {
      setHomeroomRows([]);
      setCocurricularRows([]);
      setClassGrades([]);
      setClassAssignments([]);
      return;
    }

    setLoading(true);
    try {
      const studentIds = studentsInClass
        .map((s) => String(s.id || '').trim())
        .filter(Boolean);

      const [
        { data: hrRecs, error: hrErr },
        { data: cuRecs, error: cuErr },
        { data: grRecs, error: grErr },
        { data: assignRecs, error: assignErr },
      ] = await Promise.all([
        supabase
          .from('report_homeroom_records')
          .select(
            'id, student_id, sick_days, permit_days, alpha_days, extracurriculars, homeroom_note, promotion_status'
          )
          .eq('academic_year', period.academic_year)
          .eq('semester', period.semester)
          .eq('class_name', selectedClass),
        supabase
          .from('report_p5_records')
          .select(
            'id, student_id, record_type, project_theme, project_title, predicate_code, dimensions, process_note'
          )
          .eq('academic_year', period.academic_year)
          .eq('semester', period.semester)
          .eq('class_name', selectedClass),
        studentIds.length > 0
          ? supabase
              .from('report_grades')
              .select('id, student_id, subject_id, class_name, slm_avg, sts_score, sas_score, final_score')
              .eq('academic_year', period.academic_year)
              .eq('semester', period.semester)
              .in('student_id', studentIds)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from('report_teacher_assignments')
          .select('teacher_id, class_name, subject_id, assignment_role, academic_year, semester'),
      ]);

      if (hrErr) throw hrErr;
      if (cuErr) throw cuErr;
      if (grErr) throw grErr;
      if (assignErr) throw assignErr;

      const hrMap = new Map(
        (hrRecs || []).map((r) => [String(r.student_id), r])
      );

      const mergedHr = studentsInClass.map((stu) => {
        const existing = hrMap.get(String(stu.id)) || {};
        const exList = Array.isArray(existing.extracurriculars)
          ? existing.extracurriculars
          : [];

        return {
          recordId: existing.id || null,
          studentId: String(stu.id),
          studentName: stu.name,
          username: stu.username,
          sickDays: existing.sick_days ?? 0,
          permitDays: existing.permit_days ?? 0,
          alphaDays: existing.alpha_days ?? 0,
          extracurriculars: exList,
          homeroomNote: existing.homeroom_note || '',
          promotionStatus: existing.promotion_status || 'Belum Ditetapkan',
        };
      });

      const targetCls = normalizeClassToken(selectedClass);
      const matchedAssigns = (assignRecs || []).filter((a) => {
        const roleOk = !a.assignment_role || a.assignment_role === 'subject_teacher';
        const ayOk = !a.academic_year || a.academic_year === period.academic_year;
        const semOk = !a.semester || a.semester === period.semester;
        const clsOk =
          !a.class_name || normalizeClassToken(a.class_name) === targetCls;
        return roleOk && ayOk && semOk && clsOk;
      });

      setHomeroomRows(mergedHr);
      setCocurricularRows(cuRecs || []);
      setClassGrades(grRecs || []);
      setClassAssignments(matchedAssigns);

      if (studentsInClass[0]) {
        setCucoForm((prev) => ({
          ...prev,
          studentId: prev.studentId || String(studentsInClass[0].id),
        }));
      }
    } catch (err) {
      notify(`Gagal memuat data wali kelas: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassHomeroomData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, period.academic_year, period.semester, studentsInClass]);

  const filteredSubjectsForClass = useMemo(() => {
    const plottedSubjIds = new Set(
      (classAssignments || []).map((a) => String(a.subject_id || '').trim()).filter(Boolean)
    );
    const gradedSubjIds = new Set(
      (classGrades || []).map((g) => String(g.subject_id || '').trim()).filter(Boolean)
    );

    return (activeSubjects || []).filter(
      (subj) =>
        doesSubjectApplyToClass(subj, selectedClass) ||
        plottedSubjIds.has(String(subj.id)) ||
        gradedSubjIds.has(String(subj.id))
    );
  }, [activeSubjects, selectedClass, classAssignments, classGrades]);

  const gradeChecklist = useMemo(() => {
    const totalStudents = studentsInClass.length;
    const filledBySubj = new Map();
    const sumBySubj = new Map();

    (classGrades || []).forEach((g) => {
      const hasScore =
        g.final_score !== null && g.final_score !== undefined && g.final_score !== '';
      if (!hasScore) return;
      const num = Number(g.final_score);
      if (!Number.isFinite(num)) return;

      const key = String(g.subject_id || '').trim();
      if (!filledBySubj.has(key)) filledBySubj.set(key, new Map());
      filledBySubj.get(key).set(String(g.student_id).trim(), num);
    });

    filledBySubj.forEach((stuMap, subjKey) => {
      let total = 0;
      stuMap.forEach((val) => {
        total += val;
      });
      sumBySubj.set(subjKey, stuMap.size > 0 ? (total / stuMap.size).toFixed(2) : '-');
    });

    return filteredSubjectsForClass.map((subj) => {
      const key = String(subj.id).trim();
      const filled = filledBySubj.get(key)?.size || 0;
      const avgScore = sumBySubj.get(key) || '-';
      const complete = totalStudents > 0 && filled >= totalStudents;
      return {
        id: subj.id,
        name: subj.report_label || subj.name,
        filled,
        total: totalStudents,
        avgScore,
        complete,
      };
    });
  }, [studentsInClass.length, classGrades, filteredSubjectsForClass]);

  const incompleteSubjects = useMemo(
    () => gradeChecklist.filter((item) => !item.complete),
    [gradeChecklist]
  );

  const updateRowField = (studentId, field, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, [field]: value } : r))
    );
  };

  const addExtracurricular = (studentId) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = [
          ...(r.extracurriculars || []),
          { name: '', predicate: 'Baik', note: '' },
        ];
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const updateExtracurricular = (studentId, idx, key, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).map((item, i) =>
          i === idx ? { ...item, [key]: value } : item
        );
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const removeExtracurricular = (studentId, idx) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).filter((_, i) => i !== idx);
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const generateHomeroomNotes = () => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        const totalAlpha = Number(r.alphaDays || 0);
        const totalSickPermit = Number(r.sickDays || 0) + Number(r.permitDays || 0);
        const ekskulCount = (r.extracurriculars || []).filter((e) => e.name?.trim()).length;

        let note = `${r.studentName} menunjukkan perkembangan belajar yang baik selama semester ${period.semester}.`;
        if (totalAlpha === 0 && totalSickPermit <= 2) {
          note += ' Tingkat kehadiran sangat baik dan patut dipertahankan.';
        } else if (totalAlpha > 0) {
          note += ` Perlu peningkatan kedisiplinan kehadiran (alpa ${totalAlpha} hari).`;
        }
        if (ekskulCount > 0) {
          note += ` Aktif mengikuti ${ekskulCount} kegiatan ekstrakurikuler.`;
        }
        return { ...r, homeroomNote: note };
      })
    );
    notify('Catatan wali kelas berhasil disusun otomatis.');
  };

  const handleDownloadHomeroomTemplate = () => {
    if (!selectedClass || homeroomRows.length === 0) {
      notify('Pilih kelas binaan dengan data siswa terlebih dahulu.', 'error');
      return;
    }

    const rows = homeroomRows.map((r, idx) => {
      const ekskulSummary = (r.extracurriculars || [])
        .filter((e) => e.name?.trim())
        .map((e) => `${e.name.trim()}:${(e.predicate || 'Baik').trim()}`)
        .join('; ');

      return {
        No: idx + 1,
        NIS_NISN: r.username || '',
        Nama_Siswa: r.studentName || '',
        Sakit: r.sickDays ?? 0,
        Izin: r.permitDays ?? 0,
        Alpa: r.alphaDays ?? 0,
        Ekstrakurikuler: ekskulSummary,
        Catatan_Wali_Kelas: r.homeroomNote || '',
        Status_Kenaikan: r.promotionStatus || 'Belum Ditetapkan',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Wali_Kelas');
    XLSX.writeFile(wb, `Template_Absensi_WaliKelas_${selectedClass}.xlsx`);
    notify(`Template Excel wali kelas ${selectedClass} berhasil diunduh.`);
  };

  const handleImportHomeroomExcel = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!rows.length) {
          notify('File Excel kosong.', 'error');
          return;
        }

        const byNis = new Map();
        const byName = new Map();
        rows.forEach((row) => {
          const nis = String(row.NIS_NISN ?? row.NIS ?? row.Username ?? '')
            .trim()
            .toLowerCase();
          const name = String(row.Nama_Siswa ?? row.Nama ?? '')
            .trim()
            .toLowerCase();
          if (nis) byNis.set(nis, row);
          if (name) byName.set(name, row);
        });

        let matchedCount = 0;
        setHomeroomRows((prev) =>
          prev.map((r) => {
            const match =
              byNis.get(String(r.username || '').trim().toLowerCase()) ||
              byName.get(String(r.studentName || '').trim().toLowerCase());
            if (!match) return r;
            matchedCount += 1;

            const rawEkskul = String(match.Ekstrakurikuler ?? '').trim();
            let parsedEkskul = r.extracurriculars || [];
            if (rawEkskul) {
              parsedEkskul = rawEkskul
                .split(';')
                .map((part) => part.trim())
                .filter(Boolean)
                .map((part) => {
                  const [exName, exPred] = part.split(':').map((s) => s.trim());
                  return {
                    name: exName || '',
                    predicate: exPred || 'Baik',
                    note: '',
                  };
                });
            }

            const importedPromo = String(
              match.Status_Kenaikan ?? r.promotionStatus ?? 'Belum Ditetapkan'
            ).trim();

            return {
              ...r,
              sickDays: parseDayCount(match.Sakit, r.sickDays),
              permitDays: parseDayCount(match.Izin, r.permitDays),
              alphaDays: parseDayCount(match.Alpa, r.alphaDays),
              extracurriculars: parsedEkskul,
              homeroomNote:
                String(match.Catatan_Wali_Kelas ?? '').trim() || r.homeroomNote,
              promotionStatus: importedPromo || r.promotionStatus,
            };
          })
        );

        notify(
          `Berhasil mengimpor data wali kelas untuk ${matchedCount} siswa. Klik "Simpan Semua" untuk menyimpan.`
        );
      } catch (err) {
        notify(`Gagal membaca file Excel: ${err.message}`, 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleSaveHomeroomBatch = async () => {
    if (!period.allow_homeroom_input) {
      notify('Input wali kelas saat ini dikunci oleh Admin.', 'error');
      return;
    }
    if (!selectedClass) {
      notify('Pilih kelas terlebih dahulu.', 'error');
      return;
    }

    setSaving(true);
    try {
      const toUpdate = [];
      const toInsert = [];

      homeroomRows.forEach((r) => {
        const cleanEkskul = (r.extracurriculars || [])
          .filter((e) => String(e.name || '').trim() !== '')
          .map((e) => ({
            name: String(e.name || '').trim(),
            predicate: String(e.predicate || 'Baik').trim(),
            note: String(e.note || '').trim(),
          }));

        const item = {
          academic_year: period.academic_year,
          semester: period.semester,
          class_name: selectedClass,
          student_id: r.studentId,
          homeroom_teacher_id: currentUser?.id ? String(currentUser.id) : null,
          sick_days: Number(r.sickDays || 0),
          permit_days: Number(r.permitDays || 0),
          alpha_days: Number(r.alphaDays || 0),
          extracurriculars: cleanEkskul,
          homeroom_note: String(r.homeroomNote || '').trim() || null,
          promotion_status: r.promotionStatus || 'Belum Ditetapkan',
          updated_at: new Date().toISOString(),
        };

        if (r.recordId) {
          toUpdate.push({ ...item, id: r.recordId });
        } else {
          toInsert.push(item);
        }
      });

      if (toUpdate.length > 0) {
        const { error: updErr } = await supabase
          .from('report_homeroom_records')
          .upsert(toUpdate, { onConflict: 'id' });
        if (updErr) throw updErr;
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase
          .from('report_homeroom_records')
          .insert(toInsert);
        if (insErr) throw insErr;
      }

      notify('Data absensi, ekstrakurikuler, dan catatan wali kelas berhasil disimpan.');
      await loadClassHomeroomData();
    } catch (err) {
      notify(`Gagal menyimpan data wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCocurricularTemplate = () => {
    if (!selectedClass || studentsInClass.length === 0) {
      notify('Pilih kelas dengan data siswa terlebih dahulu.', 'error');
      return;
    }

    const rows = studentsInClass.map((stu, idx) => ({
      No: idx + 1,
      NIS_NISN: stu.username || '',
      Nama_Siswa: stu.name || '',
      Jenis: period.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler',
      Tema_Dimensi: cucoForm.projectTheme || 'Gaya Hidup Berkelanjutan / Bernalar Kritis',
      Judul_Kegiatan: cucoForm.projectTitle || 'Projek Penguatan Karakter & Literasi',
      Predikat: 'SB',
      Catatan_Proses:
        'Peserta didik aktif berkolaborasi, menunjukkan kepedulian, serta mampu merefleksikan proses kegiatan dengan sangat baik.',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Kokurikuler');
    XLSX.writeFile(wb, `Template_Kokurikuler_${selectedClass}.xlsx`);
    notify(`Template Excel kokurikuler ${selectedClass} berhasil diunduh.`);
  };

  const handleImportCocurricularExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!period.allow_homeroom_input) {
      notify('Input wali kelas saat ini dikunci oleh Admin.', 'error');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (evt) => {
      setSaving(true);
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        const stuByNis = new Map();
        const stuByName = new Map();
        studentsInClass.forEach((s) => {
          if (s.username) stuByNis.set(String(s.username).trim().toLowerCase(), s);
          if (s.name) stuByName.set(String(s.name).trim().toLowerCase(), s);
        });

        const payload = [];
        rows.forEach((row) => {
          const nis = String(row.NIS_NISN ?? row.NIS ?? '').trim().toLowerCase();
          const name = String(row.Nama_Siswa ?? row.Nama ?? '').trim().toLowerCase();
          const stu = stuByNis.get(nis) || stuByName.get(name);
          const title = String(row.Judul_Kegiatan ?? row.Judul ?? '').trim();
          const note = String(row.Catatan_Proses ?? row.Catatan ?? '').trim();
          if (!stu || !title || !note) return;

          const rawType = String(row.Jenis ?? '').trim().toLowerCase();
          const recordType =
            rawType === 'p5'
              ? 'p5'
              : period.cocurricular_mode === 'p5'
              ? 'p5'
              : 'kokurikuler';

          const rawPred = String(row.Predikat ?? 'SB').trim().toUpperCase();
          const validPred = ['SB', 'BSH', 'B', 'MB'].includes(rawPred) ? rawPred : 'SB';

          payload.push({
            academic_year: period.academic_year,
            semester: period.semester,
            class_name: selectedClass,
            student_id: String(stu.id),
            record_type: recordType,
            project_theme: String(row.Tema_Dimensi ?? row.Tema ?? '').trim() || null,
            project_title: title,
            predicate_code: validPred,
            process_note: note,
            updated_at: new Date().toISOString(),
          });
        });

        if (payload.length === 0) {
          notify(
            'Tidak ada baris valid yang terbaca (pastikan NIS/Nama, Judul_Kegiatan, dan Catatan_Proses terisi).',
            'error'
          );
          return;
        }

        const { error } = await supabase.from('report_p5_records').insert(payload);
        if (error) throw error;

        notify(`Berhasil mengimpor ${payload.length} catatan kokurikuler/P5.`);
        await loadClassHomeroomData();
      } catch (err) {
        notify(`Gagal mengimpor kokurikuler: ${err.message}`, 'error');
      } finally {
        setSaving(false);
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleAddCocurricular = async (e) => {
    e.preventDefault();
    if (!period.allow_homeroom_input) {
      notify('Input wali kelas saat ini dikunci oleh Admin.', 'error');
      return;
    }
    if (
      !cucoForm.studentId ||
      !cucoForm.projectTitle.trim() ||
      !cucoForm.processNote.trim()
    ) {
      notify('Pilih siswa, isi judul kegiatan, dan catatan proses capaian.', 'error');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('report_p5_records').insert({
        academic_year: period.academic_year,
        semester: period.semester,
        class_name: selectedClass,
        student_id: cucoForm.studentId,
        record_type: cucoForm.recordType,
        project_theme: cucoForm.projectTheme.trim() || null,
        project_title: cucoForm.projectTitle.trim(),
        predicate_code: cucoForm.predicateCode,
        process_note: cucoForm.processNote.trim(),
      });
      if (error) throw error;
      notify('Catatan kokurikuler / P5 berhasil ditambahkan.');
      setCucoForm((prev) => ({
        ...prev,
        projectTitle: '',
        processNote: '',
      }));
      await loadClassHomeroomData();
    } catch (err) {
      notify(`Gagal menyimpan catatan kokurikuler: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCocurricular = async (id) => {
    if (!id) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('report_p5_records').delete().eq('id', id);
      if (error) throw error;
      notify('Catatan kokurikuler berhasil dihapus.');
      await loadClassHomeroomData();
    } catch (err) {
      notify(`Gagal menghapus catatan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const studentNameById = useMemo(() => {
    const map = new Map();
    studentsInClass.forEach((s) => map.set(String(s.id), s.name));
    return map;
  }, [studentsInClass]);

  return (
    <div className="space-y-4">
      <input
        ref={homeroomFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportHomeroomExcel}
        className="hidden"
      />
      <input
        ref={cocoFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportCocurricularExcel}
        className="hidden"
      />

      {/* Header & Selector Kelas Binaan */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-slate-800 text-base">
              Modul Wali Kelas — Absensi, Ekskul, Catatan & Kokurikuler
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode aktif: <strong>{period.academic_year}</strong> ({period.semester})
            </p>
          </div>
          {!period.allow_homeroom_input && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" />
              Input Wali Kelas Dikunci Admin
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Kelas Binaan
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:border-indigo-500 outline-none"
            >
              <option value="">-- Pilih Kelas --</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={loadClassHomeroomData}
              disabled={!selectedClass || loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang Data
            </button>
          </div>
        </div>

        {/* Sub-Navigasi */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSubTab('homeroom')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              subTab === 'homeroom'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Absensi, Ekskul & Catatan Wali
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cocurricular')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              subTab === 'cocurricular'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Kokurikuler / P5 ({cocurricularRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('checklist')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              subTab === 'checklist'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            {incompleteSubjects.length === 0 ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
            )}
            Kelengkapan Nilai ({gradeChecklist.length - incompleteSubjects.length}/
            {gradeChecklist.length} Mapel)
          </button>
        </div>
      </div>

      {!selectedClass ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
          Pilih kelas binaan terlebih dahulu untuk mengelola data rapor wali kelas.
        </div>
      ) : subTab === 'homeroom' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm">
                Rekap Ketidakhadiran, Ekstrakurikuler & Status Kenaikan — Kelas {selectedClass}
              </h3>
              <p className="text-xs text-slate-500">
                Isi langsung di tabel atau gunakan Download Template & Import Excel untuk pengisian cepat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHomeroomTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Download Template
              </button>
              <button
                type="button"
                onClick={() => homeroomFileInputRef.current?.click()}
                disabled={!period.allow_homeroom_input}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
              <button
                type="button"
                onClick={generateHomeroomNotes}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate Catatan Otomatis
              </button>
              <button
                type="button"
                onClick={handleSaveHomeroomBatch}
                disabled={saving || !period.allow_homeroom_input}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Semua'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">No</th>
                  <th className="px-3 py-2.5 min-w-[170px]">Nama Peserta Didik</th>
                  <th className="px-2 py-2.5 text-center w-16">Sakit</th>
                  <th className="px-2 py-2.5 text-center w-16">Izin</th>
                  <th className="px-2 py-2.5 text-center w-16">Alpa</th>
                  <th className="px-3 py-2.5 min-w-[240px]">Ekstrakurikuler & Predikat</th>
                  <th className="px-3 py-2.5 min-w-[230px]">Catatan Wali Kelas</th>
                  <th className="px-3 py-2.5 min-w-[160px]">Status Kenaikan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homeroomRows.map((row, idx) => (
                  <tr key={row.studentId} className="align-top hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 text-center text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-800">{row.studentName}</div>
                      <div className="text-[11px] text-slate-400">{row.username}</div>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="number"
                        min="0"
                        value={row.sickDays}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'sickDays', e.target.value)
                        }
                        className="w-14 px-2 py-1 text-center rounded-lg border border-slate-300 font-semibold"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="number"
                        min="0"
                        value={row.permitDays}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'permitDays', e.target.value)
                        }
                        className="w-14 px-2 py-1 text-center rounded-lg border border-slate-300 font-semibold"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="number"
                        min="0"
                        value={row.alphaDays}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'alphaDays', e.target.value)
                        }
                        className="w-14 px-2 py-1 text-center rounded-lg border border-slate-300 font-semibold"
                      />
                    </td>
                    <td className="px-3 py-2 space-y-1.5">
                      {(row.extracurriculars || []).map((ex, eIdx) => (
                        <div key={eIdx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ex.name}
                            onChange={(e) =>
                              updateExtracurricular(
                                row.studentId,
                                eIdx,
                                'name',
                                e.target.value
                              )
                            }
                            placeholder="Nama ekskul (mis. Pramuka)"
                            className="flex-1 px-2 py-1 rounded-lg border border-slate-300 text-xs"
                          />
                          <select
                            value={ex.predicate || 'Baik'}
                            onChange={(e) =>
                              updateExtracurricular(
                                row.studentId,
                                eIdx,
                                'predicate',
                                e.target.value
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                          >
                            <option value="Sangat Baik">Sangat Baik</option>
                            <option value="Baik">Baik</option>
                            <option value="Cukup">Cukup</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => removeExtracurricular(row.studentId, eIdx)}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded-md"
                            title="Hapus ekskul"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addExtracurricular(row.studentId)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-700"
                      >
                        <Plus className="w-3 h-3" />
                        Tambah Ekskul
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <textarea
                        rows={2}
                        value={row.homeroomNote}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'homeroomNote', e.target.value)
                        }
                        placeholder="Catatan perkembangan siswa..."
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={row.promotionStatus}
                        onChange={(e) =>
                          updateRowField(
                            row.studentId,
                            'promotionStatus',
                            e.target.value
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                      >
                        {PROMOTION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'cocurricular' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCocurricular}
            className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-800 text-sm">
                Tambah Catatan Kokurikuler / Projek Penguatan Profil (P5)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCocurricularTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Template Excel
                </button>
                <button
                  type="button"
                  onClick={() => cocoFileInputRef.current?.click()}
                  disabled={!period.allow_homeroom_input}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import Excel
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Peserta Didik
                </label>
                <select
                  value={cucoForm.studentId}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, studentId: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  {studentsInClass.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Jenis Pelaporan
                </label>
                <select
                  value={cucoForm.recordType}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, recordType: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  <option value="kokurikuler">Kokurikuler (Permendikdasmen 2025)</option>
                  <option value="p5">Projek P5</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Tema / Dimensi
                </label>
                <input
                  type="text"
                  value={cucoForm.projectTheme}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, projectTheme: e.target.value }))
                  }
                  placeholder="Mis. Gaya Hidup Berkelanjutan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Predikat Capaian
                </label>
                <select
                  value={cucoForm.predicateCode}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, predicateCode: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  {PREDICATE_OPTIONS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Judul Kegiatan / Projek
                </label>
                <input
                  type="text"
                  value={cucoForm.projectTitle}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, projectTitle: e.target.value }))
                  }
                  placeholder="Mis. Pengolahan Sampah Organik Sekolah"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Deskripsi Proses & Capaian Karakter
                </label>
                <textarea
                  rows={2}
                  value={cucoForm.processNote}
                  onChange={(e) =>
                    setCucoForm((prev) => ({ ...prev, processNote: e.target.value }))
                  }
                  placeholder="Tuliskan deskripsi capaian peserta didik dalam kegiatan kokurikuler..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !period.allow_homeroom_input}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Simpan Catatan Kokurikuler
              </button>
            </div>
          </form>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <h4 className="font-bold text-slate-800 text-sm mb-3">
              Daftar Catatan Kokurikuler Tersimpan ({cocurricularRows.length})
            </h4>
            {cocurricularRows.length === 0 ? (
              <p className="text-xs text-slate-400">
                Belum ada catatan kokurikuler untuk kelas {selectedClass}.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Siswa</th>
                      <th className="px-3 py-2.5">Jenis</th>
                      <th className="px-3 py-2.5">Judul & Tema</th>
                      <th className="px-3 py-2.5 text-center">Predikat</th>
                      <th className="px-3 py-2.5">Catatan Proses</th>
                      <th className="px-3 py-2.5 text-center w-16">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cocurricularRows.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          {studentNameById.get(String(item.student_id)) || '-'}
                        </td>
                        <td className="px-3 py-2.5 uppercase font-semibold text-indigo-700">
                          {item.record_type}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-800">
                            {item.project_title}
                          </div>
                          {item.project_theme && (
                            <div className="text-[11px] text-slate-500">
                              {item.project_theme}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold">
                          {item.predicate_code}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {item.process_note}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteCocurricular(item.id)}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
          <div>
            <h3 className="font-bold text-slate-800 text-sm">
              Checklist Kelengkapan Nilai Mata Pelajaran — Kelas {selectedClass}
            </h3>
            <p className="text-xs text-slate-500">
              Menampilkan mata pelajaran aktif untuk kelas {selectedClass} beserta jumlah siswa yang sudah dinilai guru mapel.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {gradeChecklist.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  item.complete
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-amber-50/60 border-amber-200'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-800">{item.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Terisi: <strong>{item.filled}</strong> / {item.total} siswa
                    {item.avgScore !== '-' ? ` • Rata-rata: ${item.avgScore}` : ''}
                  </div>
                </div>
                {item.complete ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Lengkap
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Belum Lengkap
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
