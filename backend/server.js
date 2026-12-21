import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Resolve absolute path to .env
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');

console.log('Loading .env from:', envPath);
const result = dotenv.config({ path: envPath });
if (result.error && result.error.code !== "ENOENT") {
  console.error('Error loading .env:', result.error);
}

import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";

import authRoutes from "./routes/authRoutes.js";
import expenseRoutes from "./routes/expenseRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import budgetRoutes from "./routes/budgetRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import ocrRoutes from "./routes/ocrRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import smsRoutes from "./routes/smsRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";

// Connect to database
await connectDB();

const app = express();

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
    const safePath = req.path
        .replace(/^\/api\/sms\/webhook\/[^/]+/, "/api/sms/webhook/[redacted]")
        .replace(/^\/api\/auth\/reset-password\/[^/]+/, "/api/auth/reset-password/[redacted]");
    console.log(`[${new Date().toISOString()}] ${req.method} ${safePath}`);
    next();
});

// test route
app.get("/", (req, res) => {
  res.send("Backend is running 🚀");
});

// Database initialization completes before the HTTP listener starts.
app.get("/api/health", (req, res) => {
  res.set('Cache-Control', 'no-store').json({ status: 'ok' });
});

// api routes
console.log('Mounting /api/auth');
app.use("/api/auth", authRoutes);
console.log('Mounting /api/expenses');
app.use("/api/expenses", expenseRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/budget", budgetRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/ocr", ocrRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/sms", smsRoutes);
app.use("/api/dashboard", dashboardRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Gemini Key Status: ${process.env.GEMINI_API_KEY ? 'Active ✅' : 'Missing ❌'}`);
});
