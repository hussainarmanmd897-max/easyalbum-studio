let mediaRevision = 0;

export function bumpMediaCache(): void {
  mediaRevision++;
}

export function mediaUrl(filePath?: string, maxWidth?: number): string {
  if (!filePath) return '';
  const revParam = mediaRevision > 0 ? `&v=${mediaRevision}` : '';
  if (typeof window !== 'undefined' && window.albumApi) {
    return `media://local/?path=${encodeURIComponent(filePath)}${revParam}`;
  }
  const wParam = maxWidth && maxWidth > 0 ? `&w=${Math.round(maxWidth)}` : '';
  return `/media?path=${encodeURIComponent(filePath)}${wParam}${revParam}`;
}
