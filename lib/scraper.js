const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.sledujteto.cz';

// Cache pre file info - ukladáme pri vyhľadávaní, používame pri streamoch
const fileInfoCache = new Map();

// HTTP klient s hlavičkami pre simuláciu prehliadača
const client = axios.create({
    baseURL: BASE_URL,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'cs,sk;q=0.9,en;q=0.8',
        'Referer': BASE_URL
    },
    timeout: 15000
});

/**
 * Vyhľadávanie videí cez API
 * @param {string} query - vyhľadávací dotaz
 * @param {string} type - 'movie' alebo 'series'
 * @returns {Array} - zoznam metas
 */
async function search(query, type) {
    try {
        const searchUrl = `/services/get-files?query=${encodeURIComponent(query)}`;
        console.log(`Searching: ${searchUrl}`);

        const response = await client.get(searchUrl, {
            headers: {
                'Accept': 'application/json',
                'X-Requested-With': 'XMLHttpRequest'
            }
        });

        const data = response.data;

        if (data.error || !data.files) {
            console.log('API error or no files:', data.msg);
            return [];
        }

        const metas = data.files.map(file => {
            // Určenie typu - seriál ak obsahuje S01E alebo podobné
            const isSeries = /S\d{1,2}E\d{1,2}/i.test(file.name);
            const contentType = isSeries ? 'series' : 'movie';

            // Ak filter podľa typu nesedí, preskočíme
            if (type && type !== contentType) {
                return null;
            }

            // Uložíme file info do cache pre neskoršie použitie
            fileInfoCache.set(file.id, file);

            return {
                id: `sledujteto:${file.id}`,
                type: contentType,
                name: file.name || file.filename,
                poster: file.preview || '',
                description: formatDescription(file),
                releaseInfo: extractYear(file.name),
                runtime: file.duration || '',
                // Uložíme plné info pre stream handler
                fileInfo: file
            };
        }).filter(Boolean);

        console.log(`Found ${metas.length} items for type: ${type}`);
        return metas;

    } catch (error) {
        console.error('Search error:', error.message);
        return [];
    }
}

/**
 * Formátovanie popisu
 */
function formatDescription(file) {
    const parts = [];

    if (file.resolution) parts.push(`Rozlíšenie: ${file.resolution}`);
    if (file.duration) parts.push(`Dĺžka: ${file.duration}`);
    if (file.filesize) parts.push(`Veľkosť: ${file.filesize}`);
    if (file.is_hd) parts.push('HD');
    if (file.is_4k) parts.push('4K');
    if (file.views) parts.push(`Zhliadnutia: ${file.views}`);

    return parts.join(' | ');
}

/**
 * Extrakcia roku z názvu
 */
function extractYear(name) {
    const match = name.match(/\b(19|20)\d{2}\b/);
    return match ? match[0] : '';
}

/**
 * Získanie metadát videa
 * @param {string} videoId - ID videa
 * @param {string} type - typ obsahu
 */
async function getMeta(videoId, type) {
    try {
        const id = parseInt(videoId);
        let fileInfo = null;

        // Najprv skontrolujeme cache
        if (fileInfoCache.has(id)) {
            fileInfo = fileInfoCache.get(id);
            console.log(`getMeta: Found ${videoId} in cache`);
        }

        // Ak nie je v cache, vrátime základné meta
        if (!fileInfo) {
            console.log(`getMeta: ${videoId} not in cache, returning basic meta`);
            return {
                id: `sledujteto:${videoId}`,
                type: type,
                name: `Video ${videoId}`,
                description: 'Prehraj video pre zobrazenie detailov',
                poster: '',
                background: ''
            };
        }

        return {
            id: `sledujteto:${videoId}`,
            type: type,
            name: fileInfo.name || fileInfo.filename,
            description: formatDescription(fileInfo),
            poster: fileInfo.preview || '',
            background: fileInfo.preview || '',
            releaseInfo: extractYear(fileInfo.name),
            runtime: fileInfo.duration,
            website: fileInfo.full_url || `${BASE_URL}${fileInfo.url}`
        };

    } catch (error) {
        console.error('getMeta error:', error.message);
        return null;
    }
}

/**
 * Formátovanie titulku streamu s parametrami na riadkoch
 */
function formatStreamTitle(fileInfo) {
    if (!fileInfo) return '';

    const lines = [];

    // Názov súboru
    if (fileInfo.name || fileInfo.filename) {
        lines.push(fileInfo.name || fileInfo.filename);
    }

    // Kvalita a rozlíšenie
    const qualityParts = [];
    if (fileInfo.is_4k) qualityParts.push('4K');
    else if (fileInfo.is_hd) qualityParts.push('HD');
    if (fileInfo.resolution) qualityParts.push(fileInfo.resolution);
    if (fileInfo.movie_codec) qualityParts.push(fileInfo.movie_codec.toUpperCase());
    if (qualityParts.length > 0) {
        lines.push(`📺 ${qualityParts.join(' • ')}`);
    }

    // Veľkosť a dĺžka
    const infoParts = [];
    if (fileInfo.filesize) infoParts.push(fileInfo.filesize);
    if (fileInfo.duration || fileInfo.movie_duration) {
        infoParts.push(fileInfo.duration || fileInfo.movie_duration);
    }
    if (infoParts.length > 0) {
        lines.push(`📁 ${infoParts.join(' • ')}`);
    }

    // Audio info
    if (fileInfo.movie_audiocodec || fileInfo.movie_audiochannels) {
        const audioParts = [];
        if (fileInfo.movie_audiocodec) audioParts.push(fileInfo.movie_audiocodec);
        if (fileInfo.movie_audiochannels) audioParts.push(`${fileInfo.movie_audiochannels}ch`);
        lines.push(`🔊 ${audioParts.join(' • ')}`);
    }

    return lines.join('\n');
}

/**
 * Získanie info o súbore - najprv cache, potom vyhľadávanie
 */
async function getFileInfo(fileId) {
    const id = parseInt(fileId);

    // Najprv skontrolujeme cache
    if (fileInfoCache.has(id)) {
        console.log(`Found file info for ${fileId} in cache`);
        return fileInfoCache.get(id);
    }

    // Ak nie je v cache, vrátime null
    // (Info sa naplní keď používateľ prehliada katalóg)
    console.log(`File info for ${fileId} not in cache`);
    return null;
}

/**
 * Získanie stream URL
 * @param {string} videoId - ID videa (interné ID z databázy)
 * @param {Object} fileInfo - voliteľné info o súbore
 */
async function getStreams(videoId, fileInfo = null) {
    try {
        const streams = [];
        const fileId = parseInt(videoId);

        // Ak nemáme fileInfo, skúsime ho získať
        if (!fileInfo) {
            fileInfo = await getFileInfo(fileId);
        }

        // Zoznam data serverov na vyskúšanie
        const dataServers = [
            'https://data11.sledujteto.cz',
            'https://data10.sledujteto.cz',
            'https://data9.sledujteto.cz'
        ];

        let videoData = null;

        // Skúsime získať video URL z každého data servera
        for (const dataServer of dataServers) {
            try {
                console.log(`Trying ${dataServer} for file ${fileId}...`);

                const linkResponse = await axios.post(
                    `${dataServer}/services/add-file-link`,
                    { params: { id: fileId } },
                    {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'Origin': BASE_URL,
                            'Referer': BASE_URL + '/'
                        },
                        timeout: 15000
                    }
                );

                if (linkResponse.data && linkResponse.data.video_url) {
                    const videoUrl = linkResponse.data.video_url;

                    // Preferujeme data servery, www.sledujteto.cz použijeme len ako zálohu
                    if (videoUrl.includes('www.sledujteto.cz')) {
                        console.log(`Got www.sledujteto.cz URL, saving as fallback...`);
                        if (!videoData) {
                            videoData = linkResponse.data; // Uložíme ako zálohu
                        }
                        continue; // Skúsime ďalší server
                    }

                    videoData = linkResponse.data;
                    console.log(`Success from ${dataServer} (data server URL)`);
                    break;
                }
            } catch (serverError) {
                console.log(`${dataServer} failed: ${serverError.message}`);
            }
        }

        if (videoData && videoData.video_url) {
            // Vytvoríme titul s parametrami
            const streamTitle = formatStreamTitle(fileInfo);

            // Pridáme priamy stream
            streams.push({
                name: 'SledujTeto',
                title: streamTitle || 'Video',
                url: videoData.video_url,
                behaviorHints: {
                    notWebReady: true,
                    proxyHeaders: {
                        request: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                            'Referer': BASE_URL + '/',
                            'Accept': '*/*',
                            'Accept-Language': 'cs,sk;q=0.9,en;q=0.8'
                        }
                    }
                }
            });

            console.log(`Got video URL: ${videoData.video_url}`);
        }

        console.log(`Found ${streams.length} streams for ${videoId}`);
        return streams;

    } catch (error) {
        console.error('getStreams error:', error.message);
        return [];
    }
}

/**
 * Získanie najnovšieho obsahu
 */
async function getLatest(type) {
    const query = type === 'series' ? 'seriál 2024 cz dabing' : 'film 2024 cz dabing';
    return search(query, type);
}

module.exports = {
    search,
    getMeta,
    getStreams,
    getLatest
};
