import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Save,
  Award,
  Users,
  BookOpen,
  CheckCircle2,
  Search,
  Plus,
  Trash2,
  Sparkles,
  FileText,
  Layers,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const pickVal = (obj, keys, fallback = '') => {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      return obj[k];
    }
  }
  return fallback;
};

const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export default function ERaporDinasPanel({
  currentUser = {},
  users = [],
  exams = [],
  submissions = [],
  showToast = () => {},
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Data tabel rapor dari Supabase
  const [settingsRow, setSettingsRow] = useState(null);
  const [homerooms, setHomerooms] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [tps, setTps] = useState([]);
  const [reportGrades, setReportGrades] = useState([]);
  const [homeroomRecords, setHomeroomRecords] = useState([]);
  const [p5Records, setP5Records] = useState([]);
  const [extracurriculars, setExtracurriculars] = useState([]);

  // Filter & Navigasi
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState('preview'); // 'preview' | 'input_nilai' | 'wali_kelas' | 'kokurikuler_data'
  const [docType, setDocType] = useState('rapor'); // 'rapor' | 'pelengkap' | 'projek'
  const [printMode, setPrintMode] = useState('student'); // 'student' | 'class_all' | 'individual_per_student'
  const [showSignature, setShowSignature] = useState(true);

  // Draft input nilai, wali kelas, ekskul, kokurikuler, & profil pelengkap
  const [gradeDrafts, setGradeDrafts] = useState({});
  const [homeroomDraft, setHomeroomDraft] = useState({
    sakit: 0,
    izin: 0,
    alpa: 0,
    catatan_wali_kelas: '',
    keputusan_naik_lulus: 'Naik ke kelas berikutnya',
  });
  const [excurDrafts, setExcurDrafts] = useState([]);
  const [kokurikulerDrafts, setKokurikulerDrafts] = useState([]);
  const [profileDraft, setProfileDraft] = useState({
    nis: '',
    nisn: '',
    ttl: '',
    address: '',
    family_status: 'Anak Kandung',
    child_order: '',
    previous_school: '',
    accepted_class: '',
    accepted_date: '',
    father_name: '',
    mother_name: '',
    guardian_name: '',
  });

  const fetchAllReportData = useCallback(async () => {
    setLoading(true);
    try {
      const safeSelect = async (table) => {
        const { data, error } = await supabase.from(table).select('*');
        if (error) {
          console.warn(`Gagal memuat tabel ${table}:`, error.message);
          return [];
        }
        return Array.isArray(data) ? data : [];
      };

      const [
        settList,
        hrList,
        profList,
        subjList,
        tpList,
        grList,
        hrRecList,
        p5List,
        excurList,
      ] = await Promise.all([
        safeSelect('report_settings'),
        safeSelect('report_homerooms'),
        safeSelect('report_student_profiles'),
        safeSelect('report_subjects'),
        safeSelect('report_tps'),
        safeSelect('report_grades'),
        safeSelect('report_homeroom_records'),
        safeSelect('report_p5_records'),
        safeSelect('report_extracurriculars'),
      ]);

      setSettingsRow(settList[0] || null);
      setHomerooms(hrList);
      setProfiles(profList);
      setSubjects(subjList);
      setTps(tpList);
      setReportGrades(grList);
      setHomeroomRecords(hrRecList);
      setP5Records(p5List);
      setExtracurriculars(excurList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllReportData();
  }, [fetchAllReportData]);

  // Daftar siswa dari tabel users + profil rapor
  const studentList = useMemo(() => {
    const fromUsers = (Array.isArray(users) ? users : []).filter(
      (u) => String(u.role || '').toLowerCase() === 'siswa'
    );
    return fromUsers.map((u) => {
      const prof = profiles.find(
        (p) => String(pickVal(p, ['student_id', 'user_id', 'id'])) === String(u.id)
      );
      const cls =
        pickVal(prof, ['class_name', 'kelas', 'rombel']) ||
        pickVal(u, ['class_name', 'kelas'], '');
      return {
        ...u,
        class_name: String(cls).trim().toUpperCase(),
        nis: pickVal(prof, ['nis'], u.exam_number || u.username || '-'),
        nisn: pickVal(prof, ['nisn'], u.username || '-'),
        tempat_tanggal_lahir: pickVal(prof, ['ttl', 'birth_place_date', 'tempat_lahir'], '-'),
        alamat: pickVal(prof, ['address', 'alamat'], '-'),
        family_status: pickVal(prof, ['family_status', 'status_keluarga'], 'Anak Kandung'),
        child_order: pickVal(prof, ['child_order', 'anak_ke'], '-'),
        previous_school: pickVal(prof, ['previous_school', 'asal_sekolah'], '-'),
        accepted_class: pickVal(prof, ['accepted_class', 'diterima_kelas'], cls || '-'),
        accepted_date: pickVal(prof, ['accepted_date', 'tanggal_diterima'], '-'),
        nama_ayah: pickVal(prof, ['father_name', 'nama_ayah'], '-'),
        nama_ibu: pickVal(prof, ['mother_name', 'nama_ibu'], '-'),
        nama_wali: pickVal(prof, ['guardian_name', 'nama_wali'], '-'),
      };
    });
  }, [users, profiles]);

  const availableClasses = useMemo(() => {
    const set = new Set();
    studentList.forEach((s) => s.class_name && set.add(s.class_name));
    homerooms.forEach((h) => {
      const c = pickVal(h, ['class_name', 'kelas', 'rombel']);
      if (c) set.add(String(c).trim().toUpperCase());
    });
    return [...set].sort();
  }, [studentList, homerooms]);

  useEffect(() => {
    if (!selectedClass && availableClasses.length > 0) {
      setSelectedClass(availableClasses[0]);
    }
  }, [selectedClass, availableClasses]);

  const filteredStudents = useMemo(() => {
    return studentList
      .filter((s) => {
        const matchCls =
          !selectedClass ||
          selectedClass === 'ALL' ||
          s.class_name === selectedClass;
        const q = searchQuery.trim().toLowerCase();
        const matchSearch =
          !q ||
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q) ||
          String(s.nisn || '').toLowerCase().includes(q);
        return matchCls && matchSearch;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [studentList, selectedClass, searchQuery]);

  useEffect(() => {
    if (filteredStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    const stillExists = filteredStudents.some(
      (s) => String(s.id) === String(selectedStudentId)
    );
    if (!stillExists) {
      setSelectedStudentId(String(filteredStudents[0].id));
    }
  }, [filteredStudents, selectedStudentId]);

  const activeStudent = useMemo(
    () =>
      filteredStudents.find((s) => String(s.id) === String(selectedStudentId)) ||
      null,
    [filteredStudents, selectedStudentId]
  );

  // Informasi identitas sekolah, logo, & semester dari report_settings
  const raporMeta = useMemo(() => {
    const s = settingsRow || {};
    return {
      school_name: pickVal(s, ['school_name', 'nama_sekolah'], 'SMA NEGERI 1 MERDEKA'),
      npsn: pickVal(s, ['npsn'], '-'),
      nis_nss_nds: pickVal(s, ['nis_nss_nds', 'nss', 'nis_sekolah'], '-'),
      address: pickVal(s, ['address', 'alamat', 'school_address'], '-'),
      village: pickVal(s, ['village', 'kelurahan', 'desa'], '-'),
      district: pickVal(s, ['district', 'kecamatan'], '-'),
      regency: pickVal(s, ['regency', 'kota_kabupaten', 'city'], '-'),
      province: pickVal(s, ['province', 'provinsi'], '-'),
      website: pickVal(s, ['website'], '-'),
      email: pickVal(s, ['email'], '-'),
      pemda_logo_url: pickVal(s, ['pemda_logo_url', 'logo_pemda'], ''),
      school_logo_url: pickVal(s, ['school_logo_url', 'logo_sekolah'], `${window.location.origin}/logo.png`),
      semester: pickVal(s, ['semester'], '1'),
      academic_year: pickVal(s, ['academic_year', 'tahun_ajaran', 'school_year'], '2026/2027'),
      report_date: pickVal(
        s,
        ['report_date', 'tanggal_rapor'],
        new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      ),
      principal_name: pickVal(s, ['principal_name', 'kepala_sekolah', 'headmaster_name'], 'Kepala Sekolah'),
      principal_nip: pickVal(s, ['principal_nip', 'nip_kepala_sekolah'], '-'),
      kkm_default: toNum(pickVal(s, ['kkm', 'default_kkm', 'kkm_default'], 75), 75),
    };
  }, [settingsRow]);

  const getFaseLabel = (className) => {
    const upper = String(className || '').trim().toUpperCase();
    if (upper.startsWith('X') && !upper.startsWith('XI') && !upper.startsWith('XII')) {
      return 'Fase E';
    }
    if (upper.startsWith('XI') || upper.startsWith('XII')) {
      return 'Fase F';
    }
    return '-';
  };

  const activeHomeroom = useMemo(() => {
    const cls = activeStudent?.class_name || selectedClass;
    const found = homerooms.find(
      (h) =>
        String(pickVal(h, ['class_name', 'kelas', 'rombel'])).trim().toUpperCase() ===
        String(cls).trim().toUpperCase()
    );
    return {
      teacher_name: pickVal(
        found,
        ['homeroom_teacher', 'wali_kelas', 'teacher_name', 'name'],
        currentUser?.name || 'Wali Kelas'
      ),
      teacher_nip: pickVal(found, ['nip', 'teacher_nip', 'homeroom_nip'], '-'),
    };
  }, [activeStudent, selectedClass, homerooms, currentUser]);

  // Hitung nilai otomatis dari tabel submissions + exams bila report_grades belum mengisi
  const buildAutoExamMapForStudent = useCallback(
    (student) => {
      if (!student) return {};
      const map = {};
      const stuSubs = (Array.isArray(submissions) ? submissions : []).filter(
        (sub) => String(sub.student_id) === String(student.id)
      );
      stuSubs.forEach((sub) => {
        const ex = (Array.isArray(exams) ? exams : []).find(
          (e) => String(e.id) === String(sub.exam_id)
        );
        const subjName = String(ex?.subject || '').trim().toLowerCase();
        if (!subjName) return;
        const sc = toNum(sub.total_score ?? sub.pg_score, 0);
        if (!map[subjName]) {
          map[subjName] = [sc];
        } else {
          map[subjName].push(sc);
        }
      });
      const avgMap = {};
      Object.keys(map).forEach((k) => {
        const arr = map[k];
        avgMap[k] = Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));
      });
      return avgMap;
    },
    [submissions, exams]
  );

  const buildSubjectRowsForStudent = useCallback(
    (student, useDrafts = false) => {
      const autoExamMap = buildAutoExamMapForStudent(student);
      const sortedSubjects = [...subjects].sort(
        (a, b) =>
          toNum(pickVal(a, ['order_no', 'sort_order', 'no'], 999)) -
          toNum(pickVal(b, ['order_no', 'sort_order', 'no'], 999))
      );

      return sortedSubjects.map((subj, index) => {
        const subjId = pickVal(subj, ['id']);
        const subjName = pickVal(subj, ['name', 'subject_name', 'nama_mapel'], `Mapel ${index + 1}`);
        const groupName = pickVal(subj, ['group_name', 'kelompok', 'category'], 'Kelompok Umum');
        const kkm = toNum(pickVal(subj, ['kkm', 'passing_grade'], raporMeta.kkm_default), raporMeta.kkm_default);

        const savedGrade = student
          ? reportGrades.find(
              (g) =>
                String(pickVal(g, ['student_id', 'user_id'])) === String(student.id) &&
                (String(pickVal(g, ['subject_id', 'mapel_id'])) === String(subjId) ||
                  String(pickVal(g, ['subject_name', 'mapel'], '')).toLowerCase() ===
                    String(subjName).toLowerCase())
            )
          : null;

        const draftKey = `${student?.id || ''}::${subjId || subjName}`;
        const draftVal = useDrafts ? gradeDrafts[draftKey] : undefined;

        const fallbackExamScore = autoExamMap[String(subjName).toLowerCase()];
        const rawScore =
          draftVal !== undefined
            ? draftVal
            : savedGrade
            ? pickVal(savedGrade, ['final_score', 'score', 'nilai', 'grade'], '')
            : fallbackExamScore !== undefined
            ? fallbackExamScore
            : '';

        const numericScore = rawScore === '' ? null : toNum(rawScore, 0);

        const relatedTps = tps.filter(
          (t) =>
            String(pickVal(t, ['subject_id', 'mapel_id'])) === String(subjId) ||
            String(pickVal(t, ['subject_name', 'mapel'], '')).toLowerCase() ===
              String(subjName).toLowerCase()
        );

        const tpDescriptions = relatedTps
          .map((t) => pickVal(t, ['description', 'deskripsi', 'tp_desc', 'title', 'name'], ''))
          .filter(Boolean);

        const description =
          pickVal(savedGrade, ['description', 'deskripsi', 'capaian_kompetensi', 'notes'], '') ||
          (numericScore !== null && tpDescriptions.length > 0
            ? numericScore >= kkm
              ? `Menunjukkan penguasaan yang baik dalam ${tpDescriptions.join('; ')}.`
              : `Perlu bimbingan lanjutan pada capaian: ${tpDescriptions.join('; ')}.`
            : tpDescriptions.join('; ') || '-');

        return {
          id: subjId || subjName,
          draftKey,
          no: index + 1,
          name: subjName,
          groupName,
          kkm,
          score: rawScore,
          numericScore,
          isPassed: numericScore !== null ? numericScore >= kkm : null,
          description,
        };
      });
    },
    [buildAutoExamMapForStudent, subjects, raporMeta.kkm_default, reportGrades, gradeDrafts, tps]
  );

  const subjectRows = useMemo(
    () => buildSubjectRowsForStudent(activeStudent, true),
    [buildSubjectRowsForStudent, activeStudent]
  );

  // Sinkronisasi draft saat siswa berubah
  useEffect(() => {
    if (!activeStudent) return;
    const rec = homeroomRecords.find(
      (r) => String(pickVal(r, ['student_id', 'user_id'])) === String(activeStudent.id)
    );
    setHomeroomDraft({
      sakit: toNum(pickVal(rec, ['sakit', 'sick', 'absent_sick'], 0), 0),
      izin: toNum(pickVal(rec, ['izin', 'permit', 'absent_permit'], 0), 0),
      alpa: toNum(pickVal(rec, ['alpa', 'alpha', 'absent_alpha'], 0), 0),
      catatan_wali_kelas: pickVal(rec, ['notes', 'catatan', 'homeroom_note', 'catatan_wali_kelas'], ''),
      keputusan_naik_lulus: pickVal(
        rec,
        ['decision', 'keputusan', 'status_kenaikan', 'keputusan_naik_lulus'],
        'Naik ke kelas berikutnya'
      ),
    });

    const stuExcur = extracurriculars.filter(
      (ex) => String(pickVal(ex, ['student_id', 'user_id'])) === String(activeStudent.id)
    );
    setExcurDrafts(
      stuExcur.map((ex, idx) => ({
        id: ex.id || `excur_${idx}`,
        name: pickVal(ex, ['name', 'extracurricular_name', 'ekskul', 'title'], ''),
        predicate: pickVal(ex, ['predicate', 'predikat', 'grade', 'score'], 'Baik'),
        description: pickVal(ex, ['description', 'deskripsi', 'notes', 'keterangan'], ''),
      }))
    );

    const stuP5 = p5Records.filter(
      (p) => String(pickVal(p, ['student_id', 'user_id'])) === String(activeStudent.id)
    );
    setKokurikulerDrafts(
      stuP5.map((p, idx) => ({
        id: p.id || `p5_${idx}`,
        title: pickVal(p, ['title', 'project_title', 'theme', 'name'], ''),
        overview: pickVal(p, ['overview', 'ringkasan', 'project_desc'], ''),
        predicate: pickVal(p, ['predicate', 'predikat', 'capaian', 'level'], 'BSH'),
        notes: pickVal(p, ['notes', 'catatan', 'description'], ''),
      }))
    );

    setProfileDraft({
      nis: activeStudent.nis === '-' ? '' : activeStudent.nis,
      nisn: activeStudent.nisn === '-' ? '' : activeStudent.nisn,
      ttl: activeStudent.tempat_tanggal_lahir === '-' ? '' : activeStudent.tempat_tanggal_lahir,
      address: activeStudent.alamat === '-' ? '' : activeStudent.alamat,
      family_status: activeStudent.family_status === '-' ? 'Anak Kandung' : activeStudent.family_status,
      child_order: activeStudent.child_order === '-' ? '' : activeStudent.child_order,
      previous_school: activeStudent.previous_school === '-' ? '' : activeStudent.previous_school,
      accepted_class:
        activeStudent.accepted_class === '-' ? activeStudent.class_name || '' : activeStudent.accepted_class,
      accepted_date: activeStudent.accepted_date === '-' ? '' : activeStudent.accepted_date,
      father_name: activeStudent.nama_ayah === '-' ? '' : activeStudent.nama_ayah,
      mother_name: activeStudent.nama_ibu === '-' ? '' : activeStudent.nama_ibu,
      guardian_name: activeStudent.nama_wali === '-' ? '' : activeStudent.nama_wali,
    });
  }, [activeStudent, homeroomRecords, extracurriculars, p5Records]);

  const averageScore = useMemo(() => {
    const valid = subjectRows
      .map((r) => r.numericScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));
    if (valid.length === 0) return '-';
    return (valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2);
  }, [subjectRows]);

  const handleSaveGrades = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      for (const row of subjectRows) {
        if (row.score === '' || row.score === null || row.score === undefined) continue;
        const valNum = Math.min(100, Math.max(0, toNum(row.score, 0)));

        const existing = reportGrades.find(
          (g) =>
            String(pickVal(g, ['student_id', 'user_id'])) === String(activeStudent.id) &&
            (String(pickVal(g, ['subject_id', 'mapel_id'])) === String(row.id) ||
              String(pickVal(g, ['subject_name', 'mapel'], '')).toLowerCase() ===
                String(row.name).toLowerCase())
        );

        const payload = {
          student_id: activeStudent.id,
          subject_id: subjects.some((s) => String(s.id) === String(row.id)) ? row.id : null,
          subject_name: row.name,
          score: valNum,
          final_score: valNum,
          description: row.description,
        };

        if (existing?.id) {
          await supabase.from('report_grades').update(payload).eq('id', existing.id);
        } else {
          await supabase.from('report_grades').insert([payload]);
        }
      }

      showToast(`Nilai rapor ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan nilai rapor: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHomeroomAndExcur = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const existing = homeroomRecords.find(
        (r) => String(pickVal(r, ['student_id', 'user_id'])) === String(activeStudent.id)
      );
      const payload = {
        student_id: activeStudent.id,
        class_name: activeStudent.class_name,
        sakit: toNum(homeroomDraft.sakit, 0),
        izin: toNum(homeroomDraft.izin, 0),
        alpa: toNum(homeroomDraft.alpa, 0),
        notes: homeroomDraft.catatan_wali_kelas,
        catatan_wali_kelas: homeroomDraft.catatan_wali_kelas,
        decision: homeroomDraft.keputusan_naik_lulus,
        keputusan_naik_lulus: homeroomDraft.keputusan_naik_lulus,
      };

      if (existing?.id) {
        await supabase.from('report_homeroom_records').update(payload).eq('id', existing.id);
      } else {
        await supabase.from('report_homeroom_records').insert([payload]);
      }

      // Simpan ekstrakurikuler siswa
      const oldExcur = extracurriculars.filter(
        (ex) => String(pickVal(ex, ['student_id', 'user_id'])) === String(activeStudent.id)
      );
      for (const oldItem of oldExcur) {
        if (oldItem.id) {
          await supabase.from('report_extracurriculars').delete().eq('id', oldItem.id);
        }
      }
      const validExcur = excurDrafts.filter((item) => String(item.name || '').trim() !== '');
      if (validExcur.length > 0) {
        const insertRows = validExcur.map((item) => ({
          student_id: activeStudent.id,
          name: String(item.name).trim(),
          predicate: String(item.predicate || 'Baik').trim(),
          description: String(item.description || '').trim(),
        }));
        await supabase.from('report_extracurriculars').insert(insertRows);
      }

      showToast(`Absensi, catatan wali kelas, & ekstrakurikuler ${activeStudent.name} disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan data wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateKokurikulerNotes = () => {
    setKokurikulerDrafts((prev) =>
      prev.map((item) => {
        const pred = String(item.predicate || '').toUpperCase();
        const label =
          pred === 'SAB' || pred === 'MAHIR' || pred === '3'
            ? 'sangat berkembang / mahir'
            : pred === 'BSH' || pred === 'CAKAP' || pred === '2'
            ? 'berkembang sesuai harapan / cakap'
            : 'mulai berkembang';
        return {
          ...item,
          notes:
            item.notes && item.notes.trim()
              ? item.notes
              : `Peserta didik menunjukkan capaian ${label} pada kegiatan ${
                  item.title || 'kokurikuler/projek'
                } serta mampu bekerja sama dan merefleksikan proses dengan baik.`,
        };
      })
    );
    showToast('Draf catatan kokurikuler/projek berhasil di-generate. Silakan klik Simpan.');
  };

  const handleSaveKokurikuler = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const oldRows = p5Records.filter(
        (p) => String(pickVal(p, ['student_id', 'user_id'])) === String(activeStudent.id)
      );
      for (const r of oldRows) {
        if (r.id) {
          await supabase.from('report_p5_records').delete().eq('id', r.id);
        }
      }
      const validRows = kokurikulerDrafts.filter((item) => String(item.title || '').trim() !== '');
      if (validRows.length > 0) {
        const payload = validRows.map((item) => ({
          student_id: activeStudent.id,
          title: String(item.title).trim(),
          overview: String(item.overview || '').trim(),
          predicate: String(item.predicate || 'BSH').trim(),
          notes: String(item.notes || '').trim(),
        }));
        await supabase.from('report_p5_records').insert(payload);
      }
      showToast(`Data kokurikuler/projek ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan kokurikuler/projek: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentProfile = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const existing = profiles.find(
        (p) => String(pickVal(p, ['student_id', 'user_id'])) === String(activeStudent.id)
      );
      const payload = {
        student_id: activeStudent.id,
        class_name: activeStudent.class_name,
        nis: profileDraft.nis,
        nisn: profileDraft.nisn,
        ttl: profileDraft.ttl,
        address: profileDraft.address,
        family_status: profileDraft.family_status,
        child_order: profileDraft.child_order,
        previous_school: profileDraft.previous_school,
        accepted_class: profileDraft.accepted_class,
        accepted_date: profileDraft.accepted_date,
        father_name: profileDraft.father_name,
        mother_name: profileDraft.mother_name,
        guardian_name: profileDraft.guardian_name,
      };

      if (existing?.id) {
        await supabase.from('report_student_profiles').update(payload).eq('id', existing.id);
      } else {
        await supabase.from('report_student_profiles').insert([payload]);
      }

      showToast(`Data pelengkap ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan data pelengkap: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isPredicateChecked = (rawPred, targetCodes = []) => {
    const val = String(rawPred || '').trim().toUpperCase();
    return targetCodes.some((code) => val === code.toUpperCase());
  };

  const buildStudentDocumentHtml = (student, indexInBatch = 0) => {
    const sRows = buildSubjectRowsForStudent(student, student.id === activeStudent?.id);
    const validScores = sRows
      .map((r) => r.numericScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));
    const stuAvg =
      validScores.length > 0
        ? (validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(2)
        : '-';

    const hrRec = homeroomRecords.find(
      (r) => String(pickVal(r, ['student_id', 'user_id'])) === String(student.id)
    );
    const sakit =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.sakit, 0)
        : toNum(pickVal(hrRec, ['sakit', 'sick', 'absent_sick'], 0), 0);
    const izin =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.izin, 0)
        : toNum(pickVal(hrRec, ['izin', 'permit', 'absent_permit'], 0), 0);
    const alpa =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.alpa, 0)
        : toNum(pickVal(hrRec, ['alpa', 'alpha', 'absent_alpha'], 0), 0);
    const catatanWali =
      student.id === activeStudent?.id
        ? homeroomDraft.catatan_wali_kelas
        : pickVal(hrRec, ['notes', 'catatan', 'homeroom_note', 'catatan_wali_kelas'], '');
    const keputusanNaik =
      student.id === activeStudent?.id
        ? homeroomDraft.keputusan_naik_lulus
        : pickVal(
            hrRec,
            ['decision', 'keputusan', 'status_kenaikan', 'keputusan_naik_lulus'],
            'Naik ke kelas berikutnya'
          );

    const stuExcurList =
      student.id === activeStudent?.id
        ? excurDrafts.filter((x) => String(x.name || '').trim() !== '')
        : extracurriculars.filter(
            (ex) => String(pickVal(ex, ['student_id', 'user_id'])) === String(student.id)
          );

    const stuKokurList =
      student.id === activeStudent?.id
        ? kokurikulerDrafts.filter((x) => String(x.title || '').trim() !== '')
        : p5Records.filter(
            (p) => String(pickVal(p, ['student_id', 'user_id'])) === String(student.id)
          );

    const fase = getFaseLabel(student.class_name);
    const pageBreakPrefix = indexInBatch > 0 ? 'page-break-before: always;' : '';

    const signBlockHtml = showSignature
      ? `
        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Orang Tua / Wali</p>
            <div class="ttd-space"></div>
            <p><strong>______________________</strong></p>
          </div>
          <div class="ttd-col">
            <p><br/>Kepala Sekolah</p>
            <div class="ttd-space"></div>
            <p><strong><u>${escapeHtml(raporMeta.principal_name)}</u></strong><br/>NIP. ${escapeHtml(raporMeta.principal_nip)}</p>
          </div>
          <div class="ttd-col">
            <p>${escapeHtml(raporMeta.report_date)}<br/>Wali Kelas</p>
            <div class="ttd-space"></div>
            <p><strong><u>${escapeHtml(activeHomeroom.teacher_name)}</u></strong><br/>NIP. ${escapeHtml(activeHomeroom.teacher_nip)}</p>
          </div>
        </div>
      `
      : `
        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Orang Tua / Wali</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
          <div class="ttd-col">
            <p><br/>Kepala Sekolah</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
          <div class="ttd-col">
            <p>${escapeHtml(raporMeta.report_date)}<br/>Wali Kelas</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
        </div>
      `;

    if (docType === 'pelengkap') {
      return `
        <div style="${pageBreakPrefix}">
          <div class="cover-page">
            ${
              raporMeta.pemda_logo_url
                ? `<img src="${escapeHtml(raporMeta.pemda_logo_url)}" class="logo-img" onerror="this.style.display='none'" />`
                : `<div class="logo-placeholder">LOGO PEMDA</div>`
            }
            <div class="cover-title">SEKOLAH MENENGAH ATAS<br/>(SMA)</div>
            ${
              raporMeta.school_logo_url
                ? `<img src="${escapeHtml(raporMeta.school_logo_url)}" class="logo-img" onerror="this.style.display='none'" />`
                : `<div class="logo-placeholder">LOGO SEKOLAH</div>`
            }
            <div class="cover-student-box">
              <div class="small-label">Nama Peserta Didik</div>
              <div class="bold-value">${escapeHtml(student.name)}</div>
            </div>
            <div class="cover-student-box">
              <div class="small-label">NISN / NIS</div>
              <div class="bold-value">${escapeHtml(student.nisn)} / ${escapeHtml(student.nis)}</div>
            </div>
            <div class="cover-footer">
              KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>REPUBLIK INDONESIA
            </div>
          </div>

          <div class="page-break"></div>

          <div class="section-center">
            <h3>SEKOLAH MENENGAH ATAS (SMA)</h3>
          </div>
          <table class="info-table">
            <tr><td style="width:210px;">Nama Sekolah</td><td>: <strong>${escapeHtml(raporMeta.school_name)}</strong></td></tr>
            <tr><td>NPSN</td><td>: ${escapeHtml(raporMeta.npsn)}</td></tr>
            <tr><td>NIS / NSS / NDS</td><td>: ${escapeHtml(raporMeta.nis_nss_nds)}</td></tr>
            <tr><td>Alamat Sekolah</td><td>: ${escapeHtml(raporMeta.address)}</td></tr>
            <tr><td>Kelurahan / Desa</td><td>: ${escapeHtml(raporMeta.village)}</td></tr>
            <tr><td>Kecamatan</td><td>: ${escapeHtml(raporMeta.district)}</td></tr>
            <tr><td>Kota / Kabupaten</td><td>: ${escapeHtml(raporMeta.regency)}</td></tr>
            <tr><td>Provinsi</td><td>: ${escapeHtml(raporMeta.province)}</td></tr>
            <tr><td>Website</td><td>: ${escapeHtml(raporMeta.website)}</td></tr>
            <tr><td>E-mail</td><td>: ${escapeHtml(raporMeta.email)}</td></tr>
          </table>

          <div class="page-break"></div>

          <div class="section-center">
            <h3>IDENTITAS PESERTA DIDIK</h3>
          </div>
          <table class="info-table">
            <tr><td style="width:30px;">1.</td><td style="width:220px;">Nama Lengkap Peserta Didik</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>2.</td><td>Nomor Induk / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>3.</td><td>Tempat, Tanggal Lahir</td><td>: ${escapeHtml(student.tempat_tanggal_lahir)}</td></tr>
            <tr><td>4.</td><td>Jenis Kelamin</td><td>: ${escapeHtml(student.gender || student.jenis_kelamin || '-')}</td></tr>
            <tr><td>5.</td><td>Agama</td><td>: ${escapeHtml(student.religion || student.agama || '-')}</td></tr>
            <tr><td>6.</td><td>Status dalam Keluarga</td><td>: ${escapeHtml(student.family_status)}</td></tr>
            <tr><td>7.</td><td>Anak ke</td><td>: ${escapeHtml(student.child_order)}</td></tr>
            <tr><td>8.</td><td>Alamat Peserta Didik</td><td>: ${escapeHtml(student.alamat)}</td></tr>
            <tr><td>9.</td><td>Sekolah Asal</td><td>: ${escapeHtml(student.previous_school)}</td></tr>
            <tr><td>10.</td><td>Diterima di sekolah ini<br/>- Di kelas<br/>- Pada tanggal</td><td>:<br/>: ${escapeHtml(student.accepted_class || student.class_name || '-')}<br/>: ${escapeHtml(student.accepted_date)}</td></tr>
            <tr><td>11.</td><td>Nama Orang Tua<br/>- Ayah<br/>- Ibu</td><td>:<br/>: ${escapeHtml(student.nama_ayah)}<br/>: ${escapeHtml(student.nama_ibu)}</td></tr>
            <tr><td>12.</td><td>Nama Wali Peserta Didik</td><td>: ${escapeHtml(student.nama_wali)}</td></tr>
          </table>

          <div class="ttd-grid" style="justify-content:flex-end;">
            <div class="ttd-col">
              <p>${escapeHtml(raporMeta.report_date)}<br/>Kepala Sekolah</p>
              <div class="ttd-space"></div>
              <p><strong><u>${escapeHtml(raporMeta.principal_name)}</u></strong><br/>NIP. ${escapeHtml(raporMeta.principal_nip)}</p>
            </div>
          </div>

          <div class="section-title" style="margin-top:16px;">KETERANGAN PINDAH SEKOLAH (KELUAR)</div>
          <table>
            <thead>
              <tr>
                <th style="width:110px;">Tanggal</th>
                <th style="width:120px;">Kelas yang Ditinggalkan</th>
                <th>Sebab-sebab Keluar atau Atas Permintaan (Tertulis)</th>
                <th style="width:200px;">Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="height:48px;"></td><td></td><td></td><td></td></tr>
            </tbody>
          </table>

          <div class="section-title">KETERANGAN PINDAH SEKOLAH (MASUK)</div>
          <table>
            <thead>
              <tr>
                <th style="width:36px;">No.</th>
                <th>Nama Siswa</th>
                <th style="width:110px;">Nomor Induk</th>
                <th>Nama Sekolah</th>
                <th style="width:110px;">Masuk Tanggal</th>
                <th style="width:95px;">Tahun Pelajaran</th>
                <th style="width:85px;">Diterima di Kelas</th>
                <th style="width:140px;">Tanda Tangan Kepala Sekolah</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="text-align:center;">1</td><td>${escapeHtml(student.name)}</td><td>${escapeHtml(student.nis)}</td><td>${escapeHtml(raporMeta.school_name)}</td><td>${escapeHtml(student.accepted_date)}</td><td>${escapeHtml(raporMeta.academic_year)}</td><td style="text-align:center;">${escapeHtml(student.accepted_class || student.class_name || '-')}</td><td></td></tr>
            </tbody>
          </table>
        </div>
      `;
    }

    if (docType === 'projek') {
      const projDescHtml =
        stuKokurList.length > 0
          ? stuKokurList
              .map(
                (p, idx) => `
              <div class="proj-block">
                <div class="proj-heading">Projek ${idx + 1} | ${escapeHtml(
                  pickVal(p, ['title', 'project_title', 'theme', 'name'], '-')
                )}</div>
                <p>${escapeHtml(
                  pickVal(p, ['overview', 'ringkasan', 'project_desc', 'notes', 'catatan'], '-')
                )}</p>
              </div>
            `
              )
              .join('')
          : `<p class="muted">Belum ada data kokurikuler / projek tercatat untuk peserta didik ini.</p>`;

      const projMatrixHtml =
        stuKokurList.length > 0
          ? stuKokurList
              .map((p, idx) => {
                const pred = pickVal(p, ['predicate', 'predikat', 'capaian', 'level'], '');
                const cMB = isPredicateChecked(pred, ['MB', '1', 'MULAI BERKEMBANG']) ? '✓' : '';
                const cSB = isPredicateChecked(pred, ['SB', '2', 'SEDANG BERKEMBANG', 'CAKAP']) ? '✓' : '';
                const cBSH = isPredicateChecked(pred, ['BSH', '3', 'BERKEMBANG SESUAI HARAPAN', 'MAHIR']) ? '✓' : '';
                const cSAB = isPredicateChecked(pred, ['SAB', '4', 'SANGAT BERKEMBANG']) ? '✓' : '';
                return `
                  <tr>
                    <td style="text-align:center;">${idx + 1}</td>
                    <td><strong>${escapeHtml(pickVal(p, ['title', 'project_title', 'theme', 'name'], '-'))}</strong></td>
                    <td style="text-align:center; font-weight:bold;">${cMB}</td>
                    <td style="text-align:center; font-weight:bold;">${cSB}</td>
                    <td style="text-align:center; font-weight:bold;">${cBSH}</td>
                    <td style="text-align:center; font-weight:bold;">${cSAB}</td>
                  </tr>
                  <tr>
                    <td colspan="6" style="background:#f8fafc; font-size:11px;">
                      <strong>Catatan Proses:</strong> ${escapeHtml(pickVal(p, ['notes', 'catatan', 'description'], '-'))}
                    </td>
                  </tr>
                `;
              })
              .join('')
          : `<tr><td colspan="6" style="text-align:center;">Belum ada capaian kokurikuler / projek.</td></tr>`;

      return `
        <div style="${pageBreakPrefix}">
          <div class="stu-header">
            <table class="meta-table">
              <tr><td>Nama</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
              <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
              <tr><td>Nama Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
              <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.address)}</td></tr>
            </table>
            <table class="meta-table">
              <tr><td>Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
              <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
              <tr><td>Tahun Pelajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
            </table>
          </div>

          <div class="doc-title">RAPOR PROJEK / KOKURIKULER</div>
          ${projDescHtml}

          <div class="page-break"></div>

          <div class="stu-header">
            <table class="meta-table">
              <tr><td>Nama</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
              <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
              <tr><td>Nama Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
              <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.address)}</td></tr>
            </table>
            <table class="meta-table">
              <tr><td>Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
              <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
              <tr><td>Tahun Pelajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
            </table>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width:36px;">No</th>
                <th>Kegiatan Kokurikuler / Projek</th>
                <th style="width:88px;">Mulai Berkembang</th>
                <th style="width:88px;">Sedang Berkembang</th>
                <th style="width:96px;">Berkembang Sesuai Harapan</th>
                <th style="width:88px;">Sangat Berkembang</th>
              </tr>
            </thead>
            <tbody>${projMatrixHtml}</tbody>
          </table>

          ${signBlockHtml}
        </div>
      `;
    }

    // Dokumen Utama: Nilai Rapor 2 Halaman (Halaman 1 = Laporan Hasil Belajar + Kokurikuler; Halaman 2 = Ekskul, Ketidakhadiran, Catatan, Kenaikan, Tanggapan Ortu, & TTD)
    const groupedMap = new Map();
    sRows.forEach((r) => {
      const grp = r.groupName || 'Kelompok Umum';
      if (!groupedMap.has(grp)) groupedMap.set(grp, []);
      groupedMap.get(grp).push(r);
    });

    let mapelTableBodyHtml = '';
    groupedMap.forEach((items, grpName) => {
      mapelTableBodyHtml += `
        <tr class="group-row">
          <td colspan="4"><strong>${escapeHtml(grpName)}</strong></td>
        </tr>
      `;
      items.forEach((r) => {
        mapelTableBodyHtml += `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center; font-weight:bold;">${r.numericScore !== null ? r.numericScore : '-'}</td>
            <td style="font-size:11px; line-height:1.45;">${escapeHtml(r.description)}</td>
          </tr>
        `;
      });
    });

    mapelTableBodyHtml += `
      <tr class="avg-row">
        <td colspan="2" style="text-align:right;"><strong>Rata-Rata Nilai</strong></td>
        <td style="text-align:center;"><strong>${escapeHtml(stuAvg)}</strong></td>
        <td style="font-size:11px;">KKM Acuan: ${escapeHtml(raporMeta.kkm_default)}</td>
      </tr>
    `;

    const kokurBoxHtml =
      stuKokurList.length > 0
        ? stuKokurList
            .map(
              (p) =>
                `<div style="margin-bottom:4px;"><strong>${escapeHtml(
                  pickVal(p, ['title', 'project_title', 'theme', 'name'], '-')
                )}:</strong> ${escapeHtml(
                  pickVal(p, ['notes', 'catatan', 'description', 'predicate'], '-')
                )}</div>`
            )
            .join('')
        : `<div class="muted" style="min-height:36px;">-</div>`;

    const excurRowsHtml =
      stuExcurList.length > 0
        ? stuExcurList
            .map(
              (ex, idx) => `
              <tr>
                <td style="text-align:center; width:36px;">${idx + 1}</td>
                <td style="width:180px;"><strong>${escapeHtml(
                  pickVal(ex, ['name', 'extracurricular_name', 'ekskul', 'title'], '-')
                )}</strong></td>
                <td>${escapeHtml(
                  pickVal(ex, ['description', 'deskripsi', 'notes', 'keterangan'], '-')
                )}</td>
              </tr>
            `
            )
            .join('')
        : `
          <tr>
            <td style="text-align:center; width:36px;">1</td>
            <td style="width:180px;">-</td>
            <td>-</td>
          </tr>
        `;

    return `
      <div style="${pageBreakPrefix}">
        <!-- HALAMAN 1 RAPOR -->
        <div class="stu-header">
          <table class="meta-table">
            <tr><td style="width:90px;">Nama Murid</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
            <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.address)}</td></tr>
          </table>
          <table class="meta-table">
            <tr><td style="width:95px;">Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
            <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
            <tr><td>Semester</td><td>: ${escapeHtml(raporMeta.semester)}</td></tr>
            <tr><td>Tahun Ajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
          </table>
        </div>

        <div class="doc-title">LAPORAN HASIL BELAJAR</div>

        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:165px;">Mata Pelajaran</th>
              <th style="width:72px;">Nilai Akhir</th>
              <th>Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>${mapelTableBodyHtml}</tbody>
        </table>

        <div class="section-title">Kokurikuler</div>
        <div class="box-panel">${kokurBoxHtml}</div>

        <div class="page-footer-line">
          <span>${escapeHtml(student.name)} (${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)})</span>
          <span>Halaman 1</span>
        </div>

        <div class="page-break"></div>

        <!-- HALAMAN 2 RAPOR -->
        <div class="stu-header">
          <table class="meta-table">
            <tr><td style="width:90px;">Nama Murid</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
            <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.address)}</td></tr>
          </table>
          <table class="meta-table">
            <tr><td style="width:95px;">Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
            <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
            <tr><td>Semester</td><td>: ${escapeHtml(raporMeta.semester)}</td></tr>
            <tr><td>Tahun Ajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
          </table>
        </div>

        <div class="section-title">Ekstrakurikuler</div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:180px;">Ekstrakurikuler</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${excurRowsHtml}</tbody>
        </table>

        <div class="two-col-grid">
          <div class="col-half">
            <div class="section-title">Ketidakhadiran</div>
            <table>
              <tr><td>Sakit</td><td style="text-align:center; width:80px;">${sakit} hari</td></tr>
              <tr><td>Izin</td><td style="text-align:center;">${izin} hari</td></tr>
              <tr><td>Tanpa Keterangan</td><td style="text-align:center;">${alpa} hari</td></tr>
            </table>
          </div>
          <div class="col-half">
            <div class="section-title">Catatan Wali Kelas</div>
            <div class="box-panel" style="min-height:86px;">${escapeHtml(catatanWali || '-')}</div>
          </div>
        </div>

        <div class="section-title">Keterangan Kenaikan Kelas</div>
        <div class="box-panel"><strong>${escapeHtml(keputusanNaik || '-')}</strong></div>

        <div class="section-title">Tanggapan Orang Tua / Wali Murid</div>
        <div class="box-panel" style="min-height:54px;"></div>

        ${signBlockHtml}

        <div class="page-footer-line">
          <span>${escapeHtml(student.name)} (${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)})</span>
          <span>Halaman 2</span>
        </div>
      </div>
    `;
  };

  const openPrintWindowWithStudents = (studentsToPrint, windowTitle) => {
    const printWin = window.open('', '_blank', 'width=980,height=780');
    if (!printWin) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const bodyContent = studentsToPrint
      .map((stu, idx) => buildStudentDocumentHtml(stu, idx))
      .join('');

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(windowTitle)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #0f172a;
            padding: 16px;
            font-size: 11.5px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .stu-header {
            display: flex;
            justify-content: space-between;
            gap: 20px;
            border-bottom: 1.5px solid #334155;
            padding-bottom: 8px;
            margin-bottom: 10px;
          }
          .meta-table td { padding: 1.5px 4px; vertical-align: top; font-size: 11px; }
          .doc-title {
            text-align: center;
            font-weight: bold;
            font-size: 13px;
            text-transform: uppercase;
            margin: 8px 0 10px;
            letter-spacing: 0.4px;
          }
          .section-center { text-align: center; margin: 10px 0 8px; }
          .section-center h3 { margin: 0; font-size: 13px; text-transform: uppercase; }
          .section-title {
            font-weight: bold;
            font-size: 11.5px;
            margin: 10px 0 5px;
          }
          table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
          th, td { border: 1px solid #334155; padding: 5px 7px; vertical-align: top; }
          th { background: #f1f5f9; font-size: 11px; text-align: center; }
          .group-row td { background: #e2e8f0; font-size: 11px; }
          .avg-row td { background: #f8fafc; }
          .box-panel {
            border: 1px solid #334155;
            padding: 7px 9px;
            margin-bottom: 8px;
            font-size: 11px;
            line-height: 1.45;
          }
          .two-col-grid { display: flex; gap: 12px; align-items: flex-start; }
          .col-half { flex: 1; }
          .ttd-grid {
            display: flex;
            justify-content: space-between;
            text-align: center;
            margin-top: 16px;
            page-break-inside: avoid;
          }
          .ttd-col { width: 31%; font-size: 11px; }
          .ttd-space { height: 52px; }
          .page-footer-line {
            display: flex;
            justify-content: space-between;
            font-size: 10px;
            color: #475569;
            border-top: 1px solid #cbd5e1;
            padding-top: 4px;
            margin-top: 8px;
          }
          .page-break { page-break-after: always; }
          .cover-page { text-align: center; padding: 24px 16px; }
          .logo-img { width: 76px; height: 76px; object-fit: contain; margin: 10px auto; display: block; }
          .logo-placeholder {
            width: 84px; height: 84px; border: 1px dashed #64748b;
            display: inline-flex; align-items: center; justify-content: center;
            font-size: 10px; font-weight: bold; margin: 10px auto;
          }
          .cover-title { font-size: 15px; font-weight: bold; margin: 12px 0; }
          .cover-student-box {
            border: 1.5px solid #0f172a;
            max-width: 340px;
            margin: 14px auto;
            padding: 8px 12px;
          }
          .small-label { font-size: 10px; color: #475569; }
          .bold-value { font-size: 13px; font-weight: bold; margin-top: 2px; }
          .cover-footer { margin-top: 36px; font-weight: bold; font-size: 12px; }
          .proj-block { border: 1px solid #cbd5e1; padding: 8px 10px; margin-bottom: 8px; border-radius: 4px; }
          .proj-heading { font-weight: bold; margin-bottom: 4px; font-size: 11.5px; }
          .muted { color: #64748b; }
          .info-table td { border: none; padding: 3px 6px; }
          @media print {
            body { padding: 0; }
            @page { size: A4; margin: 12mm; }
          }
        </style>
      </head>
      <body>
        ${bodyContent}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  };

  const handlePrintERapor = () => {
    if (printMode === 'class_all') {
      if (filteredStudents.length === 0) {
        showToast('Tidak ada peserta didik pada kelas terpilih.', 'error');
        return;
      }
      openPrintWindowWithStudents(
        filteredStudents,
        `e-Rapor Kelas ${selectedClass || 'Semua'} (${docType})`
      );
      return;
    }

    if (!activeStudent) {
      showToast('Pilih peserta didik terlebih dahulu untuk mencetak e-Rapor.', 'error');
      return;
    }
    openPrintWindowWithStudents(
      [activeStudent],
      `e-Rapor - ${activeStudent.name} (${docType})`
    );
  };

  const handleGenerateSingleStudentPdf = (student) => {
    openPrintWindowWithStudents(
      [student],
      `Rapor_${student.name}_${docType}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Kontrol Utama */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-base sm:text-lg">
                e-Rapor Dinas (Terintegrasi Database Rapor & Ujian)
              </h2>
              <p className="text-xs text-slate-500">
                Tahun Ajaran {raporMeta.academic_year} • Semester {raporMeta.semester} • Rata-rata Siswa: <strong>{averageScore}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              aria-label="Jenis Dokumen Cetak"
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              <option value="rapor">Dokumen: Nilai Rapor (2 Hal.)</option>
              <option value="pelengkap">Dokumen: Pelengkap Rapor</option>
              <option value="projek">Dokumen: Kokurikuler / Projek</option>
            </select>

            <select
              value={printMode}
              onChange={(e) => setPrintMode(e.target.value)}
              aria-label="Mode Cetak"
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              <option value="student">Cetak Siswa Terpilih</option>
              <option value="class_all">Cetak Seluruh Kelas (1 PDF)</option>
              <option value="individual_per_student">Generate Per Siswa</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={showSignature}
                onChange={(e) => setShowSignature(e.target.checked)}
              />
              <span>Tampilkan TTD</span>
            </label>

            <button
              type="button"
              onClick={fetchAllReportData}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={handlePrintERapor}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Printer className="w-4 h-4" />
              <span>
                {printMode === 'class_all'
                  ? `Cetak Kelas (${filteredStudents.length})`
                  : 'Cetak / Simpan PDF'}
              </span>
            </button>
          </div>
        </div>

        {/* Filter Kelas, Siswa, dan Pencarian */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              1. Pilih Kelas / Rombel
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800"
            >
              <option value="ALL">Semua Kelas</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              2. Pilih Peserta Didik
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800"
            >
              {filteredStudents.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.name} ({stu.nis})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              3. Cari Nama / NIS / NISN
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama, NIS, atau NISN..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Sub-navigasi mode */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveSubTab('preview')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'preview'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Pratinjau Lembar e-Rapor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('input_nilai')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'input_nilai'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Input & Koreksi Nilai Mapel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('wali_kelas')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'wali_kelas'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Absensi, Ekskul & Wali Kelas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('kokurikuler_data')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'kokurikuler_data'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Kokurikuler/Projek & Data Pelengkap</span>
          </button>
        </div>
      </div>

      {/* Mode Generate PDF Per Siswa */}
      {printMode === 'individual_per_student' && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Generate Dokumen Per Siswa ({filteredStudents.length} Siswa)
              </h3>
              <p className="text-xs text-slate-500">
                Klik tombol cetak pada baris siswa untuk membuka PDF khusus siswa tersebut sesuai jenis dokumen terpilih.
              </p>
            </div>
            <FileText className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 w-12 text-center">No</th>
                  <th className="px-3 py-2">Nama Peserta Didik</th>
                  <th className="px-3 py-2">NIS / NISN</th>
                  <th className="px-3 py-2">Kelas</th>
                  <th className="px-3 py-2 text-right">Aksi Cetak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((stu, idx) => (
                  <tr key={stu.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-center font-bold">{idx + 1}</td>
                    <td className="px-3 py-2 font-bold text-slate-800">{stu.name}</td>
                    <td className="px-3 py-2">
                      {stu.nis} / {stu.nisn}
                    </td>
                    <td className="px-3 py-2">{stu.class_name || '-'}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleGenerateSingleStudentPdf(stu)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak PDF Siswa</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!activeStudent ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">
          Tidak ada data peserta didik pada filter yang dipilih.
        </div>
      ) : activeSubTab === 'input_nilai' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Input Nilai Rapor — {activeStudent.name} ({activeStudent.class_name})
              </h3>
              <p className="text-xs text-slate-500">
                Nilai otomatis terisi dari ujian bila tersedia, dan dapat disesuaikan langsung ke tabel <code>report_grades</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveGrades}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Nilai Rapor'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 w-12 text-center">No</th>
                  <th className="px-4 py-2.5">Mata Pelajaran</th>
                  <th className="px-4 py-2.5 w-20 text-center">KKM</th>
                  <th className="px-4 py-2.5 w-32 text-center">Nilai (0-100)</th>
                  <th className="px-4 py-2.5">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectRows.map((row) => (
                  <tr key={row.draftKey} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-center font-bold text-slate-500">{row.no}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-800">{row.name}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-600">{row.kkm}</td>
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={row.score}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [row.draftKey]: e.target.value,
                          }))
                        }
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-bold text-indigo-700"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeSubTab === 'wali_kelas' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Ketidakhadiran, Ekstrakurikuler & Catatan Wali Kelas — {activeStudent.name}
              </h3>
              <p className="text-xs text-slate-500">
                Disimpan ke <code>report_homeroom_records</code> dan <code>report_extracurriculars</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveHomeroomAndExcur}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Sakit (Hari)</label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.sakit}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, sakit: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Izin (Hari)</label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.izin}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, izin: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanpa Keterangan / Alpa (Hari)
              </label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.alpa}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, alpa: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
          </div>

          {/* Input Ekstrakurikuler */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Ekstrakurikuler & Keterangan Capaian
              </label>
              <button
                type="button"
                onClick={() =>
                  setExcurDrafts((prev) => [
                    ...prev,
                    { id: `new_${Date.now()}`, name: '', predicate: 'Baik', description: '' },
                  ])
                }
                className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Ekskul</span>
              </button>
            </div>

            {excurDrafts.map((ex, i) => (
              <div key={ex.id || i} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start bg-slate-50 p-3 rounded-xl border border-slate-200">
                <input
                  type="text"
                  value={ex.name}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, name: e.target.value } : row))
                    )
                  }
                  placeholder="Nama Ekskul (mis. Pramuka)"
                  className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                />
                <select
                  value={ex.predicate}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, predicate: e.target.value } : row))
                    )
                  }
                  className="md:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                >
                  <option value="Sangat Baik">Sangat Baik</option>
                  <option value="Baik">Baik</option>
                  <option value="Cukup">Cukup</option>
                  <option value="Kurang">Kurang</option>
                </select>
                <input
                  type="text"
                  value={ex.description}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) =>
                        idx === i ? { ...row, description: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Deskripsi / keterangan ketercapaian..."
                  className="md:col-span-6 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <button
                  type="button"
                  onClick={() => setExcurDrafts((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Hapus Ekskul"
                  className="md:col-span-1 p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Keterangan Kenaikan Kelas / Kelulusan
              </label>
              <input
                type="text"
                value={homeroomDraft.keputusan_naik_lulus}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, keputusan_naik_lulus: e.target.value }))
                }
                placeholder="Contoh: Naik ke kelas XI"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Wali Kelas
              </label>
              <textarea
                rows={2}
                value={homeroomDraft.catatan_wali_kelas}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, catatan_wali_kelas: e.target.value }))
                }
                placeholder="Tuliskan motivasi atau catatan perkembangan peserta didik..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>
      ) : activeSubTab === 'kokurikuler_data' ? (
        <div className="space-y-5">
          {/* Input Kokurikuler / Projek */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                  Kokurikuler / Projek — {activeStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Disimpan ke <code>report_p5_records</code> dan muncul pada blok Kokurikuler rapor serta dokumen Rapor Projek.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerateKokurikulerNotes}
                  className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Catatan</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setKokurikulerDrafts((prev) => [
                      ...prev,
                      {
                        id: `kokur_${Date.now()}`,
                        title: '',
                        overview: '',
                        predicate: 'BSH',
                        notes: '',
                      },
                    ])
                  }
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Kegiatan</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveKokurikuler}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Kokurikuler'}</span>
                </button>
              </div>
            </div>

            {kokurikulerDrafts.map((item, idx) => (
              <div key={item.id || idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) =>
                      setKokurikulerDrafts((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r))
                      )
                    }
                    placeholder="Judul / Tema Kokurikuler atau Projek"
                    className="md:col-span-7 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                  <select
                    value={item.predicate}
                    onChange={(e) =>
                      setKokurikulerDrafts((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, predicate: e.target.value } : r))
                      )
                    }
                    className="md:col-span-4 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="MB">MB (Mulai Berkembang)</option>
                    <option value="SB">SB (Sedang Berkembang)</option>
                    <option value="BSH">BSH (Berkembang Sesuai Harapan)</option>
                    <option value="SAB">SAB (Sangat Berkembang)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setKokurikulerDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Hapus Kegiatan"
                    className="md:col-span-1 p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={item.overview}
                  onChange={(e) =>
                    setKokurikulerDrafts((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, overview: e.target.value } : r))
                    )
                  }
                  placeholder="Ringkasan kegiatan / projek (ditampilkan pada halaman 1 Rapor Projek)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <textarea
                  rows={2}
                  value={item.notes}
                  onChange={(e) =>
                    setKokurikulerDrafts((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, notes: e.target.value } : r))
                    )
                  }
                  placeholder="Catatan proses / capaian kokurikuler..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
            ))}
          </div>

          {/* Input Data Pelengkap Siswa */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                  Data Pelengkap Peserta Didik — {activeStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Disimpan ke <code>report_student_profiles</code> untuk dokumen Pelengkap Rapor.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveStudentProfile}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Data Pelengkap'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">NIS</label>
                <input
                  type="text"
                  value={profileDraft.nis}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, nis: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">NISN</label>
                <input
                  type="text"
                  value={profileDraft.nisn}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, nisn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tempat, Tanggal Lahir</label>
                <input
                  type="text"
                  value={profileDraft.ttl}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, ttl: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Status dalam Keluarga</label>
                <input
                  type="text"
                  value={profileDraft.family_status}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, family_status: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Anak ke</label>
                <input
                  type="text"
                  value={profileDraft.child_order}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, child_order: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sekolah Asal</label>
                <input
                  type="text"
                  value={profileDraft.previous_school}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, previous_school: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Diterima di Kelas</label>
                <input
                  type="text"
                  value={profileDraft.accepted_class}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, accepted_class: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tanggal Diterima</label>
                <input
                  type="text"
                  value={profileDraft.accepted_date}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, accepted_date: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Alamat Peserta Didik</label>
                <input
                  type="text"
                  value={profileDraft.address}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, address: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Ayah</label>
                <input
                  type="text"
                  value={profileDraft.father_name}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, father_name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Ibu</label>
                <input
                  type="text"
                  value={profileDraft.mother_name}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, mother_name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Wali</label>
                <input
                  type="text"
                  value={profileDraft.guardian_name}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, guardian_name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Pratinjau Lembar e-Rapor Dinas */
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-300 shadow-sm space-y-6">
          <div className="text-center border-b-2 border-slate-800 pb-3">
            <h3 className="font-extrabold text-slate-900 text-lg uppercase tracking-wide">
              {raporMeta.school_name}
            </h3>
            <p className="text-xs text-slate-600">
              NPSN: {raporMeta.npsn} • {raporMeta.address}
            </p>
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-800 mt-2 underline">
              {docType === 'pelengkap'
                ? 'Pelengkap Rapor Peserta Didik'
                : docType === 'projek'
                ? 'Rapor Kokurikuler / Projek'
                : 'Laporan Hasil Belajar Peserta Didik (Halaman 1 & 2)'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50/70 p-4 rounded-xl border border-slate-200">
            <div className="space-y-1">
              <div className="flex">
                <span className="w-36 text-slate-500">Nama Peserta Didik</span>
                <span className="font-bold text-slate-900">: {activeStudent.name}</span>
              </div>
              <div className="flex">
                <span className="w-36 text-slate-500">NIS / NISN</span>
                <span className="font-semibold text-slate-800">
                  : {activeStudent.nis} / {activeStudent.nisn}
                </span>
              </div>
              <div className="flex">
                <span className="w-36 text-slate-500">Satuan Pendidikan</span>
                <span className="font-semibold text-slate-800">: {raporMeta.school_name}</span>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex">
                <span className="w-32 text-slate-500">Kelas / Fase</span>
                <span className="font-bold text-slate-900">
                  : {activeStudent.class_name || '-'} ({getFaseLabel(activeStudent.class_name)})
                </span>
              </div>
              <div className="flex">
                <span className="w-32 text-slate-500">Semester</span>
                <span className="font-semibold text-slate-800">: {raporMeta.semester}</span>
              </div>
              <div className="flex">
                <span className="w-32 text-slate-500">Tahun Pelajaran</span>
                <span className="font-semibold text-slate-800">: {raporMeta.academic_year}</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-300">
              <thead className="bg-slate-100 text-slate-800 uppercase">
                <tr>
                  <th className="border border-slate-300 px-3 py-2 w-12 text-center">No</th>
                  <th className="border border-slate-300 px-3 py-2 w-48">Mata Pelajaran</th>
                  <th className="border border-slate-300 px-3 py-2 w-16 text-center">KKM</th>
                  <th className="border border-slate-300 px-3 py-2 w-24 text-center">Nilai Akhir</th>
                  <th className="border border-slate-300 px-3 py-2">Capaian Kompetensi / Deskripsi</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((row) => (
                  <tr key={row.draftKey}>
                    <td className="border border-slate-300 px-3 py-2 text-center font-semibold">{row.no}</td>
                    <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">{row.name}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center">{row.kkm}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center font-extrabold text-indigo-900">
                      {row.numericScore !== null ? row.numericScore : '-'}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-700 leading-relaxed">
                      {row.description}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                    Rata-Rata Nilai
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-center text-indigo-900">
                    {averageScore}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-slate-500 font-normal">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Tersinkronisasi dengan database rapor & hasil ujian
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Blok Kokurikuler / Projek */}
          <div className="border border-slate-300 rounded-xl overflow-hidden text-xs">
            <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
              Kokurikuler / Projek
            </div>
            <div className="p-3 space-y-1.5 text-slate-700">
              {kokurikulerDrafts.length > 0 ? (
                kokurikulerDrafts.map((p, idx) => (
                  <div key={p.id || idx}>
                    <strong>{p.title || `Kegiatan ${idx + 1}`}:</strong> {p.notes || p.overview || '-'}
                  </div>
                ))
              ) : (
                <span className="text-slate-400">Belum ada catatan kokurikuler/projek.</span>
              )}
            </div>
          </div>

          {/* Blok Ekstrakurikuler */}
          <div className="border border-slate-300 rounded-xl overflow-hidden text-xs">
            <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
              Ekstrakurikuler
            </div>
            <div className="divide-y divide-slate-200">
              {excurDrafts.length > 0 ? (
                excurDrafts.map((ex, idx) => (
                  <div key={ex.id || idx} className="px-3 py-2 flex justify-between gap-2">
                    <span className="font-bold text-slate-800">{ex.name || '-'}</span>
                    <span className="text-slate-600">{ex.description || ex.predicate || '-'}</span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-2 text-slate-400">Belum ada data ekstrakurikuler.</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
                Ketidakhadiran
              </div>
              <div className="divide-y divide-slate-200">
                <div className="flex justify-between px-3 py-1.5">
                  <span>Sakit</span>
                  <span className="font-bold">{homeroomDraft.sakit} hari</span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span>Izin</span>
                  <span className="font-bold">{homeroomDraft.izin} hari</span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span>Tanpa Keterangan</span>
                  <span className="font-bold">{homeroomDraft.alpa} hari</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-300 rounded-xl overflow-hidden flex flex-col">
              <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
                Catatan Wali Kelas & Kenaikan
              </div>
              <div className="p-3 text-slate-700 flex-1 space-y-1">
                <p>{homeroomDraft.catatan_wali_kelas || 'Belum ada catatan wali kelas.'}</p>
                <p className="font-bold text-slate-800 pt-1">
                  Keputusan: {homeroomDraft.keputusan_naik_lulus || '-'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 text-center text-xs">
            <div>
              <p>Mengetahui,<br />Orang Tua / Wali</p>
              <div className="h-14" />
              <p className="font-bold underline">______________________</p>
            </div>
            <div>
              <p><br />Kepala Sekolah,</p>
              <div className="h-14" />
              <p className="font-bold underline">{raporMeta.principal_name}</p>
              <p className="text-slate-500">NIP. {raporMeta.principal_nip}</p>
            </div>
            <div>
              <p>{raporMeta.report_date}<br />Wali Kelas,</p>
              <div className="h-14" />
              <p className="font-bold underline">{activeHomeroom.teacher_name}</p>
              <p className="text-slate-500">NIP. {activeHomeroom.teacher_nip}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
