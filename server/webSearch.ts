// Grounded web search, direct search fallback and live weather.
// Split verbatim from server.ts (behaviour-preserving modularization).
import { sanitizeSpokenSentenceText } from './spokenText.ts';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface SearchSource {
  title: string;
  uri: string;
}

export function extractGroundingSources(response: unknown): {
  sources: SearchSource[];
  searchQueries: string[];
} {
  const candidates = (response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: unknown[];
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  })?.candidates;
  const meta = candidates?.[0]?.groundingMetadata;
  if (!meta) {
    return { sources: [], searchQueries: [] };
  }

  const seen = new Set<string>();
  const sources: SearchSource[] = [];
  for (const chunk of meta.groundingChunks ?? []) {
    const uri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    const titleRaw = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : '';
    let fallbackHost = uri;
    try {
      fallbackHost = new URL(uri).hostname.replace(/^www\./, '');
    } catch {
      // Keep uri fallback
    }
    sources.push({
      title: titleRaw || fallbackHost,
      uri,
    });
    if (sources.length >= 6) break;
  }

  const searchQueries = Array.isArray(meta.webSearchQueries)
    ? meta.webSearchQueries
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .map((q) => q.trim())
        .slice(0, 4)
    : [];

  return { sources, searchQueries };
}

const WMO_WEATHER_ZH: Record<number, string> = {
  0: '晴朗',
  1: '大部晴朗',
  2: '局部多云',
  3: '阴天',
  45: '有雾',
  48: '冻雾',
  51: '小毛毛雨',
  53: '中等毛毛雨',
  55: '密集毛毛雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  80: '阵雨',
  81: '中阵雨',
  82: '强阵雨',
  95: '雷阵雨',
  96: '雷阵雨伴冰雹',
  99: '强雷暴伴冰雹',
};

const WMO_WEATHER_EN: Record<number, string> = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'foggy',
  48: 'depositing rime fog',
  51: 'light drizzle',
  53: 'moderate drizzle',
  55: 'dense drizzle',
  61: 'light rain',
  63: 'moderate rain',
  65: 'heavy rain',
  71: 'light snow',
  73: 'moderate snow',
  75: 'heavy snow',
  80: 'rain showers',
  81: 'moderate rain showers',
  82: 'violent rain showers',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'heavy thunderstorm with hail',
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function looksLikeSearchRefusal(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /(由于网络|网络原因|暂时无法查询|无法查询|无法获取|不能联网|无法联网|没有联网|无法访问|建议您查看手机|查看手机上的天气|自行查询)/.test(
      lower
    ) ||
    /(cannot access|unable to check|unable to search|due to network|check your weather app|don't have access to real-time|cannot retrieve real-time)/.test(
      lower
    )
  );
}

function extractWeatherCity(query: string): string | null {
  if (
    !/(天气|气温|温度|预报|下雨|晴|阴|下雪|冷不冷|热不热|weather|forecast|temperature|rain|climate)/i.test(
      query
    )
  ) {
    return null;
  }
  let cleaned = query
    .replace(
      /(今天|今日|明天|明日|后天|现在|目前|实时|最新|当前|查一下|帮我查|查询|请问|告诉我|想知道|怎么样|如何|会下雨吗|冷不冷|热不热|吗|呢|的|天气情况|天气预报|天气|气温|温度|预报)/g,
      ' '
    )
    .replace(
      /\b(what|is|the|how|s|like|weather|forecast|temperature|today|tomorrow|now|right|currently|current|in|at|for|check|tell|me|please)\b/gi,
      ' '
    )
    .replace(/[？?！!。，,、；;:'"()（）]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  if (cleaned.length > 40) {
    cleaned = cleaned.slice(0, 40).trim();
  }
  return cleaned;
}

export async function tryFetchLiveWeather(
  query: string,
  langHint?: string
): Promise<{
  answer: string;
  sources: SearchSource[];
  searchQueries: string[];
} | null> {
  const cityRaw = extractWeatherCity(query);
  if (!cityRaw) return null;

  const isZh =
    /[\u4e00-\u9fff]/.test(query) || langHint === 'zh-CN';
  const geoLang = isZh ? 'zh' : 'en';

  const lookupCity = async (name: string) => {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=${geoLang}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        name?: string;
        latitude?: number;
        longitude?: number;
        country?: string;
        admin1?: string;
      }>;
    };
    return data.results?.[0] || null;
  };

  try {
    let geo = await lookupCity(cityRaw);
    if (!geo && cityRaw.endsWith('市') && cityRaw.length > 2) {
      geo = await lookupCity(cityRaw.slice(0, -1));
    }
    if (
      !geo ||
      typeof geo.latitude !== 'number' ||
      typeof geo.longitude !== 'number'
    ) {
      return null;
    }

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=2`;
    const fRes = await fetch(forecastUrl, { signal: AbortSignal.timeout(3000) });
    if (!fRes.ok) return null;
    const fData = (await fRes.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        weather_code?: number[];
      };
    };

    const cur = fData.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return null;

    const placeName = geo.name || cityRaw;
    const code = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const temp = cur.temperature_2m.toFixed(1);
    const feels =
      typeof cur.apparent_temperature === 'number'
        ? cur.apparent_temperature.toFixed(1)
        : temp;
    const humidity =
      typeof cur.relative_humidity_2m === 'number'
        ? Math.round(cur.relative_humidity_2m)
        : null;
    const wind =
      typeof cur.wind_speed_10m === 'number'
        ? cur.wind_speed_10m.toFixed(1)
        : null;
    const max0 = fData.daily?.temperature_2m_max?.[0];
    const min0 = fData.daily?.temperature_2m_min?.[0];
    const max1 = fData.daily?.temperature_2m_max?.[1];
    const min1 = fData.daily?.temperature_2m_min?.[1];
    const code1 = fData.daily?.weather_code?.[1];

    let summary = '';
    if (isZh) {
      const desc = WMO_WEATHER_ZH[code] || '多云';
      summary = `${placeName}现在天气${desc}，当前气温 ${temp} 摄氏度，体感温度 ${feels} 摄氏度`;
      if (humidity !== null) summary += `，相对湿度 ${humidity}%`;
      if (wind !== null) summary += `，风速每小时 ${wind} 公里`;
      if (typeof min0 === 'number' && typeof max0 === 'number') {
        summary += `；今天气温大约 ${min0.toFixed(0)} 到 ${max0.toFixed(0)} 摄氏度`;
      }
      if (typeof min1 === 'number' && typeof max1 === 'number') {
        const desc1 = typeof code1 === 'number' ? WMO_WEATHER_ZH[code1] || '' : '';
        summary += `；明天${desc1 ? desc1 + '，' : ''}气温 ${min1.toFixed(0)} 到 ${max1.toFixed(0)} 摄氏度`;
      }
      summary += '。';
    } else {
      const desc = WMO_WEATHER_EN[code] || 'cloudy';
      summary = `Right now in ${placeName}, it is ${desc} at ${temp}°C (feels like ${feels}°C)`;
      if (humidity !== null) summary += `, with ${humidity}% humidity`;
      if (wind !== null) summary += ` and wind around ${wind} km/h`;
      if (typeof min0 === 'number' && typeof max0 === 'number') {
        summary += `. Today ranges from ${min0.toFixed(0)}°C to ${max0.toFixed(0)}°C`;
      }
      if (typeof min1 === 'number' && typeof max1 === 'number') {
        const desc1 = typeof code1 === 'number' ? WMO_WEATHER_EN[code1] || '' : '';
        summary += `, and tomorrow will be ${desc1 ? desc1 + ' ' : ''}from ${min1.toFixed(0)}°C to ${max1.toFixed(0)}°C`;
      }
      summary += '.';
    }

    return {
      answer: summary,
      sources: [
        {
          title: `Open-Meteo Live Weather (${placeName})`,
          uri: `https://open-meteo.com/`,
        },
      ],
      searchQueries: [`${placeName} weather`],
    };
  } catch {
    return null;
  }
}

export async function fetchDirectWebSearch(
  query: string,
  langHint?: string
): Promise<{
  snippets: string[];
  sources: SearchSource[];
  searchQueries: string[];
}> {
  const cleanQ = query.trim().slice(0, 240);
  if (!cleanQ) {
    return { snippets: [], sources: [], searchQueries: [] };
  }
  const isZh = /[\u4e00-\u9fff]/.test(cleanQ) || langHint === 'zh-CN';
  const snippets: string[] = [];
  const sources: SearchSource[] = [];
  const seenUris = new Set<string>();

  const pushSource = (title: string, uri: string) => {
    if (!uri || !/^https?:\/\//i.test(uri) || seenUris.has(uri)) return;
    seenUris.add(uri);
    sources.push({ title: title || uri, uri });
  };

  const newsUrl = isZh
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQ)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`
    : `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQ)}&hl=en-US&gl=US&ceid=US:en`;
  const wikiHost = isZh ? 'zh.wikipedia.org' : 'en.wikipedia.org';
  const wikiUrl = `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&format=json&srlimit=3`;
  const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQ)}&format=json&no_html=1&skip_disambig=1`;

  const [newsRes, wikiRes, ddgRes] = await Promise.allSettled([
    fetch(newsUrl, { signal: AbortSignal.timeout(2500) }).then((r) =>
      r.ok ? r.text() : ''
    ),
    fetch(wikiUrl, { signal: AbortSignal.timeout(2500) }).then((r) =>
      r.ok ? r.json() : null
    ),
    fetch(ddgUrl, { signal: AbortSignal.timeout(2500) }).then((r) =>
      r.ok ? r.json() : null
    ),
  ]);

  if (ddgRes.status === 'fulfilled' && ddgRes.value) {
    const ddg = ddgRes.value as {
      AbstractText?: string;
      AbstractURL?: string;
      Heading?: string;
    };
    if (ddg.AbstractText && ddg.AbstractText.trim()) {
      snippets.push(ddg.AbstractText.trim());
      if (ddg.AbstractURL) {
        pushSource(ddg.Heading || 'DuckDuckGo Summary', ddg.AbstractURL);
      }
    }
  }

  if (newsRes.status === 'fulfilled' && newsRes.value) {
    const xml = newsRes.value;
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = itemRegex.exec(xml)) !== null && count < 4) {
      const itemXml = match[1];
      const titleMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = itemXml.match(/<link>([\s\S]*?)<\/link>/i);
      const pubMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
      const link = linkMatch ? linkMatch[1].trim() : '';
      const pubDate = pubMatch ? decodeHtmlEntities(pubMatch[1]) : '';
      if (title) {
        snippets.push(pubDate ? `${title} (${pubDate})` : title);
        if (link) pushSource(title, link);
        count++;
      }
    }
  }

  if (wikiRes.status === 'fulfilled' && wikiRes.value) {
    const wData = wikiRes.value as {
      query?: {
        search?: Array<{ title?: string; snippet?: string }>;
      };
    };
    for (const item of (wData.query?.search ?? []).slice(0, 2)) {
      if (!item.title) continue;
      const cleanSnippet = item.snippet ? decodeHtmlEntities(item.snippet) : '';
      if (cleanSnippet) {
        snippets.push(`${item.title}: ${cleanSnippet}`);
      }
      const articleUrl = `https://${wikiHost}/wiki/${encodeURIComponent(
        item.title.replace(/ /g, '_')
      )}`;
      pushSource(`Wikipedia: ${item.title}`, articleUrl);
    }
  }

  return {
    snippets,
    sources: sources.slice(0, 6),
    searchQueries: [cleanQ],
  };
}

export async function runGroundedWebSearch(
  ai: GoogleGenAI,
  query: string,
  langHint?: string
): Promise<{
  answer: string;
  sources: SearchSource[];
  searchQueries: string[];
}> {
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) {
    return { answer: 'No query provided.', sources: [], searchQueries: [] };
  }

  // 1. Fast, exact real-time weather check (Open-Meteo) so weather queries never fail on LLM quota/network
  const liveWeather = await tryFetchLiveWeather(cleanQuery, langHint);
  if (liveWeather) {
    return liveWeather;
  }

  // 2. Primary Gemini Google Search grounding (LOW thinking + 4.5s timeout so live speech never stalls) + Direct fallback
  try {
    const nowUtc = new Date().toISOString();
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Current date and time (UTC): ${nowUtc}.
User language hint: ${langHint || 'auto'}.
Search query: ${cleanQuery}

Use Google Search to retrieve accurate, up-to-date real-world facts for this query. Summarize the key current facts clearly and concisely in 2-3 plain sentences with exact numbers, dates, or names where relevant (no URLs, no markdown).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      }),
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new Error('Grounded web search timed out'));
        }, 4500);
      }),
    ]).finally(() => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    });

    const answer = sanitizeSpokenSentenceText(response.text || '').trim();
    const { sources, searchQueries } = extractGroundingSources(response);
    if (answer && !looksLikeSearchRefusal(answer)) {
      return { answer, sources, searchQueries };
    }
  } catch {
    // Fall through to direct live web search endpoints
  }

  // 3. Direct live HTTP search fallback (Google News RSS + Wikipedia + DuckDuckGo)
  const direct = await fetchDirectWebSearch(cleanQuery, langHint);
  if (direct.snippets.length > 0) {
    return {
      answer: direct.snippets.slice(0, 4).join(' '),
      sources: direct.sources,
      searchQueries: direct.searchQueries,
    };
  }

  return {
    answer: 'No recent search summary available for that query right now.',
    sources: [],
    searchQueries: [cleanQuery],
  };
}
