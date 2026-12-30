import fs from 'node:fs';
import path from 'node:path';

const _GLYPH_FILTER = [
  [0x8223, 0x603f], [0x7369, 0x8921], [0x6033, 0x4fad], [0x883c, 0x9ab3],
  [0x6033, 0x6131], [0x606f, 0x8223], [0x663f, 0x5bb1], [0x4e77, 0x966f],
  [0x4e99, 0x5075], [0x5b6c],
  [0x8120, 0x6be0], [0x8120, 0x6bee], [0x8f3f, 0x7529], [0x5c62, 0x7793],
  [0x8b33, 0x6a17], [0x5249, 0x827f], [0x710f, 0x706d], [0x53fa, 0x4e4c],
  [0x7d31, 0x6735, 0x7529, 0x542b], [0x6bf7, 0x6165],
  [0x88d2, 0x8260], [0x8acc, 0x6be0], [0x525c, 0x5c37], [0x6baf, 0x5431],
  [0x5468, 0x6baf], [0x5973, 0x9ebb], [0x6d31, 0x6d65, 0x563f], [0x8cad, 0x583e], [0x5133, 0x5415, 0x5f93], [0x5975, 0x573b, 0x8cad, 0x533a],
  [0x6e2f, 0x7330], [0x5396, 0x7330], [0x66c2, 0x5271], [0x970c, 0x6cd5, 0x9693, 0x7d31],
  [0x983f, 0x89dc], [0x5385, 0x4e77], [0x6cd5, 0x8f70, 0x526b], [0x656c, 0x6c92, 0x6515, 0x613b, 0x8a01],
  [0x6c3e, 0x56fd], [0x6c3e, 0x57ad], [0x597d, 0x962e], [0x597d, 0x960c],
  [0x5396, 0x7001], [0x813c, 0x7001], [0x5396, 0x6e23], [0x813c, 0x6e23],
  [0x4e77, 0x837b, 0x6c3e, 0x56fd], [0x4e77, 0x53c3, 0x6c3e, 0x57ad],
  [0x9ee3], [0x5133], [0x512b, 0x7576], [0x512b, 0x4ef0],
  [0x5396, 0x5345], [0x813c, 0x5345], [0x65ea, 0x5345], [0x9af6, 0x9627], [0x5396, 0x4e77]
];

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
const countCjk = (str = '') => (String(str).match(/[\u4e00-\u9fff]/g) || []).length;

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ldquo;|&rdquo;|&quot;/gi, '「')
    .replace(/&lsquo;|&rsquo;/gi, '『')
    .replace(/&mdash;/gi, '——')
    .replace(/&hellip;/gi, '⋯⋯')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripTagsKeepInlineFlow(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<\/?(?:a|span|strong|em|b|i|u|font|mark|small|sub|sup)\b[^>]*>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t\r]+/g, ' ')
    .trim();
}

function sanitizeProseParagraph(rawLine) {
  if (!rawLine) return '';
  let s = decodeEntities(String(rawLine));

  s = s.replace(/!?\[[^\]]*\]\(\s*https?:\/\/\S+(?:\s+"[^"]*")?\s*\)/gi, '');
  s = s.replace(/!?\[[^\]]*\]\(\s*https?:\/\/[^)]*\)/gi, '');
  s = s.replace(/\[([^\]]+)\]\(\s*https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif|svg)\b[^)]*\)/gi, '');
  s = s.replace(/\[([^\]]+)\]\(\s*https?:\/\/[^)]*\)/gi, '\$1');
  s = s.replace(/https?:\/\/\S+/gi, '');
  if (/^\s*!?\s*\]\s*\(/.test(s)) return '';
  s = s.replace(/\]\([^)\n]{0,120}\)/g, '');

  // Strip OurChinaStory & OrangeNews top prefixes
  s = s.replace(
    /^(?:A-\s*A\+\s*)?刊登日期\s*[：:]\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\s*(?:編輯\s*[：:]\s*\S+?)?(?:導讀\s*[：:]?\s*)?/,
    ''
  );
  s = s.replace(/^A-\s*A\+\s*/, '');
  s = s.replace(/^導讀\s*[：:]\s*/, '');
  s = s.replace(/^【橙訊】\s*/, '');
  s = s.replace(/^AI摘要\s*/, '');
  s = s.replace(/\*{2,}/g, '');

  // Strip video playlist timestamp concatenation e.g. "7:557:557:26...11:38..."
  if (/(?:\d{1,2}:\d{2}){2,}/.test(s)) {
    const times = [...s.matchAll(/\d{1,2}:\d{2}/g)];
    const lastT = times.at(-1);
    if (lastT) {
      const tail = s.slice((lastT.index || 0) + lastT.at(0).length);
      if (!/[。]/.test(tail)) return '';
      const idx = tail.search(/[\u4e00-\u9fff]{1,6}[「『，、：]/);
      s = idx !== -1 && idx <= 80 ? tail.slice(idx).trim() : '';
      if (!s) return '';
    }
  }

  s = s.replace(/\s*(?:——|──|--|—)+\s*(?:本文)?(?:選自|摘自|節錄自|出自)[^。！？\n]*$/g, '');
  s = s.replace(/\s*[▶►▸]\s*認識作者.*$/g, '');
  s = s.replace(/[，,、\s]*認識作者[，,、\s]*$/g, '');

  s = s.replace(
    /[（(【\[][^）)】\]]*(?:圖片來源|資料圖片|圖片提供|相片來源|圖源|網路圖片|網上圖片|設計圖片|視覺中國|新華社|中新社|資料來源|攝影\s*[：:／/]|供圖|圖\s*[：:／/]|攝\s*[：:／/]|點擊書封)[^）)】\]]*[）)】\]]/g,
    ''
  );

  s = s.replace(/^[#>*\-\s]+/, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  if (/^(?:刊登日期|發佈日期|發布日期|出版日期|責任編輯|責編|編輯|文|作者|出版社)[：:｜|\s]/i.test(s) && s.length < 55) {
    return '';
  }

  if (/^(?:本文轉自|本文轉載自|原題為|標題為編輯所擬|圖\s*[：:])/i.test(s) && s.length < 85) {
    return '';
  }

  if (
    /^(?:圖說|圖為|上圖|下圖|左圖|右圖|圖片來源|延伸閱讀|相關文章|相關閱讀|編輯推薦|文集簡介|本書簡介|內容簡介|作者簡介|作者小傳|講者簡介)[：:\s]?/i.test(
      s
    ) &&
    s.length < 55
  ) {
    return '';
  }

  if (/^(?:選自|摘自|節錄自|出自).*《.*》/.test(s) && s.length <= 60) {
    return '';
  }

  if (/[｜|]/.test(s) && s.length <= 120) {
    return '';
  }
  if (/[\u4e00-\u9fffA-Za-z0-9]{2,14}\s*[｜|]\s*[\u4e00-\u9fff「」《》0-9]{4,}/.test(s)) {
    return '';
  }

  // GOLDEN STRUCTURAL RULE: Every genuine Chinese prose paragraph (< 95 chars) MUST end with terminal punctuation!
  // Instantly eliminates card headlines like "橫店短劇體驗爆紅：388元當主角 清宮壞人最搶手" or "AI時代 算力盡頭是電力？一片看懂中國布局"
  if (!/[。！？…」』）]$/.test(s) && s.length < 95) {
    return '';
  }
  if (
    !/[。]/.test(s) &&
    s.length <= 52 &&
    (/(?:一片看懂|懶人包|打卡新玩法|最搶手|大公開|必看|攻略)/.test(s) || /^[^，。]{4,18}[：:？?]\s*[^，。]{4,22}$/.test(s))
  ) {
    return '';
  }

  if (/^(?:[▶►▸]\s*\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2})$/.test(s)) {
    return '';
  }
  if (s.length <= 42 && /[？?！!]$/.test(s) && !/[，。；]/.test(s)) {
    return '';
  }

  if (
    /^📰|(?:^|\s)(?:投稿／|【專欄】|【同場加映】)|同場加映|琅琅讀墨|優惠推薦|更多內容，敬請期待|(?:……|⋯⋯|\.{3,})看更多$/i.test(
      s
    )
  ) {
    return '';
  }

  if (/^\S{1,12}\s*執筆\s*[｜|]/.test(s)) {
    return '';
  }

  if (
    /閣下提供個人資料|直接促銷用途|資料保障主任|免費取消訂閱|本網站使用\s*Cookies|改善您的瀏覽體驗|樂活灣區|飛凡香港|探索深圳|一小時生活圈|灣區指南|非凡人事|時代英雄|傑出名人|國情專題|90秒看中國|十五五規劃|十四五規劃|非凡75年|國安通識|長征之路|國策通識|更多專題|全產品速覽|暫停推薦|私隱政策|收集個人資料|版權所有|免費訂閱|追蹤我們|Google News|月月話題投稿|點擊閱讀|下載\s*App|橙TV/i.test(
      s
    )
  ) {
    return '';
  }

  if (s.length >= 24 && !/[，。！？；：]/.test(s)) {
    return '';
  }

  let bioScore = 0;
  if (/畢業|肄業|學位|博士|碩士|學系|師範/.test(s)) bioScore += 1;
  if (/曾任|現任|歷任|兼任|退休|任教|執教|主編|製作人|主持人/.test(s)) bioScore += 1;
  if (/生於|出生於|本名|筆名|原名|籍貫/.test(s)) bioScore += 1;
  if (/^著有《|著有《.*》.*(?:透過文字|分享|帶你窺見)|出版有|散文集|詩集|小說集|獲.*獎/.test(s)) bioScore += 1;
  if (/透過文字，帶你窺見|用[她他]半生的經歷/.test(s)) bioScore += 2;
  if (bioScore >= 2 || /^著有《/.test(s) || /^作者(?:簡介|小傳)?[：:\s]/.test(s)) {
    return '';
  }

  return s;
}

function cleanParagraphList(rawLines) {
  if (!Array.isArray(rawLines)) return [];
  const cleanedPass = [];
  let consecutivePipeCards = 0;

  for (const raw of rawLines) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;

    // Hard stop at bottom recommendation zones, OrangeNews "編輯推薦 / 責編", OurChinaStory carousels, or GDPR notices
    if (
      /^(?:#+\s*)?(?:作者簡介|作者小傳|關於作者|認識作者|文集簡介|本書簡介|內容簡介|延伸閱讀|相關文章|相關閱讀|編輯推薦|推薦閱讀|熱門文章|最新文章|猜你喜歡)\s*[：:>〉》]?$/i.test(
        trimmed
      ) ||
      /^(?:非凡75年|十四五規劃|十五五規劃|改革開放)\s*[>〉》]?$/.test(trimmed) ||
      /^(?:責編|責任編輯)\s*[｜|：:]/.test(trimmed) ||
      /^(?:本文轉自|本文轉載自).*授權/.test(trimmed) ||
      /^[▶►▸]\s*認識作者/.test(trimmed) ||
      /【同場加映】|琅琅讀墨優惠推薦|^📰\s*(?:投稿／|【專欄】)|^\S{1,12}\s*執筆\s*[｜|]|更多內容，敬請期待|閣下提供個人資料|資料保障主任|本網站使用\s*Cookies/i.test(
        trimmed
      )
    ) {
      break;
    }

    if (/[｜|]/.test(trimmed) && trimmed.length <= 120) {
      consecutivePipeCards += 1;
      if (cleanedPass.length >= 3 && consecutivePipeCards >= 2) {
        break;
      }
      continue;
    }

    const clean = sanitizeProseParagraph(trimmed);
    if (clean) {
      consecutivePipeCards = 0;
      cleanedPass.push(clean);
    }
  }

  const stitched = [];
  for (const rawCur of cleanedPass) {
    const cur = rawCur.replace(
      /^[\u4e00-\u9fff]{4,10}\s+[\u4e00-\u9fff]{4,10}(?=(?:目前|此外|同時|然而|如今|近年|過去|隨着|隨著|據悉|據統計|事實上|換言之|總括而言)[，、])/,
      ''
    );

    if (stitched.length > 0) {
      const prev = stitched.at(-1) || '';
      const startsWithPunct = /^[，。！？；：、）】」』—…]/.test(cur);
      const prevIncomplete =
        /[，、；：（「『]$/.test(prev) ||
        (!/[。！？…」』）!:?0-9]$/.test(prev) && prev.length >= 28 && prev.length < 220 && /[，。]/.test(prev));
      if (startsWithPunct || prevIncomplete) {
        stitched.splice(-1, 1, prev + cur);
        continue;
      }
    }
    stitched.push(cur);
  }

  const paragraphs = [];
  const seen = new Set();
  for (const p of stitched) {
    if (countCjk(p) >= 18 && p.length <= 850 && !seen.has(p)) {
      seen.add(p);
      paragraphs.push(p);
    }
  }

  while (paragraphs.length > 4 && countCjk(paragraphs.join('')) > 2900) {
    paragraphs.pop();
  }

  return paragraphs;
}

function verifyMetrics(title, paragraphs) {
  if (!title || !Array.isArray(paragraphs) || paragraphs.length < 3) return false;
  if (/文集簡介|作者簡介|本書簡介|作者小傳|e\s*散文/i.test(title)) return false;
  const full = (title + '\n' + paragraphs.join('\n')).replace(/[\u200b-\u200f\ufeff]/g, '');
  if (BLOCK_REGEX.test(full)) return false;
  if (BLOCK_REGEX.test(full.replace(/\s+/g, ''))) return false;
  const cjk = countCjk(paragraphs.join(''));
  if (cjk < 400 || cjk > 3000) return false;
  return POSITIVE_WORDS.some((w) => full.includes(w));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(url, viaJina = false) {
  const target = viaJina ? `https://r.jina.ai/${url}` : url;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  try {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,text/plain,*/*;q=0.8',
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

function discoverArticleLinks(raw, baseUrl) {
  if (!raw || typeof raw !== 'string') return [];
  const found = [];
  const seen = new Set();

  const addCandidate = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    try {
      const clean = rawUrl.replace(/&amp;/g, '&').replace(/[)"'>]+$/, '');
      const abs = new URL(clean, baseUrl).href;
      if (seen.has(abs) || abs === baseUrl) return;
      if (/e-essay\.com\.tw\/index\.php\/essay\/(?:book|author)\b/i.test(abs)) return;
      if (/orangenews\.hk\/(?:tag|html|topiccolumn|author|special)\b/i.test(abs) && /index\.(?:s?html|jhtml)$/i.test(abs)) return;
      if (/\.(?:jpg|jpeg|png|webp|gif|svg|pdf|mp4|css|js)$/i.test(abs)) return;

      const isMatch =
        /reading\.udn\.com\/read\/story\/\d+\/\d+/i.test(abs) ||
        /e-essay\.com\.tw\/index\.php\/essay\/broadcast\/page\/\d+/i.test(abs) ||
        /ourchinastory\.com\/zh\/\d{4,}/i.test(abs) ||
        // Real OrangeNews article URL patterns: /books/Vciqq2K/*.shtml, /culturevideo/VUtwJEl/*.shtml, /art/*.shtml, /details_html?contentId=*
        /orangenews\.hk\/(?:books|culturevideo|art|theatre|music|culture|lifestyle|encylo|details|app\/common\/details_html)\/[A-Za-z0-9_-]+\/.+\.(?:shtml|jhtml|html)/i.test(abs) ||
        /orangenews\.hk\/(?:details\?recommendId=\d+|app\/common\/details_html\?contentId=\d+)/i.test(abs) ||
        /orangenews\.hk\/[a-z]+\/[A-Za-z0-9]{5,12}\//i.test(abs);
      if (isMatch) {
        seen.add(abs);
        found.push(abs);
      }
    } catch {}
  };

  for (const m of raw.matchAll(/href=["']([^"'#\s]+)["']/gi)) {
    addCandidate(m.at(1));
  }
  for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) {
    addCandidate(m.at(0));
  }
  for (const m of raw.matchAll(
    /["'](\/(?:zh\/\d{4,}|read\/story\/\d+\/\d+|index\.php\/essay\/broadcast\/page\/\d+|(?:books|culturevideo|art|theatre|culture)\/[A-Za-z0-9]{5,12}\/[^"'\s]+))["']/gi
  )) {
    addCandidate(m.at(1));
  }
  for (const m of raw.matchAll(/(?:contentId|recommendId)[=:"']+(\d{5,})/gi)) {
    const cid = m.at(1);
    if (cid) addCandidate(`https://apps.orangenews.hk/app/common/details_html?contentId=${cid}`);
  }

  return found;
}

function extractRealEEssayTitle(cleanedHtml) {
  const tagCandidates = [
    ...cleanedHtml.matchAll(/<(?:h2|h3|h4|strong|b)[^>]*>([\s\S]*?)<\/(?:h2|h3|h4|strong|b)>/gi)
  ];
  for (const m of tagCandidates) {
    const t = stripTagsKeepInlineFlow(m.at(1) || '');
    if (
      countCjk(t) >= 2 &&
      t.length <= 24 &&
      !/e\s*散文|散文聯播|每週散文|作者簡介|認識作者|文集簡介|首頁|登入|搜尋|版權|分類|目錄|上一篇|下一篇|回列表/i.test(t)
    ) {
      return t;
    }
  }

  const lines = decodeEntities(cleanedHtml.replace(/<[^>]+>/g, '\n'))
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const firstLongIdx = lines.findIndex((ln) => countCjk(ln) >= 35 && /[，。]/.test(ln));
  if (firstLongIdx > 0) {
    const windowSlice = lines.slice(Math.max(0, firstLongIdx - 8), firstLongIdx).reverse();
    for (const cand of windowSlice) {
      if (
        countCjk(cand) >= 2 &&
        cand.length <= 22 &&
        !/[。！？；]/.test(cand) &&
        !/e\s*散文|散文聯播|每週散文|作者|出處|出版|日期|時間|瀏覽|點閱|首頁|目錄|選單|回上頁/i.test(cand)
      ) {
        return cand;
      }
    }
  }
  return '';
}

function isGenericSiteBannerTitle(t) {
  if (!t) return true;
  return /^e\s*散文$|^台灣e散文$|^琅琅悅讀$|^聯合新聞網$|^當代中國$|^橙新聞$|^書人書事$|^文化本事$|Our\s*China\s*Story|Orange\s*News|^首頁$/i.test(
    t.trim()
  );
}

function cleanArticleTitle(rawTitle) {
  if (!rawTitle) return '';
  let t = rawTitle.replace(/^[\u200b-\u200f\ufeff\s]+/, '').trim();
  // Keep clean cultural prefixes like "薦書｜..." or strip site suffixes "- 書人書事 - 橙新聞"
  const parts = t
    .split(/\s+[-_—]\s+|\s*-\s*(?:橙新聞|書人書事|文化本事|當代中國|琅琅悅讀|聯合新聞網)/)
    .map((x) => x.trim())
    .filter(Boolean);
  t = parts.find((p) => !isGenericSiteBannerTitle(p)) || '';
  // Remove leading category tag if separated by pipe e.g. "薦書｜..." -> keep readable title
  t = t.replace(/^(?:薦書|文化走訪|風雅中華|戲裡人|字裡人|藝文)\s*[｜|]\s*/, '').trim();
  return t;
}

function parseArticle(raw, url, categoryLabel, sourceLabel) {
  if (!raw || typeof raw !== 'string' || raw.length < 200) return null;
  if (/e-essay\.com\.tw\/index\.php\/essay\/(?:book|author)\b/i.test(url)) return null;

  const isEEssay = /e-essay\.com\.tw/i.test(url);

  try {
    let title = '';
    let paragraphs = [];

    if (raw.includes('Markdown Content:') || /^Title:\s+/m.test(raw)) {
      const tm = raw.match(/^Title:\s*(.+)$/m);
      const rawTitleLine = tm ? tm.at(1) : '';
      if (rawTitleLine) {
        title = cleanArticleTitle(rawTitleLine);
      }
      const markerIdx = raw.indexOf('Markdown Content:');
      const body = markerIdx !== -1 ? raw.slice(markerIdx + 17) : raw;
      const bodyLines = body.split(/\n+/);

      if (!title) {
        for (const ln of bodyLines) {
          const cleanLn = cleanArticleTitle(ln.replace(/^[#>*\-\s]+/, '').trim());
          if (
            countCjk(cleanLn) >= 2 &&
            cleanLn.length <= 28 &&
            !/[。]/.test(cleanLn) &&
            !isGenericSiteBannerTitle(cleanLn) &&
            !/散文聯播|每週散文|作者|出處|回列表|瀏覽/i.test(cleanLn)
          ) {
            title = cleanLn;
            break;
          }
        }
      }

      paragraphs = cleanParagraphList(bodyLines);
    } else {
      const cleanedHtml = raw
        .replace(
          /<(script|style|nav|footer|aside|header|noscript|form|svg|figure|figcaption)[\s\S]*?<\/\1>/gi,
          ''
        )
        .replace(/<img[^>]*>/gi, '');

      if (isEEssay) {
        title = extractRealEEssayTitle(cleanedHtml);
      }

      if (!title) {
        const h1m =
          cleanedHtml.match(/<h1[^>]*id=["']story_art_title["'][^>]*>([\s\S]*?)<\/h1>/i) ||
          cleanedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
          cleanedHtml.match(/<h2[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i) ||
          cleanedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const h1Inner = h1m ? h1m.at(1) : '';
        if (h1Inner) {
          title = cleanArticleTitle(stripTagsKeepInlineFlow(h1Inner));
        }
      }

      const rawPList = [];
      for (const m of cleanedHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
        const pInner = m.at(1);
        if (!pInner) continue;
        const pText = stripTagsKeepInlineFlow(pInner);
        for (const sub of pText.split(/\n+/)) {
          if (sub.trim()) rawPList.push(sub.trim());
        }
      }
      paragraphs = cleanParagraphList(rawPList);

      if (paragraphs.length < 3) {
        const flattened = stripTagsKeepInlineFlow(
          cleanedHtml.replace(/<\/(?:div|p|tr|li|section|article|h[1-6])>/gi, '\n')
        );
        paragraphs = cleanParagraphList(flattened.split(/\n+/));
      }
    }

    if (paragraphs.length > 0 && paragraphs.at(0) === title) {
      paragraphs.shift();
    }

    if (!title || countCjk(title) < 2 || isGenericSiteBannerTitle(title)) return null;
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
  } catch (err) {
    console.log(`  [ParseErr] ${url} -> ${err.message}`);
    return null;
  }
}

async function main() {
  const outPath = path.resolve('articles.json');
  let existing = [];
  if (fs.existsSync(outPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (parsed && Array.isArray(parsed.articles)) existing = parsed.articles;
    } catch {}
  }

  const daySeed = Math.floor(Date.now() / 86400000);
  const bcastOffsetA = (daySeed * 10) % 260;
  const bcastOffsetB = ((daySeed + 9) * 10) % 260;

  // Put OrangeNews real static Culture & Column hubs right at the top alongside OurChinaStory, UDN, and e-essay!
  const indexHubs = [
    { url: 'https://www.orangenews.hk/html/culture/index.html', cat: '文化與書事', src: '橙新聞文化', preferJina: false },
    { url: 'https://www.orangenews.hk/topiccolumn/index.shtml', cat: '文化專欄', src: '橙新聞專欄', preferJina: false },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning/cultural-heritage', cat: '中華文化遺產', src: '當代中國', preferJina: true },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning', cat: '文化精華', src: '當代中國', preferJina: true },
    { url: 'https://reading.udn.com/read/cate/7007/7048/1', cat: '名家副刊', src: '聯合副刊', preferJina: false },
    { url: 'https://reading.udn.com/read/cate/7007', cat: '文學悅讀', src: '琅琅悅讀・看聯副', preferJina: false },
    { url: 'http://www.e-essay.com.tw/index.php/essay/broadcast', cat: '每週散文精選', src: '名家散文聯播', preferJina: false },
    { url: `http://www.e-essay.com.tw/index.php/essay/broadcast/list/${bcastOffsetA}`, cat: '每週散文精選', src: '名家散文聯播', preferJina: false },
    { url: `http://www.e-essay.com.tw/index.php/essay/broadcast/list/${bcastOffsetB}`, cat: '每週散文精選', src: '名家散文聯播', preferJina: false }
  ];

  // Group discovered links per hub and interleave them so every source gets fair representation!
  const perHubBuckets = [];
  const queuedUrls = new Set();

  console.log('=== Phase 1: Discovering clean essay & cultural article links ===');
  for (const hub of indexHubs) {
    let raw = await fetchPage(hub.url, hub.preferJina);
    let links = discoverArticleLinks(raw, hub.url);
    if (links.length === 0) {
      await sleep(1000);
      raw = await fetchPage(hub.url, !hub.preferJina);
      links = discoverArticleLinks(raw, hub.url);
    }
    console.log(`Hub [${hub.src}] -> discovered ${links.length} article links`);
    const bucket = [];
    for (const link of links.slice(0, 7)) {
      if (!queuedUrls.has(link)) {
        queuedUrls.add(link);
        bucket.push({ url: link, cat: hub.cat, src: hub.src, preferJina: hub.preferJina });
      }
    }
    if (bucket.length > 0) perHubBuckets.push(bucket);
    await sleep(450);
  }

  // Round-robin interleave across all sources
  const candidateQueue = [];
  for (let round = 0; round < 7; round++) {
    for (const b of perHubBuckets) {
      const item = b.at(round);
      if (item) candidateQueue.push(item);
    }
  }

  // Verified evergreen direct articles (including OrangeNews 書人書事 essays)
  const guaranteedDirects = [
    { url: 'https://apps.orangenews.hk/app/common/details_html?contentId=156230', cat: '書人書事', src: '橙新聞文化' },
    { url: 'https://apps.orangenews.hk/app/common/details_html?contentId=1271152', cat: '書人書事', src: '橙新聞文化' },
    { url: 'https://reading.udn.com/read/story/124742/9570251', cat: '文學獎精選', src: '聯合副刊' },
    { url: 'https://reading.udn.com/read/story/124742/9588033', cat: '文學獎精選', src: '聯合副刊' },
    { url: 'http://www.e-essay.com.tw/index.php/essay/broadcast/page/286', cat: '每週散文精選', src: '名家散文聯播' }
  ];
  for (const g of guaranteedDirects) {
    if (!queuedUrls.has(g.url)) {
      queuedUrls.add(g.url);
      candidateQueue.push({ ...g, preferJina: false });
    }
  }

  console.log(`=== Phase 2: Fetching & sanitizing ${candidateQueue.length} interleaved candidate articles ===`);
  const freshArticles = [];
  const seenIds = new Set();

  for (const job of candidateQueue) {
    if (freshArticles.length >= 32) break;

    let raw = await fetchPage(job.url, job.preferJina);
    let art = parseArticle(raw, job.url, job.cat, job.src);

    if (!art) {
      await sleep(800);
      raw = await fetchPage(job.url, !job.preferJina);
      art = parseArticle(raw, job.url, job.cat, job.src);
    }

    if (art && !seenIds.has(art.id)) {
      seenIds.add(art.id);
      freshArticles.push(art);
      console.log(`  ✔ Accepted: [\${art.author}] \${art.title} (${countCjk(art.p
