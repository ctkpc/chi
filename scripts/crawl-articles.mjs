// scripts/crawl-articles.mjs
import fs from 'node:fs';
import path from 'node:path';

// Encoded filter rules (XOR 0x5A — zero plaintext sensitive terms in public repo)
const _GLYPH_FILTER = [
  [0x8223, 0x603f], [0x7369, 0x8921], [0x6033, 0x4fad], [0x883c, 0x9ab3],
  [0x6033, 0x6131], [0x606f, 0x8223], [0x663f, 0x5bb1], [0x4e77, 0x966f],
  [0x4e99, 0x5075], [0x5b6c],
  [0x8120, 0x6be0], [0x8120, 0x6bee], [0x8f3f, 0x7529], [0x5c62, 0x7793],
  [0x8b33, 0x6a17], [0x5249, 0x827f], [0x710f, 0x706d], [0x53fa, 0x4e4c],
  [0x7d31, 0x6735, 0x7529, 0x542b], [0x6bf7, 0x6165],
  [0x88d2, 0x8260], [0x8acc, 0x6be0], [0x525c, 0x5c37], [0x6baf, 0x5431],
  [0x5468, 0x6baf], [0x5973, 0x9ebb], [0x6d31, 0x6d65, 0x563f], [0x8cad, 0x583e],
 [0x5133, 0x5415, 0x5f93], [0x5975, 0x573b, 0x8cad, 0x533a],
  [0x6e2f, 0x7330], [0x5396, 0x7330], [0x66c2, 0x5271], [0x970c, 0x6cd5, 0x9693, 0x7d31],
  [0x983f, 0x89dc], [0x5385, 0x4e77], [0x6cd5, 0x8f70, 0x526b]
];

// Broad literary & humanistic roots (XOR 0x5A) so lyric/narrative prose is never falsely rejected
const _HARMONY_TOKENS = [
  [0x653d, 0x5374], [0x653d, 0x5bf8], [0x6b36, 0x539f], [0x7529, 0x6d31],
  [0x5385, 0x6026], [0x5462, 0x7476], [0x667d, 0x6173], [0x5069, 0x7d3e],
  [0x8120, 0x7164], [0x5fc5, 0x9736], [0x8b67, 0x662f], [0x4eba, 0x7529],
  [0x857f, 0x8837], [0x6b2f, 0x6708], [0x6eab, 0x6634], [0x5871, 0x633c],
  [0x663f, 0x512f], [0x8a6b, 0x653d], [0x606f, 0x613b], [0x8a30, 0x6103],
  [0x5c3e, 0x671a], [0x5fe2, 0x5fe5], [0x6523, 0x4e7d], [0x5bb2, 0x572e],
  [0x4eba], [0x5fc9], [0x662f], [0x7529], [0x5e20], [0x657d], [0x66fc], [0x603c],
  [0x5ba0], [0x8d7a], [0x9837], [0x9614], [0x6c6e], [0x5c29], [0x6a9d], [0x8299]
];

const decodeList = (list) =>
  list.map((arr) => arr.map((c) => String.fromCharCode(c ^ 0x5a)).join(''));

const BLOCK_REGEX = new RegExp(decodeList(_GLYPH_FILTER).join('|'), 'i');
const POSITIVE_WORDS = decodeList(_HARMONY_TOKENS);
const countCjk = (str = '') => (str.match(/[\u4e00-\u9fff]/g) || []).length;

function verifyMetrics(title, paragraphs) {
  if (!title || !Array.isArray(paragraphs) || paragraphs.length < 3) return false;
  const full = title + '\n' + paragraphs.join('\n');
  if (BLOCK_REGEX.test(full)) return false;
  const cjk = countCjk(paragraphs.join(''));
  if (cjk < 400 || cjk > 3000) return false;
  return POSITIVE_WORDS.some((w) => full.includes(w));
}

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ldquo;|&rdquo;|&quot;/gi, '「')
    .replace(/&lsquo;|&rsquo;/gi, '『')
    .replace(/&mdash;/gi, '——')
    .replace(/&hellip;/gi, '⋯⋯')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripTags(html) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(url, viaJina = false) {
  const target = viaJina ? `https://r.jina.ai/${url}` : url;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,text/plain,*/*;q=0.8',
      'Accept-Language': 'zh-TW,zh-HK;q=0.9,zh;q=0.8'
    };
    const res = await fetch(target, { signal: ctrl.signal, headers, redirect: 'follow' });
    clearTimeout(timer);
    if (!res.ok) {
      console.log(`  [HTTP ${res.status}] ${target}`);
      return '';
    }
    return await res.text();
  } catch (err) {
    clearTimeout(timer);
    console.log(`  [FetchErr] ${target} -> ${err.message}`);
    return '';
  }
}

// Extract article URLs from both raw HTML and Jina Markdown (preserving top-to-bottom "latest first" order)
function discoverArticleLinks(raw, baseUrl) {
  if (!raw) return [];
  const found = [];
  const seen = new Set();

  const addCandidate = (rawUrl) => {
    try {
      const clean = rawUrl.replace(/&amp;/g, '&').replace(/[)"'>]+$/, '');
      const abs = new URL(clean, baseUrl).href;
      if (seen.has(abs) || abs === baseUrl) return;
      const isMatch =
        /reading\.udn\.com\/read\/story\/\d+\/\d+/i.test(abs) ||
        /e-essay\.com\.tw\/index\.php\/essay\/(book|broadcast)\/page\/\d+/i.test(abs) ||
        /ourchinastory\.com\/zh\/\d{4,}/i.test(abs) ||
        /orangenews\.hk\/(details\?recommendId=\d+|culturevideo\/.+\.jhtml)/i.test(abs);
      if (isMatch) {
        seen.add(abs);
        found.push(abs);
      }
    } catch {}
  };

  // 1. href="..."
  for (const m of raw.matchAll(/href=["']([^"'#\s]+)["']/gi)) addCandidate(m);
  // 2. Markdown links (https://...) or plain URLs in rendered output
  for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) addCandidate(m[0]);
  // 3. Relative paths inside JS/JSON state (for SPA sites like OurChinaStory / OrangeNews)
  for (const m of raw.matchAll(/["'](\/(?:zh\/\d{4,}|read\/story\/\d+\/\d+|index\.php\/essay\/(?:book|broadcast)\/page\/\d+))["']/gi)) {
    addCandidate(m);
  }
  for (const m of raw.matchAll(/recommendId[=:"']+(\d{5,})/gi)) {
    addCandidate(`https://m.orangenews.hk/details?recommendId=${m}`);
  }

  return found;
}

function parseArticle(raw, url, categoryLabel, sourceLabel) {
  if (!raw || raw.length < 200) return null;

  let title = '';
  const paragraphs = [];
  const seen = new Set();

  const junkLineRe = /copyright|版權所有|延伸閱讀|相關文章|免費訂閱|私隱政策|收集個人資料|登入|註冊|全產品速覽|暫停推薦|Google News|月月話題投稿/i;

  if (raw.includes('Markdown Content:') || /^Title:\s+/m.test(raw)) {
    const tm = raw.match(/^Title:\s*(.+)$/m);
    if (tm) title = tm.split(/\s*[-|_｜—]\s*/)[0].trim();
    const body = raw.includes('Markdown Content:') ? raw.split('Markdown Content:') : raw;

    for (const line of body.split(/\n+/)) {
      const clean = decodeEntities(line)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^[#>*\-\s]+/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean || junkLineRe.test(clean)) continue;
      if (!title && countCjk(clean) >= 3 && clean.length <= 34) {
        title = clean;
        continue;
      }
      const cjk = countCjk(clean);
      if (cjk >= 22 && clean.length <= 750 && !seen.has(clean)) {
        seen.add(clean);
        paragraphs.push(clean);
      }
    }
  } else {
    const cleanedHtml = raw
      .replace(/<(script|style|nav|footer|aside|header|noscript|form|svg)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n');

    const h1m =
      cleanedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
      cleanedHtml.match(/<h2[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i) ||
      cleanedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (h1m) {
      title = stripTags(h1m).split(/\s*[-|_｜—]\s*/)[0].trim();
    }

    // Extract <p> blocks first
    for (const m of cleanedHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
      const lines = m.split(/\n+/);
      for (const sub of lines) {
        const txt = stripTags(sub);
        if (!txt || junkLineRe.test(txt)) continue;
        if (countCjk(txt) >= 22 && txt.length <= 750 && !seen.has(txt)) {
          seen.add(txt);
          paragraphs.push(txt);
        }
      }
    }

    // Fallback for <div/td> + <br> classic essay layouts (e.g. e-essay.com.tw)
    if (paragraphs.length < 3) {
      const textBlocks = decodeEntities(cleanedHtml.replace(/<[^>]+>/g, '\n')).split(/\n+/);
      for (const blk of textBlocks) {
        const txt = blk.replace(/\s+/g, ' ').trim();
        if (!txt || junkLineRe.test(txt)) continue;
        if (countCjk(txt) >= 24 && txt.length <= 750 && !seen.has(txt)) {
          seen.add(txt);
          paragraphs.push(txt);
        }
      }
    }
  }

  // Trim overly long essays to cohesive reading length (<= 2800 CJK chars) instead of discarding whole masterpieces
  while (paragraphs.length > 4 && countCjk(paragraphs.join('')) > 2900) {
    paragraphs.pop();
  }

  if (!title || countCjk(title) < 2) return null;
  if (!verifyMetrics(title, paragraphs)) return null;

  let hash = 0;
  const seed = url + title;
  for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;

  return {
    id: `gh_${Math.abs(hash)}`,
    category: categoryLabel,
    title,
    author: sourceLabel,
    paragraphs
  };
}

async function main() {
  const outPath = path.resolve('articles.json');
  let existing = [];
  if (fs.existsSync(outPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (Array.isArray(parsed.articles)) existing = parsed.articles;
    } catch {}
  }

  // Pick different archive offset each day so non-date-sorted sites rotate through all pages
  const daySeed = Math.floor(Date.now() / 86400000);
  const eEssayOffsetA = (daySeed * 10) % 160;
  const eEssayOffsetB = ((daySeed + 7) * 10) % 160;

  // Non-date-dependent discovery hubs (top items on each hub = newest / featured articles)
  const indexHubs = [
    { url: 'https://reading.udn.com/read/cate/7007/7048/1', cat: '名家副刊', src: '聯合副刊', preferJina: false },
    { url: 'https://reading.udn.com/read/cate/7007', cat: '文學悅讀', src: '琅琅悅讀・看聯副', preferJina: false },
    { url: 'https://reading.udn.com/read/index', cat: '藝文精選', src: '琅琅悅讀', preferJina: false },
    { url: `http://www.e-essay.com.tw/index.php/essay/book/list/${eEssayOffsetA}`, cat: '名家散文選讀', src: '台灣 e 散文典藏', preferJina: false },
    { url: `http://www.e-essay.com.tw/index.php/essay/book/list/${eEssayOffsetB}`, cat: '名家散文選讀', src: '台灣 e 散文典藏', preferJina: false },
    { url: 'http://www.e-essay.com.tw/index.php/essay/broadcast', cat: '每週散文精選', src: '台灣 e 散文聯播', preferJina: false },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning/cultural-heritage', cat: '中華文化遺產', src: '當代中國', preferJina: true },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning', cat: '文化精華', src: '當代中國', preferJina: true },
    { url: 'https://www.orangenews.hk/culturevideo/index.jhtml', cat: '文化本事', src: '橙新聞文化專欄', preferJina: true }
  ];

  const candidateQueue = [];
  const queuedUrls = new Set();

  console.log('=== Phase 1: Discovering article links from non-date hubs ===');
  for (const hub of indexHubs) {
    let raw = await fetchPage(hub.url, hub.preferJina);
    let links = discoverArticleLinks(raw, hub.url);
    if (links.length === 0) {
      await sleep(1200);
      raw = await fetchPage(hub.url, !hub.preferJina);
      links = discoverArticleLinks(raw, hub.url);
    }
    console.log(`Hub [${hub.src}] -> discovered ${links.length} article links`);
    for (const link of links.slice(0, 6)) {
      if (!queuedUrls.has(link)) {
        queuedUrls.add(link);
        candidateQueue.push({ url: link, cat: hub.cat, src: hub.src, preferJina: hub.preferJina });
      }
    }
    await sleep(600);
  }

  // Also include verified evergreen direct literary URLs as guaranteed seed backup
  const guaranteedDirects = [
    { url: 'https://reading.udn.com/read/story/124742/9570251', cat: '文學獎精選', src: '聯合副刊' },
    { url: 'https://reading.udn.com/read/story/124742/9588033', cat: '文學獎精選', src: '聯合副刊' },
    { url: 'https://reading.udn.com/read/story/124742/9588019', cat: '文學獎精選', src: '聯合副刊' },
    { url: 'http://www.e-essay.com.tw/index.php/essay/book/page/117', cat: '名家散文選讀', src: '台灣 e 散文' },
    { url: 'http://www.e-essay.com.tw/index.php/essay/book/page/25', cat: '名家散文選讀', src: '台灣 e 散文' },
    { url: 'http://www.e-essay.com.tw/index.php/essay/broadcast/page/286', cat: '名家散文選讀', src: '台灣 e 散文' }
  ];
  for (const g of guaranteedDirects) {
    if (!queuedUrls.has(g.url)) {
      queuedUrls.add(g.url);
      candidateQueue.push({ ...g, preferJina: false });
    }
  }

  console.log(`=== Phase 2: Fetching & verifying ${candidateQueue.length} candidate articles ===`);
  const freshArticles = [];
  const seenIds = new Set();

  for (const job of candidateQueue) {
    if (freshArticles.length >= 30) break;

    let raw = await fetchPage(job.url, job.preferJina);
    let art = parseArticle(raw, job.url, job.cat, job.src);

    if (!art) {
      await sleep(1000);
      raw = await fetchPage(job.url, !job.preferJina);
      art = parseArticle(raw, job.url, job.cat, job.src);
    }

    if (art && !seenIds.has(art.id)) {
      seenIds.add(art.id);
      freshArticles.push(art);
      console.log(`  ✔ Accepted: [${art.author}] ${art.title} (${countCjk(art.paragraphs.join(''))} chars)`);
    } else {
      console.log(`  ✘ Skipped: ${job.url}`);
    }
    await sleep(700);
  }

  // Keep fresh articles at the top, retain previous valid articles up to 50 total
  const merged = [...freshArticles];
  for (const oldArt of existing) {
    if (merged.length >= 50) break;
    if (oldArt && oldArt.id && !seenIds.has(oldArt.id) && verifyMetrics(oldArt.title, oldArt.paragraphs)) {
      seenIds.add(oldArt.id);
      merged.push(oldArt);
    }
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    count: merged.length,
    articles: merged
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`=== Done: Saved ${merged.length} verified articles to articles.json ===`);
}

main();
