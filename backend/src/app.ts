import cors from 'cors';
import express from 'express';
import { errorHandler } from './middleware/error.middleware';
import { notFound } from './middleware/not-found.middleware';
import { apiRouter } from './routes/api.routes';

export const app = express();

app.use(cors());
app.use(express.json());
app.use('/api', apiRouter);
app.use(notFound);
app.use(errorHandler);
