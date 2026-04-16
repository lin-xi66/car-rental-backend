import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get all stores
router.get('/', async (req, res) => {
  try {
    const { city, search } = req.query;
    let sql = "SELECT * FROM stores WHERE status = 'active'";
    const params = [];
    let p = 1;
    if (city) { sql += ` AND city = $${p++}`; params.push(city); }
    if (search) {
      sql += ` AND (name ILIKE $${p} OR address ILIKE $${p})`;
      params.push(`%${search}%`);
      p++;
    }
    sql += ' ORDER BY created_at DESC';
    const stores = await db.all(sql, params);
    res.json({ data: stores, total: stores.length });
  } catch (error) {
    console.error('Get stores error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get single store
router.get('/:id', async (req, res) => {
  try {
    const store = await db.get('SELECT * FROM stores WHERE id = $1', [req.params.id]);
    if (!store) return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });
    res.json({ data: store });
  } catch (error) {
    console.error('Get store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Create store
router.post('/', adminAuthMiddleware, async (req, res) => {
  try {
    const { name, address, city, district, phone, hours, lat, lng } = req.body;
    if (!name || !address || !city || !district || !phone || !hours || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }
    const storeId = uuidv4();
    await db.query('INSERT INTO stores (id, name, address, city, district, phone, hours, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [storeId, name, address, city, district, phone, hours, lat, lng]);
    const store = await db.get('SELECT * FROM stores WHERE id = $1', [storeId]);
    res.status(201).json({ message: '创建成功', data: store });
  } catch (error) {
    console.error('Create store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update store
router.put('/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, address, city, district, phone, hours, lat, lng, status } = req.body;
    const existingStore = await db.get('SELECT * FROM stores WHERE id = $1', [id]);
    if (!existingStore) return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });

    const updates = [];
    const values = [];
    let p = 1;
    if (name !== undefined) { updates.push(`name = $${p++}`); values.push(name); }
    if (address !== undefined) { updates.push(`address = $${p++}`); values.push(address); }
    if (city !== undefined) { updates.push(`city = $${p++}`); values.push(city); }
    if (district !== undefined) { updates.push(`district = $${p++}`); values.push(district); }
    if (phone !== undefined) { updates.push(`phone = $${p++}`); values.push(phone); }
    if (hours !== undefined) { updates.push(`hours = $${p++}`); values.push(hours); }
    if (lat !== undefined) { updates.push(`lat = $${p++}`); values.push(lat); }
    if (lng !== undefined) { updates.push(`lng = $${p++}`); values.push(lng); }
    if (status !== undefined) { updates.push(`status = $${p++}`); values.push(status); }

    if (updates.length === 0) return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });
    values.push(id);
    await db.query(`UPDATE stores SET ${updates.join(', ')} WHERE id = $${p}`, values);
    const store = await db.get('SELECT * FROM stores WHERE id = $1', [id]);
    res.json({ message: '更新成功', data: store });
  } catch (error) {
    console.error('Update store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Delete store
router.delete('/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const existingStore = await db.get('SELECT * FROM stores WHERE id = $1', [id]);
    if (!existingStore) return res.status(404).json({ error: '门店不存在', code: 'STORE_NOT_FOUND' });
    const activeOrders = await db.get("SELECT COUNT(*) as count FROM orders WHERE (pickup_store_id = $1 OR return_store_id = $1) AND status IN ('pending', 'confirmed', 'active')", [id]);
    if (parseInt(activeOrders.count) > 0) return res.status(400).json({ error: '该门店有待处理的订单，无法删除', code: 'HAS_ACTIVE_ORDERS' });
    await db.query('DELETE FROM stores WHERE id = $1', [id]);
    res.json({ message: '删除成功' });
  } catch (error) {
    console.error('Delete store error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
