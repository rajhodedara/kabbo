// Share only the public code. Fragments stay out of HTTP request paths.
export function inviteUrl(origin: string, code: string): string {
  const url = new URL('/', origin);
  url.hash = 'room=' + encodeURIComponent(code);
  return url.href;
}

export function invitedRoom(hash: string): string {
  return /^#room=([A-Z2-9]{6})$/i.exec(hash)?.[1]?.toUpperCase() ?? '';
}
