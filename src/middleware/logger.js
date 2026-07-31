// The stream endpoint takes its auth credential in the query string
// (EventSource cannot set headers), which would otherwise put it straight
// into this log on every connection. Redact any `token` or `ticket` query
// parameter generically — not just on the stream path — so no route can
// accidentally leak one here. `ticket` is a single-use, 30-second credential
// (far less sensitive than a long-lived JWT), but there is no reason to log
// it either, and the redaction helper already exists.
const REDACTED_PARAMS = ['token', 'ticket'];

function redactTokenParam(originalUrl) {
  const queryIndex = originalUrl.indexOf('?');
  if (queryIndex === -1) return originalUrl;

  const path = originalUrl.slice(0, queryIndex);
  const params = new URLSearchParams(originalUrl.slice(queryIndex + 1));
  let changed = false;
  for (const key of REDACTED_PARAMS) {
    if (params.has(key)) {
      params.set(key, 'REDACTED');
      changed = true;
    }
  }
  if (!changed) return originalUrl;

  return `${path}?${params.toString()}`;
}

export default function logger({ write = (line) => console.log(line) } = {}) {
  return function requestLogger(req, res, next) {
    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const url = redactTokenParam(req.originalUrl);
      write(`${req.method} ${url} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });

    next();
  };
}
