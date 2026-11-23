import React from 'react';
import { Printer, XCircle } from 'lucide-react';

export default function ExamCardModal({ students = [], title = '', onClose }) {
  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=950,height=750');
    if (!printWindow) {
      alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak kartu ujian.');
      return;
    }

    const cardsHtml = students
      .map(
        (stu) => `
        <div class="card">
          <div class="card-header">
            <img src="/logo.png" alt="Logo" />
            <div>
              <div class="school">SMA IT Rijalul God</div>
              <div class="subtitle">KARTU PESERTA UJIAN ONLINE</div>
            </div>
          </div>
          <div class="card-body">
            <div class="photo-box">
              ${
                stu.photo_url
                  ? `<img src="${stu.photo_url}" alt="Foto" />`
                  : `<div class="no-photo">FOTO<br/>3x4</div>`
              }
            </div>
            <table class="info">
              <tr>
                <td class="lbl">No. Peserta</td>
                <td>: <strong style="font-size:12px;">${stu.exam_number || '-'}</strong></td>
              </tr>
              <tr>
                <td class="lbl">Nama</td>
                <td>: <strong>${stu.name}</strong></td>
              </tr>
              <tr>
                <td class="lbl">Kelas</td>
                <td>: ${stu.class_name || '-'}</td>
              </tr>
              <tr>
                <td class="lbl">Username</td>
                <td>: <code>${stu.username}</code></td>
              </tr>
              <tr>
                <td class="lbl">Password</td>
                <td>: <code>${stu.password}</code></td>
              </tr>
            </table>
          </div>
          <div class="card-footer">
            <div>*Simpan kartu ini selama ujian berlangsung</div>
            <div class="sign">Panitia Ujian</div>
          </div>
        </div>
      `
      )
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kartu Peserta Ujian - ${title}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 16px; color: #1e293b; }
          .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
          .card { border: 1.5px solid #1e293b; border-radius: 8px; padding: 10px 12px; page-break-inside: avoid; background: #fff; }
          .card-header { display: flex; align-items: center; gap: 8px; border-bottom: 1.5px solid #334155; padding-bottom: 6px; margin-bottom: 8px; }
          .card-header img { width: 28px; height: 28px; object-fit: contain; }
          .school { font-weight: bold; font-size: 12px; letter-spacing: 0.4px; }
          .subtitle { font-size: 10px; color: #475569; font-weight: bold; }
          .card-body { display: flex; gap: 10px; align-items: center; }
          .photo-box { width: 58px; height: 74px; border: 1px solid #94a3b8; flex-shrink: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #f8fafc; }
          .photo-box img { width: 100%; height: 100%; object-fit: cover; }
          .no-photo { font-size: 9px; color: #94a3b8; text-align: center; }
          .info { font-size: 10.5px; border-collapse: collapse; width: 100%; }
          .info td { padding: 2px 2px; vertical-align: top; }
          .info .lbl { width: 68px; color: #475569; }
          .card-footer { margin-top: 8px; padding-top: 4px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 9px; color: #64748b; }
          .sign { font-weight: bold; color: #1e293b; }
          @media print {
            body { padding: 0; }
            @page { margin: 10mm; }
          }
        </style>
      </head>
      <body>
        <div class="grid">${cardsHtml}</div>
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

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-5 bg-sky-600-950 text-white flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base">Pratinjau Kartu Peserta Ujian ({students.length} Siswa)</h3>
            <p className="text-xs text-sky-600-300">{title}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Kartu (PDF / Print)</span>
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
              <XCircle className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-100">
          {students.map((stu) => (
            <div key={stu.id} className="bg-white p-4 rounded-2xl border border-slate-300 shadow-sm space-y-2.5">
              <div className="flex items-center gap-2.5 border-b border-slate-200 pb-2">
                <img src="/logo.png" alt="Logo" className="w-7 h-7 object-contain" />
                <div>
                  <p className="font-extrabold text-xs text-slate-900">SMA IT Rijalul God</p>
                  <p className="text-[10px] font-bold text-sky-600-600">KARTU PESERTA UJIAN ONLINE</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {stu.photo_url ? (
                  <img
                    src={stu.photo_url}
                    alt={stu.name}
                    className="w-14 h-18 rounded-lg object-cover border border-slate-300 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-18 rounded-lg bg-slate-100 border border-slate-300 flex items-center justify-center text-[10px] text-slate-400 font-bold shrink-0">
                    FOTO
                  </div>
                )}
                <div className="text-xs space-y-1">
                  <p>
                    <span className="text-slate-500">No. Peserta:</span>{' '}
                    <b className="text-sky-600-700 font-mono">{stu.exam_number || '-'}</b>
                  </p>
                  <p>
                    <span className="text-slate-500">Nama:</span> <b>{stu.name}</b>
                  </p>
                  <p>
                    <span className="text-slate-500">Kelas:</span> <b>{stu.class_name || '-'}</b>
                  </p>
                  <p>
                    <span className="text-slate-500">Username:</span> <code>{stu.username}</code>
                  </p>
                  <p>
                    <span className="text-slate-500">Password:</span> <code>{stu.password}</code>
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
