// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const compression = require('compression');
const helmet = require('helmet');

const PORT = process.env.PORT || 8080;
function envFlag(name, fallbackFalse = false) {
  const raw = (process.env[name] || '').toString().trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes') return true;
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false;
  return !!fallbackFalse;
}
const DEMO_MODE = envFlag('DEMO_MODE', false);
const GA4_PROPERTY_ID = process.env.GA4_PROPERTY_ID || '393664216';
const CACHE_TTL_SECONDS = parseInt(process.env.CACHE_TTL_SECONDS || '5', 10);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
// ALLOWED_FRAME_ANCESTORS expects a comma separated list of full origins (scheme+host[:port]).
// Users sometimes accidentally include paths or trailing slashes; normalize here to just origins.
const ALLOWED_FRAME_ANCESTORS = Array.from(new Set(
  (process.env.ALLOWED_FRAME_ANCESTORS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(entry => {
      // If it's already a clean origin, keep it; otherwise attempt to parse and fallback to regex extraction.
      try {
        const u = new URL(entry);
        return u.origin; // strips any path/query/hash
      } catch (e) {
        // Fallback: crude extraction of scheme://host[:port]
        const m = entry.match(/^(https?:\/\/[^/]+)/i);
        return m ? m[1] : entry.replace(/\/+$/, '');
      }
    })
    .filter(v => /^https?:\/\/[^\s]+$/i.test(v)) // only keep plausible origins
));
if (process.env.ALLOWED_FRAME_ANCESTORS && ALLOWED_FRAME_ANCESTORS.length === 0) {
  console.warn('ALLOWED_FRAME_ANCESTORS was provided but no valid origins were parsed from:', process.env.ALLOWED_FRAME_ANCESTORS);
}

const app = express();

// Security & performance middleware
// Configure a CSP that allows your current external scripts (CDNJS and Google Tag Manager)
// For development, we include 'unsafe-inline' to allow the inline gtag init. For production,
// consider removing 'unsafe-inline' and moving the inline block to an external JS file served from 'self'.
app.use(
  helmet({
    // Allow embedding (iframes) from specific parent domains (e.g., proyectoidis.org)
    // Helmet's frameguard (X-Frame-Options) conflicts with CSP frame-ancestors; disable it and use CSP only.
    frameguard: false,
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        // Allow scripts from self, cdnjs, GTM, and blob: (for audio worklets)
        scriptSrc: [
          "'self'",
          'blob:',
          'https://cdnjs.cloudflare.com',
          'https://www.googletagmanager.com',
          // Allow inline only while developing (remove in prod)
          "'unsafe-inline'",
        ],
        // Allow creation of workers/worklets (p5.sound uses AudioWorklet via blob:)
        workerSrc: ["'self'", 'blob:'],
        // XHR/fetch destinations
        connectSrc: [
          "'self'",
          'https://www.google-analytics.com',
          'https://www.googletagmanager.com',
          'https://cdnjs.cloudflare.com',
        ],
        imgSrc: ["'self'", 'data:', 'https://www.google-analytics.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        // Allow audio/media if needed by p5.sound
        mediaSrc: ["'self'", 'blob:', 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        // Allow the app to be embedded by specified parent sites
        frameAncestors: ["'self'", ...ALLOWED_FRAME_ANCESTORS],
      },
    },
    // Keep other helmet defaults
    crossOriginEmbedderPolicy: true,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  })
);
app.use(compression());

// CORS: allow all by default; if ALLOWED_ORIGINS set, restrict to those origins
if (ALLOWED_ORIGINS.length > 0) {
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server or same-origin (no Origin header)
        if (!origin) return callback(null, true);
        if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: false,
    })
  );
} else {
  app.use(cors());
}
app.use(express.json());

// Serve static files from /static with cache headers for assets
app.use(
  express.static(path.join(__dirname, 'static'), {
    maxAge: '1h', // cache static assets for 1 hour
    etag: true,
    lastModified: true,
  })
);

// Health check
app.get('/healthz', (_req, res) => res.status(200).send('ok'));

function isValidValue(v) {
  if (!v) return false;
  const val = String(v).trim().toLowerCase();
  return !(val === '' || val === '(not set)' || val === 'unknown');
}

// Demo data generator for development without credentials
function getDemoActiveUsers() {
  const screens = ['Home', 'Timeline', 'Map', 'Live', 'About'];
  const cities = ['Buenos Aires', 'Bogotá', 'Lima', 'Santiago', 'CDMX', 'Quito', 'Madrid', 'Barcelona'];
  const countries = ['Argentina', 'Colombia', 'Peru', 'Chile', 'Mexico', 'Ecuador', 'Spain'];

  const n = Math.floor(Math.random() * 5) + 2; // 2-6 users
  return Array.from({ length: n }).map(() => ({
    unifiedScreenName: screens[Math.floor(Math.random() * screens.length)],
    city: cities[Math.floor(Math.random() * cities.length)],
    country: countries[Math.floor(Math.random() * countries.length)],
  }));
}

function hasHostedGoogleRuntime() {
  return Boolean(
    process.env.K_SERVICE ||
    process.env.K_REVISION ||
    process.env.GAE_SERVICE ||
    process.env.FUNCTION_TARGET ||
    process.env.FUNCTIONS_FRAMEWORK ||
    process.env.GOOGLE_CLOUD_PROJECT
  );
}

function hasExplicitGoogleCredentials() {
  return Boolean(process.env.GA_CREDENTIALS_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

const USE_REAL_GA = !DEMO_MODE && (hasExplicitGoogleCredentials() || hasHostedGoogleRuntime());

if (!USE_REAL_GA) {
  if (!DEMO_MODE) {
    console.warn('Google Analytics credentials were not found. Falling back to demo data.');
  }

  // Demo mode endpoints (no GA4 credentials required)
  app.get('/active_users', (_req, res) => {
    res.json({ active_users: getDemoActiveUsers() });
  });

  app.get('/active_users_count', (_req, res) => {
    const count = Math.floor(Math.random() * 12) + 1; // 1-12
    res.json({ active_users_count: count });
  });
} else {
  // Real GA4 Realtime via official Node client
  const { BetaAnalyticsDataClient } = require('@google-analytics/data');

  let analyticsDataClient;
  if (process.env.GA_CREDENTIALS_JSON) {
    const info = JSON.parse(process.env.GA_CREDENTIALS_JSON);
    analyticsDataClient = new BetaAnalyticsDataClient({
      credentials: {
        client_email: info.client_email,
        private_key: info.private_key,
      },
      projectId: info.project_id,
    });
  } else {
    // Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS or Cloud Run SA)
    analyticsDataClient = new BetaAnalyticsDataClient();
  }

  // simple in-memory cache to reduce GA API calls
  const cache = {
    users: { data: null, ts: 0 },
    count: { data: null, ts: 0 },
  };
  const ttlMs = Math.max(0, CACHE_TTL_SECONDS) * 1000;

  app.get('/active_users', async (_req, res) => {
    try {
      if (ttlMs > 0 && Date.now() - cache.users.ts < ttlMs && cache.users.data) {
        return res.json(cache.users.data);
      }
      const [response] = await analyticsDataClient.runRealtimeReport({
        property: `properties/${GA4_PROPERTY_ID}`,
        dimensions: [
          { name: 'unifiedScreenName' },
          { name: 'city' },
          { name: 'country' },
        ],
        metrics: [{ name: 'activeUsers' }],
      });

      const active_users = (response.rows || [])
        .map(row => {
          const screen = row.dimensionValues?.[0]?.value || '';
          const city = row.dimensionValues?.[1]?.value || '';
          const country = row.dimensionValues?.[2]?.value || '';
          return { unifiedScreenName: screen, city, country };
        })
        .filter(u => isValidValue(u.unifiedScreenName) && isValidValue(u.city) && isValidValue(u.country));

      const payload = { active_users };
      cache.users = { data: payload, ts: Date.now() };
      res.json(payload);
    } catch (err) {
      console.error('Error in /active_users:', err?.message || err);
      res.status(500).json({ error: 'Failed to fetch real-time users' });
    }
  });

  app.get('/active_users_count', async (_req, res) => {
    try {
      if (ttlMs > 0 && Date.now() - cache.count.ts < ttlMs && cache.count.data) {
        return res.json(cache.count.data);
      }
      const [response] = await analyticsDataClient.runRealtimeReport({
        property: `properties/${GA4_PROPERTY_ID}`,
        metrics: [{ name: 'activeUsers' }],
      });

      const count = parseInt(response?.rows?.[0]?.metricValues?.[0]?.value || '0', 10);
      const payload = { active_users_count: count };
      cache.count = { data: payload, ts: Date.now() };
      res.json(payload);
    } catch (err) {
      console.error('Error in /active_users_count:', err?.message || err);
      res.status(500).json({ error: 'Failed to fetch real-time users count' });
    }
  });
}

// Root serves index.html explicitly (also covered by express.static)
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'static', 'index.html'));
});

// Explicit favicon route
app.get('/favicon.ico', (_req, res) => {
  res.sendFile(path.join(__dirname, 'static', 'assets', 'favicon.ico'));
});

app.listen(PORT, () => {
  console.log(
    `Server listening on http://localhost:${PORT}  DEMO_MODE=${DEMO_MODE ? 'ON' : 'OFF'}  (env DEMO_MODE="${process.env.DEMO_MODE || ''}")`
  );
});
