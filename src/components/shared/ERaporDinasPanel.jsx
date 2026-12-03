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

  // Filter & Navigasi
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState('preview'); // 'preview' | 'input_nilai' | 'wali_kelas'

  // Draft input nilai & catatan wali kelas
  const [gradeDrafts, setGradeDrafts] = useState({});
  const [homeroomDraft, setHomeroomDraft] = useState({
    sakit: 0,
    izin: 0,
    alpa: 0,
    catatan_wali_kelas: '',
    keputusan_naik_lulus: '',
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
      ] = await Promise.all([
        safeSelect('report_settings'),
        safeSelect('report_homerooms'),
        safeSelect('report_student_profiles'),
        safeSelect('report_subjects'),
        safeSelect('report_tps'),
        safeSelect('report_grades'),
        safeSelect('report_homeroom_records'),
        safeSelect('report_p5_records'),
      ]);

      setSettingsRow(settList[0] || null);
      setHomerooms(hrList);
      setProfiles(profList);
      setSubjects(subjList);
      setTps(tpList);
      setReportGrades(grList);
      setHomeroomRecords(hrRecList);
      setP5Records(p5List);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllReportData();
  }, [fetchAllReportData]);

  // Daftar siswa dari tabel users (dan/atau profil rapor)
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
        nis: pickVal(prof, ['nis', 'nisn'], u.exam_number || u.username || '-'),
        nisn: pickVal(prof, ['nisn'], '-'),
        tempat_tanggal_lahir: pickVal(prof, ['ttl', 'birth_place_date', 'tempat_lahir'], '-'),
        alamat: pickVal(prof, ['address', 'alamat'], '-'),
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
          String(s.nis || '').toLowerCase().includes(q);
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

  // Informasi identitas sekolah & semester dari report_settings
  const raporMeta = useMemo(() => {
    const s = settingsRow || {};
    return {
      school_name: pickVal(s, ['school_name', 'nama_sekolah'], 'SEKOLAH MENENGAH'),
      npsn: pickVal(s, ['npsn'], '-'),
      address: pickVal(s, ['address', 'alamat', 'school_address'], '-'),
      semester: pickVal(s, ['semester'], 'Ganjil'),
      academic_year: pickVal(s, ['academic_year', 'tahun_ajaran', 'school_year'], '2026/2027'),
      report_date: pickVal(s, ['report_date', 'tanggal_rapor'], new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })),
      principal_name: pickVal(s, ['principal_name', 'kepala_sekolah', 'headmaster_name'], 'Kepala Sekolah'),
      principal_nip: pickVal(s, ['principal_nip', 'nip_kepala_sekolah'], '-'),
      kkm_default: toNum(pickVal(s, ['kkm', 'default_kkm', 'kkm_default'], 75), 75),
    };
  }, [settingsRow]);

  // Wali kelas untuk kelas terpilih
  const activeHomeroom = useMemo(() => {
    const cls = activeStudent?.class_name || selectedClass;
    const found = homerooms.find(
      (h) => String(pickVal(h, ['class_name', 'kelas', 'rombel'])).trim().toUpperCase() === String(cls).trim().toUpperCase()
    );
    return {
      teacher_name: pickVal(found, ['homeroom_teacher', 'wali_kelas', 'teacher_name', 'name'], currentUser?.name || 'Wali Kelas'),
      teacher_nip: pickVal(found, ['nip', 'teacher_nip', 'homeroom_nip'], '-'),
    };
  }, [activeStudent, selectedClass, homerooms, currentUser]);

  // Hitung nilai otomatis dari tabel submissions + exams bila report_grades belum mengisi
  const autoExamScoreBySubject = useMemo(() => {
    if (!activeStudent) return {};
    const map = {};
    const stuSubs = (Array.isArray(submissions) ? submissions : []).filter(
      (sub) => String(sub.student_id) === String(activeStudent.id)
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
  }, [activeStudent, submissions, exams]);

  // Susunan baris mata pelajaran & capaian kompetensi (TP)
  const subjectRows = useMemo(() => {
    const sortedSubjects = [...subjects].sort(
      (a, b) => toNum(pickVal(a, ['order_no', 'sort_order', 'no'], 999)) - toNum(pickVal(b, ['order_no', 'sort_order', 'no'], 999))
    );

    return sortedSubjects.map((subj, index) => {
      const subjId = pickVal(subj, ['id']);
      const subjName = pickVal(subj, ['name', 'subject_name', 'nama_mapel'], `Mapel ${index + 1}`);
      const kkm = toNum(pickVal(subj, ['kkm', 'passing_grade'], raporMeta.kkm_default), raporMeta.kkm_default);

      const savedGrade = activeStudent
        ? reportGrades.find(
            (g) =>
              String(pickVal(g, ['student_id', 'user_id'])) === String(activeStudent.id) &&
              (String(pickVal(g, ['subject_id', 'mapel_id'])) === String(subjId) ||
                String(pickVal(g, ['subject_name', 'mapel'], '')).toLowerCase() ===
                  String(subjName).toLowerCase())
          )
        : null;

      const draftKey = `${activeStudent?.id || ''}::${subjId || subjName}`;
      const draftVal = gradeDrafts[draftKey];

      const fallbackExamScore = autoExamScoreBySubject[String(subjName).toLowerCase()];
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
        kkm,
        score: rawScore,
        numericScore,
        isPassed: numericScore !== null ? numericScore >= kkm : null,
        description,
      };
    });
  }, [subjects, raporMeta.kkm_default, activeStudent, reportGrades, gradeDrafts, autoExamScoreBySubject, tps]);

  // Sinkronisasi draft catatan wali kelas & absensi saat siswa berubah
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
      keputusan_naik_lulus: pickVal(rec, ['decision', 'keputusan', 'status_kenaikan'], ''),
    });
  }, [activeStudent, homeroomRecords]);

  const studentP5List = useMemo(() => {
    if (!activeStudent) return [];
    return p5Records.filter(
      (p) => String(pickVal(p, ['student_id', 'user_id'])) === String(activeStudent.id)
    );
  }, [activeStudent, p5Records]);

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

  const handleSaveHomeroomRecord = async () => {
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
      };

      if (existing?.id) {
        await supabase
          .from('report_homeroom_records')
          .update(payload)
          .eq('id', existing.id);
      } else {
        await supabase.from('report_homeroom_records').insert([payload]);
      }

      showToast(`Catatan wali kelas & absensi ${activeStudent.name} disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan catatan wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintERapor = () => {
    if (!activeStudent) {
      showToast('Pilih peserta didik terlebih dahulu untuk mencetak e-Rapor.', 'error');
      return;
    }

    const printWin = window.open('', '_blank', 'width=960,height=760');
    if (!printWin) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak rapor.', 'error');
      return;
    }

    const rowsHtml = subjectRows
      .map(
        (r) => `
        <tr>
          <td style="text-align:center;">${r.no}</td>
          <td><strong>${r.name}</strong></td>
          <td style="text-align:center;">${r.kkm}</td>
          <td style="text-align:center; font-weight:bold;">${r.numericScore !== null ? r.numericScore : '-'}</td>
          <td style="font-size:11px; line-height:1.45;">${r.description}</td>
        </tr>
      `
      )
      .join('');

    const p5Html =
      studentP5List.length > 0
        ? `
        <div class="section-title" style="margin-top:16px;">PROJEK PENGUATAN PROFIL PELAJAR PANCASILA (P5)</div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th>Tema / Judul Projek</th>
              <th style="width:180px;">Capaian / Predikat</th>
              <th>Catatan Proses</th>
            </tr>
          </thead>
          <tbody>
            ${studentP5List
              .map(
                (p, i) => `
              <tr>
                <td style="text-align:center;">${i + 1}</td>
                <td><strong>${pickVal(p, ['title', 'project_title', 'theme', 'name'], '-')}</strong></td>
                <td style="text-align:center;">${pickVal(p, ['predicate', 'predikat', 'capaian', 'level'], '-')}</td>
                <td>${pickVal(p, ['notes', 'catatan', 'description'], '-')}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `
        : '';

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>e-Rapor - ${activeStudent.name}</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: "Times New Roman", Times, serif; color: #0f172a; padding: 20px; font-size: 12px; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 8px; margin-bottom: 14px; }
          .kop h2 { margin: 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop p { margin: 2px 0 0; font-size: 11px; }
          .doc-title { text-align: center; font-weight: bold; font-size: 13px; text-transform: uppercase; margin: 10px 0 12px; text-decoration: underline; }
          .meta-grid { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 12px; font-size: 11.5px; }
          .meta-table td { padding: 2px 4px; vertical-align: top; }
          .section-title { font-weight: bold; font-size: 11.5px; margin: 10px 0 6px; text-transform: uppercase; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
          th, td { border: 1px solid #334155; padding: 6px 8px; }
          th { background: #f1f5f9; font-size: 11px; text-align: center; }
          .att-box { width: 260px; margin-bottom: 10px; }
          .note-box { border: 1px solid #334155; padding: 8px 10px; min-height: 44px; margin-bottom: 14px; }
          .ttd-grid { display: flex; justify-content: space-between; text-align: center; margin-top: 18px; page-break-inside: avoid; }
          .ttd-col { width: 31%; font-size: 11.5px; }
          .ttd-space { height: 54px; }
          @media print { body { padding: 0; } @page { size: A4; margin: 12mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <h2>${raporMeta.school_name}</h2>
          <p>NPSN: ${raporMeta.npsn} • ${raporMeta.address}</p>
        </div>

        <div class="doc-title">LAPORAN HASIL BELAJAR PESERTA DIDIK (E-RAPOR)</div>

        <div class="meta-grid">
          <table class="meta-table">
            <tr><td>Nama Peserta Didik</td><td>: <strong>${activeStudent.name}</strong></td></tr>
            <tr><td>NIS / NISN</td><td>: ${activeStudent.nis} / ${activeStudent.nisn}</td></tr>
            <tr><td>Nama Satuan Pendidikan</td><td>: ${raporMeta.school_name}</td></tr>
            <tr><td>Alamat</td><td>: ${raporMeta.address}</td></tr>
          </table>
          <table class="meta-table">
            <tr><td>Kelas</td><td>: <strong>${activeStudent.class_name || '-'}</strong></td></tr>
            <tr><td>Fase</td><td>: ${activeStudent.class_name?.startsWith('X') && !activeStudent.class_name?.startsWith('XI') ? 'Fase E' : 'Fase F'}</td></tr>
            <tr><td>Semester</td><td>: ${raporMeta.semester}</td></tr>
            <tr><td>Tahun Pelajaran</td><td>: ${raporMeta.academic_year}</td></tr>
          </table>
        </div>

        <div class="section-title">A. NILAI AKADEMIK & CAPAIAN KOMPETENSI</div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:170px;">Mata Pelajaran</th>
              <th style="width:55px;">KKM</th>
              <th style="width:65px;">Nilai Akhir</th>
              <th>Capaian Kompetensi / Deskripsi</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr>
              <td colspan="3" style="text-align:right; font-weight:bold;">Rata-Rata Nilai</td>
              <td style="text-align:center; font-weight:bold;">${averageScore}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        ${p5Html}

        <div class="section-title">B. KETIDAKHADIRAN</div>
        <table class="att-box">
          <tr><td>Sakit</td><td style="text-align:center; width:70px;">${homeroomDraft.sakit} hari</td></tr>
          <tr><td>Izin</td><td style="text-align:center;">${homeroomDraft.izin} hari</td></tr>
          <tr><td>Tanpa Keterangan</td><td style="text-align:center;">${homeroomDraft.alpa} hari</td></tr>
        </table>

        <div class="section-title">C. CATATAN WALI KELAS</div>
        <div class="note-box">${homeroomDraft.catatan_wali_kelas || '-'}</div>

        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Orang Tua / Wali</p>
            <div class="ttd-space"></div>
            <p><strong>______________________</strong></p>
          </div>
          <div class="ttd-col">
            <p><br/>Wali Kelas,</p>
            <div class="ttd-space"></div>
            <p><strong><u>${activeHomeroom.teacher_name}</u></strong><br/>NIP. ${activeHomeroom.teacher_nip}</p>
          </div>
          <div class="ttd-col">
            <p>${raporMeta.report_date}<br/>Kepala Sekolah,</p>
            <div class="ttd-space"></div>
            <p><strong><u>${raporMeta.principal_name}</u></strong><br/>NIP. ${raporMeta.principal_nip}</p>
          </div>
        </div>

        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 250); };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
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
            <button
              type="button"
              onClick={fetchAllReportData}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang Data</span>
            </button>
            <button
              type="button"
              onClick={handlePrintERapor}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak / Simpan PDF e-Rapor</span>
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
              3. Cari Nama / NIS
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama atau NIS siswa..."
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
            <span>Absensi & Catatan Wali Kelas</span>
          </button>
        </div>
      </div>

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
                    <td className="px-4 py-2.5 text-center font-bold text-slate-500">
                      {row.no}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-800">
                      {row.name}
                    </td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-600">
                      {row.kkm}
                    </td>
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
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {row.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeSubTab === 'wali_kelas' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Ketidakhadiran & Catatan Wali Kelas — {activeStudent.name}
              </h3>
              <p className="text-xs text-slate-500">
                Disimpan ke tabel <code>report_homeroom_records</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveHomeroomRecord}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Catatan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sakit (Hari)
              </label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.sakit}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, sakit: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Izin (Hari)
              </label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.izin}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, izin: e.target.value }))
                }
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
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, alpa: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Catatan Wali Kelas
            </label>
            <textarea
              rows={3}
              value={homeroomDraft.catatan_wali_kelas}
              onChange={(e) =>
                setHomeroomDraft((d) => ({
                  ...d,
                  catatan_wali_kelas: e.target.value,
                }))
              }
              placeholder="Tuliskan motivasi atau catatan perkembangan peserta didik..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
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
              Laporan Hasil Belajar Peserta Didik (e-Rapor)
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
                <span className="w-32 text-slate-500">Kelas</span>
                <span className="font-bold text-slate-900">: {activeStudent.class_name || '-'}</span>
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
                    <td className="border border-slate-300 px-3 py-2 text-center font-semibold">
                      {row.no}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                      {row.name}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-center">
                      {row.kkm}
                    </td>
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

          {studentP5List.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-800">
                Projek Penguatan Profil Pelajar Pancasila (P5)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-slate-300">
                  <thead className="bg-slate-100 text-slate-800 uppercase">
                    <tr>
                      <th className="border border-slate-300 px-3 py-2 w-12 text-center">No</th>
                      <th className="border border-slate-300 px-3 py-2">Projek</th>
                      <th className="border border-slate-300 px-3 py-2 w-44 text-center">Capaian</th>
                      <th className="border border-slate-300 px-3 py-2">Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentP5List.map((p, idx) => (
                      <tr key={p.id || idx}>
                        <td className="border border-slate-300 px-3 py-2 text-center">{idx + 1}</td>
                        <td className="border border-slate-300 px-3 py-2 font-bold">
                          {pickVal(p, ['title', 'project_title', 'theme', 'name'], '-')}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-center font-semibold">
                          {pickVal(p, ['predicate', 'predikat', 'capaian', 'level'], '-')}
                        </td>
                        <td className="border border-slate-300 px-3 py-2">
                          {pickVal(p, ['notes', 'catatan', 'description'], '-')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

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
                Catatan Wali Kelas
              </div>
              <div className="p-3 text-slate-700 flex-1">
                {homeroomDraft.catatan_wali_kelas || 'Belum ada catatan wali kelas.'}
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
              <p><br />Wali Kelas,</p>
              <div className="h-14" />
              <p className="font-bold underline">{activeHomeroom.teacher_name}</p>
              <p className="text-slate-500">NIP. {activeHomeroom.teacher_nip}</p>
            </div>
            <div>
              <p>{raporMeta.report_date}<br />Kepala Sekolah,</p>
              <div className="h-14" />
              <p className="font-bold underline">{raporMeta.principal_name}</p>
              <p className="text-slate-500">NIP. {raporMeta.principal_nip}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
