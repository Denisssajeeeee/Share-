/* 
   *Name : youtube search,download mp3/mp4
   *Base : www(.)youtube(.)com
   *Author : DennCode
   *Channel : https://whatsapp.com/channel/0029Vb8gmt1HwXbFTbXXY43y
   *Note :
> Gunakan search terlebih dahulu untuk mendapatkan url atau videoId, lalu kirimkan ke detail untuk mengambil informasi lengkap video. Scraper downloadmp4 dan downloadmp3 ada dalam rencana, tetapi belum dibuat atau diuji di riwayat ini.

*/


const axios = require('axios');
const sampleInput = 'musik santai';
function extractYtInitialData(html) {
  if (typeof html !== 'string' || !html) return null;
  const patterns = [
    /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/,
    /ytInitialData\s*=\s*(\{[\s\S]*?\});\s*(?:var|window|let|const|<\/script>)/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1]);
      } catch (_) {
        // continue to fallback bracket scan
      }
    }
  }

  const markerIdx = html.indexOf('ytInitialData');
  if (markerIdx === -1) return null;

  const braceStart = html.indexOf('{', markerIdx);
  if (braceStart === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = braceStart; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const jsonSlice = html.slice(braceStart, i + 1);
        try {
          return JSON.parse(jsonSlice);
        } catch (_) {
          return null;
        }
      }
    }
  }

  return null;
}

function textFromRuns(obj) {
  if (!obj || typeof obj !== 'object') return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs.map((r) => (r && typeof r.text === 'string' ? r.text : '')).join('');
  }
  return '';
}

function pickThumbnail(thumbObj) {
  const thumbs = thumbObj && Array.isArray(thumbObj.thumbnails) ? thumbObj.thumbnails : [];
  if (!thumbs.length) return '';
  const sorted = [...thumbs].sort((a, b) => (b.width || 0) - (a.width || 0));
  return sorted[0].url || '';
}

function parseVideoRenderer(renderer) {
  if (!renderer || typeof renderer !== 'object' || !renderer.videoId) return null;

  const videoId = renderer.videoId;
  const title = textFromRuns(renderer.title);
  const channel =
    textFromRuns(renderer.ownerText) ||
    textFromRuns(renderer.longBylineText) ||
    textFromRuns(renderer.shortBylineText);
  const duration =
    textFromRuns(renderer.lengthText) ||
    (renderer.thumbnailOverlays || [])
      .map((ov) => textFromRuns(ov && ov.thumbnailOverlayTimeStatusRenderer && ov.thumbnailOverlayTimeStatusRenderer.text))
      .find(Boolean) ||
    '';
  const thumbnail = pickThumbnail(renderer.thumbnail);

  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channel,
    duration,
    thumbnail,
  };
}

function collectVideosFromData(ytInitialData) {
  const results = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node.videoRenderer && typeof node.videoRenderer === 'object') {
      const parsed = parseVideoRenderer(node.videoRenderer);
      if (parsed && !seen.has(parsed.videoId)) {
        seen.add(parsed.videoId);
        results.push(parsed);
      }
    }
    for (const key of Object.keys(node)) {
      walk(node[key]);
    }
  }

  walk(ytInitialData);
  return results;
}

async function scrape(input) {
  const source = 'https://www.youtube.com/results';
  const query = typeof input === 'string' ? input.trim() : input && typeof input.query === 'string' ? input.query.trim() : '';

  if (!query) {
    return {
      ok: false,
      error: 'Input kata kunci pencarian tidak valid atau kosong.',
      status: 400,
      responseData: null,
    };
  }

  try {
    const response = await axios.get(source, {
      params: { search_query: query },
      timeout: 20000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      validateStatus: () => true,
    });

    if (response.status < 200 || response.status >= 300) {
      return {
        ok: false,
        error: `Permintaan ke YouTube gagal dengan status ${response.status}.`,
        status: response.status,
        responseData: typeof response.data === 'string' ? response.data.slice(0, 500) : response.data || null,
      };
    }

    const ytInitialData = extractYtInitialData(response.data);
    const items = ytInitialData ? collectVideosFromData(ytInitialData) : [];

    return {
      ok: true,
      source,
      input,
      status: response.status,
      data: items,
      result: items,
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : 'Terjadi kesalahan saat melakukan pencarian.',
      status: err && err.response ? err.response.status : 500,
      responseData: err && err.response ? err.response.data : null,
    };
  }
}

module.exports = { scrape, sampleInput };