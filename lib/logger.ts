type Level = 'debug' | 'info' | 'warn' | 'error';

function write(level: Level, scope: string, msg: string, extra?: unknown) {
  if (level === 'debug' && process.env.NODE_ENV === 'production') return;
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} [${scope}] ${msg}`;
  const detail = extra instanceof Error ? extra.message : extra;
  if (level === 'error') console.error(line, detail ?? '');
  else if (level === 'warn') console.warn(line, detail ?? '');
  else console.log(line, detail ?? '');
}

export function logger(scope: string) {
  return {
    debug: (m: string, e?: unknown) => write('debug', scope, m, e),
    info: (m: string, e?: unknown) => write('info', scope, m, e),
    warn: (m: string, e?: unknown) => write('warn', scope, m, e),
    error: (m: string, e?: unknown) => write('error', scope, m, e),
  };
}
