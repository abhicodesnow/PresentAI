import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { decksRouter } from './routes/decks';
import { slidesRouter } from './routes/slides';
import { generateRouter } from './routes/generate';
import { errorHandler, notFoundHandler } from './http/errors';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;


app.use(cors({
  origin: [
    'http://localhost:3000', 
    'https://presentai-vert.vercel.app',
  ],
  credentials: true
}));

app.use(express.json());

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