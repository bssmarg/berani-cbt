import React, { useState, useEffect } from 'react';
import { Calendar, Plus, Trash2, Printer } from 'lucide-react';
import { supabase } from '../../lib/supabase';

// ============================================================================
// KOMPONEN PENJADWALAN UJIAN ADMIN (PER HARI, PER JAM, PENGAWAS & CETAK PDF)
// ============================================================================
export default function AdminScheduleManager({ exams, users, schedules, refreshData, showToast }) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [slots, setSlots] = useState([]);
  const [saving, setSaving] = useState(false);

  const [newSlot, setNewSlot] = useState({
    start_time: '07:30',
    end_time: '09:00',
    exam_id: '',
    proctor_id: '',
  });

  const teachers = users.filter((u) => u.role === 'guru' || u.role === 'admin');
  const currentSchedule = schedules.find((s) => s.exam_date === selectedDate);

  useEffect(() => {
    if (currentSchedule && Array.isArray(currentSchedule.slots)) {
      setSlots(currentSchedule.slots);
    } else {
      setSlots([]);
    }
  }, [selectedDate, currentSchedule]);

  const handleAddSlot = () => {
    if (!newSlot.exam_id) {
      showToast('Pilih paket mata pelajaran / kelas terlebih dahulu!', 'error');
      return;
    }
    if (!newSlot.proctor_id) {
      showToast('Pilih guru pengawas terlebih dahulu!', 'error');
      return;
    }

    const examObj = exams.find((e) => e.id === newSlot.exam_id);
    const proctorObj = teachers.find((t) => t.id === newSlot.proctor_id);

    const created = {
      id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      start_time: newSlot.start_time,
      end_time: newSlot.end_time,
      exam_id: examObj.id,
      exam_title: examObj.title,
      subject: examObj.subject,
      target_class: examObj.target_class,
      token: examObj.token,
      proctor_id: proctorObj.id,
      proctor_name: proctorObj.name,
    };

    const updated = [...slots, created].sort((a, b) => a.start_time.localeCompare(b.start_time));
    setSlots(updated);
    setNewSlot((prev) => ({ ...prev, exam_id: '' }));
  };

  const handleRemoveSlot = (slotId) => {
    setSlots(slots.filter((s) => s.id !== slotId));
  };

  const handleSaveDaySchedule = async () => {
    setSaving(true);
    try {
      if (currentSchedule) {
        const { error } = await supabase
          .from('exam_schedules')
          .update({ slots })
          .eq('id', currentSchedule.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('exam_schedules')
          .insert([{ exam_date: selectedDate, slots }]);
        if (error) throw error;
      }
      showToast(`Jadwal ujian tanggal ${selectedDate} berhasil disimpan!`);
      refreshData();
    } catch (err) {
      showToast(`Gagal menyimpan jadwal: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDaySchedule = async (schedId, dateLabel) => {
    if (!window.confirm(`Hapus seluruh jadwal pada tanggal ${dateLabel}?`)) return;
    const { error } = await supabase.from('exam_schedules').delete().eq('id', schedId);
    if (!error) {
      showToast('Jadwal hari tersebut telah dihapus.');
      refreshData();
    }
  };

  const printSchedulePDF = (targetSchedules, titleSuffix = 'Semua Hari') => {
    if (!targetSchedules || targetSchedules.length === 0) {
      showToast('Belum ada jadwal tersimpan untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=720');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const formatDateID = (dateStr) =>
      new Date(`${dateStr}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

    const daysHtml = targetSchedules
      .map((sched) => {
        const rows = (sched.slots || [])
          .map((sl, idx) => {
            const liveExam = exams.find((ex) => ex.id === sl.exam_id);
            const liveToken = liveExam?.token || sl.token || '-';
            const liveSubject = liveExam?.subject || sl.subject || '-';
            const liveTitle = liveExam?.title || sl.exam_title || '-';
            const liveClass = liveExam?.target_class || sl.target_class || '-';

            return `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center; font-weight:bold;">${sl.start_time} - ${sl.end_time} WIB</td>
                <td>
                  <strong>${liveSubject}</strong><br/>
                  <span style="font-size:10.5px; color:#475569;">${liveTitle}</span>
                </td>
                <td style="text-align:center; font-weight:bold;">${liveClass}</td>
                <td>${sl.proctor_name}</td>
                <td style="text-align:center;">
                  <span class="token-box">${liveToken}</span>
                </td>
              </tr>
            `;
          })
          .join('');

        return `
          <div class="day-section">
            <div class="day-header">
              <span>Hari / Tanggal: <strong>${formatDateID(sched.exam_date)}</strong></span>
              <span>Jumlah Sesi: ${(sched.slots || []).length} Jadwal</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:40px;">No</th>
                  <th style="width:125px;">Waktu / Jam</th>
                  <th>Mata Pelajaran & Paket Soal</th>
                  <th style="width:80px;">Kelas</th>
                  <th style="width:165px;">Guru Pengawas</th>
                  <th style="width:110px;">Token Ujian</th>
                </tr>
              </thead>
              <tbody>
                ${rows || '<tr><td colspan="6" style="text-align:center;">Tidak ada sesi ujian</td></tr>'}
              </tbody>
            </table>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Ujian & Token - ${titleSuffix}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 18px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop h2 { margin: 0 0 4px 0; font-size: 14px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 11.5px; color: #475569; }
          .day-section { margin-bottom: 20px; page-break-inside: avoid; break-inside: avoid; }
          .day-header {
            background: #e0e7ff;
            border: 1px solid #475569;
            border-bottom: none;
            padding: 7px 12px;
            display: flex;
            justify-content: space-between;
            font-size: 12px;
          }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #475569; padding: 7px 9px; vertical-align: middle; }
          th { background-color: #f8fafc; font-weight: bold; text-align: center; }
          .token-box {
            font-family: 'Courier New', monospace;
            font-weight: 800;
            font-size: 13px;
            letter-spacing: 1.5px;
            background: #fef3c7;
            border: 1px solid #f59e0b;
            padding: 2px 7px;
            border-radius: 4px;
            color: #78350f;
          }
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <h2>Jadwal Pelaksanaan Ujian, Pengawas & Token Ruang</h2>
          <p>Periode Cetak: ${titleSuffix} • Dicetak pada ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</p>
        </div>
        ${daysHtml}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-indigo-700 font-bold">
            <Calendar className="w-5 h-5" />
            <h2>Atur Jadwal Ujian Per Hari</h2>
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-indigo-300 bg-indigo-50/50 text-xs font-bold text-indigo-950"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <p className="text-xs font-bold text-slate-700">
            + Tambah Sesi Mata Pelajaran ({new Date(`${selectedDate}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })})
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Mulai</label>
              <input
                type="time"
                value={newSlot.start_time}
                onChange={(e) => setNewSlot({ ...newSlot, start_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Selesai</label>
              <input
                type="time"
                value={newSlot.end_time}
                onChange={(e) => setNewSlot({ ...newSlot, end_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Pilih Mata Pelajaran & Kelas (Otomatis Ambil Token)
            </label>
            <select
              value={newSlot.exam_id}
              onChange={(e) => setNewSlot({ ...newSlot, exam_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="">-- Pilih Paket Ujian --</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.target_class}] {ex.subject} — {ex.title} (Token: {ex.token})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Pilih Guru Pengawas</label>
            <select
              value={newSlot.proctor_id}
              onChange={(e) => setNewSlot({ ...newSlot, proctor_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="">-- Pilih Guru Pengawas --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (@{t.username})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleAddSlot}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Masukkan ke Daftar Hari Ini</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-500">
              Susunan Sesi Tanggal Ini ({slots.length} Sesi)
            </h3>
          </div>

          {slots.length > 0 ? (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {slots.map((sl) => (
                <div key={sl.id} className="p-3 bg-white flex items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded">
                        {sl.start_time} - {sl.end_time}
                      </span>
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-bold rounded">
                        Kelas {sl.target_class}
                      </span>
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-900 font-mono font-extrabold rounded">
                        Token: {sl.token}
                      </span>
                    </div>
                    <p className="font-bold text-slate-800 pt-0.5">
                      {sl.subject} — {sl.exam_title}
                    </p>
                    <p className="text-slate-500">Pengawas: <b>{sl.proctor_name}</b></p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(sl.id)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Hapus Sesi"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-400">
              Belum ada sesi mapel ditambahkan untuk tanggal ini.
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSaveDaySchedule}
          className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-bold rounded-xl shadow-md transition"
        >
          {saving ? 'Menyimpan Jadwal...' : 'Simpan Jadwal Tanggal Ini'}
        </button>
      </div>

      <div className="lg:col-span-6 space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Arsip Jadwal Ujian Tersimpan ({schedules.length} Hari)</h3>
            <p className="text-xs text-slate-500">Cetak PDF per hari atau seluruh hari sekaligus beserta Token Ujian.</p>
          </div>
          <button
            type="button"
            onClick={() => printSchedulePDF(schedules, 'Seluruh Hari Ujian')}
            disabled={schedules.length === 0}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak PDF Semua Hari</span>
          </button>
        </div>

        <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
          {schedules.map((sched) => {
            const indoDate = new Date(`${sched.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            return (
              <div key={sched.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-indigo-950 text-xs sm:text-sm">{indoDate}</h4>
                    <span className="text-[11px] font-semibold text-indigo-700">
                      {(sched.slots || []).length} Sesi Ujian Terjadwal
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDate(sched.exam_date)}
                      className="px-2.5 py-1 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold rounded-lg"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => printSchedulePDF([sched], indoDate)}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      <span>PDF Hari Ini</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDaySchedule(sched.id, sched.exam_date)}
                      className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg"
                      title="Hapus Jadwal Hari Ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {(sched.slots || []).map((sl, idx) => {
                    const liveExam = exams.find((ex) => ex.id === sl.exam_id);
                    return (
                      <div key={idx} className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-800">
                            {sl.start_time} - {sl.end_time}
                          </span>{' '}
                          • <span className="font-semibold text-indigo-700">[{liveExam?.target_class || sl.target_class}]</span>{' '}
                          <span className="font-bold text-slate-700">{liveExam?.subject || sl.subject}</span>
                          <p className="text-[11px] text-slate-500">Pengawas: {sl.proctor_name}</p>
                        </div>
                        <span className="px-2.5 py-1 bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold rounded-lg text-xs">
                          {liveExam?.token || sl.token}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {schedules.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-xs">
              Belum ada jadwal ujian yang tersimpan. Silakan pilih tanggal di sebelah kiri lalu tambahkan sesi mapel & pengawas.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
