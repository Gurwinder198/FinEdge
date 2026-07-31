// The stream endpoint takes its auth token in the query string (EventSource
// cannot set headers), which would otherwise put a JWT straight into this
// log on every connection. Redact any `token` query parameter generically —
// not just on the stream path — so no route can accidentally leak one here.
function redactTokenParam(originalUrl) {
  const queryIndex = originalUrl.indexOf('?');
  if (queryIndex === -1) return originalUrl;

  const path = originalUrl.slice(0, queryIndex);
  const params = new URLSearchParams(originalUrl.slice(queryIndex + 1));
  if (!params.has('token')) return originalUrl;

  params.set('token', 'REDACTED');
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
