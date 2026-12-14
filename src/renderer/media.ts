export function mediaUrl(filePath?: string, maxWidth?: number): string {
  if (!filePath) return '';
  if (typeof window !== 'undefined' && window.albumApi) {
    return `media://local/?path=${encodeURIComponent(filePath)}`;
  }
  const wParam = maxWidth && maxWidth > 0 ? `&w=${Math.round(maxWidth)}` : '';
  return `/media?path=${encodeURIComponent(filePath)}${wParam}`;
}
