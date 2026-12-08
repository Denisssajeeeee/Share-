/* 
   *Name : Get Am Preset
   *Base : am(.)zervida(.)my(.)id
   *Author : DennCode
   *Channel : https://whatsapp.com/channel/0029Vb8gmt1HwXbFTbXXY43y
   *Note :
> Alur pemakaian: Jalankan search terlebih dahulu, lalu kirim salah satu item dari result/items ke resolve. Contoh memanggil scrape(): const { scrape: searchScrape } = require('./search.cjs'); const { scrape: resolveScrape } = require('./resolve.cjs'); const resSearch = await searchScrape('jedag jedug'); const detail = await resolveScrape(resSearch.result[0]);

*/

const axios = require('axios');
const cf = require('./cloudflare.cjs');

const TARGET_PAGE = 'https://am.zervida.my.id/runtime/preset-finder.html';
const SEARCH_ENDPOINT = 'https://am.zervida.my.id/api/preset-finder/search';
const LINK_META_ENDPOINT = 'https://am.zervida.my.id/api/preset-finder/link-meta';
const SUGGESTIONS_ENDPOINT = 'https://am.zervida.my.id/api/preset-finder/suggestions';
const sampleInput = 'jedag jedug';

function isChallengeHtml(payload) {
  if (typeof payload !== 'string') return false;
  return payload.includes('Just a moment') || payload.includes('cf_chl_opt') || payload.includes('challenge-platform');
}

function isUrlInput(value) {
  return /^https?:\/\//i.test(value);
}

function buildHeaders(cfSession, extra = {}) {
  return {
    Cookie: cfSession?.cookieString || '',
    'User-Agent':
      cfSession?.userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: TARGET_PAGE,
    Origin: 'https://am.zervida.my.id',
    ...extra,
  };
}

function extractRawItems(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== 'object') return [];

  const directKeys = ['items', 'results', 'presets', 'entries', 'list', 'feeds', 'videos', 'data'];
  for (const key of directKeys) {
    if (Array.isArray(payload[key])) return payload[key];
  }

  const nestedContainers = ['data', 'result', 'payload', 'meta', 'response'];
  for (const containerKey of nestedContainers) {
    const sub = payload[containerKey];
    if (sub && typeof sub === 'object' && !Array.isArray(sub)) {
      for (const key of directKeys) {
        if (Array.isArray(sub[key])) return sub[key];
      }
    }
  }

  return [];
}

function extractSuggestionStrings(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) {
    return payload
      .map((item) => (typeof item === 'string' ? item : item?.query || item?.q || item?.text || item?.title || item?.label || ''))
      .map((s) => String(s || '').trim())
      .filter(Boolean);
  }
  if (typeof payload === 'object') {
    const raw = extractRawItems(payload);
    if (raw.length > 0) {
      return raw
        .map((item) => (typeof item === 'string' ? item : item?.query || item?.q || item?.text || item?.title || item?.label || ''))
        .map((s) => String(s || '').trim())
        .filter(Boolean);
    }
    const list = payload.suggestions || payload.queries || payload.data?.suggestions || [];
    if (Array.isArray(list)) {
      return list
        .map((item) => (typeof item === 'string' ? item : item?.query || item?.q || item?.text || item?.title || item?.label || ''))
        .map((s) => String(s || '').trim())
        .filter(Boolean);
    }
  }
  return [];
}

function detectPlatform(item, urlStr) {
  const combined = `${item?.platform || item?.source || item?.provider || ''} ${urlStr || ''} ${item?.title || item?.caption || ''}`.toLowerCase();
  if (combined.includes('tiktok')) return 'tiktok';
  if (combined.includes('youtube') || combined.includes('youtu.be')) return 'youtube';
  if (combined.includes('instagram')) return 'instagram';
  if (combined.includes('alight') || combined.includes('am.zervida')) return 'alight-motion';
  return item?.platform || item?.source || item?.provider || 'unknown';
}

function normalizeItem(item, index, query) {
  const obj = item && typeof item === 'object' ? item : { title: String(item || ''), url: isUrlInput(String(item || '')) ? String(item || '') : '' };
  const url =
    obj.url ||
    obj.presetUrl ||
    obj.link ||
    obj.shareUrl ||
    obj.videoUrl ||
    obj.pageUrl ||
    obj.sourceUrl ||
    '';
  const id = String(obj.id ?? obj.presetId ?? obj.slug ?? obj.code ?? obj.videoId ?? url ?? `item-${index + 1}`);
  const slug = String(obj.slug || obj.code || '');
  const title = String(obj.title || obj.name || obj.caption || obj.label || `Preset ${index + 1}`);
  const preview = String(obj.thumbnail || obj.thumb || obj.cover || obj.preview || obj.videoUrl || obj.mediaUrl || '');

  return {
    id,
    slug,
    title,
    platform: detectPlatform(obj, url),
    url,
    preview,
    query,
    meta: obj,
  };
}

async function doGetJson(url, headers) {
  try {
    return await axios.get(url, {
      headers,
      timeout: 20000,
      validateStatus: () => true,
    });
  } catch (err) {
    return {
      status: err?.response?.status || 500,
      data: err?.response?.data || { message: err.message },
      error: err,
    };
  }
}

async function doPostJson(url, body, headers) {
  try {
    return await axios.post(url, body, {
      headers: { ...headers, 'Content-Type': 'application/json' },
      timeout: 20000,
      validateStatus: () => true,
    });
  } catch (err) {
    return {
      status: err?.response?.status || 500,
      data: err?.response?.data || { message: err.message },
      error: err,
    };
  }
}

function isValidJsonResponse(res) {
  if (!res || res.status < 200 || res.status >= 300) return false;
  if (isChallengeHtml(res.data)) return false;
  if (typeof res.data === 'string') {
    const trimmed = res.data.trim();
    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) return false;
  }
  return true;
}

function parseJsonIfString(data) {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

async function querySearchEndpoint(query, cfSession) {
  const headers = buildHeaders(cfSession);
  const paramVariants = ['q', 'query', 'search', 'keyword'];

  for (const param of paramVariants) {
    const url = `${SEARCH_ENDPOINT}?${encodeURIComponent(param)}=${encodeURIComponent(query)}`;
    const res = await doGetJson(url, headers);
    if (isValidJsonResponse(res)) {
      const parsed = parseJsonIfString(res.data);
      const items = extractRawItems(parsed);
      if (items.length > 0) {
        return { res: { ...res, data: parsed }, items, usedParam: param, method: 'GET' };
      }
    }
  }

  const postBodies = [
    { q: query, query, search: query },
    { query },
    { q: query },
  ];
  for (const body of postBodies) {
    const postRes = await doPostJson(SEARCH_ENDPOINT, body, headers);
    if (isValidJsonResponse(postRes)) {
      const parsed = parseJsonIfString(postRes.data);
      const items = extractRawItems(parsed);
      if (items.length > 0) {
        return { res: { ...postRes, data: parsed }, items, usedParam: Object.keys(body).join(','), method: 'POST' };
      }
    }
  }

  const fallbackGet = await doGetJson(`${SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`, headers);
  const parsedFallback = parseJsonIfString(fallbackGet.data);
  return {
    res: { ...fallbackGet, data: parsedFallback },
    items: isValidJsonResponse(fallbackGet) ? extractRawItems(parsedFallback) : [],
    usedParam: 'q',
    method: 'GET',
  };
}

async function queryLinkMeta(urlInput, cfSession) {
  const headers = buildHeaders(cfSession);
  const candidates = [
    `${LINK_META_ENDPOINT}?url=${encodeURIComponent(urlInput)}`,
    `${LINK_META_ENDPOINT}?link=${encodeURIComponent(urlInput)}`,
  ];

  for (const u of candidates) {
    const res = await doGetJson(u, headers);
    if (isValidJsonResponse(res)) {
      const parsed = parseJsonIfString(res.data);
      const items = extractRawItems(parsed);
      if (items.length > 0) {
        return { res: { ...res, data: parsed }, items };
      }
      if (parsed && typeof parsed === 'object' && (parsed.title || parsed.url || parsed.id || parsed.data)) {
        const single = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
          ? { url: urlInput, ...parsed.data }
          : { url: urlInput, ...parsed };
        return { res: { ...res, data: parsed }, items: [single] };
      }
    }
  }

  const postRes = await doPostJson(LINK_META_ENDPOINT, { url: urlInput, link: urlInput }, headers);
  if (isValidJsonResponse(postRes)) {
    const parsed = parseJsonIfString(postRes.data);
    const items = extractRawItems(parsed);
    if (items.length > 0) {
      return { res: { ...postRes, data: parsed }, items };
    }
    if (parsed && typeof parsed === 'object') {
      return { res: { ...postRes, data: parsed }, items: [{ url: urlInput, ...parsed }] };
    }
  }

  return null;
}

async function querySuggestionsFallback(query, cfSession) {
  const headers = buildHeaders(cfSession);
  const res = await doGetJson(`${SUGGESTIONS_ENDPOINT}?q=${encodeURIComponent(query)}`, headers);
  if (!isValidJsonResponse(res)) return [];
  const parsed = parseJsonIfString(res.data);
  const suggestions = extractSuggestionStrings(parsed);
  for (const sug of suggestions.slice(0, 3)) {
    if (sug.toLowerCase() === query.toLowerCase()) continue;
    const subAttempt = await querySearchEndpoint(sug, cfSession);
    if (subAttempt.items.length > 0) {
      return subAttempt.items;
    }
  }
  return [];
}

async function scrape(input) {
  const rawInput = typeof input === 'string'
    ? input.trim()
    : String(input?.query ?? input?.q ?? input?.url ?? input?.link ?? '').trim();

  if (!rawInput) {
    return {
      ok: false,
      error: 'Input query pencarian tidak boleh kosong',
      status: 400,
      responseData: null,
    };
  }

  try {
    let cfSession = await cf.bypassCloudflare(TARGET_PAGE, { forceFresh: false });

    if (isUrlInput(rawInput)) {
      let metaResult = await queryLinkMeta(rawInput, cfSession);
      if (!metaResult || metaResult.res?.status === 403 || metaResult.res?.status === 503 || isChallengeHtml(metaResult.res?.data)) {
        cfSession = await cf.bypassCloudflare(TARGET_PAGE, { forceFresh: true });
        metaResult = await queryLinkMeta(rawInput, cfSession);
      }

      if (metaResult && isValidJsonResponse(metaResult.res) && metaResult.items.length > 0) {
        const items = metaResult.items.map((item, idx) => normalizeItem(item, idx, rawInput));
        return {
          ok: true,
          source: LINK_META_ENDPOINT,
          input: rawInput,
          status: metaResult.res.status,
          data: {
            query: rawInput,
            total: items.length,
            items,
          },
          result: items,
        };
      }
    }

    let attempt = await querySearchEndpoint(rawInput, cfSession);

    if (attempt.res?.status === 403 || attempt.res?.status === 503 || isChallengeHtml(attempt.res?.data)) {
      cfSession = await cf.bypassCloudflare(TARGET_PAGE, { forceFresh: true });
      attempt = await querySearchEndpoint(rawInput, cfSession);
    }

    if (!isValidJsonResponse(attempt.res)) {
      return {
        ok: false,
        error: `Gagal mengambil data pencarian preset (HTTP ${attempt.res?.status || 'unknown'})`,
        status: attempt.res?.status || 500,
        responseData: attempt.res?.data ?? null,
      };
    }

    let rawItems = attempt.items;
    let effectiveSource = SEARCH_ENDPOINT;

    if (rawItems.length === 0) {
      const simplifiedWords = rawInput
        .toLowerCase()
        .replace(/\b(preset|am|alight\s*motion|tiktok|vt|video|terbaru|viral|2025|2026)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (simplifiedWords && simplifiedWords !== rawInput.toLowerCase()) {
        const simplifiedAttempt = await querySearchEndpoint(simplifiedWords, cfSession);
        if (simplifiedAttempt.items.length > 0) {
          rawItems = simplifiedAttempt.items;
        }
      }
    }

    if (rawItems.length === 0) {
      const suggestionItems = await querySuggestionsFallback(rawInput, cfSession);
      if (suggestionItems.length > 0) {
        rawItems = suggestionItems;
        effectiveSource = SEARCH_ENDPOINT;
      }
    }

    const items = rawItems.map((item, idx) => normalizeItem(item, idx, rawInput));

    return {
      ok: true,
      source: effectiveSource,
      input: rawInput,
      status: attempt.res.status,
      data: {
        query: rawInput,
        total: items.length,
        items,
      },
      result: items,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Terjadi kesalahan saat scraping pencarian preset',
      status: err?.response?.status || 500,
      responseData: err?.response?.data ?? null,
    };
  }
}

module.exports = { scrape, sampleInput };

/*
✓ vm.Script : Sintaks valid
↻ Perbaikan otomatis: 1x
✓ File temporary berhasil dibuat
✓ node --check : Sintaks valid
• Input uji (sampleInput dari AI): jedag jedug
✓ Runtime : Scraper berhasil dijalankan (HTTP 200)
✓ Review : Hasil sesuai instruksi

Hasil scrape:
{
  "ok": true,
  "source": "https://am.zervida.my.id/api/preset-finder/search",
  "input": "jedag jedug",
  "status": 200,
  "data": {
    "query": "jedag jedug",
    "total": 20,
    "items": [
      {
        "id": "",
        "slug": "",
        "title": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oceABf00CiDpI333PBrgiBMCEIVtA8UqEBmdOn~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ef993053&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=yCSDOLVGmAhERAxBW0zdCVKyqIo%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7710971660144463124",
          "video_id": "7710971660144463124",
          "title": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
          "description": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1\n#jarrprst jj kece😋\n#presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oceABf00CiDpI333PBrgiBMCEIVtA8UqEBmdOn~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ef993053&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=yCSDOLVGmAhERAxBW0zdCVKyqIo%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oE7BGeQTEIYSQ8vveAWALDYFQ2rbAFpUQDePcZ~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_028629f6&x-expires=1796828400&x-signature=VXriN3%2B2Y8pxOaZXmp5f%2FrTgcP0%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogQD7eGbLGvTBvFwarpUADpEeQcQQSAeAWbYlI~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_f6d60e8f&x-expires=1796828400&x-signature=bUcGMcuGfhtbV4pOzMI7hBh3FEY%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 15,
          "wmplay": "https://v38.tiktokcdn.com/c69e417a6d588b0f7856f3acbc98b871/6b1979f6/video/tos/alisg/tos-alisg-pve-0037/oUtrBCGGi03iUM3AzgNIAqPEVeMOBBQ0Cf1E3p/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3217&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDk4Z2c0ZjM3aDs8PDc3NkBpM3FzbW45cnRnZjMzODgzNUAwMzNfNmNgXjQxYDIvYmIyYSNpNi40MmRjci5hLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "play": "https://v38.tiktokcdn.com/c69e417a6d588b0f7856f3acbc98b871/6b1979f6/video/tos/alisg/tos-alisg-pve-0037/oUtrBCGGi03iUM3AzgNIAqPEVeMOBBQ0Cf1E3p/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3217&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDk4Z2c0ZjM3aDs8PDc3NkBpM3FzbW45cnRnZjMzODgzNUAwMzNfNmNgXjQxYDIvYmIyYSNpNi40MmRjci5hLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "size": 6360848,
          "create_time": 1795350500,
          "author": {
            "unique_id": "jarkcww",
            "nickname": "Jarr (am premium dibio)",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/cbbfbb082acf951f7c71a7d46bcfc013~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_3d2ea165&x-expires=1796828400&x-signature=8fmNXIHkUEW0Ytn2WqUPxlnRF4w%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=0a41b843&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=jLsHASQ8rGHFrAewI93XaF%2FXHns%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7697200465557081364",
          "video_id": "7697200465557081364",
          "title": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
          "description": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam\n#prstsall - gitu aja\n#gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=0a41b843&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=jLsHASQ8rGHFrAewI93XaF%2FXHns%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_39e0d1f2&x-expires=1796828400&x-signature=6k7DNRJnC10k9nk%2FLYJCZt37T90%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oQRnaE6ErI0AxoXfebIAgjDVEXuFEDAfCAoI8o~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_c2026157&x-expires=1796828400&x-signature=9rVkKUsn3SW355LreeU%2B1lC8CO4%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 11,
          "wmplay": "https://v38.tiktokcdn.com/c5682ec93fb2c10b0c58b78680a9aa08/6b1979f2/video/tos/alisg/tos-alisg-pve-0037/og1xrVB0o7gEEJuyDAELaeIfAj0AtFIDQnoCuf/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=834&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDQzNDNpZTNkOTc3OGg7N0BpM3RoO3g5cjN5ZTMzODgzNEAxXjZfXy1jNWAxLi5fYzMvYSNrYjFuMmQ0MTVhLS1kLzFzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
          "play": "https://v38.tiktokcdn.com/c5682ec93fb2c10b0c58b78680a9aa08/6b1979f2/video/tos/alisg/tos-alisg-pve-0037/og1xrVB0o7gEEJuyDAELaeIfAj0AtFIDQnoCuf/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=834&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDQzNDNpZTNkOTc3OGg7N0BpM3RoO3g5cjN5ZTMzODgzNEAxXjZfXy1jNWAxLi5fYzMvYSNrYjFuMmQ0MTVhLS1kLzFzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
          "size": 1243274,
          "create_time": 1792144147,
          "author": {
            "unique_id": "prstsall",
            "nickname": "sallcoopys!`ft 𝙂𝙂",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/16b3454a2fda6ecaaaf4adf421598068~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_e96ef7b4&x-expires=1796828400&x-signature=FvdcFR3OvjJCCbMAB9QT8eC%2FfoU%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt ",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=2bddcc70&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=HDAZYaN3wwkjbRiFk5MriUwFjfs%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7695705392059403521",
          "video_id": "7695705392059403521",
          "title": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt ",
          "description": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=2bddcc70&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=HDAZYaN3wwkjbRiFk5MriUwFjfs%3D",
          "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-dmt-logom:tos-alisg-i-0068/oQaABYsDyXB0i3NEAjM9FA40EXoIAviYNnVdA.image?dr=1355&refresh_token=v3_0b3fedcf&x-expires=1796828400&x-signature=5iltDgyQVHxrKoVOMY4QFzq%2BPb4%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oEqbIMBEADEz1gdMCoHBfF36MBcy5I9eRKzVyB~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_b30983a3&x-expires=1796828400&x-signature=T6EU94CPADFFFDQzvNC1fLZXST4%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 20,
          "wmplay": "https://v38.tiktokcdn.com/71d373ce847d4683833f6e91dccb74d8/6b1979fb/video/alisg/mps/logo/v2/r/p/v1c044g50000db6a6efog65tffana110/ba741237e3c6450187276ebbd257b79e/5ca46574bf92c3908deeeb9120ae0cc1/mp4/main.mp4?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=0&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDo6NWVoOjo0ODk2OjU3ZEBpMzRxaXc5cmhkZTMzODczNEA2XzJhXzMvNS0xYGIwLjRfYSMuXl5jMmRjMzNhLS1kMWBzcw%3D%3D&definition=720p&du=20&item_id=7695705392059403521&l=2026120823551764D93E51EC5F253B2F66&logo_type=tiktok&user_text=aldyeditor655&btag=e000bd000",
          "play": "https://v38.tiktokcdn.com/d463c2330fc93a3a4b1477c02387d3d4/6b1979fb/video/tos/alisg/tos-alisg-pve-0037c001/ooRDFBVeKE6CBHMMIQD4EfC5coz7qEA9JB1RgJ/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1214&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=N2k5NDY1NmU1Zzs5ZTM4NEBpMzRxaXc5cmhkZTMzODczNEAvXjIzMTAyNV8xLTYuLzUzYSMuXl5jMmRjMzNhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "size": 3180482,
          "create_time": 1791796090,
          "author": {
            "unique_id": "aldyeditor655",
            "nickname": "𝐀𝐥𝐝𝐲 𝐏𝐫𝐳𝐭♋",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/1503c120fbfd4ce956ea18b216130796~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_4d53cb83&x-expires=1796828400&x-signature=KjgTM5NBacsJdgGBvw59NgaIBtw%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=bf26f9c4&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Waxf1s1VP3dTLzT6b52M9SztzxE%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7681477262042057991",
          "video_id": "7681477262042057991",
          "title": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_",
          "description": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_\n#soalippy - Kane, Trendkah? 😣💐\n#presetalightmotion #jjkece #preset #presetam\n@mariskiww_",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=bf26f9c4&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Waxf1s1VP3dTLzT6b52M9SztzxE%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_a8a43584&x-expires=1796828400&x-signature=w8y%2BP6bVcOXBMyfPTGZF2VCSinI%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocD0cp0hQB0mZQE8dfVLCbzBDSeihgqPAjAIFq~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_a8a15b2a&x-expires=1796828400&x-signature=2GyxFYJcIIByMXBFSMo4qjzPWpM%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 32,
          "wmplay": "https://v38.tiktokcdn.com/d1007ec024bd4515d269f6ce033e9bb7/6b197a07/video/tos/alisg/tos-alisg-pve-0037/oMiCifha0g9VDObIgZzEAhBpFBmFQV4PqqSjye/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3552&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZTpmZDw4ZzU3Zzk6MzRmPEBpam9tc3M5cjs0ZDMzODgzNUAvMS82NGEzXmMxMDMzNDEyYSM1aHFsMmRjNmFhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "play": "https://v38.tiktokcdn.com/d1007ec024bd4515d269f6ce033e9bb7/6b197a07/video/tos/alisg/tos-alisg-pve-0037/oMiCifha0g9VDObIgZzEAhBpFBmFQV4PqqSjye/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3552&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZTpmZDw4ZzU3Zzk6MzRmPEBpam9tc3M5cjs0ZDMzODgzNUAvMS82NGEzXmMxMDMzNDEyYSM1aHFsMmRjNmFhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "size": 14572966,
          "create_time": 1788483304,
          "author": {
            "unique_id": "soalippy",
            "nickname": "Soacoopys! `𝟖𝐗",
            "avatar": "https://p19-common-sign.tiktokcdn.com/tos-alisg-avt-0068/f7924505f7b5118ea699e1a6b06753a1~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_a5014c35&x-expires=1796828400&x-signature=lu%2BWeRDUGM6fXaa4yMtIJSWT97E%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno ",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/509979d806f1457f8f31bd4441ccfba7~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=e97f35a1&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=QsJJEjabL%2FpXzLXqp3EptYe%2Beig%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7650679446999010561",
          "video_id": "7650679446999010561",
          "title": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno ",
          "description": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno\n#jedagjedug #presetalightmotion #freefire #fyp\n@XRifzz [𝙓𝟲]\nw/@vno",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/509979d806f1457f8f31bd4441ccfba7~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=e97f35a1&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=QsJJEjabL%2FpXzLXqp3EptYe%2Beig%3D",
          "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogJC4fKs2gXVDJbIBP8EAcBQrBLFInvfqUvDAw~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_6cb9d9cf&x-expires=1796828400&x-signature=OpQklRalygJGyS5uSMHueiWzj2o%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/okRQJKewILAHxsDAQWcGA5fsqpWBe4oZbG8eFS~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_a5a97f00&x-expires=1796828400&x-signature=HDxT2vAxX13JjYMbMIsefc4H3uo%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 24,
          "wmplay": "",
          "play": "https://v38.tiktokcdn.com/eb3185a869051898e0ed91275ac3f673/6b1979ff/video/tos/alisg/tos-alisg-ve-0068c800-sg/oMJC2wFLUIDFc8QAv4LgffEDqsENVFPBQIHKrB/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=2791&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDM1PDNoOmk8MzM8aWk8ZkBpM255eXg5cnFkOzMzODgzNEAuXy9gNS40Ni0xL19jY2FhYSNwYG0tMmQ0a2phLS1kLy1zcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "size": 8581157,
          "create_time": 1781312659,
          "author": {
            "unique_id": "03ditzxx",
            "nickname": "D¡tzxx'",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/832e8d0f11c9f3074aff1766f65bda1f~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_047a219e&x-expires=1796828400&x-signature=tF%2BZHM4nDMRX1Pf0UdGVEeVLVAE%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&s=SEARCH&sc=avatar"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ec1d03db&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=1isw3%2F4i%2BOW2%2F4%2Bk%2Fz0cPYMwL9o%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7715807969551731986",
          "video_id": "7715807969551731986",
          "title": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
          "description": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage\n#marz4you || tora tora. Trend? 😜\n-\n#alightmotion #dibawah5mb🎟️\n#xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
          "cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ec1d03db&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=1isw3%2F4i%2BOW2%2F4%2Bk%2Fz0cPYMwL9o%3D",
          "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_dce0172f&x-expires=1796828400&x-signature=GkzSqn5AcRJAFIEQx8GFBORfi0A%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&s=SEARCH&sc=dynamic_cover&biz_tag=tt_video",
          "origin_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/okJdBEUiKu4fWcsVJwAgHIyiIAW1tyB1mVbAiA~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_1695a209&x-expires=1796828400&x-signature=KdDr9rzXZbfC9HxLFy5YbxWtv40%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 18,
          "wmplay": "https://v38.tiktokcdn.com/65482bc0c377d9715eedf63da14a49d8/6b1979f9/video/tos/alisg/tos-alisg-pv-0037/oskitDWiEWyBuUiAdUtBfAVKcVAiQvgwD2h1E4/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1657&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=andvaGw5cmQzZjMzODgzNEBpandvaGw5cmQzZjMzODgzNEBeYDJfMmRzcF5hLS1kL2BzYSNeYDJfMmRzcF5hLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0007d000",
          "play": "https://v38.tiktokcdn.com/65482bc0c377d9715eedf63da14a49d8/6b1979f9/video/tos/alisg/tos-alisg-pv-0037/oskitDWiEWyBuUiAdUtBfAVKcVAiQvgwD2h1E4/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1657&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=andvaGw5cmQzZjMzODgzNEBpandvaGw5cmQzZjMzODgzNEBeYDJfMmRzcF5hLS1kL2BzYSNeYDJfMmRzcF5hLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0007d000",
          "size": 3925610,
          "create_time": 1796476545,
          "author": {
            "unique_id": "marz_official12",
            "nickname": "Marz`Prstt",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/1ef4746186ed7e92836385a2b441bc5e~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_cb3e7e21&x-expires=1796828400&x-signature=Wz7gVTORgQ6NW1TiEkGFu6cjago%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=723720fd&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Ic92K14nEiyAPIaInVSKSZh7Ebc%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7691864677898325300",
          "video_id": "7691864677898325300",
          "title": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii",
          "description": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii\n#soalippy - serem or kece😣🥶\n#presetalightmotion #preset #jjkece #presetam\n@danxasliii",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=723720fd&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Ic92K14nEiyAPIaInVSKSZh7Ebc%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_6200511e&x-expires=1796828400&x-signature=P8y6vvog8yClWdHt5jxi5KObHW8%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/osNEAfieeLbNkSfAgVIGzMe0gIuzAsXVMI7Fyt~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_f1a81202&x-expires=1796828400&x-signature=oFVtbiQ3jmn1qr%2F10wskveF1pRE%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 18,
          "wmplay": "https://v38.tiktokcdn.com/8a8adf159d90946ed7abd8f668fe8a27/6b1979f9/video/tos/alisg/tos-alisg-pve-0037/o0v7FFAe8AAVUsLLAMtVqfNpfQMIXSQlIffiZn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3428&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=PDw6aTc0NTRoNjs3ZWY6Z0Bpajtxa3Y5cjNpZDMzODgzNUAtXl8zNV4yXzUxXi01Ni8uYSNqbV5wMmRrb3NhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "play": "https://v38.tiktokcdn.com/8a8adf159d90946ed7abd8f668fe8a27/6b1979f9/video/tos/alisg/tos-alisg-pve-0037/o0v7FFAe8AAVUsLLAMtVqfNpfQMIXSQlIffiZn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3428&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=PDw6aTc0NTRoNjs3ZWY6Z0Bpajtxa3Y5cjNpZDMzODgzNUAtXl8zNV4yXzUxXi01Ni8uYSNqbV5wMmRrb3NhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
          "size": 8192049,
          "create_time": 1790901856,
          "author": {
            "unique_id": "soalippy",
            "nickname": "Soacoopys! `𝟖𝐗",
            "avatar": "https://p19-common-sign.tiktokcdn.com/tos-alisg-avt-0068/f7924505f7b5118ea699e1a6b06753a1~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_a5014c35&x-expires=1796828400&x-signature=lu%2BWeRDUGM6fXaa4yMtIJSWT97E%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime ",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=c992f513&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=10FH0U5FeoQoJ0Xx2WZ6rnWGSXo%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7707877281619791124",
          "video_id": "7707877281619791124",
          "title": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime ",
          "description": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime\naku malu malu 😋\n#preset5mb #presetxml #presetam #presetalightmotion #jjanime",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=c992f513&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=10FH0U5FeoQoJ0Xx2WZ6rnWGSXo%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_ca3a9f88&x-expires=1796828400&x-signature=qza%2Fys2viyC0GvalEa%2BUTCaftvM%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYIz1eIA4NAFpE84nZjWe7fwFKDDDCjITBZV83~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_eef28a56&x-expires=1796828400&x-signature=SwKBTakZje%2BeiKvWaCsrFns7abc%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 14,
          "wmplay": "",
          "play": "https://v38.tiktokcdn.com/bf66611ae7a2661544d55865040a3c47/6b1979f5/video/tos/alisg/tos-alisg-pve-0037c001/ogK7Df9eIEu4IZ4t5gVAFCh3QKj8AOmSfDmDmk/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=923&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OGZoNjxpZWdnZ2RoPDU2aEBpanBnZng5cnF4ZTMzODczNEAuLzFhMGA1Ni4xNS5gXl9eYSNoMzNyMmRrL29hLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
          "size": 1695148,
          "create_time": 1794630036,
          "author": {
            "unique_id": "satopreset",
            "nickname": "Sato🥕",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/27a7012c447d145fcc281df59c6f6682~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_d9e2b43b&x-expires=1796828400&x-signature=Il4N%2FV6tNHU6AiYjcwmVTVsgkHk%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01 ",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=d439d91a&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=JrkymEQxREDBNPqT6zbUQdVK5Gw%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7685597860758523157",
          "video_id": "7685597860758523157",
          "title": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01 ",
          "description": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01\n.#masraysz_am || kece nih 💐😋\n-\n.#jj\n.#presetalightmotion\n.#foryou\n.#gemsergemser🗿👍\n.CR:@weynpreset01",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=d439d91a&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=JrkymEQxREDBNPqT6zbUQdVK5Gw%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_7724a5f1&x-expires=1796828400&x-signature=aiiIBB482YhyvYZ3o4DbD%2BEFv%2Fg%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o0LEIqCCwFu2ABcfVquFRCgpoEQ7fBCDQoupLg~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_de69da6d&x-expires=1796828400&x-signature=672Gb35PKsFq5ok2DVoYZW1jcCI%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&sc=feed_cover&biz_tag=tt_video&s=SEARCH",
          "duration": 30,
          "wmplay": "https://v38.tiktokcdn.com/059e9172c7da89f1e027631bfaadcf44/6b197a05/video/tos/alisg/tos-alisg-pve-0037c001/o8yA0pBviCBCVuoAHIUbAA3CY3KIEuQfw1FEPi/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=574&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OWRoNzxmOjtmOTxlO2RoN0BpajRlNHE5cjRlZDMzODczNEAuNDRhNTVjXjIxNV41MTAxYSNhYi5gMmRjaGhhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "play": "https://v38.tiktokcdn.com/059e9172c7da89f1e027631bfaadcf44/6b197a05/video/tos/alisg/tos-alisg-pve-0037c001/o8yA0pBviCBCVuoAHIUbAA3CY3KIEuQfw1FEPi/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=574&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OWRoNzxmOjtmOTxlO2RoN0BpajRlNHE5cjRlZDMzODczNEAuNDRhNTVjXjIxNV41MTAxYSNhYi5gMmRjaGhhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "size": 2224193,
          "create_time": 1789442703,
          "author": {
            "unique_id": "masraysz_am",
            "nickname": "— Ràysz★",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/7c6b548e93fa301acd6f55f5338fdd92~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_69230841&x-expires=1796828400&x-signature=Au%2FmFTfXT5QOjLjWquqAZxZ4Whk%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "",
        "slug": "",
        "title": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "platform": "tiktok",
        "url": "",
        "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=42d55aa5&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=a5NmrwZ9MXKK2vRyZxqwcBP9JJA%3D",
        "query": "jedag jedug",
        "meta": {
          "aweme_id": "7703866101347781894",
          "video_id": "7703866101347781894",
          "title": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
          "description": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam\n#prstsall - kane\n#gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
          "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=42d55aa5&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=a5NmrwZ9MXKK2vRyZxqwcBP9JJA%3D",
          "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_92bca451&x-expires=1796828400&x-signature=Nz9ILGi%2BqB%2BAXOavqL4jdxzq7qk%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&sc=dynamic_cover&biz_tag=tt_video&s=SEARCH",
          "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocD7QV0CUhMIETLrohgA5fA44hAekdImru0gfG~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_df8afc58&x-expires=1796828400&x-signature=BhU02Iv3ngCKnXUz2Sh9xWnpKKA%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
          "duration": 29,
          "wmplay": "https://v38.tiktokcdn.com/e3eabffd6ae05fa8e42aef8bfc6472bd/6b197a04/video/tos/alisg/tos-alisg-pve-0037/osCCyfaTQgfVDTaIg8kEAOBcRB6FQ07dqwGKbn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3637&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDk1aGg4NDU0ZGRpNGY7ZkBpanJybWw5cjZ0ZTMzODgzNEAyXmFgX2MtNWIxLy0wLTI0YSNgZGsvMmRrMGhhLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "play": "https://v38.tiktokcdn.com/e3eabffd6ae05fa8e42aef8bfc6472bd/6b197a04/video/tos/alisg/tos-alisg-pve-0037/osCCyfaTQgfVDTaIg8kEAOBcRB6FQ07dqwGKbn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3637&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDk1aGg4NDU0ZGRpNGY7ZkBpanJybWw5cjZ0ZTMzODgzNEAyXmFgX2MtNWIxLy0wLTI0YSNgZGsvMmRrMGhhLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
          "size": 13857754,
          "create_time": 1793696254,
          "author": {
            "unique_id": "prstsall",
            "nickname": "sallcoopys!`ft 𝙂𝙂",
            "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/16b3454a2fda6ecaaaf4adf421598068~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_e96ef7b4&x-expires=1796828400&x-signature=FvdcFR3OvjJCCbMAB9QT8eC%2FfoU%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
          },
          "source": "tiktok"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=cuGSdO5c2eI",
        "slug": "",
        "title": "Dek nonton apa dek ...😅😂 ||Jedag Jedug anime ✨ #anime #romance #berandafypシ",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=cuGSdO5c2eI",
        "preview": "https://i.ytimg.com/vi/cuGSdO5c2eI/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "cuGSdO5c2eI",
          "video_id": "cuGSdO5c2eI",
          "title": "Dek nonton apa dek ...😅😂 ||Jedag Jedug anime ✨ #anime #romance #berandafypシ",
          "description": "Deskripsi ~ YOO..Minna Terima kasih banyak buat kalian yang udah mampir ke channel saya , semoga kalian semua ...",
          "cover": "https://i.ytimg.com/vi/cuGSdO5c2eI/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796743129,
          "author": {
            "unique_id": "FADLY SENP4IZ シ",
            "nickname": "FADLY SENP4IZ シ",
            "avatar": ""
          },
          "channel_id": "UCGMno0Sxb-jIk2cRJ058YzA",
          "channel_title": "FADLY SENP4IZ シ",
          "published_at": "2026-12-08T15:18:49Z",
          "url": "https://www.youtube.com/watch?v=cuGSdO5c2eI"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=P0pQk5gI8Io",
        "slug": "",
        "title": "PRESET FF KASIH TAU RCTI KALO YANG INI LEBIH OKE COLLAB BER 9 🥶🤙",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=P0pQk5gI8Io",
        "preview": "https://i.ytimg.com/vi/P0pQk5gI8Io/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "P0pQk5gI8Io",
          "video_id": "P0pQk5gI8Io",
          "title": "PRESET FF KASIH TAU RCTI KALO YANG INI LEBIH OKE COLLAB BER 9 🥶🤙",
          "description": "8465 #presetalightmotion #presetalightmotionjedagjedug #presetam #presetalightmotionpro #jedagjedug #am #alightmotionpro ...",
          "cover": "https://i.ytimg.com/vi/P0pQk5gI8Io/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796737244,
          "author": {
            "unique_id": "Swantuy 21",
            "nickname": "Swantuy 21",
            "avatar": ""
          },
          "channel_id": "UCzFLC5SYJyD-3RyUIZ7XaYA",
          "channel_title": "Swantuy 21",
          "published_at": "2026-12-08T13:40:44Z",
          "url": "https://www.youtube.com/watch?v=P0pQk5gI8Io"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=SwNZyo-9DjY",
        "slug": "",
        "title": "HIGHLIGHTS LUKAS SAVAGE || MOBILE LEGENDS #mlbb #mlbbshorts #ml #fypシ゚viral",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=SwNZyo-9DjY",
        "preview": "https://i.ytimg.com/vi/SwNZyo-9DjY/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "SwNZyo-9DjY",
          "video_id": "SwNZyo-9DjY",
          "title": "HIGHLIGHTS LUKAS SAVAGE || MOBILE LEGENDS #mlbb #mlbbshorts #ml #fypシ゚viral",
          "description": "tag🏷️: Preset am dibawah 5mb terbaru preset am terbaru preset preset alightmotion preset alight motion jedag jedug preset ...",
          "cover": "https://i.ytimg.com/vi/SwNZyo-9DjY/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796734765,
          "author": {
            "unique_id": "Afri Kecee",
            "nickname": "Afri Kecee",
            "avatar": ""
          },
          "channel_id": "UCmctbof4LbDFEg9rNPJFxfw",
          "channel_title": "Afri Kecee",
          "published_at": "2026-12-08T12:59:25Z",
          "url": "https://www.youtube.com/watch?v=SwNZyo-9DjY"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=0QNh99_Yzo8",
        "slug": "",
        "title": "Preset am ff dj meu amorr dibawah 5mb viral 🌿",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=0QNh99_Yzo8",
        "preview": "https://i.ytimg.com/vi/0QNh99_Yzo8/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "0QNh99_Yzo8",
          "video_id": "0QNh99_Yzo8",
          "title": "Preset am ff dj meu amorr dibawah 5mb viral 🌿",
          "description": "preset cek pun komentar atau saluran whatsapp https://whatsapp.com/channel/0029Vb8vXDpHgZWYF1gRUD1n ...",
          "cover": "https://i.ytimg.com/vi/0QNh99_Yzo8/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796734321,
          "author": {
            "unique_id": "Fckng Brek",
            "nickname": "Fckng Brek",
            "avatar": ""
          },
          "channel_id": "UCBCefgptJUz29lndiuXtpEA",
          "channel_title": "Fckng Brek",
          "published_at": "2026-12-08T12:52:01Z",
          "url": "https://www.youtube.com/watch?v=0QNh99_Yzo8"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=F6q-n3XOuWc",
        "slug": "",
        "title": "DJ SOUND ELITE CEES V2 COCOK BUAT BANTAI KROCO MENGKANE JEDAG JEDUG VIRAL TIKTOK TERBARU 2026🎧",
        "platform": "tiktok",
        "url": "https://www.youtube.com/watch?v=F6q-n3XOuWc",
        "preview": "https://i.ytimg.com/vi/F6q-n3XOuWc/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "F6q-n3XOuWc",
          "video_id": "F6q-n3XOuWc",
          "title": "DJ SOUND ELITE CEES V2 COCOK BUAT BANTAI KROCO MENGKANE JEDAG JEDUG VIRAL TIKTOK TERBARU 2026🎧",
          "description": "Di Sarankan Pakai Headshet/Earphone Agar Mendapatkan Suara Yg Lebih Baik   Detail Music: ...",
          "cover": "https://i.ytimg.com/vi/F6q-n3XOuWc/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796731200,
          "author": {
            "unique_id": "Bimsky YETE ",
            "nickname": "Bimsky YETE ",
            "avatar": ""
          },
          "channel_id": "UC99ooV9Uwk2H_JcVnVfsjBA",
          "channel_title": "Bimsky YETE ",
          "published_at": "2026-12-08T12:00:00Z",
          "url": "https://www.youtube.com/watch?v=F6q-n3XOuWc"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=rwv4MckoHUU",
        "slug": "",
        "title": "PRESET GAMEPLAY ML BTS BOY WITH LUV TREND PART 2 😲🥶",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=rwv4MckoHUU",
        "preview": "https://i.ytimg.com/vi/rwv4MckoHUU/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "rwv4MckoHUU",
          "video_id": "rwv4MckoHUU",
          "title": "PRESET GAMEPLAY ML BTS BOY WITH LUV TREND PART 2 😲🥶",
          "description": "p #presetalightmotion #presetalightmotionjedagjedug #presetam #presetalightmotionpro #jedagjedug #am #alightmotionpro #5 ...",
          "cover": "https://i.ytimg.com/vi/rwv4MckoHUU/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796729193,
          "author": {
            "unique_id": "Swantuy 21",
            "nickname": "Swantuy 21",
            "avatar": ""
          },
          "channel_id": "UCzFLC5SYJyD-3RyUIZ7XaYA",
          "channel_title": "Swantuy 21",
          "published_at": "2026-12-08T11:26:33Z",
          "url": "https://www.youtube.com/watch?v=rwv4MckoHUU"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=rQ3fPAsNiaw",
        "slug": "",
        "title": "PRESET AM 2 UKURAN|| 9:16 &amp; 1:1|| DI BAWAH 5MB🎟️ DJ SELURUH CINTA🌹",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=rQ3fPAsNiaw",
        "preview": "https://i.ytimg.com/vi/rQ3fPAsNiaw/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "rQ3fPAsNiaw",
          "video_id": "rQ3fPAsNiaw",
          "title": "PRESET AM 2 UKURAN|| 9:16 &amp; 1:1|| DI BAWAH 5MB🎟️ DJ SELURUH CINTA🌹",
          "description": "PRESET 1:1 & 9 : 16 FOTO ANIME. ANIME ◾   KARAKTER ...",
          "cover": "https://i.ytimg.com/vi/rQ3fPAsNiaw/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796728374,
          "author": {
            "unique_id": "SIGERU",
            "nickname": "SIGERU",
            "avatar": ""
          },
          "channel_id": "UCuiVENYnGMOA1he3SsTdCWg",
          "channel_title": "SIGERU",
          "published_at": "2026-12-08T11:12:54Z",
          "url": "https://www.youtube.com/watch?v=rQ3fPAsNiaw"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=EqMLNvbxujk",
        "slug": "",
        "title": "3 PRESET JEDAG JEDUG DJ MANUSIA BIASA BREAKBEAT (2 UKURAN + TYPO X JJ X 3D) VIRAL DI TIKTOK 🔥🔥",
        "platform": "tiktok",
        "url": "https://www.youtube.com/watch?v=EqMLNvbxujk",
        "preview": "https://i.ytimg.com/vi/EqMLNvbxujk/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "EqMLNvbxujk",
          "video_id": "EqMLNvbxujk",
          "title": "3 PRESET JEDAG JEDUG DJ MANUSIA BIASA BREAKBEAT (2 UKURAN + TYPO X JJ X 3D) VIRAL DI TIKTOK 🔥🔥",
          "description": "PRESET: Preset 1 5mb (2 size) ...",
          "cover": "https://i.ytimg.com/vi/EqMLNvbxujk/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796727824,
          "author": {
            "unique_id": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
            "nickname": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
            "avatar": ""
          },
          "channel_id": "UCTzj4-F7CSR8AsFdLHMvPHw",
          "channel_title": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
          "published_at": "2026-12-08T11:03:44Z",
          "url": "https://www.youtube.com/watch?v=EqMLNvbxujk"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=relbwLbjVcA",
        "slug": "",
        "title": "PRESET ALIGHT MOTION 5MB &amp; XML || JEDAG JEDUG || 16:9 || DJ SELALU BEGITU ALASAN DIRIMU V5",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=relbwLbjVcA",
        "preview": "https://i.ytimg.com/vi/relbwLbjVcA/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "relbwLbjVcA",
          "video_id": "relbwLbjVcA",
          "title": "PRESET ALIGHT MOTION 5MB &amp; XML || JEDAG JEDUG || 16:9 || DJ SELALU BEGITU ALASAN DIRIMU V5",
          "description": "Preset ada di long video, klik aja video terkait pada short video ini, nanti diarahkan langsung ke long video dan cek deskripsinya ...",
          "cover": "https://i.ytimg.com/vi/relbwLbjVcA/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796727625,
          "author": {
            "unique_id": "Vin Sama",
            "nickname": "Vin Sama",
            "avatar": ""
          },
          "channel_id": "UC1CWV1E9pjD_80knEn3zWnA",
          "channel_title": "Vin Sama",
          "published_at": "2026-12-08T11:00:25Z",
          "url": "https://www.youtube.com/watch?v=relbwLbjVcA"
        }
      },
      {
        "id": "https://www.youtube.com/watch?v=a2jfXQYtkss",
        "slug": "",
        "title": "PRESET AM JJ 9:16 DJ STECU-STECU SLOW ☕😋#jedagjedug #presetalightmotion #anime #waifu #ZeeyAja",
        "platform": "youtube",
        "url": "https://www.youtube.com/watch?v=a2jfXQYtkss",
        "preview": "https://i.ytimg.com/vi/a2jfXQYtkss/hqdefault.jpg",
        "query": "jedag jedug",
        "meta": {
          "source": "youtube",
          "aweme_id": "a2jfXQYtkss",
          "video_id": "a2jfXQYtkss",
          "title": "PRESET AM JJ 9:16 DJ STECU-STECU SLOW ☕😋#jedagjedug #presetalightmotion #anime #waifu #ZeeyAja",
          "description": "shorts #presetam #presetalightmotion #presetcollab #presetmlviral #presetff #presetmlviral #anime #manhwa #preset Bayar ...",
          "cover": "https://i.ytimg.com/vi/a2jfXQYtkss/hqdefault.jpg",
          "ai_dynamic_cover": "",
          "origin_cover": "",
          "duration": 0,
          "wmplay": "",
          "play": "",
          "size": 0,
          "create_time": 1796727140,
          "author": {
            "unique_id": "ZeeyAja",
            "nickname": "ZeeyAja",
            "avatar": ""
          },
          "channel_id": "UCG7y6l1bzDUNZO7hkMLKQDQ",
          "channel_title": "ZeeyAja",
          "published_at": "2026-12-08T10:52:20Z",
          "url": "https://www.youtube.com/watch?v=a2jfXQYtkss"
        }
      }
    ]
  },
  "result": [
    {
      "id": "",
      "slug": "",
      "title": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oceABf00CiDpI333PBrgiBMCEIVtA8UqEBmdOn~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ef993053&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=yCSDOLVGmAhERAxBW0zdCVKyqIo%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7710971660144463124",
        "video_id": "7710971660144463124",
        "title": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
        "description": "#jarrprst jj kece😋 #presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1\n#jarrprst jj kece😋\n#presetalightmotion #presetdibawah5mb #jjkane #masukberanda #fyp cr@lannimut1",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oceABf00CiDpI333PBrgiBMCEIVtA8UqEBmdOn~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ef993053&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=yCSDOLVGmAhERAxBW0zdCVKyqIo%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oE7BGeQTEIYSQ8vveAWALDYFQ2rbAFpUQDePcZ~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_028629f6&x-expires=1796828400&x-signature=VXriN3%2B2Y8pxOaZXmp5f%2FrTgcP0%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogQD7eGbLGvTBvFwarpUADpEeQcQQSAeAWbYlI~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_f6d60e8f&x-expires=1796828400&x-signature=bUcGMcuGfhtbV4pOzMI7hBh3FEY%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 15,
        "wmplay": "https://v38.tiktokcdn.com/c69e417a6d588b0f7856f3acbc98b871/6b1979f6/video/tos/alisg/tos-alisg-pve-0037/oUtrBCGGi03iUM3AzgNIAqPEVeMOBBQ0Cf1E3p/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3217&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDk4Z2c0ZjM3aDs8PDc3NkBpM3FzbW45cnRnZjMzODgzNUAwMzNfNmNgXjQxYDIvYmIyYSNpNi40MmRjci5hLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "play": "https://v38.tiktokcdn.com/c69e417a6d588b0f7856f3acbc98b871/6b1979f6/video/tos/alisg/tos-alisg-pve-0037/oUtrBCGGi03iUM3AzgNIAqPEVeMOBBQ0Cf1E3p/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3217&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDk4Z2c0ZjM3aDs8PDc3NkBpM3FzbW45cnRnZjMzODgzNUAwMzNfNmNgXjQxYDIvYmIyYSNpNi40MmRjci5hLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "size": 6360848,
        "create_time": 1795350500,
        "author": {
          "unique_id": "jarkcww",
          "nickname": "Jarr (am premium dibio)",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/cbbfbb082acf951f7c71a7d46bcfc013~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_3d2ea165&x-expires=1796828400&x-signature=8fmNXIHkUEW0Ytn2WqUPxlnRF4w%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=0a41b843&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=jLsHASQ8rGHFrAewI93XaF%2FXHns%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7697200465557081364",
        "video_id": "7697200465557081364",
        "title": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "description": "#prstsall - gitu aja #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam\n#prstsall - gitu aja\n#gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=0a41b843&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=jLsHASQ8rGHFrAewI93XaF%2FXHns%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oUAGAidRCvrIeKqAZDGe6EB7kR8WIRLAAwdJff~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_39e0d1f2&x-expires=1796828400&x-signature=6k7DNRJnC10k9nk%2FLYJCZt37T90%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oQRnaE6ErI0AxoXfebIAgjDVEXuFEDAfCAoI8o~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_c2026157&x-expires=1796828400&x-signature=9rVkKUsn3SW355LreeU%2B1lC8CO4%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 11,
        "wmplay": "https://v38.tiktokcdn.com/c5682ec93fb2c10b0c58b78680a9aa08/6b1979f2/video/tos/alisg/tos-alisg-pve-0037/og1xrVB0o7gEEJuyDAELaeIfAj0AtFIDQnoCuf/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=834&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDQzNDNpZTNkOTc3OGg7N0BpM3RoO3g5cjN5ZTMzODgzNEAxXjZfXy1jNWAxLi5fYzMvYSNrYjFuMmQ0MTVhLS1kLzFzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
        "play": "https://v38.tiktokcdn.com/c5682ec93fb2c10b0c58b78680a9aa08/6b1979f2/video/tos/alisg/tos-alisg-pve-0037/og1xrVB0o7gEEJuyDAELaeIfAj0AtFIDQnoCuf/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=834&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDQzNDNpZTNkOTc3OGg7N0BpM3RoO3g5cjN5ZTMzODgzNEAxXjZfXy1jNWAxLi5fYzMvYSNrYjFuMmQ0MTVhLS1kLzFzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
        "size": 1243274,
        "create_time": 1792144147,
        "author": {
          "unique_id": "prstsall",
          "nickname": "sallcoopys!`ft 𝙂𝙂",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/16b3454a2fda6ecaaaf4adf421598068~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_e96ef7b4&x-expires=1796828400&x-signature=FvdcFR3OvjJCCbMAB9QT8eC%2FfoU%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt ",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=2bddcc70&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=HDAZYaN3wwkjbRiFk5MriUwFjfs%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7695705392059403521",
        "video_id": "7695705392059403521",
        "title": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt ",
        "description": "#preset?xml🎟😍 #presetalightmotion🎟️ #fypviraltiktok🖤シ゚☆♡viral #jjkeceh🔥💥 #amprzt",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=2bddcc70&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=HDAZYaN3wwkjbRiFk5MriUwFjfs%3D",
        "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o4avhEdAKIY7AAnD9pAjqAKiBsHyaBo3i6IEM~tplv-tiktokx-dmt-logom:tos-alisg-i-0068/oQaABYsDyXB0i3NEAjM9FA40EXoIAviYNnVdA.image?dr=1355&refresh_token=v3_0b3fedcf&x-expires=1796828400&x-signature=5iltDgyQVHxrKoVOMY4QFzq%2BPb4%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oEqbIMBEADEz1gdMCoHBfF36MBcy5I9eRKzVyB~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_b30983a3&x-expires=1796828400&x-signature=T6EU94CPADFFFDQzvNC1fLZXST4%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 20,
        "wmplay": "https://v38.tiktokcdn.com/71d373ce847d4683833f6e91dccb74d8/6b1979fb/video/alisg/mps/logo/v2/r/p/v1c044g50000db6a6efog65tffana110/ba741237e3c6450187276ebbd257b79e/5ca46574bf92c3908deeeb9120ae0cc1/mp4/main.mp4?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=0&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDo6NWVoOjo0ODk2OjU3ZEBpMzRxaXc5cmhkZTMzODczNEA2XzJhXzMvNS0xYGIwLjRfYSMuXl5jMmRjMzNhLS1kMWBzcw%3D%3D&definition=720p&du=20&item_id=7695705392059403521&l=2026120823551764D93E51EC5F253B2F66&logo_type=tiktok&user_text=aldyeditor655&btag=e000bd000",
        "play": "https://v38.tiktokcdn.com/d463c2330fc93a3a4b1477c02387d3d4/6b1979fb/video/tos/alisg/tos-alisg-pve-0037c001/ooRDFBVeKE6CBHMMIQD4EfC5coz7qEA9JB1RgJ/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1214&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=N2k5NDY1NmU1Zzs5ZTM4NEBpMzRxaXc5cmhkZTMzODczNEAvXjIzMTAyNV8xLTYuLzUzYSMuXl5jMmRjMzNhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "size": 3180482,
        "create_time": 1791796090,
        "author": {
          "unique_id": "aldyeditor655",
          "nickname": "𝐀𝐥𝐝𝐲 𝐏𝐫𝐳𝐭♋",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/1503c120fbfd4ce956ea18b216130796~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_4d53cb83&x-expires=1796828400&x-signature=KjgTM5NBacsJdgGBvw59NgaIBtw%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=bf26f9c4&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Waxf1s1VP3dTLzT6b52M9SztzxE%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7681477262042057991",
        "video_id": "7681477262042057991",
        "title": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_",
        "description": "#soalippy - Kane, Trendkah? 😣💐 #presetalightmotion #jjkece #preset #presetam  @mariskiww_\n#soalippy - Kane, Trendkah? 😣💐\n#presetalightmotion #jjkece #preset #presetam\n@mariskiww_",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=bf26f9c4&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Waxf1s1VP3dTLzT6b52M9SztzxE%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogEiYMI9EiN0A1l4AGAoTYLaCIBwQMAaapBvA~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_a8a43584&x-expires=1796828400&x-signature=w8y%2BP6bVcOXBMyfPTGZF2VCSinI%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocD0cp0hQB0mZQE8dfVLCbzBDSeihgqPAjAIFq~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_a8a15b2a&x-expires=1796828400&x-signature=2GyxFYJcIIByMXBFSMo4qjzPWpM%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 32,
        "wmplay": "https://v38.tiktokcdn.com/d1007ec024bd4515d269f6ce033e9bb7/6b197a07/video/tos/alisg/tos-alisg-pve-0037/oMiCifha0g9VDObIgZzEAhBpFBmFQV4PqqSjye/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3552&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZTpmZDw4ZzU3Zzk6MzRmPEBpam9tc3M5cjs0ZDMzODgzNUAvMS82NGEzXmMxMDMzNDEyYSM1aHFsMmRjNmFhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "play": "https://v38.tiktokcdn.com/d1007ec024bd4515d269f6ce033e9bb7/6b197a07/video/tos/alisg/tos-alisg-pve-0037/oMiCifha0g9VDObIgZzEAhBpFBmFQV4PqqSjye/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3552&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZTpmZDw4ZzU3Zzk6MzRmPEBpam9tc3M5cjs0ZDMzODgzNUAvMS82NGEzXmMxMDMzNDEyYSM1aHFsMmRjNmFhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "size": 14572966,
        "create_time": 1788483304,
        "author": {
          "unique_id": "soalippy",
          "nickname": "Soacoopys! `𝟖𝐗",
          "avatar": "https://p19-common-sign.tiktokcdn.com/tos-alisg-avt-0068/f7924505f7b5118ea699e1a6b06753a1~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_a5014c35&x-expires=1796828400&x-signature=lu%2BWeRDUGM6fXaa4yMtIJSWT97E%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno ",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/509979d806f1457f8f31bd4441ccfba7~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=e97f35a1&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=QsJJEjabL%2FpXzLXqp3EptYe%2Beig%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7650679446999010561",
        "video_id": "7650679446999010561",
        "title": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno ",
        "description": "#jedagjedug #presetalightmotion #freefire #fyp  @XRifzz [𝙓𝟲]  w/@vno\n#jedagjedug #presetalightmotion #freefire #fyp\n@XRifzz [𝙓𝟲]\nw/@vno",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/509979d806f1457f8f31bd4441ccfba7~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=e97f35a1&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=QsJJEjabL%2FpXzLXqp3EptYe%2Beig%3D",
        "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogJC4fKs2gXVDJbIBP8EAcBQrBLFInvfqUvDAw~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_6cb9d9cf&x-expires=1796828400&x-signature=OpQklRalygJGyS5uSMHueiWzj2o%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/okRQJKewILAHxsDAQWcGA5fsqpWBe4oZbG8eFS~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_a5a97f00&x-expires=1796828400&x-signature=HDxT2vAxX13JjYMbMIsefc4H3uo%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 24,
        "wmplay": "",
        "play": "https://v38.tiktokcdn.com/eb3185a869051898e0ed91275ac3f673/6b1979ff/video/tos/alisg/tos-alisg-ve-0068c800-sg/oMJC2wFLUIDFc8QAv4LgffEDqsENVFPBQIHKrB/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=2791&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=aDM1PDNoOmk8MzM8aWk8ZkBpM255eXg5cnFkOzMzODgzNEAuXy9gNS40Ni0xL19jY2FhYSNwYG0tMmQ0a2phLS1kLy1zcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "size": 8581157,
        "create_time": 1781312659,
        "author": {
          "unique_id": "03ditzxx",
          "nickname": "D¡tzxx'",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/832e8d0f11c9f3074aff1766f65bda1f~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_047a219e&x-expires=1796828400&x-signature=tF%2BZHM4nDMRX1Pf0UdGVEeVLVAE%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&s=SEARCH&sc=avatar"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ec1d03db&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=1isw3%2F4i%2BOW2%2F4%2Bk%2Fz0cPYMwL9o%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7715807969551731986",
        "video_id": "7715807969551731986",
        "title": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
        "description": "#marz4you || tora tora. Trend? 😜 - - - - #alightmotion #dibawah5mb🎟️  #xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage\n#marz4you || tora tora. Trend? 😜\n-\n#alightmotion #dibawah5mb🎟️\n#xmlpreset🎟️ #presetkeche #jjam #trendjj #ampreset🎟  #presetdibawah5mb #kechee😎🤙🏻  #presetalightmotion #kane  #preset #masukberandafyp #foryoupage",
        "cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=ec1d03db&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=1isw3%2F4i%2BOW2%2F4%2Bk%2Fz0cPYMwL9o%3D",
        "ai_dynamic_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/o8oe6WEroMWAKvEzHAAeAfOaI8vtb3DQ17QABA~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_dce0172f&x-expires=1796828400&x-signature=GkzSqn5AcRJAFIEQx8GFBORfi0A%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&s=SEARCH&sc=dynamic_cover&biz_tag=tt_video",
        "origin_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/okJdBEUiKu4fWcsVJwAgHIyiIAW1tyB1mVbAiA~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_1695a209&x-expires=1796828400&x-signature=KdDr9rzXZbfC9HxLFy5YbxWtv40%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 18,
        "wmplay": "https://v38.tiktokcdn.com/65482bc0c377d9715eedf63da14a49d8/6b1979f9/video/tos/alisg/tos-alisg-pv-0037/oskitDWiEWyBuUiAdUtBfAVKcVAiQvgwD2h1E4/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1657&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=andvaGw5cmQzZjMzODgzNEBpandvaGw5cmQzZjMzODgzNEBeYDJfMmRzcF5hLS1kL2BzYSNeYDJfMmRzcF5hLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0007d000",
        "play": "https://v38.tiktokcdn.com/65482bc0c377d9715eedf63da14a49d8/6b1979f9/video/tos/alisg/tos-alisg-pv-0037/oskitDWiEWyBuUiAdUtBfAVKcVAiQvgwD2h1E4/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=1657&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=andvaGw5cmQzZjMzODgzNEBpandvaGw5cmQzZjMzODgzNEBeYDJfMmRzcF5hLS1kL2BzYSNeYDJfMmRzcF5hLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0007d000",
        "size": 3925610,
        "create_time": 1796476545,
        "author": {
          "unique_id": "marz_official12",
          "nickname": "Marz`Prstt",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/1ef4746186ed7e92836385a2b441bc5e~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_cb3e7e21&x-expires=1796828400&x-signature=Wz7gVTORgQ6NW1TiEkGFu6cjago%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=723720fd&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Ic92K14nEiyAPIaInVSKSZh7Ebc%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7691864677898325300",
        "video_id": "7691864677898325300",
        "title": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii",
        "description": "#soalippy - serem or kece😣🥶 #presetalightmotion #preset #jjkece #presetam  @danxasliii\n#soalippy - serem or kece😣🥶\n#presetalightmotion #preset #jjkece #presetam\n@danxasliii",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=723720fd&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=Ic92K14nEiyAPIaInVSKSZh7Ebc%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYEAQggff6dIshiNsfeVoAFeOAbDOFAMAJvx9S~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_6200511e&x-expires=1796828400&x-signature=P8y6vvog8yClWdHt5jxi5KObHW8%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p19-common-sign.tiktokcdn.com/tos-alisg-p-0037/osNEAfieeLbNkSfAgVIGzMe0gIuzAsXVMI7Fyt~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_f1a81202&x-expires=1796828400&x-signature=oFVtbiQ3jmn1qr%2F10wskveF1pRE%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 18,
        "wmplay": "https://v38.tiktokcdn.com/8a8adf159d90946ed7abd8f668fe8a27/6b1979f9/video/tos/alisg/tos-alisg-pve-0037/o0v7FFAe8AAVUsLLAMtVqfNpfQMIXSQlIffiZn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3428&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=PDw6aTc0NTRoNjs3ZWY6Z0Bpajtxa3Y5cjNpZDMzODgzNUAtXl8zNV4yXzUxXi01Ni8uYSNqbV5wMmRrb3NhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "play": "https://v38.tiktokcdn.com/8a8adf159d90946ed7abd8f668fe8a27/6b1979f9/video/tos/alisg/tos-alisg-pve-0037/o0v7FFAe8AAVUsLLAMtVqfNpfQMIXSQlIffiZn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3428&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=PDw6aTc0NTRoNjs3ZWY6Z0Bpajtxa3Y5cjNpZDMzODgzNUAtXl8zNV4yXzUxXi01Ni8uYSNqbV5wMmRrb3NhLS1kLzZzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000bd000",
        "size": 8192049,
        "create_time": 1790901856,
        "author": {
          "unique_id": "soalippy",
          "nickname": "Soacoopys! `𝟖𝐗",
          "avatar": "https://p19-common-sign.tiktokcdn.com/tos-alisg-avt-0068/f7924505f7b5118ea699e1a6b06753a1~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_a5014c35&x-expires=1796828400&x-signature=lu%2BWeRDUGM6fXaa4yMtIJSWT97E%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime ",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=c992f513&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=10FH0U5FeoQoJ0Xx2WZ6rnWGSXo%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7707877281619791124",
        "video_id": "7707877281619791124",
        "title": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime ",
        "description": "aku malu malu 😋 #preset5mb #presetxml #presetam #presetalightmotion #jjanime\naku malu malu 😋\n#preset5mb #presetxml #presetam #presetalightmotion #jjanime",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=c992f513&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=10FH0U5FeoQoJ0Xx2WZ6rnWGSXo%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oAE3IADAj4e7AHGVOLD1eK0AXMPIjIAA4e8ZE9~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_ca3a9f88&x-expires=1796828400&x-signature=qza%2Fys2viyC0GvalEa%2BUTCaftvM%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/oYIz1eIA4NAFpE84nZjWe7fwFKDDDCjITBZV83~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_eef28a56&x-expires=1796828400&x-signature=SwKBTakZje%2BeiKvWaCsrFns7abc%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 14,
        "wmplay": "",
        "play": "https://v38.tiktokcdn.com/bf66611ae7a2661544d55865040a3c47/6b1979f5/video/tos/alisg/tos-alisg-pve-0037c001/ogK7Df9eIEu4IZ4t5gVAFCh3QKj8AOmSfDmDmk/?a=1233&bti=NTY6QGo0QHM6OjZANDQuYCMucCMxNDNg&&bt=923&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OGZoNjxpZWdnZ2RoPDU2aEBpanBnZng5cnF4ZTMzODczNEAuLzFhMGA1Ni4xNS5gXl9eYSNoMzNyMmRrL29hLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e000b5000",
        "size": 1695148,
        "create_time": 1794630036,
        "author": {
          "unique_id": "satopreset",
          "nickname": "Sato🥕",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/27a7012c447d145fcc281df59c6f6682~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_d9e2b43b&x-expires=1796828400&x-signature=Il4N%2FV6tNHU6AiYjcwmVTVsgkHk%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01 ",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=d439d91a&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=JrkymEQxREDBNPqT6zbUQdVK5Gw%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7685597860758523157",
        "video_id": "7685597860758523157",
        "title": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01 ",
        "description": ".#masraysz_am || kece nih 💐😋 - .#jj  .#presetalightmotion  .#foryou  .#gemsergemser🗿👍  .CR:@weynpreset01\n.#masraysz_am || kece nih 💐😋\n-\n.#jj\n.#presetalightmotion\n.#foryou\n.#gemsergemser🗿👍\n.CR:@weynpreset01",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=d439d91a&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=JrkymEQxREDBNPqT6zbUQdVK5Gw%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ogIRqcqALlBRsLfoDBEpqqFCDAACVgfpEuEAEo~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_7724a5f1&x-expires=1796828400&x-signature=aiiIBB482YhyvYZ3o4DbD%2BEFv%2Fg%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=dynamic_cover",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/o0LEIqCCwFu2ABcfVquFRCgpoEQ7fBCDQoupLg~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_de69da6d&x-expires=1796828400&x-signature=672Gb35PKsFq5ok2DVoYZW1jcCI%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&sc=feed_cover&biz_tag=tt_video&s=SEARCH",
        "duration": 30,
        "wmplay": "https://v38.tiktokcdn.com/059e9172c7da89f1e027631bfaadcf44/6b197a05/video/tos/alisg/tos-alisg-pve-0037c001/o8yA0pBviCBCVuoAHIUbAA3CY3KIEuQfw1FEPi/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=574&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OWRoNzxmOjtmOTxlO2RoN0BpajRlNHE5cjRlZDMzODczNEAuNDRhNTVjXjIxNV41MTAxYSNhYi5gMmRjaGhhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "play": "https://v38.tiktokcdn.com/059e9172c7da89f1e027631bfaadcf44/6b197a05/video/tos/alisg/tos-alisg-pve-0037c001/o8yA0pBviCBCVuoAHIUbAA3CY3KIEuQfw1FEPi/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=574&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=OWRoNzxmOjtmOTxlO2RoN0BpajRlNHE5cjRlZDMzODczNEAuNDRhNTVjXjIxNV41MTAxYSNhYi5gMmRjaGhhLS1kMWBzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "size": 2224193,
        "create_time": 1789442703,
        "author": {
          "unique_id": "masraysz_am",
          "nickname": "— Ràysz★",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/7c6b548e93fa301acd6f55f5338fdd92~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_69230841&x-expires=1796828400&x-signature=Au%2FmFTfXT5QOjLjWquqAZxZ4Whk%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "",
      "slug": "",
      "title": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
      "platform": "tiktok",
      "url": "",
      "preview": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=42d55aa5&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=a5NmrwZ9MXKK2vRyZxqwcBP9JJA%3D",
      "query": "jedag jedug",
      "meta": {
        "aweme_id": "7703866101347781894",
        "video_id": "7703866101347781894",
        "title": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "description": "#prstsall - kane #gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam\n#prstsall - kane\n#gemsergemser🗿🤙 #presetalightmotion #jjkece #presetam",
        "cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-cropcenter:500:800.jpeg?biz_tag=musically_video.video_cover&dr=14577&idc=my&ps=13740610&refresh_token=42d55aa5&shcp=9b759fb9&shp=c1333099&t=4d5b0474&x-expires=1796763600&x-signature=a5NmrwZ9MXKK2vRyZxqwcBP9JJA%3D",
        "ai_dynamic_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocRoaAAM1DArrAOpB4iiwDBSBdAKFVAIE0f4ON~tplv-tiktokx-origin.image?dr=1364&refresh_token=v3_92bca451&x-expires=1796828400&x-signature=Nz9ILGi%2BqB%2BAXOavqL4jdxzq7qk%3D&t=bacd0480&ps=4f5296ae&shp=d05b14bd&shcp=c1333099&idc=my&sc=dynamic_cover&biz_tag=tt_video&s=SEARCH",
        "origin_cover": "https://p16-common-sign.tiktokcdn.com/tos-alisg-p-0037/ocD7QV0CUhMIETLrohgA5fA44hAekdImru0gfG~tplv-tiktokx-shrink-aq:360:360:q75.webp?dr=17995&refresh_token=v3_df8afc58&x-expires=1796828400&x-signature=BhU02Iv3ngCKnXUz2Sh9xWnpKKA%3D&t=bacd0480&ps=d97f9a4f&shp=d05b14bd&shcp=c1333099&idc=my&biz_tag=tt_video&s=SEARCH&sc=feed_cover",
        "duration": 29,
        "wmplay": "https://v38.tiktokcdn.com/e3eabffd6ae05fa8e42aef8bfc6472bd/6b197a04/video/tos/alisg/tos-alisg-pve-0037/osCCyfaTQgfVDTaIg8kEAOBcRB6FQ07dqwGKbn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3637&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDk1aGg4NDU0ZGRpNGY7ZkBpanJybWw5cjZ0ZTMzODgzNEAyXmFgX2MtNWIxLy0wLTI0YSNgZGsvMmRrMGhhLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "play": "https://v38.tiktokcdn.com/e3eabffd6ae05fa8e42aef8bfc6472bd/6b197a04/video/tos/alisg/tos-alisg-pve-0037/osCCyfaTQgfVDTaIg8kEAOBcRB6FQ07dqwGKbn/?a=1233&bti=NEBzNTY6QGo6OjZALnAjNDQuYCMxNDNg&&bt=3637&ft=elcSp2GTjYY9wkXAXsW~Kb~O76SJ_opi0cSlmwBMEeF&mime_type=video_mp4&rc=ZDk1aGg4NDU0ZGRpNGY7ZkBpanJybWw5cjZ0ZTMzODgzNEAyXmFgX2MtNWIxLy0wLTI0YSNgZGsvMmRrMGhhLS1kL2Bzcw%3D%3D&vvpl=1&l=2026120823551764D93E51EC5F253B2F66&btag=e0008d000",
        "size": 13857754,
        "create_time": 1793696254,
        "author": {
          "unique_id": "prstsall",
          "nickname": "sallcoopys!`ft 𝙂𝙂",
          "avatar": "https://p16-common-sign.tiktokcdn.com/tos-alisg-avt-0068/16b3454a2fda6ecaaaf4adf421598068~tplv-tiktokx-cropcenter-q:300:300:q70.jpeg?dr=10793&refresh_token=v3_e96ef7b4&x-expires=1796828400&x-signature=FvdcFR3OvjJCCbMAB9QT8eC%2FfoU%3D&t=223449c4&ps=87d6e48a&shp=d05b14bd&shcp=c1333099&idc=my&sc=avatar&s=SEARCH"
        },
        "source": "tiktok"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=cuGSdO5c2eI",
      "slug": "",
      "title": "Dek nonton apa dek ...😅😂 ||Jedag Jedug anime ✨ #anime #romance #berandafypシ",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=cuGSdO5c2eI",
      "preview": "https://i.ytimg.com/vi/cuGSdO5c2eI/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "cuGSdO5c2eI",
        "video_id": "cuGSdO5c2eI",
        "title": "Dek nonton apa dek ...😅😂 ||Jedag Jedug anime ✨ #anime #romance #berandafypシ",
        "description": "Deskripsi ~ YOO..Minna Terima kasih banyak buat kalian yang udah mampir ke channel saya , semoga kalian semua ...",
        "cover": "https://i.ytimg.com/vi/cuGSdO5c2eI/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796743129,
        "author": {
          "unique_id": "FADLY SENP4IZ シ",
          "nickname": "FADLY SENP4IZ シ",
          "avatar": ""
        },
        "channel_id": "UCGMno0Sxb-jIk2cRJ058YzA",
        "channel_title": "FADLY SENP4IZ シ",
        "published_at": "2026-12-08T15:18:49Z",
        "url": "https://www.youtube.com/watch?v=cuGSdO5c2eI"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=P0pQk5gI8Io",
      "slug": "",
      "title": "PRESET FF KASIH TAU RCTI KALO YANG INI LEBIH OKE COLLAB BER 9 🥶🤙",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=P0pQk5gI8Io",
      "preview": "https://i.ytimg.com/vi/P0pQk5gI8Io/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "P0pQk5gI8Io",
        "video_id": "P0pQk5gI8Io",
        "title": "PRESET FF KASIH TAU RCTI KALO YANG INI LEBIH OKE COLLAB BER 9 🥶🤙",
        "description": "8465 #presetalightmotion #presetalightmotionjedagjedug #presetam #presetalightmotionpro #jedagjedug #am #alightmotionpro ...",
        "cover": "https://i.ytimg.com/vi/P0pQk5gI8Io/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796737244,
        "author": {
          "unique_id": "Swantuy 21",
          "nickname": "Swantuy 21",
          "avatar": ""
        },
        "channel_id": "UCzFLC5SYJyD-3RyUIZ7XaYA",
        "channel_title": "Swantuy 21",
        "published_at": "2026-12-08T13:40:44Z",
        "url": "https://www.youtube.com/watch?v=P0pQk5gI8Io"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=SwNZyo-9DjY",
      "slug": "",
      "title": "HIGHLIGHTS LUKAS SAVAGE || MOBILE LEGENDS #mlbb #mlbbshorts #ml #fypシ゚viral",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=SwNZyo-9DjY",
      "preview": "https://i.ytimg.com/vi/SwNZyo-9DjY/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "SwNZyo-9DjY",
        "video_id": "SwNZyo-9DjY",
        "title": "HIGHLIGHTS LUKAS SAVAGE || MOBILE LEGENDS #mlbb #mlbbshorts #ml #fypシ゚viral",
        "description": "tag🏷️: Preset am dibawah 5mb terbaru preset am terbaru preset preset alightmotion preset alight motion jedag jedug preset ...",
        "cover": "https://i.ytimg.com/vi/SwNZyo-9DjY/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796734765,
        "author": {
          "unique_id": "Afri Kecee",
          "nickname": "Afri Kecee",
          "avatar": ""
        },
        "channel_id": "UCmctbof4LbDFEg9rNPJFxfw",
        "channel_title": "Afri Kecee",
        "published_at": "2026-12-08T12:59:25Z",
        "url": "https://www.youtube.com/watch?v=SwNZyo-9DjY"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=0QNh99_Yzo8",
      "slug": "",
      "title": "Preset am ff dj meu amorr dibawah 5mb viral 🌿",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=0QNh99_Yzo8",
      "preview": "https://i.ytimg.com/vi/0QNh99_Yzo8/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "0QNh99_Yzo8",
        "video_id": "0QNh99_Yzo8",
        "title": "Preset am ff dj meu amorr dibawah 5mb viral 🌿",
        "description": "preset cek pun komentar atau saluran whatsapp https://whatsapp.com/channel/0029Vb8vXDpHgZWYF1gRUD1n ...",
        "cover": "https://i.ytimg.com/vi/0QNh99_Yzo8/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796734321,
        "author": {
          "unique_id": "Fckng Brek",
          "nickname": "Fckng Brek",
          "avatar": ""
        },
        "channel_id": "UCBCefgptJUz29lndiuXtpEA",
        "channel_title": "Fckng Brek",
        "published_at": "2026-12-08T12:52:01Z",
        "url": "https://www.youtube.com/watch?v=0QNh99_Yzo8"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=F6q-n3XOuWc",
      "slug": "",
      "title": "DJ SOUND ELITE CEES V2 COCOK BUAT BANTAI KROCO MENGKANE JEDAG JEDUG VIRAL TIKTOK TERBARU 2026🎧",
      "platform": "tiktok",
      "url": "https://www.youtube.com/watch?v=F6q-n3XOuWc",
      "preview": "https://i.ytimg.com/vi/F6q-n3XOuWc/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "F6q-n3XOuWc",
        "video_id": "F6q-n3XOuWc",
        "title": "DJ SOUND ELITE CEES V2 COCOK BUAT BANTAI KROCO MENGKANE JEDAG JEDUG VIRAL TIKTOK TERBARU 2026🎧",
        "description": "Di Sarankan Pakai Headshet/Earphone Agar Mendapatkan Suara Yg Lebih Baik   Detail Music: ...",
        "cover": "https://i.ytimg.com/vi/F6q-n3XOuWc/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796731200,
        "author": {
          "unique_id": "Bimsky YETE ",
          "nickname": "Bimsky YETE ",
          "avatar": ""
        },
        "channel_id": "UC99ooV9Uwk2H_JcVnVfsjBA",
        "channel_title": "Bimsky YETE ",
        "published_at": "2026-12-08T12:00:00Z",
        "url": "https://www.youtube.com/watch?v=F6q-n3XOuWc"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=rwv4MckoHUU",
      "slug": "",
      "title": "PRESET GAMEPLAY ML BTS BOY WITH LUV TREND PART 2 😲🥶",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=rwv4MckoHUU",
      "preview": "https://i.ytimg.com/vi/rwv4MckoHUU/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "rwv4MckoHUU",
        "video_id": "rwv4MckoHUU",
        "title": "PRESET GAMEPLAY ML BTS BOY WITH LUV TREND PART 2 😲🥶",
        "description": "p #presetalightmotion #presetalightmotionjedagjedug #presetam #presetalightmotionpro #jedagjedug #am #alightmotionpro #5 ...",
        "cover": "https://i.ytimg.com/vi/rwv4MckoHUU/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796729193,
        "author": {
          "unique_id": "Swantuy 21",
          "nickname": "Swantuy 21",
          "avatar": ""
        },
        "channel_id": "UCzFLC5SYJyD-3RyUIZ7XaYA",
        "channel_title": "Swantuy 21",
        "published_at": "2026-12-08T11:26:33Z",
        "url": "https://www.youtube.com/watch?v=rwv4MckoHUU"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=rQ3fPAsNiaw",
      "slug": "",
      "title": "PRESET AM 2 UKURAN|| 9:16 &amp; 1:1|| DI BAWAH 5MB🎟️ DJ SELURUH CINTA🌹",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=rQ3fPAsNiaw",
      "preview": "https://i.ytimg.com/vi/rQ3fPAsNiaw/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "rQ3fPAsNiaw",
        "video_id": "rQ3fPAsNiaw",
        "title": "PRESET AM 2 UKURAN|| 9:16 &amp; 1:1|| DI BAWAH 5MB🎟️ DJ SELURUH CINTA🌹",
        "description": "PRESET 1:1 & 9 : 16 FOTO ANIME. ANIME ◾   KARAKTER ...",
        "cover": "https://i.ytimg.com/vi/rQ3fPAsNiaw/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796728374,
        "author": {
          "unique_id": "SIGERU",
          "nickname": "SIGERU",
          "avatar": ""
        },
        "channel_id": "UCuiVENYnGMOA1he3SsTdCWg",
        "channel_title": "SIGERU",
        "published_at": "2026-12-08T11:12:54Z",
        "url": "https://www.youtube.com/watch?v=rQ3fPAsNiaw"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=EqMLNvbxujk",
      "slug": "",
      "title": "3 PRESET JEDAG JEDUG DJ MANUSIA BIASA BREAKBEAT (2 UKURAN + TYPO X JJ X 3D) VIRAL DI TIKTOK 🔥🔥",
      "platform": "tiktok",
      "url": "https://www.youtube.com/watch?v=EqMLNvbxujk",
      "preview": "https://i.ytimg.com/vi/EqMLNvbxujk/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "EqMLNvbxujk",
        "video_id": "EqMLNvbxujk",
        "title": "3 PRESET JEDAG JEDUG DJ MANUSIA BIASA BREAKBEAT (2 UKURAN + TYPO X JJ X 3D) VIRAL DI TIKTOK 🔥🔥",
        "description": "PRESET: Preset 1 5mb (2 size) ...",
        "cover": "https://i.ytimg.com/vi/EqMLNvbxujk/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796727824,
        "author": {
          "unique_id": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
          "nickname": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
          "avatar": ""
        },
        "channel_id": "UCTzj4-F7CSR8AsFdLHMvPHw",
        "channel_title": "𝙎𝙝𝙖𝙮𝙖𝙉𝙚𝙬𝙗𝙞𝙚",
        "published_at": "2026-12-08T11:03:44Z",
        "url": "https://www.youtube.com/watch?v=EqMLNvbxujk"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=relbwLbjVcA",
      "slug": "",
      "title": "PRESET ALIGHT MOTION 5MB &amp; XML || JEDAG JEDUG || 16:9 || DJ SELALU BEGITU ALASAN DIRIMU V5",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=relbwLbjVcA",
      "preview": "https://i.ytimg.com/vi/relbwLbjVcA/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "relbwLbjVcA",
        "video_id": "relbwLbjVcA",
        "title": "PRESET ALIGHT MOTION 5MB &amp; XML || JEDAG JEDUG || 16:9 || DJ SELALU BEGITU ALASAN DIRIMU V5",
        "description": "Preset ada di long video, klik aja video terkait pada short video ini, nanti diarahkan langsung ke long video dan cek deskripsinya ...",
        "cover": "https://i.ytimg.com/vi/relbwLbjVcA/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796727625,
        "author": {
          "unique_id": "Vin Sama",
          "nickname": "Vin Sama",
          "avatar": ""
        },
        "channel_id": "UC1CWV1E9pjD_80knEn3zWnA",
        "channel_title": "Vin Sama",
        "published_at": "2026-12-08T11:00:25Z",
        "url": "https://www.youtube.com/watch?v=relbwLbjVcA"
      }
    },
    {
      "id": "https://www.youtube.com/watch?v=a2jfXQYtkss",
      "slug": "",
      "title": "PRESET AM JJ 9:16 DJ STECU-STECU SLOW ☕😋#jedagjedug #presetalightmotion #anime #waifu #ZeeyAja",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=a2jfXQYtkss",
      "preview": "https://i.ytimg.com/vi/a2jfXQYtkss/hqdefault.jpg",
      "query": "jedag jedug",
      "meta": {
        "source": "youtube",
        "aweme_id": "a2jfXQYtkss",
        "video_id": "a2jfXQYtkss",
        "title": "PRESET AM JJ 9:16 DJ STECU-STECU SLOW ☕😋#jedagjedug #presetalightmotion #anime #waifu #ZeeyAja",
        "description": "shorts #presetam #presetalightmotion #presetcollab #presetmlviral #presetff #presetmlviral #anime #manhwa #preset Bayar ...",
        "cover": "https://i.ytimg.com/vi/a2jfXQYtkss/hqdefault.jpg",
        "ai_dynamic_cover": "",
        "origin_cover": "",
        "duration": 0,
        "wmplay": "",
        "play": "",
        "size": 0,
        "create_time": 1796727140,
        "author": {
          "unique_id": "ZeeyAja",
          "nickname": "ZeeyAja",
          "avatar": ""
        },
        "channel_id": "UCG7y6l1bzDUNZO7hkMLKQDQ",
        "channel_title": "ZeeyAja",
        "published_at": "2026-12-08T10:52:20Z",
        "url": "https://www.youtube.com/watch?v=a2jfXQYtkss"
      }
    }
  ]
}
*/
