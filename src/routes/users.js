import { Router } from 'express';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Admin: Get all users
router.get('/', adminAuthMiddleware, (req, res) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let sql = 'SELECT id, name, email, phone, role, created_at FROM users WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ?)';
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    const users = db.prepare(sql).all(...params);

    // Get total count
    let countSql = 'SELECT COUNT(*) as total FROM users WHERE 1=1';
    const countParams = [];
    if (search) {
      countSql += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ?)';
      const searchPattern = `%${search}%`;
      countParams.push(searchPattern, searchPattern, searchPattern);
    }
    const { total } = db.prepare(countSql).get(...countParams);

    res.json({
      data: users,
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    console.error('Admin get users error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Get single user with orders
router.get('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const user = db.prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?').get(req.params.id);

    if (!user) {
      return res.status(404).json({ error: '用户不存在', code: 'USER_NOT_FOUND' });
    }

    // Get user's orders
    const orders = db.prepare(`
      SELECT o.*, c.name as car_name, c.brand as car_brand
      FROM orders o
      LEFT JOIN cars c ON o.car_id = c.id
      WHERE o.user_id = ?
      ORDER BY o.created_at DESC
      LIMIT 20
    `).all(req.params.id);

    // Get user stats
    const stats = {
      total_orders: db.prepare('SELECT COUNT(*) as count FROM orders WHERE user_id = ?').get(req.params.id).count,
      completed_orders: db.prepare("SELECT COUNT(*) as count FROM orders WHERE user_id = ? AND status = 'completed'").get(req.params.id).count,
      total_spent: db.prepare("SELECT COALESCE(SUM(total_amount), 0) as sum FROM orders WHERE user_id = ? AND payment_status = 'paid'").get(req.params.id).sum
    };

    res.json({
      data: {
        ...user,
        orders,
        stats
      }
    });
  } catch (error) {
    console.error('Admin get user error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
