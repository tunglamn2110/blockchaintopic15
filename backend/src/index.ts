import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';
import { dbService } from './services/database';
import { blockchainService } from './services/blockchain';
import { blockchainEventListener } from './services/eventListener';

// Routes
import authRoutes from './routes/auth';
import ridesRoutes from './routes/rides';
import ratingsRoutes from './routes/ratings';
import disputesRoutes from './routes/disputes';
import vehiclesRoutes from './routes/vehicles';
import explorerRoutes from './routes/explorer';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Disable ETag for local API responses so frontend polling always receives a JSON body.
app.set('etag', false);

// Middleware
app.use(helmet());
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true
}));
app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: (req) => {
    const ip = req.ip || req.socket.remoteAddress || '';
    return process.env.NODE_ENV !== 'production'
      || ip === '::1'
      || ip === '127.0.0.1'
      || ip === '::ffff:127.0.0.1';
  }
});
app.use('/api/', limiter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    network: process.env.BLOCKCHAIN_NETWORK || 'localhost'
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/rides', ridesRoutes);
app.use('/api/ratings', ratingsRoutes);
app.use('/api/disputes', disputesRoutes);
app.use('/api/vehicles', vehiclesRoutes);
app.use('/api/explorer', explorerRoutes);

/**
 * Frontend (served as static files from /public)
 */
app.use(express.static(path.join(process.cwd(), 'public')));

// UI entry
app.get('/', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'public', 'index.html'));
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Graceful shutdown
const gracefulShutdown = () => {
  console.log('Shutting down gracefully...');
  blockchainEventListener.stopListening();
  dbService.close();
  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// Start server
async function startServer() {
  try {
    // Initialize database
    dbService.initialize();
    console.log('Database connected');

    // Initialize blockchain service (optional - continues even if fails)
    try {
      await blockchainService.initialize();
    } catch (error) {
      console.warn('Blockchain service initialization skipped (no network configured)');
    }

    // Initialize and start blockchain event listener for real-time sync
    try {
      await blockchainEventListener.initialize();
      await blockchainEventListener.startListening();
    } catch (error) {
      console.warn('Blockchain event listener skipped (running without real-time sync)');
    }

    // Start Express server
    app.listen(PORT, () => {
      console.log(`🚀 RideChain API Server running on port ${PORT}`);
      console.log(`📡 Network: ${process.env.BLOCKCHAIN_NETWORK || 'localhost'}`);
      console.log(`🔗 Health check: http://localhost:${PORT}/health`);
      console.log(`🔄 Real-time sync: ${blockchainEventListener.isActive() ? 'ACTIVE' : 'INACTIVE'}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export default app;
