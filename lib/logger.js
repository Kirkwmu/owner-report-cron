// Tiny structured logger — Railway captures stdout/stderr automatically.
// JSON one-liners so we can grep in Railway log viewer.

function emit(level, payload) {
  const record = {
    ts: new Date().toISOString(),
    level,
    ...(typeof payload === 'string' ? { msg: payload } : payload)
  };
  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(JSON.stringify(record) + '\n');
}

export const logger = {
  info: (p) => emit('info', p),
  warn: (p) => emit('warn', p),
  error: (p) => emit('error', p),
  debug: (p) => process.env.DEBUG && emit('debug', p)
};
