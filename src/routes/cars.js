import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get all cars
router.get('/', async (req, res) => {
  try {
    const { type, transmission, fuel, minPrice, maxPrice, minSeats, status, search } = req.query;
    let sql = 'SELECT * FROM cars WHERE 1=1';
    const params = [];
    let paramCount = 1;

    if (type) { sql += ` AND type = $${paramCount++}`; params.push(type); }
    if (transmission) { sql += ` AND transmission = $${paramCount++}`; params.push(transmission); }
    if (fuel) { sql += ` AND fuel = $${paramCount++}`; params.push(fuel); }
    if (minPrice) { sql += ` AND price_per_day >= $${paramCount++}`; params.push(parseFloat(minPrice)); }
    if (maxPrice) { sql += ` AND price_per_day <= $${paramCount++}`; params.push(parseFloat(maxPrice)); }
    if (minSeats) { sql += ` AND seats >= $${paramCount++}`; params.push(parseInt(minSeats)); }
    if (status) { sql += ` AND status = $${paramCount++}`; params.push(status); }
    else { sql += " AND status = 'available'"; }
    if (search) {
      sql += ` AND (name ILIKE $${paramCount} OR brand ILIKE $${paramCount} OR description ILIKE $${paramCount})`;
      params.push(`%${search}%`);
      paramCount++;
    }
    sql += ' ORDER BY created_at DESC';

    const cars = await db.all(sql, params);
    const formattedCars = cars.map(car => ({
      ...car,
      features: car.features ? JSON.parse(car.features) : [],
      images: car.images ? JSON.parse(car.images) : []
    }));

    res.json({ data: formattedCars, total: formattedCars.length });
  } catch (error) {
    console.error('Get cars error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get single car
router.get('/:id', async (req, res) => {
  try {
    const car = await db.get('SELECT * FROM cars WHERE id = $1', [req.params.id]);
    if (!car) return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    res.json({ data: { ...car, features: car.features ? JSON.parse(car.features) : [], images: car.images ? JSON.parse(car.images) : [] } });
  } catch (error) {
    console.error('Get car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Create car
router.post('/', adminAuthMiddleware, async (req, res) => {
  try {
    const { name, brand, type, seats, transmission, fuel, price_per_day, deposit, description, features, images } = req.body;
    if (!name || !brand || !type || !seats || !transmission || !fuel || !price_per_day) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }
    const carId = uuidv4();
    await db.query(
      'INSERT INTO cars (id, name, brand, type, seats, transmission, fuel, price_per_day, deposit, description, features, images) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [carId, name, brand, type, parseInt(seats), transmission, fuel, parseFloat(price_per_day), parseFloat(deposit || 0), description || '', JSON.stringify(features || []), JSON.stringify(images || [])]
    );
    const car = await db.get('SELECT * FROM cars WHERE id = $1', [carId]);
    res.status(201).json({ message: '创建成功', data: { ...car, features: JSON.parse(car.features || '[]'), images: JSON.parse(car.images || '[]') } });
  } catch (error) {
    console.error('Create car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update car
router.put('/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, brand, type, seats, transmission, fuel, price_per_day, deposit, description, features, images, status } = req.body;
    const existingCar = await db.get('SELECT * FROM cars WHERE id = $1', [id]);
    if (!existingCar) return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });

    const updates = [];
    const values = [];
    let p = 1;
    if (name !== undefined) { updates.push(`name = $${p++}`); values.push(name); }
    if (brand !== undefined) { updates.push(`brand = $${p++}`); values.push(brand); }
    if (type !== undefined) { updates.push(`type = $${p++}`); values.push(type); }
    if (seats !== undefined) { updates.push(`seats = $${p++}`); values.push(parseInt(seats)); }
    if (transmission !== undefined) { updates.push(`transmission = $${p++}`); values.push(transmission); }
    if (fuel !== undefined) { updates.push(`fuel = $${p++}`); values.push(fuel); }
    if (price_per_day !== undefined) { updates.push(`price_per_day = $${p++}`); values.push(parseFloat(price_per_day)); }
    if (deposit !== undefined) { updates.push(`deposit = $${p++}`); values.push(parseFloat(deposit)); }
    if (description !== undefined) { updates.push(`description = $${p++}`); values.push(description); }
    if (features !== undefined) { updates.push(`features = $${p++}`); values.push(JSON.stringify(features)); }
    if (images !== undefined) { updates.push(`images = $${p++}`); values.push(JSON.stringify(images)); }
    if (status !== undefined) { updates.push(`status = $${p++}`); values.push(status); }

    if (updates.length === 0) return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(id);
    await db.query(`UPDATE cars SET ${updates.join(', ')} WHERE id = $${p}`, values);
    const car = await db.get('SELECT * FROM cars WHERE id = $1', [id]);
    res.json({ message: '更新成功', data: { ...car, features: JSON.parse(car.features || '[]'), images: JSON.parse(car.images || '[]') } });
  } catch (error) {
    console.error('Update car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Delete car
router.delete('/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const existingCar = await db.get('SELECT * FROM cars WHERE id = $1', [id]);
    if (!existingCar) return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    const activeOrders = await db.get("SELECT COUNT(*) as count FROM orders WHERE car_id = $1 AND status IN ('pending', 'confirmed', 'active')", [id]);
    if (parseInt(activeOrders.count) > 0) return res.status(400).json({ error: '该车辆有待处理的订单，无法删除', code: 'HAS_ACTIVE_ORDERS' });
    await db.query('DELETE FROM cars WHERE id = $1', [id]);
    res.json({ message: '删除成功' });
  } catch (error) {
    console.error('Delete car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get car types
router.get('/meta/types', async (req, res) => {
  try {
    const types = await db.all('SELECT DISTINCT type FROM cars');
    res.json({ data: types.map(t => t.type) });
  } catch (error) {
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get car brands
router.get('/meta/brands', async (req, res) => {
  try {
    const brands = await db.all('SELECT DISTINCT brand FROM cars');
    res.json({ data: brands.map(b => b.brand) });
  } catch (error) {
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
