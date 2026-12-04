import React, { useEffect, useState } from 'react';
import {
  Settings,
  Users,
  BookOpen,
  UserCheck,
  Save,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const TABS = [
  { id: 'settings', label: 'Pengaturan Rapor', icon: Settings },
  { id: 'students', label: 'Master Siswa Manual', icon: Users },
  { id: 'homerooms', label: 'Wali Kelas', icon: UserCheck },
  { id: 'subjects', label: 'Mapel & Mapping', icon: BookOpen },
];

export default function ReportAdminModule() {
  const [activeTab, setActiveTab] = useState('settings');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // 1. Pengaturan Rapor (report_settings)
  const [settings, setSettings] = useState({
    id: 1,
    school_name: '',
    npsn: '',
    school_address: '',
    city_name: '',
    province_name: '',
    principal_name: '',
    principal_nip: '',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    report_date: '',
    midterm_report_date: '',
    weight_slm: 40,
    weight_sts: 30,
    weight_sas: 30,
    cocurricular_mode: 'kokurikuler_2025',
    allow_teacher_input: true,
    allow_homeroom_input: true,
    allow_student_download: false,
  });

  // 2. Master Siswa Manual (users role siswa + report_student_profiles)
  const [students, setStudents] = useState([]);
  const [studentForm, setStudentForm] = useState({
    id: null,
    name: '',
    username: '',
    password: '',
    class_name: '',
    nis: '',
    nisn: '',
    gender: 'L',
    birth_place: '',
    birth_date: '',
    father_name: '',
    mother_name: '',
  });

  // 3. Wali Kelas (report_homerooms + daftar guru dari users)
  const [teachers, setTeachers] = useState([]);
  const [homerooms, setHomerooms] = useState([]);
  const [homeroomForm, setHomeroomForm] = useState({
    id: null,
    class_name: '',
    phase: 'Fase E',
    teacher_id: '',
    teacher_name: '',
    teacher_nip: '',
  });

  // 4. Mapel & Mapping / Gabung Mapel (report_subjects)
  const [subjects, setSubjects] = useState([]);
  const [subjectForm, setSubjectForm] = useState({
    id: null,
    code: '',
    name: '',
    report_label: '',
    subject_group: 'Umum',
    report_group: 'Umum',
    report_sort_order: 1,
    target_grades: 'X,XI,XII',
    kktp: 75,
    merged_into_subject_id: '',
    is_active: true,
  });

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  // Fetch ringan per tab agar tidak membebani Supabase Free
  const loadTabData = async (tab = activeTab) => {
    setLoading(true);
    try {
      if (tab === 'settings') {
        const { data, error } = await supabase
          .from('report_settings')
          .select('*')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        if (data) setSettings((prev) => ({ ...prev, ...data }));
      }

      if (tab === 'students') {
        const [{ data: usersData, error: uErr }, { data: profilesData, error: pErr }] =
          await Promise.all([
            supabase
              .from('users')
              .select('id, name, username, class_name, photo_url')
              .eq('role', 'siswa')
              .order('class_name', { ascending: true })
              .order('name', { ascending: true }),
            supabase
              .from('report_student_profiles')
              .select('student_id, nis, nisn, gender, birth_place, birth_date, father_name, mother_name'),
          ]);
        if (uErr) throw uErr;
        if (pErr) throw pErr;

        const profileMap = new Map(
          (profilesData || []).map((p) => [String(p.student_id), p])
        );
        const merged = (usersData || []).map((u) => ({
          ...u,
          profile: profileMap.get(String(u.id)) || {},
        }));
        setStudents(merged);
      }

      if (tab === 'homerooms') {
        const [{ data: hrData, error: hrErr }, { data: guruData, error: gErr }] =
          await Promise.all([
            supabase
              .from('report_homerooms')
              .select('id, class_name, phase, teacher_id, teacher_name, teacher_nip')
              .order('class_name', { ascending: true }),
            supabase
              .from('users')
              .select('id, name, username')
              .eq('role', 'guru')
              .order('name', { ascending: true }),
          ]);
        if (hrErr) throw hrErr;
        if (gErr) throw gErr;
        setHomerooms(hrData || []);
        setTeachers(guruData || []);
      }

      if (tab === 'subjects') {
        const { data, error } = await supabase
          .from('report_subjects')
          .select(
            'id, code, name, report_label, subject_group, report_group, report_sort_order, target_grades, kktp, merged_into_subject_id, is_active'
          )
          .order('report_sort_order', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true });
        if (error) throw error;
        setSubjects(data || []);
      }
    } catch (err) {
      showNotice(`Gagal memuat data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTabData(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Simpan Pengaturan Rapor
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const totalWeight =
      Number(settings.weight_slm || 0) +
      Number(settings.weight_sts || 0) +
      Number(settings.weight_sas || 0);

    if (totalWeight !== 100) {
      showNotice(`Total bobot nilai harus 100% (saat ini ${totalWeight}%).`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...settings,
        weight_slm: Number(settings.weight_slm),
        weight_sts: Number(settings.weight_sts),
        weight_sas: Number(settings.weight_sas),
        report_date: settings.report_date || null,
        midterm_report_date: settings.midterm_report_date || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('report_settings')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      showNotice('Pengaturan rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan pengaturan: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Simpan Siswa Manual (users + report_student_profiles)
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (!studentForm.name.trim() || !studentForm.username.trim()) {
      showNotice('Nama dan username/NIS siswa wajib diisi.');
      return;
    }
    if (!studentForm.id && !studentForm.password.trim()) {
      showNotice('Password awal wajib diisi untuk siswa baru.');
      return;
    }

    setSaving(true);
    try {
      let studentUserId = studentForm.id;

      if (!studentUserId) {
        const { data: createdUser, error: uErr } = await supabase
          .from('users')
          .insert({
            name: studentForm.name.trim(),
            username: studentForm.username.trim(),
            password: studentForm.password.trim(),
            role: 'siswa',
            class_name: studentForm.class_name.trim() || null,
          })
          .select('id')
          .single();
        if (uErr) throw uErr;
        studentUserId = createdUser.id;
      } else {
        const userUpdate = {
          name: studentForm.name.trim(),
          username: studentForm.username.trim(),
          class_name: studentForm.class_name.trim() || null,
        };
        if (studentForm.password.trim()) {
          userUpdate.password = studentForm.password.trim();
        }
        const { error: uErr } = await supabase
          .from('users')
          .update(userUpdate)
          .eq('id', studentUserId);
        if (uErr) throw uErr;
      }

      const { error: pErr } = await supabase
        .from('report_student_profiles')
        .upsert(
          {
            student_id: String(studentUserId),
            nis: studentForm.nis.trim() || null,
            nisn: studentForm.nisn.trim() || null,
            gender: studentForm.gender || null,
            birth_place: studentForm.birth_place.trim() || null,
            birth_date: studentForm.birth_date || null,
            father_name: studentForm.father_name.trim() || null,
            mother_name: studentForm.mother_name.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id' }
        );
      if (pErr) throw pErr;

      setStudentForm({
        id: null,
        name: '',
        username: '',
        password: '',
        class_name: studentForm.class_name,
        nis: '',
        nisn: '',
        gender: 'L',
        birth_place: '',
        birth_date: '',
        father_name: '',
        mother_name: '',
      });
      await loadTabData('students');
      showNotice('Data siswa & profil rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan siswa: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Simpan Wali Kelas
  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    if (!homeroomForm.class_name.trim() || !homeroomForm.teacher_name.trim()) {
      showNotice('Nama kelas dan nama wali kelas wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        class_name: homeroomForm.class_name.trim(),
        phase: homeroomForm.phase.trim() || null,
        teacher_id: homeroomForm.teacher_id || homeroomForm.teacher_name.trim(),
        teacher_name: homeroomForm.teacher_name.trim(),
        teacher_nip: homeroomForm.teacher_nip.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (homeroomForm.id) payload.id = homeroomForm.id;

      const { error } = await supabase
        .from('report_homerooms')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setHomeroomForm({
        id: null,
        class_name: '',
        phase: 'Fase E',
        teacher_id: '',
        teacher_name: '',
        teacher_nip: '',
      });
      await loadTabData('homerooms');
      showNotice('Data wali kelas berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan wali kelas: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Simpan Mapel & Mapping Rapor
  const handleSaveSubject = async (e) => {
    e.preventDefault();
    if (!subjectForm.code.trim() || !subjectForm.name.trim()) {
      showNotice('Kode dan nama mapel wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: subjectForm.code.trim(),
        name: subjectForm.name.trim(),
        report_label: subjectForm.report_label.trim() || subjectForm.name.trim(),
        subject_group: subjectForm.subject_group.trim() || 'Umum',
        report_group: subjectForm.report_group.trim() || subjectForm.subject_group.trim() || 'Umum',
        report_sort_order: Number(subjectForm.report_sort_order) || 1,
        target_grades: subjectForm.target_grades.trim() || 'X,XI,XII',
        kktp: Number(subjectForm.kktp) || 75,
        merged_into_subject_id: subjectForm.merged_into_subject_id || null,
        is_active: Boolean(subjectForm.is_active),
      };
      if (subjectForm.id) payload.id = subjectForm.id;

      const { error } = await supabase
        .from('report_subjects')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setSubjectForm({
        id: null,
        code: '',
        name: '',
        report_label: '',
        subject_group: 'Umum',
        report_group: 'Umum',
        report_sort_order: (subjects.length || 0) + 1,
        target_grades: 'X,XI,XII',
        kktp: 75,
        merged_into_subject_id: '',
        is_active: true,
      });
      await loadTabData('subjects');
      showNotice('Mapel & mapping rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan mapel: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Manajemen Rapor (Admin)</h2>
          <p className="text-xs text-gray-500">
            Pengaturan rapor, input siswa manual, wali kelas, dan pemetaan mata pelajaran.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadTabData(activeTab)}
          className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs hover:bg-gray-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {notice && (
        <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          {notice}
        </div>
      )}

      {/* Navigasi Tab */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium ${
                active ? 'bg-slate-900 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PENGATURAN RAPOR */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-3 rounded border p-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium">Nama Sekolah</label>
            <input
              className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm"
              value={settings.school_name || ''}
              onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">NPSN</label>
            <input
              className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm"
              value={settings.npsn || ''}
              onChange={(e) => setSettings({ ...settings, npsn: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Tahun Ajaran & Semester</label>
            <div className="mt-1 flex gap-2">
              <input
                className="w-1/2 rounded border px-2.5 py-1.5 text-sm"
                placeholder="2026/2027"
                value={settings.academic_year || ''}
                onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
              />
              <select
                className="w-1/2 rounded border px-2.5 py-1.5 text-sm"
                value={settings.semester || 'Ganjil'}
                onChange={(e) => setSettings({ ...settings, semester: e.target.value })}
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Kepala Sekolah</label>
            <input
              className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm"
              value={settings.principal_name || ''}
              onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">NIP / NUPTK Kepala Sekolah</label>
            <input
              className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm"
              value={settings.principal_nip || ''}
              onChange={(e) => setSettings({ ...settings, principal_nip: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Tanggal Cetak Rapor & Kota</label>
            <div className="mt-1 flex gap-2">
              <input
                className="w-1/2 rounded border px-2.5 py-1.5 text-sm"
                placeholder="Kota/Kab"
                value={settings.city_name || ''}
                onChange={(e) => setSettings({ ...settings, city_name: e.target.value })}
              />
              <input
                type="date"
                className="w-1/2 rounded border px-2.5 py-1.5 text-sm"
                value={settings.report_date || ''}
                onChange={(e) => setSettings({ ...settings, report_date: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Bobot Nilai (SLM / STS / SAS = 100%)</label>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              <input
                type="number"
                className="rounded border px-2 py-1.5 text-sm"
                placeholder="SLM %"
                value={settings.weight_slm ?? 40}
                onChange={(e) => setSettings({ ...settings, weight_slm: e.target.value })}
              />
              <input
                type="number"
                className="rounded border px-2 py-1.5 text-sm"
                placeholder="STS %"
                value={settings.weight_sts ?? 30}
                onChange={(e) => setSettings({ ...settings, weight_sts: e.target.value })}
              />
              <input
                type="number"
                className="rounded border px-2 py-1.5 text-sm"
                placeholder="SAS %"
                value={settings.weight_sas ?? 30}
                onChange={(e) => setSettings({ ...settings, weight_sas: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Mode Kegiatan Kokurikuler</label>
            <select
              className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm"
              value={settings.cocurricular_mode || 'kokurikuler_2025'}
              onChange={(e) => setSettings({ ...settings, cocurricular_mode: e.target.value })}
            >
              <option value="kokurikuler_2025">Kokurikuler (Mulai TA 2025/2026)</option>
              <option value="p5">Projek P5</option>
            </select>
          </div>

          <div className="flex flex-col justify-center gap-1.5 text-xs">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(settings.allow_teacher_input)}
                onChange={(e) => setSettings({ ...settings, allow_teacher_input: e.target.checked })}
              />
              Buka input nilai Guru Mapel
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(settings.allow_homeroom_input)}
                onChange={(e) => setSettings({ ...settings, allow_homeroom_input: e.target.checked })}
              />
              Buka input Wali Kelas
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(settings.allow_student_download)}
                onChange={(e) => setSettings({ ...settings, allow_student_download: e.target.checked })}
              />
              Izinkan Siswa melihat/unduh rapor
            </label>
          </div>

          <div className="md:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: MASTER SISWA MANUAL */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveStudent} className="grid grid-cols-1 gap-3 rounded border p-4 md:grid-cols-4">
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Lengkap Siswa *"
              value={studentForm.name}
              onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Username Login / NIS *"
              value={studentForm.username}
              onChange={(e) => setStudentForm({ ...studentForm, username: e.target.value })}
            />
            <input
              type="password"
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder={studentForm.id ? 'Password baru (opsional)' : 'Password Awal *'}
              value={studentForm.password}
              onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Kelas (misal: X-A)"
              value={studentForm.class_name}
              onChange={(e) => setStudentForm({ ...studentForm, class_name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="NIS"
              value={studentForm.nis}
              onChange={(e) => setStudentForm({ ...studentForm, nis: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="NISN"
              value={studentForm.nisn}
              onChange={(e) => setStudentForm({ ...studentForm, nisn: e.target.value })}
            />
            <select
              className="rounded border px-2.5 py-1.5 text-sm"
              value={studentForm.gender}
              onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value })}
            >
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Ayah"
              value={studentForm.father_name}
              onChange={(e) => setStudentForm({ ...studentForm, father_name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Ibu"
              value={studentForm.mother_name}
              onChange={(e) => setStudentForm({ ...studentForm, mother_name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Tempat Lahir"
              value={studentForm.birth_place}
              onChange={(e) => setStudentForm({ ...studentForm, birth_place: e.target.value })}
            />
            <input
              type="date"
              className="rounded border px-2.5 py-1.5 text-sm"
              value={studentForm.birth_date}
              onChange={(e) => setStudentForm({ ...studentForm, birth_date: e.target.value })}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                {studentForm.id ? 'Update Siswa' : 'Tambah Siswa'}
              </button>
              {studentForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setStudentForm({
                      id: null,
                      name: '',
                      username: '',
                      password: '',
                      class_name: '',
                      nis: '',
                      nisn: '',
                      gender: 'L',
                      birth_place: '',
                      birth_date: '',
                      father_name: '',
                      mother_name: '',
                    })
                  }
                  className="rounded border px-2.5 py-1.5 text-xs"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="overflow-x-auto rounded border">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50">
                <tr>
                  <th className="p-2">Nama</th>
                  <th className="p-2">Username</th>
                  <th className="p-2">Kelas</th>
                  <th className="p-2">NIS / NISN</th>
                  <th className="p-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id} className="border-t">
                    <td className="p-2 font-medium">{s.name}</td>
                    <td className="p-2">{s.username}</td>
                    <td className="p-2">{s.class_name || '-'}</td>
                    <td className="p-2">
                      {s.profile?.nis || '-'} / {s.profile?.nisn || '-'}
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStudentForm({
                            id: s.id,
                            name: s.name || '',
                            username: s.username || '',
                            password: '',
                            class_name: s.class_name || '',
                            nis: s.profile?.nis || '',
                            nisn: s.profile?.nisn || '',
                            gender: s.profile?.gender || 'L',
                            birth_place: s.profile?.birth_place || '',
                            birth_date: s.profile?.birth_date || '',
                            father_name: s.profile?.father_name || '',
                            mother_name: s.profile?.mother_name || '',
                          })
                        }
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!students.length && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-gray-500">
                      Belum ada data siswa.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WALI KELAS */}
      {activeTab === 'homerooms' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveHomeroom} className="grid grid-cols-1 gap-3 rounded border p-4 md:grid-cols-5">
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Kelas (misal: X-A) *"
              value={homeroomForm.class_name}
              onChange={(e) => setHomeroomForm({ ...homeroomForm, class_name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Fase (Fase E / F)"
              value={homeroomForm.phase}
              onChange={(e) => setHomeroomForm({ ...homeroomForm, phase: e.target.value })}
            />
            <select
              className="rounded border px-2.5 py-1.5 text-sm"
              value={homeroomForm.teacher_id}
              onChange={(e) => {
                const selected = teachers.find((t) => String(t.id) === e.target.value);
                setHomeroomForm({
                  ...homeroomForm,
                  teacher_id: e.target.value,
                  teacher_name: selected ? selected.name : homeroomForm.teacher_name,
                });
              }}
            >
              <option value="">-- Pilih Akun Guru --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Wali Kelas *"
              value={homeroomForm.teacher_name}
              onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_name: e.target.value })}
            />
            <div className="flex gap-2">
              <input
                className="w-full rounded border px-2.5 py-1.5 text-sm"
                placeholder="NIP/NIY (opsional)"
                value={homeroomForm.teacher_nip}
                onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_nip: e.target.value })}
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Simpan
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded border">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50">
                <tr>
                  <th className="p-2">Kelas</th>
                  <th className="p-2">Fase</th>
                  <th className="p-2">Wali Kelas</th>
                  <th className="p-2">NIP/NIY</th>
                  <th className="p-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {homerooms.map((hr) => (
                  <tr key={hr.id} className="border-t">
                    <td className="p-2 font-medium">{hr.class_name}</td>
                    <td className="p-2">{hr.phase || '-'}</td>
                    <td className="p-2">{hr.teacher_name}</td>
                    <td className="p-2">{hr.teacher_nip || '-'}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => setHomeroomForm(hr)}
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MAPEL & MAPPING RAPOR */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveSubject} className="grid grid-cols-1 gap-3 rounded border p-4 md:grid-cols-4">
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Kode Mapel (misal: KIM-X) *"
              value={subjectForm.code}
              onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Nama Mapel Asli (misal: Kimia) *"
              value={subjectForm.name}
              onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Label di Rapor (opsional)"
              value={subjectForm.report_label}
              onChange={(e) => setSubjectForm({ ...subjectForm, report_label: e.target.value })}
            />
            <input
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Kelompok Rapor (Umum / Pilihan)"
              value={subjectForm.report_group}
              onChange={(e) => setSubjectForm({ ...subjectForm, report_group: e.target.value })}
            />
            <input
              type="number"
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="Urutan Cetak Rapor"
              value={subjectForm.report_sort_order}
              onChange={(e) => setSubjectForm({ ...subjectForm, report_sort_order: e.target.value })}
            />
            <input
              type="number"
              className="rounded border px-2.5 py-1.5 text-sm"
              placeholder="KKTP (misal: 75)"
              value={subjectForm.kktp}
              onChange={(e) => setSubjectForm({ ...subjectForm, kktp: e.target.value })}
            />
            <select
              className="rounded border px-2.5 py-1.5 text-sm"
              value={subjectForm.merged_into_subject_id || ''}
              onChange={(e) =>
                setSubjectForm({ ...subjectForm, merged_into_subject_id: e.target.value })
              }
            >
              <option value="">Tidak Digabung (Tampil Sendiri)</option>
              {subjects
                .filter((s) => s.id !== subjectForm.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    Gabungkan ke: {s.report_label || s.name}
                  </option>
                ))}
            </select>
            <button
              type="submit"
              disabled={saving}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              {subjectForm.id ? 'Update Mapel' : 'Simpan Mapel'}
            </button>
          </form>

          <div className="overflow-x-auto rounded border">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50">
                <tr>
                  <th className="p-2">Urut</th>
                  <th className="p-2">Kode</th>
                  <th className="p-2">Mapel</th>
                  <th className="p-2">Label Rapor</th>
                  <th className="p-2">Kelompok</th>
                  <th className="p-2">KKTP</th>
                  <th className="p-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((subj) => (
                  <tr key={subj.id} className="border-t">
                    <td className="p-2">{subj.report_sort_order ?? '-'}</td>
                    <td className="p-2">{subj.code}</td>
                    <td className="p-2 font-medium">{subj.name}</td>
                    <td className="p-2">{subj.report_label || subj.name}</td>
                    <td className="p-2">{subj.report_group || subj.subject_group}</td>
                    <td className="p-2">{subj.kktp ?? 75}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => setSubjectForm(subj)}
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
