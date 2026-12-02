import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Plus,
  Edit3,
  Trash2,
  X,
  Clock,
  BookOpen,
  Users,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const EMPTY_SCHEDULE = {
  id: null,
  title: '',
  subject: '',
  target_class: '',
  exam_date: '',
  start_time: '08:00',
  end_time: '09:30',
  notes: '',
};

export default function AdminScheduleSection({
  schedules = [],
  exams = [],
  refreshData,
  showToast,
}) {
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [formData, setFormData] = useState(EMPTY_SCHEDULE);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const sortedSchedules = useMemo(() => {
    return [...schedules].sort((a, b) => {
      const dateA = `${a.exam_date || ''} ${a.start_time || ''}`;
      const dateB = `${b.exam_date || ''} ${b.start_time || ''}`;
      return dateA.localeCompare(dateB);
    });
  }, [schedules]);

  const handleToggleForm = () => {
    if (showScheduleForm) {
      setShowScheduleForm(false);
      setFormData(EMPTY_SCHEDULE);
    } else {
      setFormData(EMPTY_SCHEDULE);
      setShowScheduleForm(true);
    }
  };

  const handleEditSchedule = (item) => {
    setFormData({
      id: item.id,
      title: item.title || '',
      subject: item.subject || '',
      target_class: item.target_class || '',
      exam_date: item.exam_date || '',
      start_time: item.start_time || '08:00',
      end_time: item.end_time || '09:30',
      notes: item.notes || '',
    });
    setShowScheduleForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFillFromExam = (examId) => {
    const picked = exams.find((ex) => String(ex.id) === String(examId));
    if (!picked) return;
    setFormData((prev) => ({
      ...prev,
      title: picked.title || prev.title,
      subject: picked.subject || prev.subject,
      target_class: picked.target_class || prev.target_class,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!String(formData.subject || '').trim() && !String(formData.title || '').trim()) {
      showToast('Isi judul ujian atau mata pelajaran terlebih dahulu.', 'error');
      return;
    }
    if (!String(formData.target_class || '').trim()) {
      showToast('Target kelas wajib diisi.', 'error');
      return;
    }
    if (!String(formData.exam_date || '').trim()) {
      showToast('Tanggal ujian wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: String(formData.title || formData.subject || '').trim(),
        subject: String(formData.subject || formData.title || '').trim(),
        target_class: String(formData.target_class || '').trim().toUpperCase(),
        exam_date: formData.exam_date,
        start_time: formData.start_time || '08:00',
        end_time: formData.end_time || '09:30',
        notes: String(formData.notes || '').trim(),
      };

      if (formData.id) {
        const { error } = await supabase
          .from('exam_schedules')
          .update(payload)
          .eq('id', formData.id);
        if (error) {
          showToast(`Gagal memperbarui jadwal: ${error.message}`, 'error');
          return;
        }
        showToast('Jadwal ujian berhasil diperbarui!');
      } else {
        const { error } = await supabase
          .from('exam_schedules')
          .insert([payload]);
        if (error) {
          showToast(`Gagal menyimpan jadwal: ${error.message}`, 'error');
          return;
        }
        showToast('Jadwal ujian baru berhasil ditambahkan!');
      }

      setFormData(EMPTY_SCHEDULE);
      setShowScheduleForm(false);
      if (refreshData) await refreshData();
    } catch (err) {
      showToast(`Terjadi kesalahan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (item) => {
    if (!item?.id) return;
    if (!window.confirm(`Hapus jadwal "${item.title || item.subject}" (${item.target_class})?`)) {
      return;
    }
    setDeletingId(item.id);
    try {
      const { error } = await supabase
        .from('exam_schedules')
        .delete()
        .eq('id', item.id);
      if (error) {
        showToast(`Gagal menghapus jadwal: ${error.message}`, 'error');
      } else {
        showToast('Jadwal ujian berhasil dihapus.');
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Ringkas + Tombol Toggle Form di Atas */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-slate-800 text-sm sm:text-base truncate">
              Jadwal Ujian ({sortedSchedules.length})
            </h2>
            <p className="text-xs text-slate-500 truncate">
              Daftar jadwal tampil langsung di atas; buka form hanya saat menambah atau mengubah jadwal.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleForm}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 ${
            showScheduleForm
              ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
          }`}
        >
          {showScheduleForm ? (
            <>
              <X className="w-3.5 h-3.5" />
              <span>Tutup Form</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Jadwal</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Form Input Jadwal (Tertutup Default, Muncul Saat Diklik) */}
      {showScheduleForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-indigo-200 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="font-bold text-slate-800 text-sm">
              {formData.id ? 'Edit Jadwal Ujian' : 'Tambah Jadwal Ujian Baru'}
            </h3>
            {exams.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => handleFillFromExam(e.target.value)}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 outline-none focus:border-indigo-500"
              >
                <option value="">-- Isi otomatis dari paket ujian --</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.target_class})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Judul Ujian
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData((f) => ({ ...f, title: e.target.value }))}
                placeholder="Contoh: PTS Semester Ganjil"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={formData.subject}
                onChange={(e) => setFormData((f) => ({ ...f, subject: e.target.value }))}
                placeholder="Contoh: IPA / Kimia"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Target Kelas
              </label>
              <input
                type="text"
                value={formData.target_class}
                onChange={(e) => setFormData((f) => ({ ...f, target_class: e.target.value }))}
                placeholder="Contoh: 8A"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm uppercase outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Ujian
              </label>
              <input
                type="date"
                value={formData.exam_date}
                onChange={(e) => setFormData((f) => ({ ...f, exam_date: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jam Mulai
              </label>
              <input
                type="time"
                value={formData.start_time}
                onChange={(e) => setFormData((f) => ({ ...f, start_time: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jam Selesai
              </label>
              <input
                type="time"
                value={formData.end_time}
                onChange={(e) => setFormData((f) => ({ ...f, end_time: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Catatan Pengawas (Opsional)
            </label>
            <input
              type="text"
              value={formData.notes}
              onChange={(e) => setFormData((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Contoh: Hadir 15 menit sebelum mulai"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleToggleForm}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white shadow-xs transition"
            >
              {saving ? 'Menyimpan...' : formData.id ? 'Simpan Perubahan' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      )}

      {/* Daftar Jadwal Ujian Langsung Terlihat */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {sortedSchedules.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            Belum ada jadwal ujian. Klik tombol <strong>+ Buat Jadwal</strong> di atas untuk menambahkan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Tanggal & Jam</th>
                  <th className="px-4 py-3">Ujian / Mapel</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedSchedules.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{item.exam_date || '-'}</div>
                      <div className="text-[11px] font-mono text-slate-500 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>
                          {item.start_time || '-'}
                          {item.end_time ? ` - ${item.end_time}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">
                        {item.title || item.subject || '-'}
                      </div>
                      <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        <BookOpen className="w-3 h-3" />
                        <span>{item.subject || '-'}</span>
                        {item.notes ? ` • ${item.notes}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>{item.target_class || '-'}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEditSchedule(item)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 transition"
                          aria-label="Edit Jadwal"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteSchedule(item)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition"
                          aria-label="Hapus Jadwal"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
