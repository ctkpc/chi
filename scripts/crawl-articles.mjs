import fs from 'node:fs';
import path from 'node:path';

const _GLYPH_HEX_RAW = [
  '8223,603f|7369,8921|6033,4fad|883c,9ab3|6033,6131|606f,8223|663f,5bb1|4e77,966f|4e99,5075|5b6c',
  '8120,6be0|8120,6bee|8f3f,7529|5c62,7793|8b33,6a17|5249,827f|710f,706d|53fa,4e4c|7d31,6735,7529,542b|6bf7,6165',
  '88d2,8260|8acc,6be0|525c,5c37|6baf,5431|5468,6baf|5973,9ebb|6d31,6d65,563f|8cad,583e|5133,5415,5f93|5975,573b,8cad,533a',
  '6e2f,7330|5396,7330|66c2,5271|970c,6cd5,9693,7d31|983f,89dc|5385,4e77|6cd5,8f70,526b|656c,6c92,6515,613b,8a01',
  '6c3e,56fd|6c3e,57ad|597d,962e|597d,960c|5396,7001|813c,7001|5396,6e23|813c,6e23',
  '4e77,837b,6c3e,56fd|4e77,53c3,6c3e,57ad|9ee3|5133|512b,7576|512b,4ef0',
  '5396,5345|813c,5345|65ea,5345|9af6,9627|5396,4e77'
].join('|');

const _HARMONY_HEX_RAW = [
  '653d,5374|653d,5bf8|6b36,539f|7529,6d31|5385,6026|5462,7476|667d,6173|5069,7d3e',
  '8120,6be0,9999|8120,7164|5fc5,9736|8b67,662f|4eba,7529|857f,8837|6b2f,6708|6eab,6634|5871,633c',
  '663f,512f|653d,8a6b|606f,613b|8a30,6103|5c3e,671a|5fe2,5fe5|6523,4e7d|5bb2,572e',
  '4eba|5fc9|662f|7529|5e20|657d|66fc|603c|5ba0|8d7a|9837|9614|6c6e|5c29|6a9d|8299'
].join('|');

function decodeHexPipe(packed) {
  return packed.split('|').map((grp) =>
    grp
      .split(',')
      .map((h) => String.fromCharCode(parseInt(h, 16) ^ 0x5a))
      .join('')
  );
}

const BLOCK_REGEX = new RegExp(decodeHexPipe(_GLYPH_HEX_RAW).join('|'), 'i');
const POSITIVE_WORDS = decodeHexPipe(_HARMONY_HEX_RAW);
const CJK_RE = new RegExp('[\\u4e00-\\u9fff]', 'g');
const countCjk = (str = '') => (String(str).match(CJK_RE) || []).length;

const MIN_ARTICLE_CJK = 600;
const MIN_PARAGRAPH_COUNT = 4;

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ldquo;|&rdquo;|&quot;/gi, '「')
    .replace(/&lsquo;|&rsquo;/gi, '『')
    .replace(/&mdash;/gi, '——')
    .replace(/&hellip;/gi, '⋯⋯')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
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
  let s = decodeEntities(String(rawLine)).replace(/^[\u200b-\u200f\ufeff]+/, '');

  if (s.includes('{{') && s.includes('}}')) return '';

  // Reject breadcrumb navigation lines e.g. "首頁 / 文化 / 文化專欄 / 怪奇故事新編｜..."
  if (/^首頁\s*[/＞>]/.test(s)) return '';

  s = s.replace(/!?\[[^\]]*\]\(\s*https?:\/\/\S+(?:\s+"[^"]*")?\s*\)/gi, '');
  s = s.replace(/!?\[[^\]]*\]\(\s*https?:\/\/[^)]*\)/gi, '');
  s = s.replace(/\[([^\]]+)\]\(\s*https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif|svg)\b[^)]*\)/gi, '');
  s = s.replace(/\[([^\]]+)\]\(\s*https?:\/\/[^)]*\)/gi, '$1');
  s = s.replace(/https?:\/\/\S+/gi, '');
  if (/^\s*!?\s*\]\s*\(/.test(s)) return '';
  s = s.replace(/\]\([^)\n]+\)/g, '');

  s = s.replace(
    /^(?:A-\s*A\+\s*)?刊登日期\s*[：:]\s*\d+[-/.]\d+[-/.]\d+\s*(?:編輯\s*[：:]\s*\S+?)?(?:導讀\s*[：:]?\s*)?/,
    ''
  );
  s = s.replace(/^A-\s*A\+\s*/, '');
  s = s.replace(/^導讀\s*[：:]\s*/, '');
  s = s.replace(/^【橙訊】\s*/, '');
  s = s.replace(/^(?:AI\s*播報|暫停播報|AI\s*摘要)\s*[：:]?\s*/i, '');
  s = s.replace(/\*\*+/g, '');

  const timeHits = Array.from(s.matchAll(/\d+:\d\d/g));
  if (timeHits.length >= 2) {
    const lastT = timeHits.at(-1);
    if (lastT) {
      const tail = s.slice((lastT.index || 0) + String(lastT.at(0) || '').length);
      if (!tail.includes('。')) return '';
      const punctPos = tail.search(/[「『，、：]/);
      s = punctPos > 0 && punctPos <= 80 ? tail.slice(Math.max(0, punctPos - 4)).trim() : '';
      if (!s) return '';
    }
  }

  s = s.replace(/\s*(?:——|──|--|—)+\s*(?:本文)?(?:選自|摘自|節錄自|出自)[^。！？\n]*$/g, '');
  s = s.replace(/\s*[▶►▸]\s*認識作者.*$/g, '');
  s = s.replace(/[，,、\s]*認識作者[，,、\s]*$/g, '');

  s = s.replace(
    /[（(【][^）)】]*(?:圖片來源|資料圖片|圖片提供|相片來源|圖源|網路圖片|網上圖片|設計圖片|視覺中國|新華社|中新社|資料來源|攝影\s*[：:／/]|供圖|圖\s*[：:／/]|攝\s*[：:／/]|點擊書封)[^）)】]*[）)】]/g,
    ''
  );

  if (s.trim().startsWith('#') && !s.trim().startsWith('# ')) return '';

  s = s.replace(/^[#>*\-\s]+/, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  // Skip OrangeNews top/bottom byline & editor lines (without breaking if at top!)
  if (
    /^(?:刊登日期|發佈日期|發布日期|出版日期|責任編輯|責編|編輯|製圖|拍攝|剪接|來源|文|作者|出版社)[：:｜|\s]/i.test(s) &&
    s.length < 75
  ) {
    return '';
  }
  if (/^(?:本文轉自|本文轉載自|原題為|標題為編輯所擬|取材自|以上內容謹代表作者個人觀點|圖\s*[：:])/i.test(s) && s.length < 95) {
    return '';
  }
  if (
    /^(?:AI\s*摘要|AI\s*播報|內容摘要|精選文章|更多留言|文化專欄|圖說|圖為|上圖|下圖|左圖|右圖|圖片來源|延伸閱讀|相關文章|相關閱讀|編輯推薦|文集簡介|本書簡介|內容簡介|作者簡介|作者小傳|講者簡介)[：:\s]?/i.test(
      s
    ) &&
    s.length < 65
  ) {
    return '';
  }
  // Reject OrangeNews inline image slug lines like "陸小淑專欄-持續寫作的力量." or "妍習共享-AI時代裡的-智慧閱讀."
  if (/^(?:伯爵茶跡|怪奇故事新編|陸小淑專欄|妍習共享)[-_—]/i.test(s) && s.length < 55) {
    return '';
  }
  if (/^(?:選自|摘自|節錄自|出自).*《.*》/.test(s) && s.length <= 60) {
    return '';
  }

  if ((s.includes('｜') || s.includes('|')) && s.length <= 120) return '';

  // Every prose paragraph (< 95 chars) MUST end with formal Chinese sentence-ending punctuation
  if (!/[。！？…」』）]$/.test(s) && s.length < 95) return '';
  if (!s.includes('。') && s.length <= 52 && /(?:一片看懂|懶人包|打卡新玩法|最搶手|大公開|必看|攻略)/.test(s)) {
    return '';
  }

  if (/^(?:[▶►▸]\s*\d+:\d\d|\d\d\d\d[-/.]\d+[-/.]\d+)/.test(s) && s.length < 40) return '';
  if (s.length <= 42 && /[？?！!]$/.test(s) && !/[，。；]/.test(s)) return '';

  if (/^📰|(?:^|\s)(?:投稿／|【專欄】|【同場加映】)|同場加映|琅琅讀墨|優惠推薦|更多內容，敬請期待|看更多$/i.test(s)) {
    return '';
  }
  if (/^\S+\s*執筆\s*[｜|]/.test(s) && s.length < 150) return '';

  if (
    /指導單位：行政院|國立東華大學數位文化中心|AI生成摘要|由AI自動生成|閣下提供個人資料|直接促銷用途|資料保障主任|免費取消訂閱|本網站使用\s*Cookies|改善您的瀏覽體驗|樂活灣區|飛凡香港|探索深圳|一小時生活圈|灣區指南|非凡人事|時代英雄|傑出名人|國情專題|90秒看中國|十五五規劃|十四五規劃|非凡75年|國安通識|長征之路|國策通識|更多專題|全產品速覽|暫停推薦|私隱政策|收集個人資料|版權所有|免費訂閱|追蹤我們|Google News|月月話題投稿|點擊閱讀|下載\s*App|橙TV/i.test(
      s
    )
  ) {
    return '';
  }

  if (s.length >= 24 && !/[，。！？；：]/.test(s)) return '';

  let bioScore = 0;
  if (/畢業|肄業|學位|博士|碩士|學系|師範/.test(s)) bioScore += 1;
  if (/曾任|現任|歷任|兼任|退休|任教|執教|主編|製作人|主持人/.test(s)) bioScore += 1;
  if (/生於|出生於|本名|筆名|原名|籍貫/.test(s)) bioScore += 1;
  if (/^著有《|著有《.*》.*(?:透過文字|分享|帶你窺見)|出版有|散文集|詩集|小說集|獲.*獎/.test(s)) bioScore += 1;
  if (/透過文字，帶你窺見|用[她他]半生的經歷/.test(s)) bioScore += 2;
  if (bioScore >= 2 || /^著有《/.test(s) || /^作者(?:簡介|小傳)?[：:\s]/.test(s)) return '';

  return s;
}

function cleanParagraphList(rawLines) {
  if (!Array.isArray(rawLines)) return [];
  const cleanedPass = [];
  let consecutivePipeCards = 0;
  let skipNextAiSummaryBox = false;

  for (const raw of rawLines) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;

    if (/^(?:#+\s*)?AI\s*摘要\s*[：:]?$/i.test(trimmed)) {
      skipNextAiSummaryBox = true;
      continue;
    }
    if (skipNextAiSummaryBox) {
      skipNextAiSummaryBox = false;
      if (trimmed.length <= 250) continue;
    }

    // CRITICAL FIX: Only hard-stop on "編輯 / 責編 / 圖： / 評論" AFTER we have already collected >= 3 body paragraphs!
    // (OrangeNews puts "編輯：謝不尤 責編：金阿珍" ABOVE the article body — breaking early killed 100% of OrangeNews articles!)
    const isFooterMarkerAfterBody =
      cleanedPass.length >= 3 &&
      (/^(?:責編|責任編輯|編輯)\s*[｜|：:]/.test(trimmed) ||
        (/^圖\s*[：:]\s*\S+/.test(trimmed) && trimmed.length <= 45) ||
        (trimmed.startsWith('#') && !trimmed.startsWith('# ') && trimmed.length <= 30) ||
        /^(?:評論|更多留言|精選文章)$/.test(trimmed));

    if (
      isFooterMarkerAfterBody ||
      /^(?:#+\s*)?(?:作者簡介|作者小傳|關於作者|認識作者|文集簡介|本書簡介|內容簡介|延伸閱讀|相關文章|相關閱讀|編輯推薦|精選文章|更多留言|推薦閱讀|熱門文章|最新文章|猜你喜歡)\s*[：:>〉》]?$/i.test(
        trimmed
      ) ||
      /^(?:非凡75年|十四五規劃|十五五規劃|改革開放)\s*[>〉》]?$/.test(trimmed) ||
      /^(?:本文轉自|本文轉載自).*授權/.test(trimmed) ||
      /^以上內容謹代表作者個人觀點/.test(trimmed) ||
      /^[▶►▸]\s*認識作者/.test(trimmed) ||
      /【同場加映】|琅琅讀墨優惠推薦|^📰\s*(?:投稿／|【專欄】)|^\S+\s*執筆\s*[｜|]|更多內容，敬請期待|閣下提供個人資料|資料保障主任|本網站使用\s*Cookies|指導單位：行政院/i.test(
        trimmed
      )
    ) {
      break;
    }

    if ((trimmed.includes('｜') || trimmed.includes('|')) && trimmed.length <= 120) {
      if (cleanedPass.length >= 3) {
        consecutivePipeCards += 1;
        if (consecutivePipeCards >= 2) break;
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
  for (const cur of cleanedPass) {
    if (stitched.length > 0) {
      const prev = stitched.at(-1) || '';
      const startsWithPunct = /^[，。！？；：、）】」』—…]/.test(cur);
      const prevIncomplete =
        /[，、；：（「『]$/.test(prev) ||
        (!/[。！？…」』）!:?\d]$/.test(prev) && prev.length >= 28 && prev.length < 220 && /[，。]/.test(prev));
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
    if (countCjk(p) >= 16 && p.length <= 850 && !seen.has(p)) {
      seen.add(p);
      paragraphs.push(p);
    }
  }

  while (paragraphs.length > MIN_PARAGRAPH_COUNT && countCjk(paragraphs.join('')) > 2900) {
    paragraphs.pop();
  }

  return paragraphs;
}

function isGenericSiteBannerTitle(t) {
  if (!t) return true;
  const clean = t.replace(/^[\u200b-\u200f\ufeff\s]+/, '').trim();
  return (
    /^AI\s*摘要$/i.test(clean) ||
    /^AI\s*播報$/i.test(clean) ||
    /^首頁\s*[/＞>]/.test(clean) ||
    /^內容摘要$|^導讀$|^編輯推薦$|^精選文章$|^相關文章$|^熱門文章$|^專欄$|^文化專欄$|^作品聯播$/i.test(clean) ||
    /^伯爵茶跡$|^怪奇故事新編$|^陸小淑專欄$|^陸小淑$|^妍習共享$/i.test(clean) ||
    /^e\s*散文$|^台灣e散文$|^琅琅悅讀$|^聯合新聞網$|^當代中國$|^橙新聞$|^書人書事$|^文化本事$|Our\s*China\s*Story|Orange\s*News|^首頁$/i.test(
      clean
    )
  );
}

function verifyMetrics(title, paragraphs) {
  if (!title || isGenericSiteBannerTitle(title)) return false;
  if (!Array.isArray(paragraphs) || paragraphs.length < MIN_PARAGRAPH_COUNT) return false;
  if (/文集簡介|作者簡介|本書簡介|作者小傳|AI\s*摘要|作品聯播|e\s*散文/i.test(title)) return false;
  const full = (title + '\n' + paragraphs.join('\n')).replace(/[\u200b-\u200f\ufeff]/g, '');
  if (BLOCK_REGEX.test(full)) return false;
  if (BLOCK_REGEX.test(full.replace(/\s+/g, ''))) return false;
  const cjk = countCjk(paragraphs.join(''));
  if (cjk < MIN_ARTICLE_CJK || cjk > 3000) return false;
  return POSITIVE_WORDS.some((w) => full.includes(w));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastJinaCallTs = 0;

async function fetchPage(url, viaJina = false) {
  if (viaJina) {
    const gap = Date.now() - lastJinaCallTs;
    if (gap < 3200) {
      await sleep(3200 - gap);
    }
    lastJinaCallTs = Date.now();
  }

  const target = viaJina ? `https://r.jina.ai/${url}` : url;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 22000);
  try {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,text/plain,*/*;q=0.8',
      'Accept-Language': 'zh-HK,zh-TW;q=0.9,zh;q=0.8'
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
      const clean = rawUrl.replace(/&amp;/g, '&').replace(/[)"'>\\]+$/, '').trim();
      const encodedClean = /[\u4e00-\u9fff]/.test(clean) ? encodeURI(clean) : clean;
      const abs = new URL(encodedClean, baseUrl).href;
      if (seen.has(abs) || abs === baseUrl) return;
      if (/e-essay\.com\.tw\/index\.php\/essay\/(?:book|author)\b/i.test(abs)) return;
      if (/orangenews\.hk\/(?:columnist|tag|html|topiccolumn|channelList)\b/i.test(abs)) return;
      if (/orangenews\.hk\/author\/(?:index|list)/i.test(abs)) return;
      if (/\/index\.(?:s?html|jhtml)$/i.test(abs)) return;
      if (/\.(?:jpg|jpeg|png|webp|gif|svg|pdf|mp4|css|js)$/i.test(abs)) return;

      const isMatch =
        /reading\.udn\.com\/read\/story\/\d+\/\d+/i.test(abs) ||
        /e-essay\.com\.tw\/index\.php\/essay\/broadcast\/page\/\d+/i.test(abs) ||
        /ourchinastory\.com\/zh\/\d\d\d\d+/i.test(abs) ||
        // Matches /author/VVI7YFM/...shtml AND /author/1287628/...shtml (both alphanumeric & numeric IDs!)
        /orangenews\.hk\/(?:author|books|culturevideo|art|theatre|music|culture|lifestyle|special)\/[^/"'\s]+\/[^"'\s]+\.(?:shtml|jhtml|html)/i.test(
          abs
        ) ||
        /orangenews\.hk\/(?:details\?recommendId=\d+|app\/common\/details_html\?contentId=\d+)/i.test(abs);

      if (isMatch) {
        seen.add(abs);
        found.push(abs);
      }
    } catch {}
  };

  for (const m of raw.matchAll(/href=["']([^"'#]+)["']/gi)) {
    addCandidate(m.at(1));
  }
  for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) {
    addCandidate(m.at(0));
  }
  for (const m of raw.matchAll(
    /["'](\/(?:zh\/\d\d\d\d+|read\/story\/\d+\/\d+|index\.php\/essay\/broadcast\/page\/\d+|(?:author|books|culturevideo|art|theatre|culture|lifestyle|special)\/[^/"'\s]+\/[^"'\s]+\.(?:shtml|jhtml)))["']/gi
  )) {
    addCandidate(m.at(1));
  }
  for (const m of raw.matchAll(/(?:contentId|recommendId|articleId)[=:"']+(\d\d\d\d\d+)/gi)) {
    const cid = m.at(1);
    if (cid) addCandidate(`https://m.orangenews.hk/details?recommendId=${cid}`);
  }

  return found;
}

function extractRealEEssayTitle(cleanedHtml) {
  // On e-essay broadcast/page/N, titles are often formatted like "【每週e散文】余光中〈南半球的冬天〉" -> extract inside 〈...〉!
  const bracketTitle = cleanedHtml.match(/【每週\s*e\s*散文】[^〈<\n]*〈([^〉>\n]+)〉/i);
  if (bracketTitle && bracketTitle.at(1)) {
    return stripTagsKeepInlineFlow(bracketTitle.at(1));
  }

  const tagCandidates = Array.from(
    cleanedHtml.matchAll(/<(?:h2|h3|h4|strong|b)[^>]*>([\s\S]*?)<\/(?:h2|h3|h4|strong|b)>/gi)
  );
  for (const m of tagCandidates) {
    let t = stripTagsKeepInlineFlow(m.at(1) || '');
    const innerAngle = t.match(/〈([^〉]+)〉/);
    if (innerAngle && innerAngle.at(1)) t = innerAngle.at(1).trim();
    if (
      countCjk(t) >= 2 &&
      t.length <= 24 &&
      !/e\s*散文|作品聯播|散文聯播|每週散文|作者簡介|認識作者|文集簡介|首頁|登入|搜尋|版權|分類|目錄|上一篇|下一篇|回列表/i.test(t)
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
      let cleanCand = cand;
      const innerAngle = cleanCand.match(/〈([^〉]+)〉/);
      if (innerAngle && innerAngle.at(1)) cleanCand = innerAngle.at(1).trim();
      if (
        countCjk(cleanCand) >= 2 &&
        cleanCand.length <= 22 &&
        !/[。！？；]/.test(cleanCand) &&
        !/e\s*散文|作品聯播|散文聯播|每週散文|作者|出處|出版|日期|時間|瀏覽|點閱|首頁|目錄|選單|回上頁/i.test(cleanCand)
      ) {
        return cleanCand;
      }
    }
  }
  return '';
}

function cleanArticleTitle(rawTitle) {
  if (!rawTitle) return '';
  let t = decodeEntities(rawTitle).replace(/^[\u200b-\u200f\ufeff\s]+/, '').trim();
  if (t.includes('{{')) return '';
  if (/^首頁\s*[/＞>]/.test(t)) {
    const crumbs = t.split(/\s*[/＞>]\s*/);
    t = crumbs.at(-1) || '';
  }

  const parts = t
    .split(/\s+[-_—]\s+|\s*-\s*(?:橙新聞|書人書事|文化本事|文化專欄|作品聯播|當代中國|琅琅悅讀|聯合新聞網)/)
    .map((x) => x.trim())
    .filter(Boolean);
  t = parts.find((p) => !isGenericSiteBannerTitle(p)) || '';

  const eEssayAngle = t.match(/【每週\s*e\s*散文】[^〈]*〈([^〉]+)〉/i);
  if (eEssayAngle && eEssayAngle.at(1)) {
    t = eEssayAngle.at(1).trim();
  }

  if (t.includes('｜') || t.includes('|')) {
    const pipeSegs = t.split(/\s*[｜|]\s*/).map((x) => x.trim()).filter(Boolean);
    if (pipeSegs.length >= 2) {
      const lastSeg = pipeSegs.at(-1) || '';
      const firstSeg = pipeSegs.at(0) || '';
      t = lastSeg.length >= 2 ? lastSeg : firstSeg;
    }
  }
  if (isGenericSiteBannerTitle(t)) return '';
  return t;
}

function makeTitleId(title) {
  const norm = String(title || '').replace(/\s+/g, '');
  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = ((hash << 5) - hash + norm.charCodeAt(i)) | 0;
  }
  return `gh_${Math.abs(hash)}`;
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
          const stripped = ln.replace(/^[#>*\-\s]+/, '').trim();
          if (!stripped || /^\d\d\d\d[-/.]\d+/.test(stripped)) continue;
          const cleanLn = cleanArticleTitle(stripped);
          if (
            cleanLn &&
            countCjk(cleanLn) >= 2 &&
            cleanLn.length <= 34 &&
            !cleanLn.includes('。') &&
            !isGenericSiteBannerTitle(cleanLn) &&
            !/散文聯播|每週散文|作品聯播|作者|責編|編輯|出處|回列表|瀏覽|分享至/i.test(cleanLn)
          ) {
            title = cleanLn;
            break;
          }
        }
      }

      paragraphs = cleanParagraphList(bodyLines);
    } else {
      if (/orangenews\.hk/i.test(url) && raw.includes('{{recommend.')) {
        return null;
      }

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
        const allHeadings = Array.from(
          cleanedHtml.matchAll(/<(?:h1|h2|title)[^>]*>([\s\S]*?)<\/(?:h1|h2|title)>/gi)
        );
        for (const hm of allHeadings) {
          const cand = cleanArticleTitle(stripTagsKeepInlineFlow(hm.at(1) || ''));
          if (cand && countCjk(cand) >= 2 && cand.length <= 38) {
            title = cand;
            break;
          }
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

      if (paragraphs.length < MIN_PARAGRAPH_COUNT) {
        const flattened = stripTagsKeepInlineFlow(
          cleanedHtml.replace(/<\/(?:div|p|tr|li|section|article|h1|h2|h3|h4)>/gi, '\n')
        );
        paragraphs = cleanParagraphList(flattened.split(/\n+/));
      }
    }

    if (!title && /orangenews\.hk\/author\/[^/]+\/([^/?#]+)\.shtml/i.test(url)) {
      const slugMatch = url.match(/orangenews\.hk\/author\/[^/]+\/([^/?#]+)\.shtml/i);
      if (slugMatch && slugMatch.at(1)) {
        try {
          const decodedSlug = decodeURIComponent(slugMatch.at(1))
            .replace(/^(?:伯爵茶跡|怪奇故事新編|陸小淑專欄|妍習共享)[-_—｜|\s]+/, '')
            .replace(/-/g, ' ')
            .trim();
          if (countCjk(decodedSlug) >= 2) title = decodedSlug;
        } catch {}
      }
    }

    if (paragraphs.length > 0 && paragraphs.at(0) === title) {
      paragraphs.shift();
    }

    if (!title || countCjk(title) < 2 || isGenericSiteBannerTitle(title)) return null;
    if (!verifyMetrics(title, paragraphs)) return null;

    // Generate deterministic ID from normalized TITLE (never URL!) so http vs https NEVER creates duplicates!
    return {
      id: makeTitleId(title),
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

  // 1. OrangeNews static /tag/ hubs + /columnist/ hubs + OurChinaStory + UDN
  const indexHubs = [
    {
      url: 'https://www.orangenews.hk/tag/3028-%E6%80%AA%E5%A5%87%E6%95%85%E4%BA%8B%E6%96%B0%E7%B7%A8.shtml',
      backupUrl: 'https://www.orangenews.hk/columnist/564-%E6%80%AA%E5%A5%87%E6%95%85%E4%BA%8B%E6%96%B0%E7%B7%A8.shtml',
      cat: '奇聞與歷史',
      src: '橙新聞・怪奇故事新編',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/tag/3040-%E9%99%B8%E5%B0%8F%E6%B7%91%E5%B0%88%E6%AC%84.shtml',
      backupUrl: 'https://www.orangenews.hk/tag/1761-%E9%99%B8%E5%B0%8F%E6%B7%91.shtml',
      cat: '生活隨筆',
      src: '橙新聞・陸小淑專欄',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/tag/3549-%E4%BC%AF%E7%88%B5%E8%8C%B6%E8%B7%A1.shtml',
      backupUrl: 'https://www.orangenews.hk/columnist/391-%E4%BC%AF%E7%88%B5%E8%8C%B6%E8%B7%A1.shtml',
      cat: '文化與詩詞',
      src: '橙新聞・伯爵茶跡',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/columnist/683-%E5%A6%8D%E7%BF%92%E5%85%B1%E4%BA%AB.shtml',
      cat: '思維與修養',
      src: '橙新聞・妍習共享',
      preferJina: true
    },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning/cultural-heritage', cat: '中華文化遺產', src: '當代中國', preferJina: true },
    { url: 'https://www.ourchinastory.com/zh/cultural-learning', cat: '文化精華', src: '當代中國', preferJina: true },
    { url: 'https://reading.udn.com/read/cate/7007/7048/1', cat: '名家副刊', src: '聯合副刊', preferJina: false },
    { url: 'https://reading.udn.com/read/cate/7007', cat: '文學悅讀', src: '琅琅悅讀・看聯副', preferJina: false }
  ];

  const perHubBuckets = [];
  const queuedUrls = new Set();

  console.log('=== Phase 1: Discovering columnist & cultural article links ===');
  for (const hub of indexHubs) {
    let raw = await fetchPage(hub.url, hub.preferJina);
    let links = discoverArticleLinks(raw, hub.url);

    if (links.length < 3 && hub.backupUrl) {
      const bRaw = await fetchPage(hub.backupUrl, true);
      for (const bl of discoverArticleLinks(bRaw, hub.backupUrl)) {
        if (!links.includes(bl)) links.push(bl);
      }
    }

    if (links.length === 0) {
      const altRaw = await fetchPage(hub.url, !hub.preferJina);
      links = discoverArticleLinks(altRaw, hub.url);
    }

    console.log(`Hub [${hub.src}] -> discovered ${links.length} article links`);
    const bucket = [];
    for (const link of links.slice(0, 5)) {
      if (!queuedUrls.has(link)) {
        queuedUrls.add(link);
        const needsJina = hub.preferJina || /orangenews\.hk/i.test(link);
        bucket.push({ url: link, cat: hub.cat, src: hub.src, preferJina: needsJina });
      }
    }
    if (bucket.length > 0) perHubBuckets.push(bucket);
  }

  // 2. Direct sampling of e-essay.com.tw/index.php/essay/broadcast/page/1..288!
  // (The broadcast index page only shows 3 items; all 288 essays live directly at /broadcast/page/<N>!)
  const eEssayBucket = [];
  const basePage = 288 - ((daySeed * 11) % 240);
  for (let offset = 0; offset < 12; offset++) {
    const pNum = Math.max(10, ((basePage - offset * 17 + 288) % 288) + 1);
    const eUrl = `https://www.e-essay.com.tw/index.php/essay/broadcast/page/${pNum}`;
    if (!queuedUrls.has(eUrl)) {
      queuedUrls.add(eUrl);
      eEssayBucket.push({ url: eUrl, cat: '每週散文精選', src: '名家散文聯播', preferJina: false });
    }
  }
  perHubBuckets.push(eEssayBucket);

  const candidateQueue = [];

  // Put verified real articles from ALL 4 OrangeNews columnists + e-essay page 288 right at the front!
  const verifiedPrioritySeeds = [
    {
      url: 'https://www.orangenews.hk/author/VVI7YFM/%E6%80%AA%E5%A5%87%E6%95%85%E4%BA%8B%E6%96%B0%E7%B7%A8-%E8%85%90%E5%84%92%E8%88%87%E7%84%A1%E5%B8%B8%E9%AC%BC.shtml',
      cat: '奇聞與歷史',
      src: '橙新聞・怪奇故事新編',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/author/1161933/%E9%99%B8%E5%B0%8F%E6%B7%91%E5%B0%88%E6%AC%84-%E6%8C%81%E7%BA%8C%E5%AF%AB%E4%BD%9C%E7%9A%84%E5%8A%9B%E9%87%8F.shtml',
      cat: '生活隨筆',
      src: '橙新聞・陸小淑專欄',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/author/VPFS5tv/%E5%A6%8D%E7%BF%92%E5%85%B1%E4%BA%AB-AI%E6%99%82%E4%BB%A3%E8%A3%A1%E7%9A%84-%E6%99%BA%E6%85%A7%E9%96%B1%E8%AE%80.shtml',
      cat: '思維與修養',
      src: '橙新聞・妍習共享',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/author/1162569/%E9%99%B8%E5%B0%8F%E6%B7%91%E5%B0%88%E6%AC%84-%E8%BA%AB%E7%82%BA%E6%9B%B8%E8%A9%95%E7%B7%A8%E8%BC%AF%E7%9A%84%E5%B9%B8%E7%A6%8F.shtml',
      cat: '生活隨筆',
      src: '橙新聞・陸小淑專欄',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/author/VXAf1D7/%E5%A6%8D%E7%BF%92%E5%85%B1%E4%BA%AB-%E5%B9%B4%E8%BC%95%E4%BA%BA%E4%B8%8D%E5%8F%AA%E6%98%AF%E6%9C%AA%E4%BE%86-%E6%9B%B4%E6%98%AF%E7%8F%BE%E5%9C%A8.shtml',
      cat: '思維與修養',
      src: '橙新聞・妍習共享',
      preferJina: true
    },
    {
      url: 'https://www.orangenews.hk/author/1287628/%E4%BC%AF%E7%88%B5%E8%8C%B6%E8%B7%A1-%E6%97%A5%E6%9C%88%E9%81%8B%E8%A1%8C%E7%9A%84%E7%A6%AE%E8%AE%9A-%E7%A9%BA%E6%A1%91%E7%B9%87.shtml',
      cat: '文化與詩詞',
      src: '橙新聞・伯爵茶跡',
      preferJina: true
    },
    {
      url: 'https://www.e-essay.com.tw/index.php/essay/broadcast/page/288',
      cat: '每週散文精選',
      src: '名家散文聯播',
      preferJina: false
    }
  ];

  for (const seed of verifiedPrioritySeeds) {
    if (!queuedUrls.has(seed.url)) queuedUrls.add(seed.url);
    candidateQueue.push(seed);
  }

  for (let round = 0; round < 12; round++) {
    for (const b of perHubBuckets) {
      const item = b.at(round);
      if (item) candidateQueue.push(item);
    }
  }

  console.log(`=== Phase 2: Fetching & sanitizing ${candidateQueue.length} candidate articles (>= ${MIN_ARTICLE_CJK} chars) ===`);
  const freshArticles = [];
  const seenIds = new Set();
  const seenTitles = new Set();

  for (const job of candidateQueue) {
    if (freshArticles.length >= 38) break;

    let raw = await fetchPage(job.url, job.preferJina);
    let art = parseArticle(raw, job.url, job.cat, job.src);

    if (!art && !job.preferJina) {
      raw = await fetchPage(job.url, true);
      art = parseArticle(raw, job.url, job.cat, job.src);
    }

    const normTitle = art ? art.title.replace(/\s+/g, '') : '';
    if (art && !seenIds.has(art.id) && !seenTitles.has(normTitle)) {
      seenIds.add(art.id);
      seenTitles.add(normTitle);
      freshArticles.push(art);
      console.log(`  ✔ Accepted: [${art.author}] ${art.title} (${countCjk(art.paragraphs.join(''))} chars)`);
    } else {
      console.log(`  ✘ Skipped: ${job.url}`);
    }
  }

  // Deduplicate & re-verify previously saved articles by normalized TITLE as well!
  const merged = [...freshArticles];
  for (const oldArt of existing) {
    if (merged.length >= 58) break;
    if (!oldArt || !oldArt.title) continue;
    const fixedTitle = cleanArticleTitle(oldArt.title || '');
    const normOldTitle = fixedTitle.replace(/\s+/g, '');
    const canonicalId = makeTitleId(fixedTitle);
    if (!fixedTitle || isGenericSiteBannerTitle(fixedTitle)) continue;
    if (seenIds.has(canonicalId) || seenTitles.has(normOldTitle)) continue;
    if (/e\s*散文典藏/.test(oldArt.author || '')) continue;

    const reCleanedParas = cleanParagraphList(oldArt.paragraphs || []);
    if (verifyMetrics(fixedTitle, reCleanedParas)) {
      seenIds.add(canonicalId);
      seenTitles.add(normOldTitle);
      merged.push({
        ...oldArt,
        id: canonicalId,
        title: fixedTitle,
        author: String(oldArt.author || '').replace(/.*e\s*散文.*/g, '名家散文聯播'),
        paragraphs: reCleanedParas
      });
    }
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    count: merged.length,
    articles: merged
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`=== Done: Saved ${merged.length} unique, clean long-form articles to articles.json ===`);
}

main().catch((err) => {
  console.error('Crawler error caught safely:', err);
});
