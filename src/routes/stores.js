import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get all stores (public)
router.get('/', (req, res) => {
  try {
    const { city, search } = req.query;

    let sql = "SELECT * FROM stores WHERE status = 'active'";
    const params = [];

    if (city) {
      sql += ' AND city = ?';
      params.push(city);
    }

    if (search) {
      sql += ' AND (name LIKE ? OR address LIKE ?)';
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern);
    }

    sql += ' ORDER BY created_at DESC';

    const stores = db.prepare(sql).all(...params);

    res.json({ data: stores, total: stores.length });
  } catch (error) {
    console.error('Get stores error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get single store
router.get('/:id', (req, res) => {
  try {
    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.params.id);

    if (!store) {
      return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });
    }

    res.json({ data: store });
  } catch (error) {
    console.error('Get store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Create store
router.post('/', adminAuthMiddleware, (req, res) => {
  try {
    const { name, address, city, district, phone, hours, lat, lng } = req.body;

    if (!name || !address || !city || !district || !phone || !hours || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }

    const storeId = uuidv4();

    db.prepare(`
      INSERT INTO stores (id, name, address, city, district, phone, hours, lat, lng)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(storeId, name, address, city, district, phone, hours, lat, lng);

    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId);

    res.status(201).json({ message: '创建成功', data: store });
  } catch (error) {
    console.error('Create store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update store
router.put('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { name, address, city, district, phone, hours, lat, lng, status } = req.body;

    const existingStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(id);
    if (!existingStore) {
      return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });
    }

    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push('name = ?'); values.push(name); }
    if (address !== undefined) { updates.push('address = ?'); values.push(address); }
    if (city !== undefined) { updates.push('city = ?'); values.push(city); }
    if (district !== undefined) { updates.push('district = ?'); values.push(district); }
    if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
    if (hours !== undefined) { updates.push('hours = ?'); values.push(hours); }
    if (lat !== undefined) { updates.push('lat = ?'); values.push(lat); }
    if (lng !== undefined) { updates.push('lng = ?'); values.push(lng); }
    if (status !== undefined) { updates.push('status = ?'); values.push(status); }

    if (updates.length === 0) {
      return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });
    }

    values.push(id);

    db.prepare(`UPDATE stores SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(id);

    res.json({ message: '更新成功', data: store });
  } catch (error) {
    console.error('Update store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Delete store
router.delete('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;

    const existingStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(id);
    if (!existingStore) {
      return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });
    }

    // Check if store has active orders
    const activeOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE (pickup_store_id = ? OR return_store_id = ?) AND status IN ('pending', 'confirmed', 'active')"
    ).get(id, id);

    if (activeOrders.count > 0) {
      return res.status(400).json({
        error: '该门店有待处理的订单，无法删除',
        code: 'HAS_ACTIVE_ORDERS'
      });
    }

    db.prepare('DELETE FROM stores WHERE id = ?').run(id);

    res.json({ message: '删除成功' });
  } catch (error) {
    console.error('Delete store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
