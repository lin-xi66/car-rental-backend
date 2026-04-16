import { Router } from 'express';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Admin: Get all users
router.get('/', adminAuthMiddleware, async (req, res) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let sql = 'SELECT id, name, email, phone, role, created_at FROM users WHERE 1=1';
    const params = [];
    let p = 1;

    if (search) {
      sql += ` AND (name ILIKE $${p} OR email ILIKE $${p} OR phone ILIKE $${p})`;
      params.push(`%${search}%`);
      p++;
    }

    sql += ` ORDER BY created_at DESC LIMIT $${p} OFFSET $${p + 1}`;
    params.push(parseInt(limit), offset);

    const users = await db.all(sql, params);

    // Get total count
    let countSql = 'SELECT COUNT(*) as total FROM users WHERE 1=1';
    const countParams = [];
    let cp = 1;
    if (search) {
      countSql += ` AND (name ILIKE $${cp} OR email ILIKE $${cp} OR phone ILIKE $${cp})`;
      countParams.push(`%${search}%`);
    }
    const countRow = await db.get(countSql, countParams);
    const total = parseInt(countRow.total);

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
router.get('/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const user = await db.get(
      'SELECT id, name, email, phone, role, created_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (!user) {
      return res.status(404).json({ error: '用户不存在', code: 'USER_NOT_FOUND' });
    }

    // Get user's orders
    const orders = await db.all(
      `SELECT o.*, c.name as car_name, c.brand as car_brand
       FROM orders o
       LEFT JOIN cars c ON o.car_id = c.id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC
       LIMIT 20`,
      [req.params.id]
    );

    // Get user stats
    const totalRow = await db.get(
      'SELECT COUNT(*) as count FROM orders WHERE user_id = $1',
      [req.params.id]
    );
    const completedRow = await db.get(
      "SELECT COUNT(*) as count FROM orders WHERE user_id = $1 AND status = 'completed'",
      [req.params.id]
    );
    const spentRow = await db.get(
      "SELECT COALESCE(SUM(total_amount), 0) as sum FROM orders WHERE user_id = $1 AND payment_status = 'paid'",
      [req.params.id]
    );

    const stats = {
      total_orders: parseInt(totalRow.count),
      completed_orders: parseInt(completedRow.count),
      total_spent: parseFloat(spentRow.sum)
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
