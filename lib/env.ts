// Server-only access to environment variables. Never import from client components.
function str(name: string): string {
  return (process.env[name] ?? '').trim();
}

export const env = {
  get appSecret() {
    return str('APP_SECRET');
  },
  get cronSecret() {
    return str('CRON_SECRET');
  },
  get finnhubKey() {
    return str('FINNHUB_API_KEY');
  },
  get youtubeKey() {
    return str('YOUTUBE_API_KEY');
  },
  get xBearer() {
    return str('X_BEARER_TOKEN');
  },
  get xRefreshMinutes() {
    const n = Number(str('X_REFRESH_MINUTES') || 15);
    return Number.isFinite(n) && n >= 1 ? n : 15;
  },
  get vapidPublic() {
    return str('VAPID_PUBLIC_KEY');
  },
  get vapidPrivate() {
    return str('VAPID_PRIVATE_KEY');
  },
  get vapidSubject() {
    return str('VAPID_SUBJECT') || 'mailto:admin@example.com';
  },
  // Owner(s) who see the user-management page. Comma-separated; defaults to the site owner.
  get ownerEmails(): string[] {
    return (str('OWNER_EMAILS') || 'abotbolabotbol58@gmail.com')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get allowRegistration() {
    return str('ALLOW_REGISTRATION').toLowerCase() === 'true';
  },
  get isProd() {
    return process.env.NODE_ENV === 'production';
  },
};
