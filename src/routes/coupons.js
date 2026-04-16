import express from 'express';
import db from '../db.js';
import { authMiddleware, adminAuthMiddleware } from '../middleware/auth.js';

const router = express.Router();

// Generate unique ID
const generateId = () => `cp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

// GET /api/coupons - List available coupons for users
router.get('/', authMiddleware, async (req, res) => {
  try {
    const now = new Date().toISOString();

    const coupons = await db.all(
      `SELECT * FROM coupons
       WHERE status = 'active'
         AND valid_from <= $1
         AND valid_until >= $2
         AND total_count > used_count
       ORDER BY created_at DESC`,
      [now, now]
    );

    const userCoupons = await db.all(
      `SELECT uc.*, c.code, c.name, c.type, c.value,
              c.min_amount, c.max_discount, c.valid_from, c.valid_until
       FROM user_coupons uc
       JOIN coupons c ON uc.coupon_id = c.id
       WHERE uc.user_id = $1
       ORDER BY uc.created_at DESC`,
      [req.user.userId]
    );

    res.json({ success: true, data: { coupons, userCoupons } });
  } catch (error) {
    console.error('Error fetching coupons:', error);
    res.status(500).json({ success: false, message: '获取优惠券失败' });
  }
});

// POST /api/coupons/claim - Claim a coupon
router.post('/claim', authMiddleware, async (req, res) => {
  try {
    const { couponId } = req.body;
    const now = new Date().toISOString();

    const coupon = await db.get(
      `SELECT * FROM coupons
       WHERE id = $1 AND status = 'active'
         AND valid_from <= $2 AND valid_until >= $3`,
      [couponId, now, now]
    );

    if (!coupon) {
      return res.status(400).json({ success: false, message: '优惠券不存在或已失效' });
    }

    if (coupon.used_count >= coupon.total_count) {
      return res.status(400).json({ success: false, message: '优惠券已领完' });
    }

    const existing = await db.get(
      'SELECT * FROM user_coupons WHERE user_id = $1 AND coupon_id = $2',
      [req.user.userId, couponId]
    );

    if (existing) {
      return res.status(400).json({ success: false, message: '您已领取过该优惠券' });
    }

    const userCouponId = generateId();
    await db.query(
      `INSERT INTO user_coupons (id, user_id, coupon_id, status, created_at)
       VALUES ($1, $2, $3, 'unused', $4)`,
      [userCouponId, req.user.userId, couponId, now]
    );

    await db.query(
      'UPDATE coupons SET used_count = used_count + 1 WHERE id = $1',
      [couponId]
    );

    res.json({ success: true, message: '领取成功', data: { id: userCouponId } });
  } catch (error) {
    console.error('Error claiming coupon:', error);
    res.status(500).json({ success: false, message: '领取优惠券失败' });
  }
});

// GET /api/coupons/validate - Validate coupon for order
router.get('/validate', authMiddleware, async (req, res) => {
  try {
    const { code, amount } = req.query;
    const now = new Date().toISOString();

    const coupon = await db.get(
      `SELECT * FROM coupons
       WHERE code = $1 AND status = 'active'
         AND valid_from <= $2 AND valid_until >= $3`,
      [code, now, now]
    );

    if (!coupon) {
      return res.json({ success: false, message: '优惠券无效或已过期' });
    }

    const userCoupon = await db.get(
      "SELECT * FROM user_coupons WHERE user_id = $1 AND coupon_id = $2 AND status = 'unused'",
      [req.user.userId, coupon.id]
    );

    if (!userCoupon) {
      return res.json({ success: false, message: '您未领取该优惠券或已使用' });
    }

    const orderAmount = parseFloat(amount);
    if (orderAmount < coupon.min_amount) {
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
        (orderAmount * coupon.value) / 100,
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
router.get('/admin', adminAuthMiddleware, async (req, res) => {
  try {
    const coupons = await db.all(
      'SELECT * FROM coupons ORDER BY created_at DESC',
      []
    );
    res.json({ success: true, data: coupons });
  } catch (error) {
    console.error('Error fetching admin coupons:', error);
    res.status(500).json({ success: false, message: '获取优惠券列表失败' });
  }
});

// POST /api/coupons/admin - Admin: Create coupon
router.post('/admin', adminAuthMiddleware, async (req, res) => {
  try {
    const { code, name, description, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil } = req.body;

    if (!code || !name || !type || !value || !totalCount || !validFrom || !validUntil) {
      return res.status(400).json({ success: false, message: '请填写所有必填字段' });
    }

    const existing = await db.get('SELECT id FROM coupons WHERE code = $1', [code]);
    if (existing) {
      return res.status(400).json({ success: false, message: '优惠券码已存在' });
    }

    const id = generateId();
    await db.query(
      `INSERT INTO coupons (id, code, name, type, value, min_amount, max_discount, total_count, valid_from, valid_until, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active')`,
      [id, code, name, type, value, minAmount || 0, maxDiscount || null, totalCount, validFrom, validUntil]
    );

    res.json({ success: true, message: '优惠券创建成功', data: { id } });
  } catch (error) {
    console.error('Error creating coupon:', error);
    res.status(500).json({ success: false, message: '创建优惠券失败' });
  }
});

// PUT /api/coupons/admin/:id - Admin: Update coupon
router.put('/admin/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil, status } = req.body;

    await db.query(
      `UPDATE coupons
       SET name = $1, type = $2, value = $3,
           min_amount = $4, max_discount = $5, total_count = $6,
           valid_from = $7, valid_until = $8, status = $9
       WHERE id = $10`,
      [name, type, value, minAmount, maxDiscount, totalCount, validFrom, validUntil, status, id]
    );

    res.json({ success: true, message: '优惠券更新成功' });
  } catch (error) {
    console.error('Error updating coupon:', error);
    res.status(500).json({ success: false, message: '更新优惠券失败' });
  }
});

// DELETE /api/coupons/admin/:id - Admin: Delete coupon
router.delete('/admin/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    await db.query('DELETE FROM user_coupons WHERE coupon_id = $1', [id]);
    await db.query('DELETE FROM coupons WHERE id = $1', [id]);

    res.json({ success: true, message: '优惠券删除成功' });
  } catch (error) {
    console.error('Error deleting coupon:', error);
    res.status(500).json({ success: false, message: '删除优惠券失败' });
  }
});

export default router;
