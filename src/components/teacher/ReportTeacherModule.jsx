import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  ListChecks,
  ClipboardEdit,
  Sparkles,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  DownloadCloud,
  FileSpreadsheet,
  Upload,
  Lock,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

const DEFAULT_SLM_KEYS = ['SLM-1', 'SLM-2', 'SLM-3'];

function buildDescriptionFromScores(tpsList = [], tpScoresMap = {}, subjectName = '', kktp = 75) {
  if (!Array.isArray(tpsList) || tpsList.length === 0) {
    return {
      highestDesc: '',
      lowestDesc: '',
      competencyDesc: '',
    };
  }

  const scoredTps = tpsList.map((tp) => {
    const raw = tpScoresMap?.[tp.id];
    const num = raw === '' || raw === undefined || raw === null ? null : Number(raw);
    const descText = String(tp.tp_description || tp.description || '').trim();
    return {
      ...tp,
      numScore: Number.isFinite(num) ? num : null,
      descText,
    };
  });

  const valid = scoredTps.filter((item) => item.numScore !== null && item.descText);
  if (valid.length === 0) {
    return {
      highestDesc: '',
      lowestDesc: '',
      competencyDesc: '',
    };
  }

  const sorted = [...valid].sort((a, b) => b.numScore - a.numScore);
  const topItem = sorted[0];
  const lowItem = sorted[sorted.length - 1];

  const highestDesc = `Menunjukkan penguasaan yang sangat baik dalam ${topItem.descText.charAt(0).toLowerCase()}${topItem.descText.slice(1)} (TP ${topItem.tp_code}).`;

  const lowestDesc =
    sorted.length > 1 && lowItem.id !== topItem.id && lowItem.numScore < Number(kktp || 75)
      ? `Perlu pendampingan/penguatan dalam ${lowItem.descText.charAt(0).toLowerCase()}${lowItem.descText.slice(1)} (TP ${lowItem.tp_code}).`
      : '';

  const subjLabel = subjectName ? ` mata pelajaran ${subjectName}` : '';
  const competencyDesc = lowestDesc
    ? `Pada${subjLabel}, peserta didik ${highestDesc.replace(/\.$/, '')}; namun ${lowestDesc.charAt(0).toLowerCase()}${lowestDesc.slice(1)}`
    : `Pada${subjLabel}, peserta didik ${highestDesc.charAt(0).toLowerCase()}${highestDesc.slice(1)}`;

  return {
    highestDesc,
    lowestDesc,
    competencyDesc,
  };
}

function parseOptionalNumber(val) {
  if (val === '' || val === null || val === undefined) return '';
  const n = Number(String(val).replace(',', '.').trim());
  return Number.isFinite(n) ? n : '';
}

function matchesTeacherIdentity(rowTeacherId, currentUser) {
  const raw = String(rowTeacherId || '').trim().toLowerCase();
  if (!raw || !currentUser) return false;
  const candidates = [currentUser.id, currentUser.username, currentUser.name]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  return candidates.includes(raw);
}

export default function ReportTeacherModule({
  currentUser,
  users = [],
  exams = [],
  assignedSubjectIds = [],
  assignedClasses = [],
  showToast,
}) {
  const [subTab, setSubTab] = useState('grades'); // 'grades' | 'tps'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const gradeFileInputRef = useRef(null);
  const tpFileInputRef = useRef(null);

  const [period, setPeriod] = useState({
    academic_year: '2026/2027',
    semester: 'Ganjil',
    weight_slm: 40,
    weight_sts: 30,
    weight_sas: 30,
    allow_teacher_input: true,
  });

  const [subjects, setSubjects] = useState([]);
  const [assignmentPairs, setAssignmentPairs] = useState([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedClass, setSelectedClass] = useState('');

  const [tps, setTps] = useState([]);
  const [tpForm, setTpForm] = useState({
    id: null,
    tp_code: 'TP-1',
    tp_description: '',
    sort_order: 1,
  });

  const [gradeRows, setGradeRows] = useState([]);

  const isPrivilegedRole = ['admin', 'superadmin'].includes(
    String(currentUser?.role || '').toLowerCase()
  );

  const notify = useCallback(
    (msg, type = 'success') => {
      if (typeof showToast === 'function') {
        showToast(msg, type);
      }
    },
    [showToast]
  );

  // Gabungkan plotting dari props & query langsung agar tetap akurat walau prop belum terisi
  const effectiveSubjectIds = useMemo(() => {
    const fromProp = (Array.isArray(assignedSubjectIds) ? assignedSubjectIds : [])
      .map((id) => String(id).trim())
      .filter(Boolean);
    const fromPairs = assignmentPairs
      .map((p) => String(p.subject_id || '').trim())
      .filter(Boolean);
    return [...new Set([...fromProp, ...fromPairs])];
  }, [assignedSubjectIds, assignmentPairs]);

  const effectiveAssignedClasses = useMemo(() => {
    const fromProp = (Array.isArray(assignedClasses) ? assignedClasses : [])
      .map((c) => String(c).trim().toUpperCase())
      .filter(Boolean);
    const fromPairs = assignmentPairs
      .map((p) => String(p.class_name || '').trim().toUpperCase())
      .filter(Boolean);
    return [...new Set([...fromProp, ...fromPairs])].sort();
  }, [assignedClasses, assignmentPairs]);

  const hasSubjectPlotting = effectiveSubjectIds.length > 0;
  const hasClassPlotting = effectiveAssignedClasses.length > 0;

  const classOptions = useMemo(() => {
    if (hasClassPlotting) {
      return effectiveAssignedClasses;
    }
    if (isPrivilegedRole) {
      const fromUsers = (Array.isArray(users) ? users : [])
        .filter((u) => u && u.role === 'siswa' && u.class_name)
        .map((u) => String(u.class_name).trim().toUpperCase());
      return [...new Set(fromUsers)].sort();
    }
    const fromExams = (Array.isArray(exams) ? exams : [])
      .filter(
        (e) =>
          e &&
          currentUser?.id &&
          String(e.teacher_id) === String(currentUser.id) &&
          e.target_class
      )
      .map((e) => String(e.target_class).trim().toUpperCase());
    return [...new Set(fromExams)].sort();
  }, [hasClassPlotting, effectiveAssignedClasses, isPrivilegedRole, users, exams, currentUser?.id]);

  const availableSubjects = useMemo(() => {
    let list = Array.isArray(subjects) ? subjects : [];

    if (!isPrivilegedRole) {
      if (!hasSubjectPlotting) return [];
      list = list.filter((s) => effectiveSubjectIds.includes(String(s.id)));
    } else if (hasSubjectPlotting) {
      list = list.filter((s) => effectiveSubjectIds.includes(String(s.id)));
    }

    if (selectedClass && assignmentPairs.length > 0) {
      const clsUpper = String(selectedClass).trim().toUpperCase();
      const classSpecificSubjIds = assignmentPairs
        .filter(
          (p) =>
            p.subject_id &&
            (!p.class_name || String(p.class_name).trim().toUpperCase() === clsUpper)
        )
        .map((p) => String(p.subject_id).trim());

      if (classSpecificSubjIds.length > 0) {
        const filteredByClass = list.filter((s) => classSpecificSubjIds.includes(String(s.id)));
        if (filteredByClass.length > 0) {
          return filteredByClass;
        }
      }
    }

    return list;
  }, [subjects, isPrivilegedRole, hasSubjectPlotting, effectiveSubjectIds, selectedClass, assignmentPairs]);

  useEffect(() => {
    if (classOptions.length === 1 && !selectedClass) {
      setSelectedClass(classOptions[0]);
    } else if (selectedClass && classOptions.length > 0 && !classOptions.includes(selectedClass)) {
      setSelectedClass(classOptions[0]);
    } else if (classOptions.length === 0 && selectedClass) {
      setSelectedClass('');
    }
  }, [classOptions, selectedClass]);

  useEffect(() => {
    if (availableSubjects.length === 1 && !selectedSubjectId) {
      setSelectedSubjectId(String(availableSubjects[0].id));
    } else if (
      selectedSubjectId &&
      availableSubjects.length > 0 &&
      !availableSubjects.some((s) => String(s.id) === String(selectedSubjectId))
    ) {
      setSelectedSubjectId(String(availableSubjects[0].id));
    } else if (availableSubjects.length === 0 && selectedSubjectId) {
      setSelectedSubjectId('');
    }
  }, [availableSubjects, selectedSubjectId]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    const targetCls = String(selectedClass).trim().toUpperCase();
    return (Array.isArray(users) ? users : [])
      .filter(
        (u) =>
          u &&
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === targetCls
      )
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [users, selectedClass]);

  const activeSubject = useMemo(
    () =>
      availableSubjects.find((s) => String(s.id) === String(selectedSubjectId)) ||
      subjects.find((s) => String(s.id) === String(selectedSubjectId)) ||
      null,
    [availableSubjects, subjects, selectedSubjectId]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data: setRow }, { data: subjRows }, { data: assignRows }] = await Promise.all([
          supabase
            .from('report_settings')
            .select('academic_year, semester, weight_slm, weight_sts, weight_sas, allow_teacher_input')
            .order('id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('report_subjects')
            .select('id, code, name, report_label, kktp, is_active')
            .eq('is_active', true)
            .order('report_sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true }),
          supabase
            .from('report_teacher_assignments')
            .select('teacher_id, class_name, subject_id, assignment_role'),
        ]);

        if (!active) return;

        const activeAy = setRow?.academic_year || '2026/2027';
        const activeSem = setRow?.semester || 'Ganjil';

        if (setRow) {
          setPeriod({
            academic_year: activeAy,
            semester: activeSem,
            weight_slm: Number(setRow.weight_slm ?? 40),
            weight_sts: Number(setRow.weight_sts ?? 30),
            weight_sas: Number(setRow.weight_sas ?? 30),
            allow_teacher_input: setRow.allow_teacher_input !== false,
          });
        }

        if (Array.isArray(subjRows)) {
          setSubjects(subjRows);
        }

        const matchedPairs = (Array.isArray(assignRows) ? assignRows : []).filter((a) => {
          const roleOk = !a.assignment_role || a.assignment_role === 'subject_teacher';
          const ayOk = !a.academic_year || a.academic_year === activeAy;
          const semOk = !a.semester || a.semester === activeSem;
          return roleOk && ayOk && semOk && matchesTeacherIdentity(a.teacher_id, currentUser);
        });
        setAssignmentPairs(matchedPairs);
      } catch (err) {
        notify(`Gagal memuat pengaturan/mapel: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [currentUser, notify]);

  const loadClassSubjectData = useCallback(async () => {
    if (!selectedSubjectId || !selectedClass) {
      setTps([]);
      setGradeRows([]);
      return;
    }

    setLoading(true);
    try {
      const [{ data: tpData, error: tpErr }, { data: gradesData, error: grErr }] =
        await Promise.all([
          supabase
            .from('report_tps')
            .select('id, tp_code, description, tp_description, sort_order')
            .eq('academic_year', period.academic_year)
            .eq('semester', period.semester)
            .eq('class_name', selectedClass)
            .eq('subject_id', selectedSubjectId)
            .order('sort_order', { ascending: true })
            .order('tp_code', { ascending: true }),
          supabase
            .from('report_grades')
            .select(
              'id, student_id, tp_scores, slm_scores, slm_avg, sts_score, sas_score, final_score, highest_desc, lowest_desc, competency_desc, exam_ref_score, is_published'
            )
            .eq('academic_year', period.academic_year)
            .eq('semester', period.semester)
            .eq('class_name', selectedClass)
            .eq('subject_id', selectedSubjectId),
        ]);

      if (tpErr) throw tpErr;
      if (grErr) throw grErr;

      const normalizedTps = (Array.isArray(tpData) ? tpData : []).map((item) => ({
        ...item,
        tp_description: item.tp_description || item.description || '',
      }));
      setTps(normalizedTps);
      setTpForm((prev) => ({
        ...prev,
        sort_order: normalizedTps.length + 1,
        tp_code: `TP-${normalizedTps.length + 1}`,
      }));

      const gradeByStudent = new Map(
        (Array.isArray(gradesData) ? gradesData : []).map((g) => [String(g.student_id), g])
      );

      const rows = studentsInClass.map((stu) => {
        const existing = gradeByStudent.get(String(stu.id)) || {};
        const slmObj =
          existing.slm_scores && typeof existing.slm_scores === 'object'
            ? existing.slm_scores
            : {};

        const slmScores = {
          'SLM-1': slmObj['SLM-1'] ?? '',
          'SLM-2': slmObj['SLM-2'] ?? '',
          'SLM-3': slmObj['SLM-3'] ?? '',
        };

        const tpScores =
          existing.tp_scores && typeof existing.tp_scores === 'object'
            ? existing.tp_scores
            : {};

        return {
          gradeId: existing.id || null,
          studentId: String(stu.id),
          studentName: stu.name,
          username: stu.username,
          slmScores,
          slmAvg: existing.slm_avg ?? '',
          stsScore: existing.sts_score ?? '',
          sasScore: existing.sas_score ?? '',
          finalScore: existing.final_score ?? '',
          examRefScore: existing.exam_ref_score ?? '',
          tpScores,
          highestDesc: existing.highest_desc || '',
          lowestDesc: existing.lowest_desc || '',
          competencyDesc: existing.competency_desc || '',
          isPublished: Boolean(existing.is_published),
        };
      });

      setGradeRows(rows);
    } catch (err) {
      notify(`Gagal memuat data nilai/TP: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedSubjectId, selectedClass, period.academic_year, period.semester, studentsInClass, notify]);

  useEffect(() => {
    loadClassSubjectData();
  }, [loadClassSubjectData]);

  const recalcRowScores = useCallback(
    (row) => {
      const slmVals = DEFAULT_SLM_KEYS
        .map((slmKey) => Number(row.slmScores?.[slmKey]))
        .filter((n, idx) => Number.isFinite(n) && row.slmScores?.[DEFAULT_SLM_KEYS[idx]] !== '');

      const slmAvg =
        slmVals.length > 0
          ? Number((slmVals.reduce((acc, num) => acc + num, 0) / slmVals.length).toFixed(2))
          : '';

      const stsNum =
        row.stsScore === '' || row.stsScore === null ? null : Number(row.stsScore);
      const sasNum =
        row.sasScore === '' || row.sasScore === null ? null : Number(row.sasScore);

      const wSlm = Number(period.weight_slm || 0) / 100;
      const wSts = Number(period.weight_sts || 0) / 100;
      const wSas = Number(period.weight_sas || 0) / 100;

      const effSlm = slmAvg === '' ? 0 : Number(slmAvg);
      const effSts = Number.isFinite(stsNum) ? stsNum : 0;
      const effSas = Number.isFinite(sasNum) ? sasNum : 0;

      const hasAnyComponent =
        slmVals.length > 0 || Number.isFinite(stsNum) || Number.isFinite(sasNum);

      const finalScore = hasAnyComponent
        ? Math.round(effSlm * wSlm + effSts * wSts + effSas * wSas)
        : '';

      return {
        ...row,
        slmAvg,
        finalScore,
      };
    },
    [period.weight_slm, period.weight_sts, period.weight_sas]
  );

  const handleSlmChange = (studentId, slmKey, val) => {
    setGradeRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        return recalcRowScores({
          ...r,
          slmScores: { ...r.slmScores, [slmKey]: val },
        });
      })
    );
  };

  const handleFieldChange = (studentId, field, val) => {
    setGradeRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        return recalcRowScores({ ...r, [field]: val });
      })
    );
  };

  const handleTpScoreChange = (studentId, tpId, val) => {
    setGradeRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        return {
          ...r,
          tpScores: { ...r.tpScores, [tpId]: val },
        };
      })
    );
  };

  const handleGenerateDescriptions = () => {
    const subjName = activeSubject?.report_label || activeSubject?.name || '';
    const kktp = activeSubject?.kktp ?? 75;

    setGradeRows((prev) =>
      prev.map((row) => {
        const desc = buildDescriptionFromScores(tps, row.tpScores, subjName, kktp);
        return {
          ...row,
          highestDesc: desc.highestDesc || row.highestDesc,
          lowestDesc: desc.lowestDesc || row.lowestDesc,
          competencyDesc: desc.competencyDesc || row.competencyDesc,
        };
      })
    );
    notify('Deskripsi capaian kompetensi berhasil disusun otomatis dari nilai TP.');
  };

  const handleDownloadGradeTemplate = () => {
    if (!selectedClass || !activeSubject || gradeRows.length === 0) {
      notify('Pilih kelas & mata pelajaran dengan data siswa terlebih dahulu.', 'error');
      return;
    }

    const exportRows = gradeRows.map((row, idx) => {
      const base = {
        No: idx + 1,
        NIS_NISN: row.username || '',
        Nama_Siswa: row.studentName || '',
        'SLM-1': row.slmScores?.['SLM-1'] ?? '',
        'SLM-2': row.slmScores?.['SLM-2'] ?? '',
        'SLM-3': row.slmScores?.['SLM-3'] ?? '',
        STS: row.stsScore ?? '',
        SAS: row.sasScore ?? '',
      };
      tps.forEach((tp) => {
        base[tp.tp_code] = row.tpScores?.[tp.id] ?? '';
      });
      base.Deskripsi_Capaian = row.competencyDesc || '';
      return base;
    });

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Nilai_Rapor');
    const safeSubj = String(activeSubject.report_label || activeSubject.name || 'Mapel').replace(
      /[^a-zA-Z0-9_-]+/g,
      '_'
    );
    XLSX.writeFile(wb, `Template_Nilai_${safeSubj}_${selectedClass}.xlsx`);
    notify('Template Excel nilai rapor berhasil diunduh.');
  };

  const handleImportGradeExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      if (!rawRows.length) {
        notify('File Excel kosong atau tidak memiliki baris data.', 'error');
        return;
      }

      const byUsername = new Map();
      const byName = new Map();
      gradeRows.forEach((r) => {
        if (r.username) byUsername.set(String(r.username).trim().toLowerCase(), r.studentId);
        if (r.studentName) byName.set(String(r.studentName).trim().toLowerCase(), r.studentId);
      });

      const updatesByStudent = new Map();
      rawRows.forEach((item) => {
        const nisnVal = String(
          item.NIS_NISN ?? item.nis_nisn ?? item.NISN ?? item.Username ?? item.username ?? ''
        )
          .trim()
          .toLowerCase();
        const nameVal = String(
          item.Nama_Siswa ?? item.nama_siswa ?? item.Nama ?? item.name ?? ''
        )
          .trim()
          .toLowerCase();

        const matchedId = (nisnVal && byUsername.get(nisnVal)) || (nameVal && byName.get(nameVal));
        if (!matchedId) return;

        const slmPatch = {
          'SLM-1': parseOptionalNumber(item['SLM-1'] ?? item.slm1),
          'SLM-2': parseOptionalNumber(item['SLM-2'] ?? item.slm2),
          'SLM-3': parseOptionalNumber(item['SLM-3'] ?? item.slm3),
        };
        const stsPatch = parseOptionalNumber(item.STS ?? item.sts);
        const sasPatch = parseOptionalNumber(item.SAS ?? item.sas);

        const tpPatch = {};
        tps.forEach((tp) => {
          const codeKey = tp.tp_code;
          const altKey = String(codeKey || '').replace('-', '');
          if (item[codeKey] !== undefined && item[codeKey] !== '') {
            tpPatch[tp.id] = parseOptionalNumber(item[codeKey]);
          } else if (altKey && item[altKey] !== undefined && item[altKey] !== '') {
            tpPatch[tp.id] = parseOptionalNumber(item[altKey]);
          }
        });

        const descVal = String(
          item.Deskripsi_Capaian ?? item.deskripsi_capaian ?? item.Deskripsi ?? ''
        ).trim();

        updatesByStudent.set(matchedId, {
          slmPatch,
          stsPatch,
          sasPatch,
          tpPatch,
          descVal,
        });
      });

      if (updatesByStudent.size === 0) {
        notify('Tidak ada baris di Excel yang cocok dengan siswa pada kelas terpilih.', 'error');
        return;
      }

      setGradeRows((prev) =>
        prev.map((row) => {
          const patch = updatesByStudent.get(row.studentId);
          if (!patch) return row;

          const nextSlm = {
            'SLM-1': patch.slmPatch['SLM-1'] !== '' ? patch.slmPatch['SLM-1'] : row.slmScores['SLM-1'],
            'SLM-2': patch.slmPatch['SLM-2'] !== '' ? patch.slmPatch['SLM-2'] : row.slmScores['SLM-2'],
            'SLM-3': patch.slmPatch['SLM-3'] !== '' ? patch.slmPatch['SLM-3'] : row.slmScores['SLM-3'],
          };

          return recalcRowScores({
            ...row,
            slmScores: nextSlm,
            stsScore: patch.stsPatch !== '' ? patch.stsPatch : row.stsScore,
            sasScore: patch.sasPatch !== '' ? patch.sasPatch : row.sasScore,
            tpScores: { ...row.tpScores, ...patch.tpPatch },
            competencyDesc: patch.descVal || row.competencyDesc,
          });
        })
      );

      notify(
        `Berhasil mengimpor nilai untuk ${updatesByStudent.size} siswa. Klik "Simpan Nilai Rapor" untuk menyimpan ke database.`
      );
    } catch (err) {
      notify(`Gagal membaca file Excel nilai: ${err.message}`, 'error');
    }
  };

  const handleDownloadTpTemplate = () => {
    if (!selectedClass || !activeSubject) {
      notify('Pilih kelas dan mata pelajaran terlebih dahulu.', 'error');
      return;
    }

    const sampleRows =
      tps.length > 0
        ? tps.map((t, i) => ({
            Urutan: t.sort_order ?? i + 1,
            Kode_TP: t.tp_code,
            Deskripsi_TP: t.tp_description,
          }))
        : [
            {
              Urutan: 1,
              Kode_TP: 'TP-1',
              Deskripsi_TP: 'Memahami konsep dasar dan prinsip utama pada materi pembelajaran',
            },
            {
              Urutan: 2,
              Kode_TP: 'TP-2',
              Deskripsi_TP: 'Menganalisis dan menyelesaikan permasalahan kontekstual secara tepat',
            },
          ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_TP');
    XLSX.writeFile(wb, `Template_TP_${selectedClass}.xlsx`);
    notify('Template Excel Bank TP berhasil diunduh.');
  };

  const handleImportTpExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedClass || !selectedSubjectId) return;

    setSaving(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      const prepared = rawRows
        .map((r, idx) => {
          const code = String(r.Kode_TP ?? r.kode_tp ?? r.Kode ?? `TP-${idx + 1}`).trim();
          const desc = String(
            r.Deskripsi_TP ?? r.deskripsi_tp ?? r.Deskripsi ?? r.TP ?? ''
          ).trim();
          const orderNum = Number(r.Urutan ?? r.urutan ?? idx + 1) || idx + 1;
          if (!desc) return null;
          return {
            academic_year: period.academic_year,
            semester: period.semester,
            class_name: selectedClass,
            subject_id: selectedSubjectId,
            tp_code: code || `TP-${idx + 1}`,
            description: desc,
            tp_description: desc,
            sort_order: orderNum,
          };
        })
        .filter(Boolean);

      if (prepared.length === 0) {
        notify('Tidak ada baris TP valid di file Excel (pastikan kolom Deskripsi_TP terisi).', 'error');
        return;
      }

      const { error } = await supabase.from('report_tps').insert(prepared);
      if (error) throw error;

      await loadClassSubjectData();
      notify(`Berhasil mengimpor ${prepared.length} Tujuan Pembelajaran (TP).`);
    } catch (err) {
      notify(`Gagal mengimpor Excel TP: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePullExamScores = async () => {
    if (!activeSubject || !selectedClass || studentsInClass.length === 0) {
      notify('Pilih kelas dan mata pelajaran terlebih dahulu.', 'error');
      return;
    }

    const subjCandidates = [
      String(activeSubject.name || '').trim().toLowerCase(),
      String(activeSubject.report_label || '').trim().toLowerCase(),
    ].filter(Boolean);
    const targetCls = String(selectedClass).trim().toUpperCase();

    const matchingExamIds = (Array.isArray(exams) ? exams : [])
      .filter((ex) => {
        if (!ex) return false;
        const exSubj = String(ex.subject || '').trim().toLowerCase();
        const subjMatch =
          subjCandidates.includes(exSubj) ||
          subjCandidates.some((cand) => exSubj && (exSubj.includes(cand) || cand.includes(exSubj)));
        const clsMatch =
          !ex.target_class ||
          String(ex.target_class).trim().toUpperCase() === targetCls ||
          String(ex.target_class)
            .toUpperCase()
            .split(/[,\s/]+/)
            .includes(targetCls);
        return subjMatch && clsMatch;
      })
      .map((ex) => ex.id)
      .filter(Boolean);

    if (matchingExamIds.length === 0) {
      notify('Tidak ditemukan paket ujian yang cocok untuk mapel & kelas ini.', 'error');
      return;
    }

    setLoading(true);
    try {
      const studentIds = studentsInClass.map((s) => s.id).filter(Boolean);
      const { data: subs, error } = await supabase
        .from('submissions')
        .select('student_id, total_score, submitted_at')
        .in('exam_id', matchingExamIds)
        .in('student_id', studentIds)
        .order('submitted_at', { ascending: false });

      if (error) throw error;

      const bestByStudent = new Map();
      (Array.isArray(subs) ? subs : []).forEach((s) => {
        if (!s || s.student_id === undefined || s.student_id === null) return;
        const key = String(s.student_id);
        const numericScore = Number(s.total_score);
        if (!bestByStudent.has(key) && s.total_score !== null && s.total_score !== '' && Number.isFinite(numericScore)) {
          bestByStudent.set(key, numericScore);
        }
      });

      let filled = 0;
      setGradeRows((prev) =>
        prev.map((row) => {
          if (!bestByStudent.has(row.studentId)) return row;
          filled += 1;
          const scoreVal = bestByStudent.get(row.studentId);
          return recalcRowScores({
            ...row,
            examRefScore: scoreVal,
            sasScore: row.sasScore === '' || row.sasScore === null ? scoreVal : row.sasScore,
          });
        })
      );

      notify(
        filled > 0
          ? `Berhasil menarik nilai acuan ujian untuk ${filled} siswa.`
          : 'Belum ada nilai ujian masuk untuk siswa di kelas ini.'
      );
    } catch (err) {
      notify(`Gagal menarik nilai ujian: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTp = async (e) => {
    e.preventDefault();
    if (!selectedSubjectId || !selectedClass) {
      notify('Pilih kelas dan mata pelajaran terlebih dahulu.', 'error');
      return;
    }
    if (!tpForm.tp_code.trim() || !tpForm.tp_description.trim()) {
      notify('Kode TP dan deskripsi TP wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        academic_year: period.academic_year,
        semester: period.semester,
        class_name: selectedClass,
        subject_id: selectedSubjectId,
        tp_code: tpForm.tp_code.trim(),
        description: tpForm.tp_description.trim(),
        tp_description: tpForm.tp_description.trim(),
        sort_order: Number(tpForm.sort_order) || tps.length + 1,
      };
      if (tpForm.id) payload.id = tpForm.id;

      const { error } = await supabase
        .from('report_tps')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setTpForm({
        id: null,
        tp_code: `TP-${tps.length + 2}`,
        tp_description: '',
        sort_order: tps.length + 2,
      });
      await loadClassSubjectData();
      notify('Tujuan Pembelajaran (TP) berhasil disimpan.');
    } catch (err) {
      notify(`Gagal menyimpan TP: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTp = async (tpId) => {
    if (!window.confirm('Hapus Tujuan Pembelajaran ini?')) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('report_tps').delete().eq('id', tpId);
      if (error) throw error;
      await loadClassSubjectData();
      notify('TP berhasil dihapus.');
    } catch (err) {
      notify(`Gagal menghapus TP: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGradesBatch = async () => {
    if (!period.allow_teacher_input) {
      notify('Input nilai guru sedang ditutup oleh Admin.', 'error');
      return;
    }
    if (!selectedSubjectId || !selectedClass || gradeRows.length === 0) return;

    setSaving(true);
    try {
      const payload = gradeRows.map((r) => {
        const cleanTpScores = {};
        Object.entries(r.tpScores || {}).forEach(([tpKey, val]) => {
          if (val !== '' && val !== null && val !== undefined) {
            cleanTpScores[tpKey] = Number(val);
          }
        });

        const cleanSlmScores = {};
        DEFAULT_SLM_KEYS.forEach((slmKey) => {
          const val = r.slmScores?.[slmKey];
          if (val !== '' && val !== null && val !== undefined) {
            cleanSlmScores[slmKey] = Number(val);
          }
        });

        const item = {
          academic_year: period.academic_year,
          semester: period.semester,
          class_name: selectedClass,
          student_id: r.studentId,
          subject_id: selectedSubjectId,
          teacher_id: currentUser?.id ? String(currentUser.id) : null,
          slm_scores: cleanSlmScores,
          slm_avg: r.slmAvg === '' ? null : Number(r.slmAvg),
          sts_score: r.stsScore === '' ? null : Number(r.stsScore),
          sas_score: r.sasScore === '' ? null : Number(r.sasScore),
          final_score: r.finalScore === '' ? null : Number(r.finalScore),
          exam_ref_score: r.examRefScore === '' ? null : Number(r.examRefScore),
          tp_scores: cleanTpScores,
          highest_desc: r.highestDesc || null,
          lowest_desc: r.lowestDesc || null,
          competency_desc: r.competencyDesc || null,
          is_published: Boolean(r.isPublished),
          updated_at: new Date().toISOString(),
        };
        if (r.gradeId) item.id = r.gradeId;
        return item;
      });

      const { error } = await supabase
        .from('report_grades')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      await loadClassSubjectData();
      notify(`Nilai rapor ${payload.length} siswa berhasil disimpan.`);
    } catch (err) {
      notify(`Gagal menyimpan nilai rapor: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isPrivilegedRole && !hasSubjectPlotting) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-amber-950">
            Mata Pelajaran Belum Di-plot untuk Akun Ini
          </h3>
          <p className="text-xs text-amber-800 max-w-md mx-auto">
            Hubungi Admin di tab <b>Plotting Guru Mapel</b> untuk menetapkan kelas dan mata pelajaran Anda pada periode <b>{period.academic_year} • {period.semester}</b>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <input
        ref={gradeFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleImportGradeExcel}
      />
      <input
        ref={tpFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleImportTpExcel}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            e-Rapor Guru Mapel — TP, Nilai &amp; Deskripsi Capaian
          </h2>
          <p className="text-xs text-slate-500">
            Periode aktif: <b>{period.academic_year}</b> ({period.semester}) • Bobot SLM{' '}
            <b>{period.weight_slm}%</b> / STS <b>{period.weight_sts}%</b> / SAS{' '}
            <b>{period.weight_sas}%</b>
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('grades')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'grades'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ClipboardEdit className="h-3.5 w-3.5" />
            Input Nilai &amp; Deskripsi
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tps')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'tps'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Bank TP ({tps.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            1. Pilih Kelas {hasClassPlotting ? '(Terplot)' : ''}
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            <option value="">-- Pilih Kelas --</option>
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            2. Pilih Mata Pelajaran {!isPrivilegedRole ? '(Sesuai Plotting)' : ''}
          </label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            <option value="">-- Pilih Mata Pelajaran --</option>
            {availableSubjects.map((subj) => (
              <option key={subj.id} value={subj.id}>
                {subj.report_label || subj.name} (KKTP: {subj.kktp ?? 75})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={loadClassSubjectData}
            disabled={loading || !selectedClass || !selectedSubjectId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          {subTab === 'grades' && (
            <button
              type="button"
              onClick={handlePullExamScores}
              disabled={loading || !selectedClass || !selectedSubjectId}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              title="Tarik nilai ujian online (submissions) sebagai acuan/SAS"
            >
              <DownloadCloud className="h-3.5 w-3.5" />
              Tarik Nilai Ujian
            </button>
          )}
        </div>
      </div>

      {!selectedClass || !selectedSubjectId ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          Pilih <b>Kelas</b> dan <b>Mata Pelajaran</b> terlebih dahulu untuk mengelola TP atau menginput nilai rapor.
        </div>
      ) : subTab === 'tps' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-2.5">
            <span className="text-xs text-slate-600">
              Kelola Tujuan Pembelajaran (TP) manual atau impor massal lewat Excel.
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadTpTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Template TP
              </button>
              <button
                type="button"
                onClick={() => tpFileInputRef.current?.click()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Excel TP
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveTp} className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-4 md:grid-cols-6">
            <input
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
              placeholder="Kode TP (TP-1)"
              value={tpForm.tp_code}
              onChange={(e) => setTpForm({ ...tpForm, tp_code: e.target.value })}
            />
            <input
              type="number"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              placeholder="Urutan"
              value={tpForm.sort_order}
              onChange={(e) => setTpForm({ ...tpForm, sort_order: e.target.value })}
            />
            <input
              className="md:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              placeholder="Deskripsi Tujuan Pembelajaran (contoh: menjelaskan konsep stoikiometri dan reaksi kimia)"
              value={tpForm.tp_description}
              onChange={(e) => setTpForm({ ...tpForm, tp_description: e.target.value })}
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {tpForm.id ? 'Update TP' : 'Simpan TP'}
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5 w-16">Urut</th>
                  <th className="p-2.5 w-24">Kode</th>
                  <th className="p-2.5">Deskripsi Tujuan Pembelajaran</th>
                  <th className="p-2.5 w-28 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tps.map((item) => (
                  <tr key={item.id}>
                    <td className="p-2.5">{item.sort_order ?? '-'}</td>
                    <td className="p-2.5 font-bold text-indigo-700">{item.tp_code}</td>
                    <td className="p-2.5">{item.tp_description}</td>
                    <td className="p-2.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTpForm({
                            id: item.id,
                            tp_code: item.tp_code,
                            tp_description: item.tp_description,
                            sort_order: item.sort_order || 1,
                          })
                        }
                        className="text-indigo-600 font-bold hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTp(item.id)}
                        className="text-rose-600 font-bold hover:underline inline-flex items-center gap-0.5"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
                {tps.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-400">
                      Belum ada TP untuk kelas &amp; mata pelajaran ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs text-slate-600">
              Jumlah siswa kelas <b>{selectedClass}</b>: <b>{gradeRows.length}</b> • TP tersedia:{' '}
              <b>{tps.length}</b>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadGradeTemplate}
                disabled={gradeRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Template Nilai
              </button>
              <button
                type="button"
                onClick={() => gradeFileInputRef.current?.click()}
                disabled={gradeRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Excel Nilai
              </button>
              <button
                type="button"
                onClick={handleGenerateDescriptions}
                disabled={tps.length === 0 || gradeRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-600 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Deskripsi Otomatis
              </button>
              <button
                type="button"
                onClick={handleSaveGradesBatch}
                disabled={saving || gradeRows.length === 0 || !period.allow_teacher_input}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Nilai Rapor'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5 min-w-[160px]">Nama Siswa</th>
                  {DEFAULT_SLM_KEYS.map((slmKey) => (
                    <th key={slmKey} className="p-2 w-16 text-center">
                      {slmKey}
                    </th>
                  ))}
                  <th className="p-2 w-16 text-center">Rata SLM</th>
                  <th className="p-2 w-16 text-center">STS</th>
                  <th className="p-2 w-16 text-center">SAS</th>
                  <th className="p-2 w-16 text-center">NA</th>
                  {tps.map((tp) => (
                    <th key={tp.id} className="p-2 w-16 text-center" title={tp.tp_description}>
                      {tp.tp_code}
                    </th>
                  ))}
                  <th className="p-2.5 min-w-[240px]">Deskripsi Capaian Kompetensi</th>
                  <th className="p-2 w-20 text-center">Publikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gradeRows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/60">
                    <td className="p-2.5 font-bold text-slate-800">
                      <div>{row.studentName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{row.username}</div>
                    </td>
                    {DEFAULT_SLM_KEYS.map((slmKey) => (
                      <td key={slmKey} className="p-1.5 text-center">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="w-14 rounded border border-slate-300 px-1.5 py-1 text-center text-xs"
                          value={row.slmScores[slmKey]}
                          onChange={(e) => handleSlmChange(row.studentId, slmKey, e.target.value)}
                        />
                      </td>
                    ))}
                    <td className="p-2 text-center font-bold text-slate-700">
                      {row.slmAvg === '' ? '-' : row.slmAvg}
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        className="w-14 rounded border border-slate-300 px-1.5 py-1 text-center text-xs"
                        value={row.stsScore}
                        onChange={(e) => handleFieldChange(row.studentId, 'stsScore', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        className="w-14 rounded border border-slate-300 px-1.5 py-1 text-center text-xs"
                        value={row.sasScore}
                        onChange={(e) => handleFieldChange(row.studentId, 'sasScore', e.target.value)}
                      />
                    </td>
                    <td className="p-2 text-center font-extrabold text-indigo-700 text-sm">
                      {row.finalScore === '' ? '-' : row.finalScore}
                    </td>
                    {tps.map((tp) => (
                      <td key={tp.id} className="p-1.5 text-center">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="w-14 rounded border border-slate-300 px-1.5 py-1 text-center text-xs"
                          value={row.tpScores[tp.id] ?? ''}
                          onChange={(e) => handleTpScoreChange(row.studentId, tp.id, e.target.value)}
                        />
                      </td>
                    ))}
                    <td className="p-1.5">
                      <textarea
                        rows={2}
                        className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                        placeholder="Deskripsi capaian kompetensi..."
                        value={row.competencyDesc}
                        onChange={(e) =>
                          handleFieldChange(row.studentId, 'competencyDesc', e.target.value)
                        }
                      />
                    </td>
                    <td className="p-2 text-center">
                      <input
                        type="checkbox"
                        checked={row.isPublished}
                        onChange={(e) =>
                          handleFieldChange(row.studentId, 'isPublished', e.target.checked)
                        }
                      />
                    </td>
                  </tr>
                ))}
                {gradeRows.length === 0 && (
                  <tr>
                    <td colSpan={10 + tps.length} className="p-6 text-center text-slate-400">
                      Tidak ada siswa pada kelas {selectedClass}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
