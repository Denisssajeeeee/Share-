
/* 
   *Name : Web To Apk Builder
   *Base : https(://)code-v-compiler-sr(.)vercel(.)app
   *Author : DennCode
   *Channel : https://whatsapp.com/channel/0029Vb8gmt1HwXbFTbXXY43y
   *Note :
> main: build apk, info, download, post, dll ambil semuanya jika memungkinkan
> Simpan helper sebagai cloudflare.cjs (persis) satu folder dengan scraper. Item tanpa url berisi kode langsung di field code.

*/

const axios = require('axios');

const BASE_URL = 'https://code-v-compiler-sr.vercel.app';

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 60000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Origin': BASE_URL,
    'Referer': `${BASE_URL}/`
  }
});

const sampleInput = {
  action: 'all',
  sourceType: 'link',
  url: 'https://example.com',
  appName: 'Example App',
  packageName: 'com.example.app',
  versionName: '1.0.0',
  versionCode: 1,
  options: {
    splash: true,
    splashType: 'default',
    splashText: 'Example App',
    splashSubtitle: '',
    splashBg: '#FFFFFF',
    splashFg: '#000000',
    splashMs: 2000,
    header: false,
    headerText: 'Example App',
    headerBg: '#3B82F6',
    headerFg: '#FFFFFF',
    orientation: 'portrait',
    js: true,
    zoom: false,
    permissions: ['INTERNET']
  }
};

function buildPayload(cfg) {
  const sourceType = cfg.sourceType === 'html' ? 'html' : 'link';
  const appName = String(cfg.appName || 'WebApp').trim();
  const rawOptions = cfg.options || {};

  const payload = {
    sourceType,
    appName,
    packageName: String(cfg.packageName || 'com.codev.webapp').trim(),
    versionName: String(cfg.versionName || '1.0.0').trim(),
    versionCode: Number(cfg.versionCode) || 1,
    options: {
      splash: rawOptions.splash !== undefined ? Boolean(rawOptions.splash) : true,
      splashType: rawOptions.splashType || 'default',
      splashText: rawOptions.splashText || appName,
      splashSubtitle: rawOptions.splashSubtitle || '',
      splashBg: rawOptions.splashBg || '#FFFFFF',
      splashFg: rawOptions.splashFg || '#000000',
      splashMs: Number(rawOptions.splashMs) || 2000,
      header: Boolean(rawOptions.header),
      headerText: rawOptions.headerText || appName,
      headerBg: rawOptions.headerBg || '#3B82F6',
      headerFg: rawOptions.headerFg || '#FFFFFF',
      orientation: rawOptions.orientation || 'portrait',
      js: rawOptions.js !== undefined ? Boolean(rawOptions.js) : true,
      zoom: Boolean(rawOptions.zoom),
      permissions: Array.isArray(rawOptions.permissions) ? rawOptions.permissions : ['INTERNET']
    }
  };

  if (sourceType === 'link') {
    payload.url = String(cfg.url || '').trim();
  } else {
    payload.html = String(cfg.html || '');
  }

  if (cfg.iconPng) {
    payload.iconPng = cfg.iconPng;
  }

  return payload;
}

async function fetchInfo() {
  const [healthRes, versionRes] = await Promise.allSettled([
    client.get('/api/health'),
    client.get('/api/version')
  ]);

  return {
    health: healthRes.status === 'fulfilled'
      ? { status: healthRes.value.status, data: healthRes.value.data }
      : { status: healthRes.reason?.response?.status || 500, error: healthRes.reason?.message },
    version: versionRes.status === 'fulfilled'
      ? { status: versionRes.value.status, data: versionRes.value.data }
      : { status: versionRes.reason?.response?.status || 500, error: versionRes.reason?.message }
  };
}

async function scrape(input) {
  try {
    const cfg = typeof input === 'string'
      ? { action: 'all', url: input }
      : (input || sampleInput);

    const action = (cfg.action || 'all').toLowerCase();

    if (action === 'info') {
      const info = await fetchInfo();
      return {
        ok: true,
        source: BASE_URL,
        input: cfg,
        status: 200,
        data: info,
        result: info
      };
    }

    if (action === 'status' || action === 'detail') {
      const id = cfg.id || cfg.buildId;
      if (!id) {
        return {
          ok: false,
          error: 'Parameter id / buildId wajib diisi untuk mengecek status build.',
          status: 400,
          responseData: null
        };
      }

      const res = await client.get(`/api/build/${encodeURIComponent(id)}`);
      const downloadUrl = res.data?.downloadUrl || res.data?.apkUrl || res.data?.url || null;

      return {
        ok: true,
        source: BASE_URL,
        input: cfg,
        status: res.status,
        data: res.data,
        result: res.data,
        media: downloadUrl ? [{ type: 'apk', url: downloadUrl }] : []
      };
    }

    if (action === 'download') {
      const downloadTarget = cfg.downloadUrl || (cfg.id ? `${BASE_URL}/api/build/${encodeURIComponent(cfg.id)}` : null);
      if (!downloadTarget) {
        return {
          ok: false,
          error: 'Parameter downloadUrl atau id wajib diisi untuk download.',
          status: 400,
          responseData: null
        };
      }

      const res = await client.get(downloadTarget, { responseType: 'arraybuffer' });
      const contentType = res.headers['content-type'] || '';
      const isJson = contentType.includes('application/json');
      const parsedBody = isJson ? JSON.parse(Buffer.from(res.data).toString('utf8')) : null;

      return {
        ok: true,
        source: BASE_URL,
        input: cfg,
        status: res.status,
        data: isJson ? parsedBody : {
          contentType,
          byteLength: res.data?.byteLength || 0,
          base64: Buffer.from(res.data).toString('base64')
        },
        media: [
          {
            type: 'apk',
            url: parsedBody?.downloadUrl || parsedBody?.apkUrl || downloadTarget,
            contentType
          }
        ]
      };
    }

    // Mode 'build' atau 'all': ambil info sistem + POST /api/build + cek status /api/build/:id jika ID tersedia
    const info = action === 'all' ? await fetchInfo() : null;
    const payload = buildPayload(cfg);

    if (payload.sourceType === 'link' && !payload.url) {
      return {
        ok: false,
        error: 'URL website tujuan wajib diisi saat sourceType = link.',
        status: 400,
        responseData: null
      };
    }

    const buildRes = await client.post('/api/build', payload, {
      headers: { 'Content-Type': 'application/json' }
    });

    const buildData = buildRes.data || {};
    const buildId = buildData.id || buildData.buildId || buildData.data?.id || null;
    let detailData = null;

    if (buildId) {
      try {
        const detailRes = await client.get(`/api/build/${encodeURIComponent(buildId)}`);
        detailData = detailRes.data;
      } catch (e) {
        detailData = { error: e.message, status: e.response?.status || null };
      }
    }

    const finalDownloadUrl =
      detailData?.downloadUrl ||
      detailData?.apkUrl ||
      buildData?.downloadUrl ||
      buildData?.apkUrl ||
      null;

    const combined = {
      ...(info ? { info } : {}),
      requestPayload: payload,
      build: buildData,
      ...(buildId ? { buildId, detail: detailData } : {}),
      downloadUrl: finalDownloadUrl
    };

    return {
      ok: true,
      source: BASE_URL,
      input: cfg,
      status: buildRes.status,
      data: combined,
      result: combined,
      media: finalDownloadUrl ? [{ type: 'apk', url: finalDownloadUrl }] : []
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message || 'Request gagal dijalankan',
      status: err.response?.status || 500,
      responseData: err.response?.data || null
    };
  }
}

module.exports = { scrape, sampleInput };
