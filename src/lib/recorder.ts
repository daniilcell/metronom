/** Экспорт таймлапса: Canvas captureStream → MediaRecorder. */

export interface TimelapseState {
  active: boolean;
  from: number;
  to: number;
  startAt: number;
  duration: number;
}

export const timelapse: TimelapseState = {
  active: false,
  from: 0,
  to: 0,
  startAt: 0,
  duration: 1,
};

export function timelapseProgress(now: number): number {
  if (!timelapse.active) return 0;
  return Math.max(0, Math.min(1, (now - timelapse.startAt) / timelapse.duration));
}

export function timelapseYear(now: number): number | null {
  if (!timelapse.active) return null;
  const t = timelapseProgress(now);
  // плавный easeInOut по времени — исторический ход
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return timelapse.from + (timelapse.to - timelapse.from) * eased;
}

export interface RecordOptions {
  from: number;
  to: number;
  durationMs: number;
  fps: number;
  mimeType: string;
  bitrate?: number;
}

export function supportedMimeTypes(): Array<{ mime: string; label: string; ext: string }> {
  const candidates = [
    { mime: 'video/webm;codecs=vp9', label: 'WebM · VP9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', label: 'WebM · VP8', ext: 'webm' },
    { mime: 'video/webm', label: 'WebM', ext: 'webm' },
    { mime: 'video/mp4;codecs=avc1.42E01E', label: 'MP4 · H.264', ext: 'mp4' },
    { mime: 'video/mp4', label: 'MP4', ext: 'mp4' },
  ];
  if (typeof MediaRecorder === 'undefined') return [];
  return candidates.filter((c) => {
    try {
      return MediaRecorder.isTypeSupported(c.mime);
    } catch {
      return false;
    }
  });
}

export interface RecordResult {
  blob: Blob;
  ext: string;
}

export async function recordTimelapse(
  canvas: HTMLCanvasElement,
  options: RecordOptions,
  onProgress?: (p: number) => void,
): Promise<RecordResult> {
  if (typeof MediaRecorder === 'undefined') throw new Error('Браузер не поддерживает запись видео');
  const stream = canvas.captureStream(options.fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: options.mimeType,
    videoBitsPerSecond: options.bitrate ?? 12_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  timelapse.active = true;
  timelapse.from = options.from;
  timelapse.to = options.to;
  timelapse.duration = options.durationMs;
  timelapse.startAt = performance.now();

  recorder.start(120);
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const p = Math.min(1, (performance.now() - started) / options.durationMs);
      onProgress?.(p);
      if (p >= 1) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await done;
  timelapse.active = false;
  stream.getTracks().forEach((t) => t.stop());
  const ext = options.mimeType.includes('mp4') ? 'mp4' : 'webm';
  return { blob: new Blob(chunks, { type: options.mimeType }), ext };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
