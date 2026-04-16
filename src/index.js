import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdirSync, existsSync } from 'fs';

// Ensure directories exist
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
mkdirSync(join(__dirname, '..', 'data'), { recursive: true });
mkdirSync(join(__dirname, '..', 'uploads', 'cars'), { recursive: true });

// Import routes
import authRoutes from './routes/auth.js';
import carsRoutes from './routes/cars.js';
import ordersRoutes from './routes/orders.js';
import storesRoutes from './routes/stores.js';
import usersRoutes from './routes/users.js';
import couponRoutes from './routes/coupons.js';

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, join(__dirname, '..', 'uploads', 'cars'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = file.originalname.split('.').pop();
    cb(null, `${file.fieldname}-${uniqueSuffix}.${ext}`);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|webp/;
    const extname = allowedTypes.test(file.originalname.toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      return cb(null, true);
    }
    cb(new Error('Only image files (jpeg, jpg, png, webp) are allowed'));
  }
});

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'https://car4561car1.netlify.app'
  ],
  credentials: true
}));
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Static files for uploads
app.use('/uploads', express.static(join(__dirname, '..', 'uploads')));

// Image upload endpoint
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: '请上传图片文件', code: 'NO_FILE' });
  }
  const imageUrl = `http://localhost:${PORT}/uploads/cars/${req.file.filename}`;
  res.json({ 
    url: imageUrl,
    filename: req.file.filename 
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/cars', carsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/stores', storesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/coupons', couponRoutes);

// Error handling
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: '服务器内部错误', code: 'INTERNAL_ERROR' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
});

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════╗
║                                                      ║
║   🚗 Car Rental Backend API                          ║
║                                                      ║
║   Server running on http://localhost:${PORT}            ║
║                                                      ║
║   Endpoints:                                         ║
║   • GET  /api/health        - Health check           ║
║   • POST /api/auth/register - User registration      ║
║   • POST /api/auth/login    - User login             ║
║   • GET  /api/cars          - List cars              ║
║   • GET  /api/stores        - List stores            ║
║   • POST /api/orders        - Create order           ║
║   • GET  /api/orders        - Get user orders        ║
║   • POST /api/orders/:id/pay - Process payment       ║
║                                                      ║
║   Admin endpoints require admin auth token           ║
║                                                      ║
╚══════════════════════════════════════════════════════╝
  `);
});
