const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const axios = require('axios');
const scraper = require('./lib/scraper');

const manifest = {
    id: 'community.sledujteto',
    version: '1.0.0',
    name: 'SledujTeto.cz',
    description: 'Addon pre sledovanie videí zo sledujteto.cz - filmy a seriály s CZ/SK dabingom',
    logo: 'https://www.sledujteto.cz/application/application-public/images/homepage/advantages-play-button.png',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series'],
    catalogs: [
        {
            type: 'movie',
            id: 'sledujteto-movies',
            name: 'SledujTeto Filmy',
            extra: [
                { name: 'search', isRequired: false },
                { name: 'skip', isRequired: false }
            ]
        },
        {
            type: 'series',
            id: 'sledujteto-series',
            name: 'SledujTeto Seriály',
            extra: [
                { name: 'search', isRequired: false },
                { name: 'skip', isRequired: false }
            ]
        }
    ],
    // Podporujeme aj IMDB a Kitsu ID pre vyhľadávanie podľa názvu
    idPrefixes: ['sledujteto:', 'tt', 'kitsu:']
};

const builder = new addonBuilder(manifest);

// Cache pre názvy filmov z Cinemeta
const nameCache = new Map();

/**
 * Získanie názvu filmu/seriálu z Cinemeta API
 */
async function getNameFromCinemeta(type, id) {
    const cacheKey = `${type}:${id}`;

    if (nameCache.has(cacheKey)) {
        return nameCache.get(cacheKey);
    }

    try {
        const url = `https://v3-cinemeta.strem.io/meta/${type}/${id}.json`;
        const response = await axios.get(url, { timeout: 10000 });

        if (response.data && response.data.meta) {
            const meta = response.data.meta;
            const result = {
                name: meta.name,
                year: meta.year || meta.releaseInfo,
                type: type
            };
            nameCache.set(cacheKey, result);
            return result;
        }
    } catch (error) {
        console.log(`Cinemeta error for ${id}: ${error.message}`);
    }

    return null;
}

// Catalog handler - zoznam filmov/seriálov
builder.defineCatalogHandler(async ({ type, id, extra }) => {
    console.log(`Catalog request: type=${type}, id=${id}, extra=${JSON.stringify(extra)}`);

    try {
        let metas = [];

        if (extra.search) {
            // Vyhľadávanie
            metas = await scraper.search(extra.search, type);
        } else {
            // Základný katalóg - najnovšie
            const searchTerm = type === 'movie' ? '2024 cz dabing' : 'S01 2024 cz dabing';
            metas = await scraper.search(searchTerm, type);
        }

        // Skip pre stránkovanie
        const skip = extra.skip ? parseInt(extra.skip) : 0;
        metas = metas.slice(skip, skip + 100);

        return { metas };
    } catch (error) {
        console.error('Catalog error:', error);
        return { metas: [] };
    }
});

// Meta handler - detaily filmu/seriálu
builder.defineMetaHandler(async ({ type, id }) => {
    console.log(`Meta request: type=${type}, id=${id}`);

    try {
        if (!id.startsWith('sledujteto:')) {
            return { meta: null };
        }

        const videoId = id.replace('sledujteto:', '');
        const meta = await scraper.getMeta(videoId, type);

        return { meta };
    } catch (error) {
        console.error('Meta error:', error);
        return { meta: null };
    }
});

// Stream handler - získanie URL videa
builder.defineStreamHandler(async ({ type, id }) => {
    console.log(`Stream request: type=${type}, id=${id}`);

    try {
        // Pre interné sledujteto ID - priamo získame stream
        if (id.startsWith('sledujteto:')) {
            const videoId = id.replace('sledujteto:', '');
            const streams = await scraper.getStreams(videoId);
            return { streams };
        }

        // Pre externé ID (IMDB, Kitsu) - vyhľadáme podľa názvu
        if (id.startsWith('tt') || id.startsWith('kitsu:')) {
            console.log(`External ID detected: ${id}, fetching name from Cinemeta...`);

            const metaInfo = await getNameFromCinemeta(type, id);

            if (!metaInfo || !metaInfo.name) {
                console.log(`Could not get name for ${id}`);
                return { streams: [] };
            }

            console.log(`Found name: "${metaInfo.name}" (${metaInfo.year})`);

            // Vytvoríme vyhľadávací dotaz
            let searchQuery = metaInfo.name;
            if (metaInfo.year) {
                searchQuery += ` ${metaInfo.year}`;
            }
            // Pridáme CZ dabing pre lepšie výsledky
            searchQuery += ' cz';

            console.log(`Searching sledujteto for: "${searchQuery}"`);

            // Vyhľadáme na sledujteto
            const searchResults = await scraper.search(searchQuery, null); // null = všetky typy

            if (!searchResults || searchResults.length === 0) {
                // Skúsime bez roku
                const searchResults2 = await scraper.search(metaInfo.name + ' cz', null);
                if (!searchResults2 || searchResults2.length === 0) {
                    console.log(`No results found for "${metaInfo.name}"`);
                    return { streams: [] };
                }
                searchResults.push(...searchResults2);
            }

            console.log(`Found ${searchResults.length} results`);

            // Pre každý výsledok získame stream
            const allStreams = [];

            // Obmedzíme na prvých 10 výsledkov
            const limitedResults = searchResults.slice(0, 10);

            for (const result of limitedResults) {
                try {
                    const videoId = result.id.replace('sledujteto:', '');
                    // Získame info o súbore pre zobrazenie v streame
                    const streams = await scraper.getStreams(videoId, result.fileInfo);
                    allStreams.push(...streams);
                } catch (e) {
                    console.log(`Error getting stream for ${result.id}: ${e.message}`);
                }
            }

            console.log(`Returning ${allStreams.length} streams`);
            return { streams: allStreams };
        }

        return { streams: [] };
    } catch (error) {
        console.error('Stream error:', error);
        return { streams: [] };
    }
});

const PORT = process.env.PORT || 7000;

serveHTTP(builder.getInterface(), { port: PORT });
console.log(`Addon running at http://localhost:${PORT}/manifest.json`);
console.log(`Pre inštaláciu v Stremio použi: http://localhost:${PORT}/manifest.json`);
