const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 2000;

export interface PhotoMetadata {
  takenAt: string | null;
  takenAtExact: string | null;
  latitude: number | null;
  longitude: number | null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function readCoordinate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function exifDate(value: unknown): { date: string; time: string } | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const pad = (part: number) => String(part).padStart(2, '0');
    return {
      date: `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`,
      time: `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`,
    };
  }
  const raw = readString(value);
  if (!raw) return null;
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw);
  if (!match) return null;
  return { date: `${match[1]}-${match[2]}-${match[3]}`, time: `${match[4]}:${match[5]}:${match[6]}` };
}

/** Pure EXIF metadata parser used after exifr reads raw tags. */
export function parsePhotoMetadata(metadata: Record<string, unknown>): PhotoMetadata {
  const captured = exifDate(metadata.DateTimeOriginal ?? metadata.CreateDate);
  const offset = readString(metadata.OffsetTimeOriginal ?? metadata.OffsetTime);
  const lat = readCoordinate(metadata.latitude ?? metadata.GPSLatitude);
  const lon = readCoordinate(metadata.longitude ?? metadata.GPSLongitude);
  const validGps = lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const exact = captured && offset && /^[+-]\d{2}:?\d{2}$/.test(offset)
    ? `${captured.date}T${captured.time}${offset.includes(':') ? offset : `${offset.slice(0, 3)}:${offset.slice(3)}`}`
    : null;

  return {
    takenAt: captured?.date ?? null,
    takenAtExact: exact,
    latitude: validGps ? lat : null,
    longitude: validGps ? lon : null,
  };
}

/** Reads the original image metadata before client-side recompression strips EXIF. */
export async function readPhotoMetadata(file: File): Promise<PhotoMetadata> {
  let metadata: Record<string, unknown> = {};
  try {
    const exifr = await import('exifr');
    metadata = (await exifr.parse(file, { exif: true, gps: true }) ?? {}) as Record<string, unknown>;
  } catch {
    // Missing or malformed EXIF is valid; the form can supply the photo date manually.
  }
  return parsePhotoMetadata(metadata);
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Fotografiu sa nepodarilo spracovať.'));
    }, type, quality);
  });
}

/** Resizes and encodes a photograph as WebP or JPEG under the strict 2 MB limit. */
export async function compressPhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Vyber obrazový súbor.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Fotografiu sa nepodarilo otvoriť. Skús iný súbor.');
  }

  try {
    let scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    for (let resize = 0; resize < 5; resize += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Prehliadač nevie upraviť fotografiu.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const type of ['image/webp', 'image/jpeg']) {
        for (const quality of [0.84, 0.74, 0.64, 0.54]) {
          const blob = await canvasBlob(canvas, type, quality);
          if (blob.type === type && blob.size < MAX_FILE_BYTES) {
            const extension = type === 'image/webp' ? 'webp' : 'jpg';
            return new File([blob], `turisticka-fotka.${extension}`, { type, lastModified: Date.now() });
          }
        }
      }
      scale *= 0.75;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Fotografia sa ani po kompresii nezmestila pod 2 MB.');
}
