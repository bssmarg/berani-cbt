import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient'; // sesuaikan path client Anda

const INITIAL_SETTINGS = {
  id: null,
  school_name: '',
  npsn: '',
  address: '',
  village: '',
  district: '',
  city: '',
  province: '',
  website: '',
  email: '',
  principal_name: '',
  principal_nip: '',
  academic_year: '2026/2027',
  semester: 'ganjil',
  issue_place: '',
  issue_date: '',
  is_active: true,
};

const INITIAL_HOMEROOM = {
  id: null,
  name: '',
  grade_level: 10,
  phase: 'E',
  academic_year: '2026/2027',
  semester: 'ganjil',
  homeroom_teacher_id: '',
};

const INITIAL_STUDENT = {
  id: null,
  homeroom_id: '',
  nis: '',
  nisn: '',
  full_name: '',
  gender: 'L',
  birth_place: '',
  birth_date: '',
  religion: 'Islam',
  address: '',
  father_name: '',
  mother_name: '',
  parent_occupation: '',
  parent_address: '',
  previous_school: '',
  accepted_date: '',
  photo_url: '',
};

const INITIAL_SUBJECT = {
  id: null,
  homeroom_id: '',
  name: '',
  teacher_id: '',
  sort_order: 1,
};

export default function OperatorReportPage() {
  const [activeTab, setActiveTab] = useState('settings');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  // Master data
  const [teachers, setTeachers] = useState([]);
  const [settingsForm, setSettingsForm] = useState(INITIAL_SETTINGS);
  const [homerooms, setHomerooms] = useState([]);
  const [homeroomForm, setHomeroomForm] = useState(INITIAL_HOMEROOM);

  const [selectedHomeroomId, setSelectedHomeroomId] = useState('');
  const [students, setStudents] = useState([]);
  const [studentForm, setStudentForm] = useState(INITIAL_STUDENT);

  const [subjects, setSubjects] = useState([]);
  const [subjectForm, setSubjectForm] = useState(INITIAL_SUBJECT);

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const [{ data: usersData }, { data: settingsData }, { data: roomsData }] =
        await Promise.all([
          supabase.from('users').select('id, full_name, email, role').order('full_name'),
          supabase
            .from('report_settings')
            .select('*')
            .order('is_active', { ascending: false })
            .order('updated_at', { ascending: false })
            .limit(1),
          supabase
            .from('report_homerooms')
            .select('*')
            .order('grade_level')
            .order('name'),
        ]);

      setTeachers(usersData || []);

      if (settingsData && settingsData.length > 0) {
        const s = settingsData[0];
        setSettingsForm({
          ...INITIAL_SETTINGS,
          ...s,
          issue_date: s.issue_date || '',
        });
        setHomeroomForm((prev) => ({
          ...prev,
          academic_year: s.academic_year,
          semester: s.semester,
        }));
      }

      const roomList = roomsData || [];
      setHomerooms(roomList);

      const defaultRoomId = selectedHomeroomId || roomList[0]?.id || '';
      setSelectedHomeroomId(defaultRoomId);
      setStudentForm((prev) => ({ ...prev, homeroom_id: prev.homeroom_id || defaultRoomId }));
      setSubjectForm((prev) => ({ ...prev, homeroom_id: prev.homeroom_id || defaultRoomId }));
    } catch (err) {
      showNotice(`Gagal memuat data awal: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const fetchHomeroomChildren = async (roomId) => {
    if (!roomId) {
      setStudents([]);
      setSubjects([]);
      return;
    }
    const [{ data: studentRows }, { data: subjectRows }] = await Promise.all([
      supabase
        .from('report_student_profiles')
        .select('*')
        .eq('homeroom_id', roomId)
        .order('full_name'),
      supabase
        .from('report_subjects')
        .select('*')
        .eq('homeroom_id', roomId)
        .order('sort_order')
        .order('name'),
    ]);
    setStudents(studentRows || []);
    setSubjects(subjectRows || []);
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    fetchHomeroomChildren(selectedHomeroomId);
    setStudentForm((prev) => ({ ...prev, homeroom_id: selectedHomeroomId || '' }));
    setSubjectForm((prev) => ({ ...prev, homeroom_id: selectedHomeroomId || '' }));
  }, [selectedHomeroomId]);

  // 1. Simpan Pengaturan Sekolah & Periode
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        ...settingsForm,
        issue_date: settingsForm.issue_date || null,
        is_active: true,
        updated_at: new Date().toISOString(),
      };

      if (settingsForm.id) {
        const { error } = await supabase
          .from('report_settings')
          .update(payload)
          .eq('id', settingsForm.id);
        if (error) throw error;
      } else {
        const { id, ...insertPayload } = payload;
        const { data, error } = await supabase
          .from('report_settings')
          .insert(insertPayload)
          .select()
          .single();
        if (error) throw error;
        setSettingsForm((prev) => ({ ...prev, id: data.id }));
      }

      showNotice('Pengaturan sekolah & periode rapor berhasil disimpan.');
      await fetchInitialData();
    } catch (err) {
      showNotice(`Gagal menyimpan pengaturan: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // 2. Simpan / Edit Rombel
  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    if (!homeroomForm.name.trim()) return;
    setLoading(true);
    try {
      const payload = {
        name: homeroomForm.name.trim(),
        grade_level: Number(homeroomForm.grade_level),
        phase: homeroomForm.phase,
        academic_year: homeroomForm.academic_year.trim(),
        semester: homeroomForm.semester,
        homeroom_teacher_id: homeroomForm.homeroom_teacher_id || null,
      };

      if (homeroomForm.id) {
        const { error } = await supabase
          .from('report_homerooms')
          .update(payload)
          .eq('id', homeroomForm.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('report_homerooms').insert(payload);
        if (error) throw error;
      }

      setHomeroomForm({
        ...INITIAL_HOMEROOM,
        academic_year: settingsForm.academic_year,
        semester: settingsForm.semester,
      });
      showNotice('Data rombel berhasil disimpan.');
      await fetchInitialData();
    } catch (err) {
      showNotice(`Gagal menyimpan rombel: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // 3. Simpan / Edit Profil Siswa
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (!studentForm.full_name.trim() || !studentForm.homeroom_id) return;
    setLoading(true);
    try {
      const payload = {
        ...studentForm,
        full_name: studentForm.full_name.trim(),
        birth_date: studentForm.birth_date || null,
        accepted_date: studentForm.accepted_date || null,
      };

      if (studentForm.id) {
        const { error } = await supabase
          .from('report_student_profiles')
          .update(payload)
          .eq('id', studentForm.id);
        if (error) throw error;
      } else {
        const { id, ...insertPayload } = payload;
        const { error } = await supabase
          .from('report_student_profiles')
          .insert(insertPayload);
        if (error) throw error;
      }

      setStudentForm({ ...INITIAL_STUDENT, homeroom_id: selectedHomeroomId });
      showNotice('Data siswa berhasil disimpan.');
      await fetchHomeroomChildren(selectedHomeroomId);
    } catch (err) {
      showNotice(`Gagal menyimpan siswa: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // 4. Simpan / Edit Mata Pelajaran
  const handleSaveSubject = async (e) => {
    e.preventDefault();
    if (!subjectForm.name.trim() || !subjectForm.homeroom_id) return;
    setLoading(true);
    try {
      const payload = {
        homeroom_id: subjectForm.homeroom_id,
        name: subjectForm.name.trim(),
        teacher_id: subjectForm.teacher_id || null,
        sort_order: Number(subjectForm.sort_order) || 1,
      };

      if (subjectForm.id) {
        const { error } = await supabase
          .from('report_subjects')
          .update(payload)
          .eq('id', subjectForm.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('report_subjects').insert(payload);
        if (error) throw error;
      }

      setSubjectForm({
        ...INITIAL_SUBJECT,
        homeroom_id: selectedHomeroomId,
        sort_order: subjects.length + 1,
      });
      showNotice('Data mata pelajaran berhasil disimpan.');
      await fetchHomeroomChildren(selectedHomeroomId);
    } catch (err) {
      showNotice(`Gagal menyimpan mapel: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteRow = async (table, id, refreshFn) => {
    if (!window.confirm('Yakin ingin menghapus data ini?')) return;
    setLoading(true);
    try {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw error;
      showNotice('Data berhasil dihapus.');
      await refreshFn();
    } catch (err) {
      showNotice(`Gagal menghapus data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const teacherNameById = (id) =>
    teachers.find((t) => t.id === id)?.full_name || '-';

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">Panel Operator Rapor</h1>
          <p className="text-sm text-gray-600">
            Periode Aktif: <strong>{settingsForm.academic_year}</strong> ({settingsForm.semester})
          </p>
        </div>
        {notice && (
          <div className="px-3 py-2 text-sm rounded bg-blue-50 border border-blue-200 text-blue-800">
            {notice}
          </div>
        )}
      </div>

      {/* Navigasi Tab */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'settings', label: '1. Sekolah & Periode' },
          { key: 'homerooms', label: '2. Rombel' },
          { key: 'students', label: '3. Data Siswa' },
          { key: 'subjects', label: '4. Mata Pelajaran' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded text-sm font-medium border ${
              activeTab === tab.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PENGATURAN SEKOLAH & PERIODE */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="bg-white border rounded p-5 space-y-4">
          <h2 className="text-lg font-semibold">Identitas Satuan Pendidikan & Periode Rapor</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Nama Sekolah *</label>
              <input
                required
                value={settingsForm.school_name}
                onChange={(e) => setSettingsForm({ ...settingsForm, school_name: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">NPSN</label>
              <input
                value={settingsForm.npsn}
                onChange={(e) => setSettingsForm({ ...settingsForm, npsn: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tahun Ajaran *</label>
              <input
                required
                placeholder="2026/2027"
                value={settingsForm.academic_year}
                onChange={(e) => setSettingsForm({ ...settingsForm, academic_year: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Semester *</label>
              <select
                value={settingsForm.semester}
                onChange={(e) => setSettingsForm({ ...settingsForm, semester: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              >
                <option value="ganjil">Ganjil</option>
                <option value="genap">Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nama Kepala Sekolah</label>
              <input
                value={settingsForm.principal_name}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, principal_name: e.target.value })
                }
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">NIP Kepala Sekolah</label>
              <input
                value={settingsForm.principal_nip}
                onChange={(e) => setSettingsForm({ ...settingsForm, principal_nip: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tempat Terbit Rapor</label>
              <input
                value={settingsForm.issue_place}
                onChange={(e) => setSettingsForm({ ...settingsForm, issue_place: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tanggal Pembagian Rapor</label>
              <input
                type="date"
                value={settingsForm.issue_date}
                onChange={(e) => setSettingsForm({ ...settingsForm, issue_date: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Alamat Sekolah</label>
              <input
                value={settingsForm.address}
                onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 rounded bg-slate-900 text-white text-sm font-medium disabled:opacity-50"
          >
            Simpan Pengaturan
          </button>
        </form>
      )}

      {/* TAB 2: ROMBEL */}
      {activeTab === 'homerooms' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveHomeroom} className="bg-white border rounded p-5 space-y-4">
            <h2 className="text-lg font-semibold">
              {homeroomForm.id ? 'Edit Rombel' : 'Tambah Rombel'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Nama Rombel *</label>
                <input
                  required
                  placeholder="Contoh: X-1 atau XI IPA 1"
                  value={homeroomForm.name}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, name: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tingkat Kelas</label>
                <select
                  value={homeroomForm.grade_level}
                  onChange={(e) => {
                    const lvl = Number(e.target.value);
                    setHomeroomForm({
                      ...homeroomForm,
                      grade_level: lvl,
                      phase: lvl === 10 ? 'E' : 'F',
                    });
                  }}
                  className="w-full border rounded px-3 py-2 text-sm"
                >
                  <option value={10}>Kelas 10 (Fase E)</option>
                  <option value={11}>Kelas 11 (Fase F)</option>
                  <option value={12}>Kelas 12 (Fase F)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Wali Kelas</label>
                <select
                  value={homeroomForm.homeroom_teacher_id}
                  onChange={(e) =>
                    setHomeroomForm({ ...homeroomForm, homeroom_teacher_id: e.target.value })
                  }
                  className="w-full border rounded px-3 py-2 text-sm"
                >
                  <option value="">-- Pilih Wali Kelas --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name || t.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tahun Ajaran & Semester</label>
                <div className="flex gap-2">
                  <input
                    value={homeroomForm.academic_year}
                    onChange={(e) =>
                      setHomeroomForm({ ...homeroomForm, academic_year: e.target.value })
                    }
                    className="w-2/3 border rounded px-2 py-2 text-sm"
                  />
                  <select
                    value={homeroomForm.semester}
                    onChange={(e) =>
                      setHomeroomForm({ ...homeroomForm, semester: e.target.value })
                    }
                    className="w-1/3 border rounded px-2 py-2 text-sm"
                  >
                    <option value="ganjil">Ganjil</option>
                    <option value="genap">Genap</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded bg-slate-900 text-white text-sm font-medium"
              >
                {homeroomForm.id ? 'Update Rombel' : 'Tambah Rombel'}
              </button>
              {homeroomForm.id && (
                <button
                  type="button"
                  onClick={() => setHomeroomForm(INITIAL_HOMEROOM)}
                  className="px-4 py-2 rounded border text-sm"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="bg-white border rounded overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3">Rombel</th>
                  <th className="p-3">Kelas / Fase</th>
                  <th className="p-3">Periode</th>
                  <th className="p-3">Wali Kelas</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {homerooms.map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="p-3 font-medium">{r.name}</td>
                    <td className="p-3">
                      Kelas {r.grade_level} (Fase {r.phase})
                    </td>
                    <td className="p-3">
                      {r.academic_year} - {r.semester}
                    </td>
                    <td className="p-3">{teacherNameById(r.homeroom_teacher_id)}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setHomeroomForm(r)}
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteRow('report_homerooms', r.id, fetchInitialData)
                        }
                        className="text-red-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DATA SISWA */}
      {activeTab === 'students' && (
        <div className="space-y-5">
          <div className="bg-white border rounded p-4 flex flex-wrap items-center gap-3">
            <label className="text-sm font-medium">Pilih Rombel:</label>
            <select
              value={selectedHomeroomId}
              onChange={(e) => setSelectedHomeroomId(e.target.value)}
              className="border rounded px-3 py-2 text-sm"
            >
              {homerooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.academic_year} {r.semester})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSaveStudent} className="bg-white border rounded p-5 space-y-4">
            <h2 className="text-lg font-semibold">
              {studentForm.id ? 'Edit Biodata Siswa' : 'Tambah Siswa ke Rombel'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Nama Lengkap *</label>
                <input
                  required
                  value={studentForm.full_name}
                  onChange={(e) => setStudentForm({ ...studentForm, full_name: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">NIS</label>
                <input
                  value={studentForm.nis}
                  onChange={(e) => setStudentForm({ ...studentForm, nis: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">NISN</label>
                <input
                  value={studentForm.nisn}
                  onChange={(e) => setStudentForm({ ...studentForm, nisn: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Jenis Kelamin</label>
                <select
                  value={studentForm.gender}
                  onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tempat Lahir</label>
                <input
                  value={studentForm.birth_place}
                  onChange={(e) => setStudentForm({ ...studentForm, birth_place: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={studentForm.birth_date}
                  onChange={(e) => setStudentForm({ ...studentForm, birth_date: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nama Ayah</label>
                <input
                  value={studentForm.father_name}
                  onChange={(e) => setStudentForm({ ...studentForm, father_name: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nama Ibu</label>
                <input
                  value={studentForm.mother_name}
                  onChange={(e) => setStudentForm({ ...studentForm, mother_name: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || !selectedHomeroomId}
                className="px-4 py-2 rounded bg-slate-900 text-white text-sm font-medium"
              >
                {studentForm.id ? 'Update Siswa' : 'Simpan Siswa'}
              </button>
              {studentForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setStudentForm({ ...INITIAL_STUDENT, homeroom_id: selectedHomeroomId })
                  }
                  className="px-4 py-2 rounded border text-sm"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="bg-white border rounded overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3">NIS / NISN</th>
                  <th className="p-3">Nama Siswa</th>
                  <th className="p-3">JK</th>
                  <th className="p-3">Orang Tua</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st) => (
                  <tr key={st.id} className="border-b">
                    <td className="p-3">
                      {st.nis || '-'} / {st.nisn || '-'}
                    </td>
                    <td className="p-3 font-medium">{st.full_name}</td>
                    <td className="p-3">{st.gender}</td>
                    <td className="p-3">
                      {st.father_name || '-'} / {st.mother_name || '-'}
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStudentForm({
                            ...INITIAL_STUDENT,
                            ...st,
                            birth_date: st.birth_date || '',
                            accepted_date: st.accepted_date || '',
                          })
                        }
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteRow('report_student_profiles', st.id, () =>
                            fetchHomeroomChildren(selectedHomeroomId)
                          )
                        }
                        className="text-red-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MATA PELAJARAN */}
      {activeTab === 'subjects' && (
        <div className="space-y-5">
          <div className="bg-white border rounded p-4 flex flex-wrap items-center gap-3">
            <label className="text-sm font-medium">Pilih Rombel:</label>
            <select
              value={selectedHomeroomId}
              onChange={(e) => setSelectedHomeroomId(e.target.value)}
              className="border rounded px-3 py-2 text-sm"
            >
              {homerooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.academic_year} {r.semester})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSaveSubject} className="bg-white border rounded p-5 space-y-4">
            <h2 className="text-lg font-semibold">
              {subjectForm.id ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Nama Mata Pelajaran *</label>
                <input
                  required
                  placeholder="Contoh: Kimia atau Informatika"
                  value={subjectForm.name}
                  onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Guru Pengampu</label>
                <select
                  value={subjectForm.teacher_id}
                  onChange={(e) => setSubjectForm({ ...subjectForm, teacher_id: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                >
                  <option value="">-- Pilih Guru Mapel --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name || t.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Urutan Cetak di Rapor</label>
                <input
                  type="number"
                  min={1}
                  value={subjectForm.sort_order}
                  onChange={(e) => setSubjectForm({ ...subjectForm, sort_order: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || !selectedHomeroomId}
                className="px-4 py-2 rounded bg-slate-900 text-white text-sm font-medium"
              >
                {subjectForm.id ? 'Update Mapel' : 'Tambah Mapel'}
              </button>
              {subjectForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setSubjectForm({
                      ...INITIAL_SUBJECT,
                      homeroom_id: selectedHomeroomId,
                      sort_order: subjects.length + 1,
                    })
                  }
                  className="px-4 py-2 rounded border text-sm"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="bg-white border rounded overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-3">Urutan</th>
                  <th className="p-3">Mata Pelajaran</th>
                  <th className="p-3">Guru Pengampu</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((sub) => (
                  <tr key={sub.id} className="border-b">
                    <td className="p-3">{sub.sort_order}</td>
                    <td className="p-3 font-medium">{sub.name}</td>
                    <td className="p-3">{teacherNameById(sub.teacher_id)}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setSubjectForm(sub)}
                        className="text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteRow('report_subjects', sub.id, () =>
                            fetchHomeroomChildren(selectedHomeroomId)
                          )
                        }
                        className="text-red-600 hover:underline"
                      >
                        Hapus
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
