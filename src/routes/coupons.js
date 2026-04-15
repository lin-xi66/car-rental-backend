import express from 'express';
import Database from 'better-sqlite3';
import { authMiddleware, adminAuthMiddleware } from '../middleware/auth.js';

const router = express.Router();
const db = new Database('./data/car-rental.db');

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL,
    value REAL NOT NULL,
    min_amount REAL DEFAULT 0,
    max_discount REAL,
    total_count INTEGER NOT NULL,
    claimed_count INTEGER DEFAULT 0,
    valid_from TEXT NOT NULL,
    valid_until TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_coupons (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    coupon_id TEXT NOT NULL,
    order_id TEXT,
    status TEXT DEFAULT 'unused',
    claimed_at TEXT DEFAULT CURRENT_TIMESTAMP,
    used_at TEXT,
    FOREIGN KEY (coupon_id) REFERENCES coupons(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

// Generate unique ID
const generateId = () => `cp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

// GET /api/coupons - List available coupons for users
router.get('/', authMiddleware, (req, res) => {
  try {
    const now = new Date().toISOString();
    
    const coupons = db.prepare(`
      SELECT * FROM coupons 
      WHERE status = 'active' 
        AND valid_from <= ? 
        AND valid_until >= ?
        AND total_count > claimed_count
      ORDER BY created_at DESC
    `).all(now, now);

    const userCoupons = db.prepare(`
      SELECT uc.*, c.code, c.name, c.description, c.type, c.value, 
             c.min_amount, c.max_discount, c.valid_from, c.valid_until
      FROM user_coupons uc
      JOIN coupons c ON uc.coupon_id = c.id
      WHERE uc.user_id = ?
      ORDER BY uc.claimed_at DESC
    `).all(req.user.userId);

    res.json({ success: true, data: { coupons, userCoupons } });
  } catch (error) {
    console.error('Error fetching coupons:', error);
    res.status(500).json({ success: false, message: '获取优惠券失败' });
  }
});

// POST /api/coupons/claim - Claim a coupon
router.post('/claim', authMiddleware, (req, res) => {
  try {
    const { couponId } = req.body;
    const now = new Date().toISOString();

    const coupon = db.prepare(`
      SELECT * FROM coupons 
      WHERE id = ? AND status = 'active' 
        AND valid_from <= ? AND valid_until >= ?
    `).get(couponId, now, now);

    if (!coupon) {
      return res.status(400).json({ success: false, message: '优惠券不存在或已失效' });
    }

    if (coupon.claimed_count >= coupon.total_count) {
      return res.status(400).json({ success: false, message: '优惠券已领完' });
    }

    const existing = db.prepare(`
      SELECT * FROM user_coupons WHERE user_id = ? AND coupon_id = ?
    `).get(req.user.userId, couponId);

    if (existing) {
      return res.status(400).json({ success: false, message: '您已领取过该优惠券' });
    }

    const userCouponId = generateId();
    db.prepare(`
      INSERT INTO user_coupons (id, user_id, coupon_id, status, claimed_at)
      VALUES (?, ?, ?, 'unused', ?)
    `).run(userCouponId, req.user.userId, couponId, now);

    db.prepare(`
      UPDATE coupons SET claimed_count = claimed_count + 1 WHERE id = ?
    `).run(couponId);

    res.json({ success: true, message: '领取成功', data: { id: userCouponId } });
  } catch (error) {
    console.error('Error claiming coupon:', error);
    res.status(500).json({ success: false, message: '领取优惠券失败' });
  }
});

// GET /api/coupons/validate - Validate coupon for order
router.get('/validate', authMiddleware, (req, res) => {
  try {
    const { code, amount } = req.query;
    const now = new Date().toISOString();

    const coupon = db.prepare(`
      SELECT * FROM coupons 
      WHERE code = ? AND status = 'active' 
        AND valid_from <= ? AND valid_until >= ?
    `).get(code, now, now);

    if (!coupon) {
      return res.json({ success: false, message: '优惠券无效或已过期' });
    }

    const userCoupon = db.prepare(`
      SELECT * FROM user_coupons 
      WHERE user_id = ? AND coupon_id = ? AND status = 'unused'
    `).get(req.user.userId, coupon.id);

    if (!userCoupon) {
      return res.json({ success: false, message: '您未领取该优惠券或已使用' });
    }

    if (amount < coupon.min_amount) {
      return res.json({ 
        success: false, 
        message: `满${coupon.min_amount}元可用` 
      });
    }

    let discount = 0;
    if (coupon.type === 'fixed') {
      discount = coupon.value;
    } else {
      discount = Math.min(
        (amount * coupon.value) / 100,
        coupon.max_discount || Infinity
      );
    }

    res.json({ 
      success: true, 
      data: { 
        discount: Math.round(discount * 100) / 100,
        couponName: coupon.name,
        couponCode: coupon.code
      } 
    });
  } catch (error) {
    console.error('Error validating coupon:', error);
    res.status(500).json({ success: false, message: '验证优惠券失败' });
  }
});

// GET /api/coupons/admin - Admin: List all coupons
router.get('/admin', adminAuthMiddleware, (req, res) => {
  try {
    const coupons = db.prepare(`
      SELECT * FROM coupons ORDER BY created_at DESC
    `).all();

    res.json({ success: true, data: coupons });
  } catch (error) {
    console.error('Error fetching admin coupons:', error);
    res.status(500).json({ success: false, message: '获取优惠券列表失败' });
  }
});

// POST /api/coupons/admin - Admin: Create coupon
router.post('/admin', adminAuthMiddleware, (req, res) => {
  try {
    const { code, name, description, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil } = req.body;

    if (!code || !name || !type || !value || !totalCount || !validFrom || !validUntil) {
      return res.status(400).json({ success: false, message: '请填写所有必填字段' });
    }

    const existing = db.prepare('SELECT id FROM coupons WHERE code = ?').get(code);
    if (existing) {
      return res.status(400).json({ success: false, message: '优惠券码已存在' });
    }

    const id = generateId();
    db.prepare(`
      INSERT INTO coupons (id, code, name, description, type, value, min_amount, max_discount, total_count, valid_from, valid_until, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(id, code, name, description || '', type, value, minAmount || 0, maxDiscount || null, totalCount, validFrom, validUntil);

    res.json({ success: true, message: '优惠券创建成功', data: { id } });
  } catch (error) {
    console.error('Error creating coupon:', error);
    res.status(500).json({ success: false, message: '创建优惠券失败' });
  }
});

// PUT /api/coupons/admin/:id - Admin: Update coupon
router.put('/admin/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil, status } = req.body;

    db.prepare(`
      UPDATE coupons 
      SET name = ?, description = ?, type = ?, value = ?, 
          min_amount = ?, max_discount = ?, total_count = ?,
          valid_from = ?, valid_until = ?, status = ?
      WHERE id = ?
    `).run(name, description, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil, status, id);

    res.json({ success: true, message: '优惠券更新成功' });
  } catch (error) {
    console.error('Error updating coupon:', error);
    res.status(500).json({ success: false, message: '更新优惠券失败' });
  }
});

// DELETE /api/coupons/admin/:id - Admin: Delete coupon
router.delete('/admin/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    
    db.prepare('DELETE FROM user_coupons WHERE coupon_id = ?').run(id);
    db.prepare('DELETE FROM coupons WHERE id = ?').run(id);

    res.json({ success: true, message: '优惠券删除成功' });
  } catch (error) {
    console.error('Error deleting coupon:', error);
    res.status(500).json({ success: false, message: '删除优惠券失败' });
  }
});

export default router;
