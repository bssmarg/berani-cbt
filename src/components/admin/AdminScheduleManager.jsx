import React, { useState } from 'react';
import { CalendarDays, Printer, Trash2, Edit2, PlusCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function AdminScheduleManager({ schedules = [], users = [], exams = [], refreshData, showToast }) {
  const teachers = users.filter((u) => u.role === 'guru');
  const [editingId, setEditingId] = useState(null);
  const [examDate, setExamDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [targetClasses, setTargetClasses] = useState('VII-A, VII-B, VIII-A, IX-A');
  const [notes, setNotes] = useState('Peserta wajib hadir 15 menit sebelum ujian dimulai.');
  const [slots, setSlots] = useState([
    {
      id: `slot_${Date.now()}_1`,
      session_label: 'Sesi 1',
      start_time: '07:30',
      end_time: '09:00',
      subject: '',
      proctor_id: '',
      proctor_name: '',
      exam_id: '',
    },
    {
      id: `slot_${Date.now()}_2`,
      session_label: 'Sesi 2',
      start_time: '09:30',
      end_time: '11:00',
      subject: '',
      proctor_id: '',
      proctor_name: '',
      exam_id: '',
    },
  ]);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setExamDate(new Date().toISOString().split('T')[0]);
    setTargetClasses('VII-A, VII-B, VIII-A, IX-A');
    setNotes('Peserta wajib hadir 15 menit sebelum ujian dimulai.');
    setSlots([
      {
        id: `slot_${Date.now()}_1`,
        session_label: 'Sesi 1',
        start_time: '07:30',
        end_time: '09:00',
        subject: '',
        proctor_id: '',
        proctor_name: '',
        exam_id: '',
      },
      {
        id: `slot_${Date.now()}_2`,
        session_label: 'Sesi 2',
        start_time: '09:30',
        end_time: '11:00',
        subject: '',
        proctor_id: '',
        proctor_name: '',
        exam_id: '',
      },
    ]);
  };

  const handleEditSchedule = (sched) => {
    setEditingId(sched.id);
    setExamDate(sched.exam_date || '');
    setTargetClasses(sched.target_classes || '');
    setNotes(sched.notes || '');
    setSlots(
      Array.isArray(sched.slots) && sched.slots.length > 0
        ? sched.slots
        : [
            {
              id: `slot_${Date.now()}_1`,
              session_label: 'Sesi 1',
              start_time: '07:30',
              end_time: '09:00',
              subject: '',
              proctor_id: '',
              proctor_name: '',
              exam_id: '',
            },
          ]
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddSlot = () => {
    const nextNum = slots.length + 1;
    setSlots((prev) => [
      ...prev,
      {
        id: `slot_${Date.now()}_${nextNum}`,
        session_label: `Sesi ${nextNum}`,
        start_time: '11:30',
        end_time: '13:00',
        subject: '',
        proctor_id: '',
        proctor_name: '',
        exam_id: '',
      },
    ]);
  };

  const handleRemoveSlot = (idx) => {
    if (slots.length <= 1) return;
    setSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateSlot = (idx, field, value) => {
    setSlots((prev) =>
      prev.map((sl, i) => {
        if (i !== idx) return sl;
        if (field === 'proctor_id') {
          const foundTeacher = teachers.find((t) => t.id === value);
          return {
            ...sl,
            proctor_id: value,
            proctor_name: foundTeacher ? foundTeacher.name : '',
          };
        }
        if (field === 'exam_id') {
          const foundExam = exams.find((e) => e.id === value);
          return {
            ...sl,
            exam_id: value,
            subject: foundExam && !sl.subject ? foundExam.subject : sl.subject,
          };
        }
        return { ...sl, [field]: value };
      })
    );
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    if (!examDate) {
      showToast('Tanggal ujian wajib diisi.', 'error');
      return;
    }
    const cleanSlots = slots.filter((s) => s.subject.trim() !== '');
    if (cleanSlots.length === 0) {
      showToast('Minimal isi 1 sesi mata pelajaran ujian.', 'error');
      return;
    }

    setSaving(true);
    const payload = {
      exam_date: examDate,
      target_classes: targetClasses.trim().toUpperCase(),
      notes: notes.trim(),
      slots: cleanSlots,
    };

    if (editingId) {
      const { error } = await supabase.from('exam_schedules').update(payload).eq('id', editingId);
      setSaving(false);
      if (error) {
        showToast(`Gagal memperbarui jadwal: ${error.message}`, 'error');
      } else {
        showToast('Jadwal ujian berhasil diperbarui!');
        resetForm();
        refreshData();
      }
    } else {
      const { error } = await supabase.from('exam_schedules').insert([payload]);
      setSaving(false);
      if (error) {
        showToast(`Gagal menyimpan jadwal: ${error.message}`, 'error');
      } else {
        showToast('Jadwal ujian baru berhasil diterbitkan ke Guru & Siswa!');
        resetForm();
        refreshData();
      }
    }
  };

  const handleDeleteSchedule = async (id) => {
    if (!window.confirm('Hapus jadwal ujian pada tanggal ini?')) return;
    const { error } = await supabase.from('exam_schedules').delete().eq('id', id);
    if (!error) {
      showToast('Jadwal ujian berhasil dihapus.');
      if (editingId === id) resetForm();
      refreshData();
    }
  };

  const handlePrintAllSchedules = () => {
    if (schedules.length === 0) {
      showToast('Belum ada jadwal ujian untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak jadwal.', 'error');
      return;
    }

    const sortedSchedules = [...schedules].sort((a, b) => a.exam_date.localeCompare(b.exam_date));
    const rowsHtml = sortedSchedules
      .map((sched) => {
        const formattedDate = new Date(`${sched.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        const slotList = sched.slots || [];
        return slotList
          .map(
            (sl, idx) => `
          <tr>
            ${
              idx === 0
                ? `<td rowspan="${slotList.length}" style="font-weight:bold; vertical-align:top;">${formattedDate}<br/><span style="font-size:11px; color:#475569;">Kelas: ${sched.target_classes || 'Semua'}</span></td>`
                : ''
            }
            <td>${sl.session_label || `Sesi ${idx + 1}`}</td>
            <td style="font-family:monospace; font-weight:bold;">${sl.start_time} - ${sl.end_time}</td>
            <td style="font-weight:bold;">${sl.subject}</td>
            <td>${sl.proctor_name || '-'}</td>
          </tr>
        `
          )
          .join('');
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Pelaksanaan Ujian & Pengawas</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 28px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
          .kop h1 { margin: 0; font-size: 18px; text-transform: uppercase; }
          .kop p { margin: 4px 0 0 0; font-size: 13px; color: #334155; }
          table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
          th, td { border: 1px solid #334155; padding: 8px 10px; text-align: left; }
          th { background-color: #f1f5f9; font-weight: bold; text-transform: uppercase; font-size: 11px; }
          .footer { margin-top: 28px; display: flex; justify-content: flex-end; }
          .ttd { text-align: center; width: 240px; font-size: 12.5px; }
          @media print { @page { size: A4 portrait; margin: 14mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>Jadwal Pelaksanaan Ujian Online & Daftar Pengawas</h1>
          <p>Dokumen Resmi Panitia Ujian Sekolah</p>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:24%;">Hari / Tanggal</th>
              <th style="width:12%;">Sesi</th>
              <th style="width:16%;">Waktu</th>
              <th style="width:26%;">Mata Pelajaran</th>
              <th style="width:22%;">Pengawas Ruang</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <div class="footer">
          <div class="ttd">
            <p>Mengetahui,<br/>Panitia Ujian / Kepala Madrasah</p>
            <br/><br/><br/>
            <p><strong>___________________________</strong></p>
          </div>
        </div>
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

  const sortedSchedules = [...schedules].sort((a, b) => a.exam_date.localeCompare(b.exam_date));

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800">
                {editingId ? 'Edit Jadwal Pelaksanaan Ujian' : 'Buat Jadwal Ujian & Penugasan Pengawas'}
              </h2>
              <p className="text-xs text-slate-500">
                Jadwal yang disimpan otomatis tampil di Dashboard Siswa dan Dashboard Guru Pengawas.
              </p>
            </div>
          </div>
          {schedules.length > 0 && (
            <button
              type="button"
              onClick={handlePrintAllSchedules}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF Jadwal Resmi</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Tanggal Ujian</label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Kelas Peserta (Pisahkan koma atau tulis SEMUA)
              </label>
              <input
                type="text"
                required
                value={targetClasses}
                onChange={(e) => setTargetClasses(e.target.value)}
                placeholder="Contoh: VII-A, VII-B atau SEMUA"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Catatan / Tata Tertib Singkat</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan ruang / pakaian..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Rincian Sesi Mata Pelajaran & Pengawas
              </span>
              <button
                type="button"
                onClick={handleAddSlot}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg inline-flex items-center gap-1 transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Tambah Sesi</span>
              </button>
            </div>

            {slots.map((sl, idx) => (
              <div
                key={sl.id || idx}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
              >
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Nama Sesi</label>
                  <input
                    type="text"
                    required
                    value={sl.session_label}
                    onChange={(e) => updateSlot(idx, 'session_label', e.target.value)}
                    placeholder="Sesi 1"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Jam Mulai</label>
                  <input
                    type="time"
                    required
                    value={sl.start_time}
                    onChange={(e) => updateSlot(idx, 'start_time', e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Jam Selesai</label>
                  <input
                    type="time"
                    required
                    value={sl.end_time}
                    onChange={(e) => updateSlot(idx, 'end_time', e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Mata Pelajaran</label>
                  <input
                    type="text"
                    required
                    value={sl.subject}
                    onChange={(e) => updateSlot(idx, 'subject', e.target.value)}
                    placeholder="Contoh: Matematika"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                  />
                </div>

                <div className="md:col-span-3 flex items-end gap-1.5">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">Pengawas Ruang</label>
                    <select
                      value={sl.proctor_id || ''}
                      onChange={(e) => updateSlot(idx, 'proctor_id', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="">-- Pilih Guru Pengawas --</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {slots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(idx)}
                      className="p-2 text-rose-500 hover:bg-rose-100 rounded-lg transition"
                      title="Hapus sesi ini"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="md:col-span-12 pt-1 border-t border-slate-200/70 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Tautkan Paket Soal (Opsional):
                  </span>
                  <select
                    value={sl.exam_id || ''}
                    onChange={(e) => updateSlot(idx, 'exam_id', e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white max-w-md"
                  >
                    <option value="">-- Tidak ditautkan (Jadwal umum) --</option>
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        [{ex.target_class}] {ex.subject} — {ex.title} (Token: {ex.token})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Batal Edit
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm inline-flex items-center gap-2 transition"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{editingId ? 'Simpan Perubahan Jadwal' : 'Terbitkan Jadwal Ujian'}</span>
            </button>
          </div>
        </form>
      </div>

      <div className="space-y-3">
        <h3 className="font-bold text-slate-800 text-sm px-1">
          Daftar Jadwal Ujian Terpublikasi ({sortedSchedules.length} Hari)
        </h3>

        {sortedSchedules.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
            Belum ada jadwal ujian yang diterbitkan. Gunakan formulir di atas untuk menambahkan jadwal.
          </div>
        ) : (
          sortedSchedules.map((sched) => {
            const formattedDate = new Date(`${sched.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });
            return (
              <div
                key={sched.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-800 text-sm sm:text-base">{formattedDate}</span>
                      <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg">
                        Kelas: {sched.target_classes || 'SEMUA'}
                      </span>
                    </div>
                    {sched.notes && <p className="text-xs text-slate-500 mt-0.5">Catatan: {sched.notes}</p>}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEditSchedule(sched)}
                      className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-600 border border-slate-200 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSchedule(sched.id)}
                      className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-white text-slate-500 text-[11px] uppercase border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-2.5">Sesi</th>
                        <th className="px-4 py-2.5">Waktu</th>
                        <th className="px-4 py-2.5">Mata Pelajaran</th>
                        <th className="px-4 py-2.5">Pengawas Ruang</th>
                        <th className="px-4 py-2.5">Paket Soal Tertaut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(sched.slots || []).map((sl, i) => {
                        const linkedExam = exams.find((e) => e.id === sl.exam_id);
                        return (
                          <tr key={sl.id || i} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-bold text-indigo-700">{sl.session_label}</td>
                            <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-700">
                              {sl.start_time} - {sl.end_time}
                            </td>
                            <td className="px-4 py-2.5 font-bold text-slate-800">{sl.subject}</td>
                            <td className="px-4 py-2.5 text-slate-700">
                              {sl.proctor_name ? (
                                <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 font-semibold rounded-md text-xs">
                                  {sl.proctor_name}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs">Belum ditentukan</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">
                              {linkedExam ? (
                                <span>
                                  {linkedExam.title}{' '}
                                  <b className="font-mono text-amber-700">({linkedExam.token})</b>
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
