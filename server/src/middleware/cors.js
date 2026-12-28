import { ALLOWED_ORIGINS } from '../constants/http.js';

export function cors(req, res, next) {
  const { origin } = req.headers;

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin'); // so caches do not serve one origin's headers to another
    // GET, HEAD and POST are CORS-safelisted and pass whatever this says, which
    // is why creating and backtesting worked while PUT and DELETE did not: the
    // browser rejected their preflight and the fetch failed before it was sent.
    res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600'); // one preflight per 10 min
  }

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }

  next();
}
