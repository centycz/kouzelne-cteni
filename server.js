const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer');

const app = express();
app.use(cors());
const port = 3000;

async function scrapeBooks() {
    console.log('Spouštím prohlížeč...');
    const browser = await puppeteer.launch({
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        defaultViewport: {width: 1920, height: 1080}
    });
    
    try {
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/118.0.0.0 Safari/537.36');

        console.log('Načítám stránku...');
        await page.goto('https://www.kouzelnecteni.cz/soubory-ke-stazeni', {
            waitUntil: 'networkidle0',
            timeout: 60000
        });

        // Čekáme na načtení obsahu
        await new Promise(r => setTimeout(r, 5000));

        // Procházíme všechny stránky
        let pageNum = 1;
        const allBooks = new Map();
        
        while (true) {
            console.log(`Zpracovávám stránku ${pageNum}`);
            
            // Extrahujeme knihy z aktuální stránky
            const books = await page.evaluate(() => {
                const results = [];
                
                // Procházíme všechny karty knih
                document.querySelectorAll('.shadow-product').forEach(card => {
                    // Získáme název
                    const titleEl = card.querySelector('h3');
                    const title = titleEl ? titleEl.textContent.trim() : null;

                    // Získáme obrázek
                    const imgEl = card.querySelector('img.motive');
                    const image = imgEl ? imgEl.src : null;

                    // Získáme verzi a datum
                    const infoEl = card.querySelector('p.mb-8');
                    const info = infoEl ? infoEl.textContent.trim() : '';
                    const versionMatch = info.match(/Verze\s+([\d.]+)/);
                    const dateMatch = info.match(/(\d{1,2}\.\s*\d{1,2}\.\s*\d{4})/);

                    // Získáme odkaz ke stažení a velikost
                    const downloadEl = card.querySelector('a[download]');
                    const downloadLink = downloadEl ? downloadEl.href : null;
                    const sizeEl = card.querySelector('span.font-bold');
                    const size = sizeEl ? sizeEl.textContent.trim() : null;

                    if (title) {
                        results.push({
                            title,
                            image,
                            downloadLink,
                            version: versionMatch ? versionMatch[1] : null,
                            date: dateMatch ? dateMatch[0] : null,
                            size: size ? size.replace(/[()]/g, '') : null
                        });
                    }
                });
                return results;
            });

            // Přidáme knihy do mapy (odstranění duplicit)
            books.forEach(book => {
                if (!allBooks.has(book.title)) {
                    allBooks.set(book.title, book);
                }
            });

            console.log(`Nalezeno ${books.length} knih na stránce ${pageNum}`);

            // Pokusíme se přejít na další stránku kliknutím na číslo
            const hasNextPage = await page.evaluate((nextPage) => {
                const pageLinks = Array.from(document.querySelectorAll('a')).filter(a => 
                    a.textContent.trim() === nextPage.toString()
                );
                if (pageLinks.length > 0) {
                    pageLinks[0].click();
                    return true;
                }
                return false;
            }, pageNum + 1);

            if (!hasNextPage) {
                console.log('Dosažen konec stránkování');
                break;
            }

            // Počkáme na načtení další stránky
            await new Promise(r => setTimeout(r, 2000));
            pageNum++;
        }

        // Převedeme mapu na pole a seřadíme
        const finalBooks = Array.from(allBooks.values())
            .sort((a, b) => a.title.localeCompare(b.title, 'cs'));

        console.log(`Celkem nalezeno ${finalBooks.length} unikátních knih`);
        return finalBooks;

    } catch (error) {
        console.error('Chyba při scrapování:', error);
        throw error;
    } finally {
        await browser.close();
    }
}

app.get('/api/books', async (req, res) => {
    try {
        console.log('Zpracovávám požadavek na /api/books');
        const books = await scrapeBooks();
        res.json(books);
    } catch (error) {
        console.error('Chyba:', error);
        res.status(500).json({ 
            error: 'Chyba při načítání knih',
            details: error.message
        });
    }
});

app.listen(port, () => {
    console.log(`Server běží na portu ${port}`);
    console.log(`Přístup k API: http://localhost:${port}/api/books`);
});