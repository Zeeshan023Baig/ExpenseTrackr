import { GoogleGenerativeAI } from "@google/generative-ai";
import fs from "fs";

/**
 * Scans multiple receipts and returns consolidated data.
 * @param {Array<{path: string, mimetype: string}>} files 
 */
export const scanReceipts = async (files) => {
    try {
        console.log(`[Gemini OCR] Scanning ${files.length} files...`);

        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error("GEMINI_API_KEY is missing in .env");
        }

        const genAI = new GoogleGenerativeAI(apiKey);
        const models = [...new Set([process.env.GEMINI_OCR_MODEL || "gemini-3.8-flash", "gemini-helium"])];

        // Prepare image parts for Gemini
        const imageParts = files.map(file => ({
            inlineData: {
                data: Buffer.from(fs.readFileSync(file.path)).toString("base64"),
                mimeType: file.mimetype,
            },
        }));

        const prompt = `
    Analyze these ${files.length} receipts or screenshots. 
    They might be different receipts or multiple photos of the same long receipt.
    
    Extract the following details as a consolidated JSON object:
    - amount: The TOTAL combined transaction amount from all images (number only, no symbols).
    - date: The transaction date (in YYYY-MM-DD format). If multiple dates exist, use the most recent or logical one.
    - merchant: The name of the merchant(s) or person(s) paid.
    - category: The expense category. Choose ONE that best fits the majority of items: [Food, Travel, Groceries, Bills, Entertainment, Health, Shopping, Education, Other].

    Important: 
    - Provide ONE consolidated object. 
    - Add up the amounts from all valid receipts found.
    - Ignore duplicate charges if an image appears twice or shows the same transaction.
    - Return ONLY the JSON string. Do not use Markdown code blocks.
    `;

        let text;
        // Alternate models after transient failures. Bound retries to protect free quota.
        const attempts = [...models, ...models.slice(0, 1)];
        for (let attempt = 0; attempt < attempts.length; attempt++) {
            const modelName = attempts[attempt];
            const model = genAI.getGenerativeModel({ model: modelName }, { apiVersion: "v1beta", timeout: 40000 });
            try {
                const result = await model.generateContent([prompt, ...imageParts]);
                text = result.response.text();
                break;
            } catch (error) {
                const retryable = [408, 429, 500, 502, 503, 504].includes(error.status) ||
                    error.name === 'AbortError' || /timeout|aborted/i.test(error.message || '');
                if (!retryable && error.status !== 404) throw error;
                // A missing model and exhausted quota should not be called repeatedly.
                if (error.status === 404 || error.status === 429) {
                    for (let later = attempts.length - 1; later > attempt; later--) {
                        if (attempts[later] === modelName) attempts.splice(later, 1);
                    }
                }
                if (attempt === attempts.length - 1) throw error;
                const delay = Math.min(1000 * 2 ** attempt, 8000) + Math.floor(Math.random() * 250);
                console.warn(`[Gemini OCR] ${modelName} unavailable; retrying in ${delay}ms.`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }

        // Clean up markdown if Gemini adds it
        const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();

        return JSON.parse(cleanText);

    } catch (error) {
        console.error("Gemini OCR Error:", error.status || error.name);
        if ([408, 429, 500, 502, 503, 504].includes(error.status) || error.name === 'AbortError' || /timeout|aborted/i.test(error.message || '')) {
            throw new Error("Gemini is temporarily busy. Please retry or enter the expense manually.");
        }
        if (error.status === 400 || error.status === 403 || error.status === 404) {
            throw new Error("Gemini receipt scanning is currently unavailable. Please try again later.");
        }
        throw new Error("Unable to extract the receipt. Please try a clearer image or enter the details manually.");
    }
};
