/** The one-time code in the address Supabase returns to, or null when the sign-in was refused. */
export function authCode(url: string): string | null {
  const query = url.split('#')[0]!.split('?')[1];
  return new URLSearchParams(query).get('code');
}

/**
 * Supabase never returns to a numeric address other than the phone itself, whatever its allow list says. Expo Go gets
 * such an address (exp://192.168.…) unless the development server runs with --tunnel.
 */
export function cannotReturnTo(url: string): boolean {
  const host = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]*\]|[^/:?#]*)/i.exec(url)?.[1] ?? '';
  return (/^[\d.]+$/.test(host) && !host.startsWith('127.')) || (host.startsWith('[') && host !== '[::1]');
}
