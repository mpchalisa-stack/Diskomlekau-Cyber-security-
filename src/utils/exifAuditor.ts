import type { ExifAuditResult } from '../types/audit';

function readAscii(view: DataView, start: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    if (start + i >= view.byteLength) break;
    const code = view.getUint8(start + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset + 8 > view.byteLength) return 0;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return 0;
  return num / den;
}

interface ParsedExifData {
  hasExif: boolean;
  hasGps: boolean;
  latitude: number | null;
  longitude: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  software: string | null;
  dateTimeOriginal: string | null;
}

function parseJpegExif(buffer: ArrayBuffer): ParsedExifData {
  const result: ParsedExifData = {
    hasExif: false,
    hasGps: false,
    latitude: null,
    longitude: null,
    cameraMake: null,
    cameraModel: null,
    software: null,
    dateTimeOriginal: null,
  };

  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
    return result;
  }

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffda || marker === 0xffd9) break;
    if ((marker & 0xff00) !== 0xff00) break;

    const segmentLength = view.getUint16(offset, false);
    if (marker === 0xffe1 && segmentLength >= 8) {
      const exifHeader = readAscii(view, offset + 2, 4);
      if (exifHeader === 'Exif') {
        result.hasExif = true;
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) break;

        const endianTag = view.getUint16(tiffStart, false);
        const littleEndian = endianTag === 0x4949;
        if (endianTag !== 0x4949 && endianTag !== 0x4d4d) break;

        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifd0Offset = tiffStart + firstIfdOffset;

        let exifIfdPointer: number | null = null;
        let gpsIfdPointer: number | null = null;

        const readIfd = (
          dirOffset: number,
          onTag: (tag: number, type: number, count: number, valueOffset: number, inlineOffset: number) => void
        ) => {
          if (dirOffset + 2 > view.byteLength) return;
          const entries = view.getUint16(dirOffset, littleEndian);
          for (let i = 0; i < entries; i++) {
            const entryOffset = dirOffset + 2 + i * 12;
            if (entryOffset + 12 > view.byteLength) break;
            const tag = view.getUint16(entryOffset, littleEndian);
            const type = view.getUint16(entryOffset + 2, littleEndian);
            const count = view.getUint32(entryOffset + 4, littleEndian);
            const inlineOffset = entryOffset + 8;
            const valueOffset = tiffStart + view.getUint32(inlineOffset, littleEndian);
            onTag(tag, type, count, valueOffset, inlineOffset);
          }
        };

        const readStringValue = (count: number, valueOffset: number, inlineOffset: number): string | null => {
          const start = count <= 4 ? inlineOffset : valueOffset;
          const txt = readAscii(view, start, count);
          return txt.length > 0 ? txt : null;
        };

        readIfd(ifd0Offset, (tag, _type, count, valueOffset, inlineOffset) => {
          if (tag === 0x010f) result.cameraMake = readStringValue(count, valueOffset, inlineOffset);
          if (tag === 0x0110) result.cameraModel = readStringValue(count, valueOffset, inlineOffset);
          if (tag === 0x0131) result.software = readStringValue(count, valueOffset, inlineOffset);
          if (tag === 0x0132 && !result.dateTimeOriginal) {
            result.dateTimeOriginal = readStringValue(count, valueOffset, inlineOffset);
          }
          if (tag === 0x8769) exifIfdPointer = valueOffset;
          if (tag === 0x8825) gpsIfdPointer = valueOffset;
        });

        if (exifIfdPointer !== null) {
          readIfd(exifIfdPointer, (tag, _type, count, valueOffset, inlineOffset) => {
            if (tag === 0x9003 || tag === 0x9004) {
              const dt = readStringValue(count, valueOffset, inlineOffset);
              if (dt) result.dateTimeOriginal = dt;
            }
          });
        }

        if (gpsIfdPointer !== null) {
          let latRef = 'N';
          let lonRef = 'E';
          let latDms: [number, number, number] | null = null;
          let lonDms: [number, number, number] | null = null;

          readIfd(gpsIfdPointer, (tag, _type, count, valueOffset, inlineOffset) => {
            if (tag === 0x0001) {
              latRef = readStringValue(count, valueOffset, inlineOffset) || 'N';
            } else if (tag === 0x0002 && count >= 3) {
              latDms = [
                readRational(view, valueOffset, littleEndian),
                readRational(view, valueOffset + 8, littleEndian),
                readRational(view, valueOffset + 16, littleEndian),
              ];
            } else if (tag === 0x0003) {
              lonRef = readStringValue(count, valueOffset, inlineOffset) || 'E';
            } else if (tag === 0x0004 && count >= 3) {
              lonDms = [
                readRational(view, valueOffset, littleEndian),
                readRational(view, valueOffset + 8, littleEndian),
                readRational(view, valueOffset + 16, littleEndian),
              ];
            }
          });

          if (latDms && lonDms) {
            const toDec = (dms: [number, number, number], ref: string) => {
              const dec = dms[0] + dms[1] / 60 + dms[2] / 3600;
              return ref.toUpperCase() === 'S' || ref.toUpperCase() === 'W' ? -dec : dec;
            };
            const lat = toDec(latDms, latRef);
            const lon = toDec(lonDms, lonRef);
            if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
              result.hasGps = true;
              result.latitude = Number(lat.toFixed(6));
              result.longitude = Number(lon.toFixed(6));
            }
          }
        }
        break;
      }
    }

    offset += segmentLength;
  }

  return result;
}

function loadImageDimensions(file: File | Blob): Promise<{ width: number; height: number; img: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight, img });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal memuat pratinjau gambar.'));
    };
    img.src = url;
  });
}

export async function auditPhotoExif(file: File): Promise<{
  audit: ExifAuditResult;
  previewUrl: string;
}> {
  const buffer = await file.arrayBuffer();
  const parsed = parseJpegExif(buffer);

  let dimensions = 'Tidak diketahui';
  try {
    const dims = await loadImageDimensions(file);
    dimensions = `${dims.width} × ${dims.height} px`;
  } catch {
    dimensions = 'Format non-raster standar';
  }

  let riskScore = 0;
  if (parsed.hasGps) riskScore += 55;
  if (parsed.cameraMake || parsed.cameraModel) riskScore += 20;
  if (parsed.dateTimeOriginal) riskScore += 15;
  if (parsed.software) riskScore += 10;
  riskScore = Math.min(100, riskScore);

  const previewUrl = URL.createObjectURL(file);

  return {
    audit: {
      id: `EXIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: file.name,
      fileSizeBytes: file.size,
      dimensions,
      hasExif: parsed.hasExif,
      hasGps: parsed.hasGps,
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      cameraMake: parsed.cameraMake,
      cameraModel: parsed.cameraModel,
      software: parsed.software,
      dateTimeOriginal: parsed.dateTimeOriginal,
      riskScore,
      sanitizedVerified: false,
      auditedAt: new Date().toISOString(),
    },
    previewUrl,
  };
}

export async function sanitizePhotoMetadata(file: File): Promise<{
  sanitizedBlob: Blob;
  sanitizedUrl: string;
  sanitizedFileName: string;
  verifiedClean: boolean;
}> {
  const { width, height, img } = await loadImageDimensions(file);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks kanvas 2D tidak tersedia untuk sanitasi gambar.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const sanitizedBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal mengekspor gambar tersanitasi.'));
      },
      'image/jpeg',
      0.94
    );
  });

  const verifyBuf = await sanitizedBlob.arrayBuffer();
  const recheck = parseJpegExif(verifyBuf);
  const verifiedClean = !recheck.hasExif && !recheck.hasGps;

  const baseName = file.name.replace(/\.[^.]+$/, '');
  const sanitizedFileName = `${baseName}_clean_dcs.jpg`;
  const sanitizedUrl = URL.createObjectURL(sanitizedBlob);

  return {
    sanitizedBlob,
    sanitizedUrl,
    sanitizedFileName,
    verifiedClean,
  };
}
