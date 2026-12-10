export function mediaUrl(filePath?: string): string {
  if (!filePath) return '';
  if (typeof window !== 'undefined' && window.albumApi) {
    return `media://local/?path=${encodeURIComponent(filePath)}`;
  }
  return `/media?path=${encodeURIComponent(filePath)}`;
}
