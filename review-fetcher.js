const fs = require('fs');
const path = require('path');

const APPS_API = 'https://apps-api.athom.com/api/v1/app/browse';
const REVIEWS_API = 'https://apps-api.athom.com/api/v1/app';
const LIMIT = 12;  // API returns 12 items per page
const OUTPUT_DIR = 'data';

// Create output directory
if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

async function fetchWithRetry(url, retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error(`Attempt ${i + 1} failed for ${url}:`, error.message);
            if (i === retries - 1) throw error;
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        }
    }
}

async function fetchAllApps() {
    console.log('Fetching all apps...');
    const allApps = [];
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
        const url = `${APPS_API}?language=en&platform[]=local&limit=${LIMIT}&offset=${offset}`;
        console.log(`Fetching apps at offset ${offset}...`);
        
        try {
            const data = await fetchWithRetry(url);
            allApps.push(...data.items);
            
            offset += LIMIT;
            hasMore = data.items.length === LIMIT && offset < data.total;
            
            console.log(`Fetched ${allApps.length} of ${data.total} apps`);
        } catch (error) {
            console.error('Failed to fetch apps:', error);
            break;
        }
    }

    console.log(`Total apps fetched: ${allApps.length}`);
    return allApps;
}

async function fetchReviewsForApp(appId) {
    const url = `${REVIEWS_API}/${appId}/review`;
    try {
        const reviews = await fetchWithRetry(url);
        return reviews.length > 0 ? reviews : null;
    } catch (error) {
        console.error(`Failed to fetch reviews for ${appId}:`, error.message);
        return null;
    }
}

async function fetchAllReviews(apps) {
    console.log('\nFetching reviews for all apps...');
    const appsWithReviews = [];
    
    for (let i = 0; i < apps.length; i++) {
        const app = apps[i];
        console.log(`[${i + 1}/${apps.length}] Checking reviews for ${app.name} (${app.id})...`);
        
        const reviews = await fetchReviewsForApp(app.id);
        
        if (reviews && reviews.length > 0) {
            appsWithReviews.push({
                ...app,
                reviews: reviews,
                reviewCount: reviews.length
            });
            console.log(`  ✓ Found ${reviews.length} reviews`);
        }
        
        // Rate limiting
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    console.log(`\nTotal apps with reviews: ${appsWithReviews.length}`);
    return appsWithReviews;
}

async function main() {
    try {
        const startTime = Date.now();
        
        // Fetch all apps
        const apps = await fetchAllApps();
        
        // Fetch reviews for all apps
        const appsWithReviews = await fetchAllReviews(apps);
        
        // Save to JSON file
        const outputPath = path.join(OUTPUT_DIR, 'apps-with-reviews.json');
        fs.writeFileSync(outputPath, JSON.stringify(appsWithReviews, null, 2));
        
        // Save summary
        const summary = {
            totalApps: apps.length,
            appsWithReviews: appsWithReviews.length,
            totalReviews: appsWithReviews.reduce((sum, app) => sum + app.reviewCount, 0),
            lastUpdated: new Date().toISOString()
        };
        
        const summaryPath = path.join(OUTPUT_DIR, 'summary.json');
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
        
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        
        console.log('\n=== Summary ===');
        console.log(`Total apps: ${summary.totalApps}`);
        console.log(`Apps with reviews: ${summary.appsWithReviews}`);
        console.log(`Total reviews: ${summary.totalReviews}`);
        console.log(`Time elapsed: ${elapsed}s`);
        console.log(`\nData saved to ${OUTPUT_DIR}/`);
        
    } catch (error) {
        console.error('Fatal error:', error);
        process.exit(1);
    }
}

main();