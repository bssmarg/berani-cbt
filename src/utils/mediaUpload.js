import { supabase } from '../lib/supabase';

const MEDIA_BUCKET = 'exam-media';

export const uploadBlobToStorage = async (blob, folder, ext) => {
  const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(fileName, blob, {
      cacheControl: '31536000',
      upsert: false,
      contentType: blob.type || undefined,
    });

  if (error) {
    throw new Error(`Gagal upload ke Storage (${MEDIA_BUCKET}): ${error.message}`);
  }

  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(fileName);
  return data.publicUrl;
};

// Helper: Kompresi Gambar Otomatis lalu Upload ke Supabase Storage
export const compressQuestionImage = (file, maxWidth = 800, format = 'image/jpeg', folder = 'images') => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const ext = format === 'image/png' ? 'png' : 'jpg';
        const quality = format === 'image/png' ? undefined : 0.75;

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              reject(new Error('Gagal mengompresi gambar.'));
              return;
            }
            try {
              const publicUrl = await uploadBlobToStorage(blob, folder, ext);
              resolve(publicUrl);
            } catch (uploadErr) {
              console.warn(uploadErr.message);
              resolve(canvas.toDataURL(format, quality));
            }
          },
          format,
          quality
        );
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper: Upload File Audio (MP3/WAV/OGG/M4A) ke Supabase Storage
export const readQuestionAudioFile = async (file) => {
  const maxBytes = 8 * 1024 * 1024; // 8 MB via Storage CDN
  if (file.size > maxBytes) {
    throw new Error('Ukuran file audio maksimal 8 MB. Gunakan kompresi MP3 atau tempel URL audio eksternal.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
  return await uploadBlobToStorage(file, 'audio', ext);
};
