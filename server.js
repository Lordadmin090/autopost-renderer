const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());

const UPLOADS_DIR = path.join(__dirname, '../uploads');
const RECEIPTS_DIR = path.join(__dirname, '../receipts');

// Ensure upload directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

let browser;

// Initialize Puppeteer
async function initBrowser() {
    if (!browser) {
        browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
    }
    return browser;
}

/**
 * Replace placeholders in HTML with actual data
 */
function renderTemplate(htmlContent, data) {
    let rendered = htmlContent;
    for (const [key, value] of Object.entries(data)) {
        const regex = new RegExp(`{{${key}}}`, 'g');
        rendered = rendered.replace(regex, value);
    }
    return rendered;
}

/**
 * Render HTML to PNG using Puppeteer
 */
app.post('/render', async (req, res) => {
    try {
        const { template, data } = req.body;

        if (!template || !data) {
            return res.status(400).json({ error: 'Missing template or data' });
        }

        // Read template file
        const templatePath = path.join(RECEIPTS_DIR, template);
        if (!fs.existsSync(templatePath)) {
            return res.status(404).json({ error: 'Template not found' });
        }

        let htmlContent = fs.readFileSync(templatePath, 'utf-8');

        // Render template with data
        htmlContent = renderTemplate(htmlContent, data);

        // Initialize browser
        const browser = await initBrowser();
        const page = await browser.newPage();

        // Set viewport
        await page.setViewport({
            width: 1080,
            height: 1350,
            deviceScaleFactor: 1
        });

        // Set HTML content
        await page.setContent(htmlContent, { waitUntil: 'networkidle2' });

        // Generate unique filename
        const filename = `receipt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.png`;
        const filepath = path.join(UPLOADS_DIR, filename);

        // Take screenshot
        await page.screenshot({ path: filepath, fullPage: true });

        // Close page
        await page.close();

        // Return filename
        res.json({
            success: true,
            filename: filename,
            path: `/uploads/${filename}`
        });

    } catch (error) {
        console.error('Render error:', error);
        res.status(500).json({ error: 'Failed to render template', details: error.message });
    }
});

/**
 * Batch render multiple receipts
 */
app.post('/render-batch', async (req, res) => {
    try {
        const { receipts } = req.body;

        if (!Array.isArray(receipts)) {
            return res.status(400).json({ error: 'Receipts must be an array' });
        }

        const results = [];

        for (const receipt of receipts) {
            const { template, data } = receipt;

            try {
                const templatePath = path.join(RECEIPTS_DIR, template);
                if (!fs.existsSync(templatePath)) {
                    results.push({ success: false, error: 'Template not found' });
                    continue;
                }

                let htmlContent = fs.readFileSync(templatePath, 'utf-8');
                htmlContent = renderTemplate(htmlContent, data);

                const browser = await initBrowser();
                const page = await browser.newPage();

                await page.setViewport({
                    width: 1080,
                    height: 1350,
                    deviceScaleFactor: 1
                });

                await page.setContent(htmlContent, { waitUntil: 'networkidle2' });

                const filename = `receipt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.png`;
                const filepath = path.join(UPLOADS_DIR, filename);

                await page.screenshot({ path: filepath, fullPage: true });
                await page.close();

                results.push({
                    success: true,
                    filename: filename,
                    path: `/uploads/${filename}`
                });

            } catch (error) {
                results.push({ success: false, error: error.message });
            }
        }

        res.json({ success: true, results });

    } catch (error) {
        console.error('Batch render error:', error);
        res.status(500).json({ error: 'Failed to render batch', details: error.message });
    }
});

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'AutoPost Receipt Renderer' });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
    if (browser) {
        await browser.close();
    }
    process.exit(0);
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`AutoPost Renderer running on port ${PORT}`);
});
