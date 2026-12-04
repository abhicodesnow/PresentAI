// Load .env before any other module runs: some read process.env as soon as
// they are imported (the database connection, the rate limits).
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { decksRouter } from './routes/decks';
import { slidesRouter } from './routes/slides';
import { generateRouter } from './routes/generate';
import { errorHandler, notFoundHandler } from './http/errors';
import { apiRateLimit } from './http/rate-limit';
import { assertClerkConfigured, readTrustProxy } from './config';
import { initAIProvider } from './services/ai/registry';
import { failStaleJobs } from './services/generation';

// Fail fast on configuration that would break every request later: missing
// Clerk keys, or a missing/misspelled AI_PROVIDER or AI API key.
try {
  assertClerkConfigured();
  initAIProvider();
} catch (error) {
  console.error(`❌ Invalid configuration: ${(error as Error).message}`);
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 4000;

// Needed for req.ip to be the real client address behind a hosting proxy,
// which the rate limiter relies on. See TRUST_PROXY in the README.
app.set('trust proxy', readTrustProxy());


app.use(cors({
  origin: [
    'http://localhost:3000', 
    'https://presentai-vert.vercel.app',
  ],
  credentials: true
}));

app.use(express.json());

app.use('/api', apiRateLimit);
app.use('/api/decks', decksRouter);
app.use('/api/generate', generateRouter);
app.use('/api/slides', slidesRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'PresentAI Backend API' });
});

app.use(notFoundHandler);
app.use(errorHandler);

// Route errors are handled above. This only catches stray promise rejections
// outside a request (they used to crash the whole process), so log them.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

app.listen(PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${PORT}`);
});

// Fail generation jobs orphaned by a restart or crash, now and every few
// minutes, so their decks don't stay "generating" forever.
const sweepStaleJobs = () =>
  failStaleJobs()
    .then((count) => {
      if (count > 0) console.warn(`⚠️  Marked ${count} interrupted generation job(s) as failed`);
    })
    .catch((error) => console.error('Failed to sweep stale generation jobs:', error));

void sweepStaleJobs();
setInterval(() => void sweepStaleJobs(), 5 * 60 * 1000).unref();