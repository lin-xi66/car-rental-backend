import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get all cars (public)
router.get('/', (req, res) => {
  try {
    const { type, transmission, fuel, minPrice, maxPrice, minSeats, status, search } = req.query;

    let sql = 'SELECT * FROM cars WHERE 1=1';
    const params = [];

    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }

    if (transmission) {
      sql += ' AND transmission = ?';
      params.push(transmission);
    }

    if (fuel) {
      sql += ' AND fuel = ?';
      params.push(fuel);
    }

    if (minPrice) {
      sql += ' AND price_per_day >= ?';
      params.push(parseFloat(minPrice));
    }

    if (maxPrice) {
      sql += ' AND price_per_day <= ?';
      params.push(parseFloat(maxPrice));
    }

    if (minSeats) {
      sql += ' AND seats >= ?';
      params.push(parseInt(minSeats));
    }

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    } else {
      sql += " AND status = 'available'";
    }

    if (search) {
      sql += ' AND (name LIKE ? OR brand LIKE ? OR description LIKE ?)';
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    sql += ' ORDER BY created_at DESC';

    const cars = db.prepare(sql).all(...params);

    // Parse JSON fields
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
router.get('/:id', (req, res) => {
  try {
    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);

    if (!car) {
      return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    }

    res.json({
      data: {
        ...car,
        features: car.features ? JSON.parse(car.features) : [],
        images: car.images ? JSON.parse(car.images) : []
      }
    });
  } catch (error) {
    console.error('Get car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Create car
router.post('/', adminAuthMiddleware, (req, res) => {
  try {
    const {
      name, brand, type, seats, transmission, fuel,
      price_per_day, deposit, description, features, images
    } = req.body;

    if (!name || !brand || !type || !seats || !transmission || !fuel || !price_per_day) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }

    const carId = uuidv4();

    db.prepare(`
      INSERT INTO cars (id, name, brand, type, seats, transmission, fuel, price_per_day, deposit, description, features, images)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      carId, name, brand, type, parseInt(seats), transmission, fuel,
      parseFloat(price_per_day), parseFloat(deposit || 0),
      description || '', JSON.stringify(features || []), JSON.stringify(images || [])
    );

    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(carId);

    res.status(201).json({
      message: '创建成功',
      data: {
        ...car,
        features: car.features ? JSON.parse(car.features) : [],
        images: car.images ? JSON.parse(car.images) : []
      }
    });
  } catch (error) {
    console.error('Create car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update car
router.put('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const {
      name, brand, type, seats, transmission, fuel,
      price_per_day, deposit, description, features, images, status
    } = req.body;

    const existingCar = db.prepare('SELECT * FROM cars WHERE id = ?').get(id);
    if (!existingCar) {
      return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    }

    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push('name = ?'); values.push(name); }
    if (brand !== undefined) { updates.push('brand = ?'); values.push(brand); }
    if (type !== undefined) { updates.push('type = ?'); values.push(type); }
    if (seats !== undefined) { updates.push('seats = ?'); values.push(parseInt(seats)); }
    if (transmission !== undefined) { updates.push('transmission = ?'); values.push(transmission); }
    if (fuel !== undefined) { updates.push('fuel = ?'); values.push(fuel); }
    if (price_per_day !== undefined) { updates.push('price_per_day = ?'); values.push(parseFloat(price_per_day)); }
    if (deposit !== undefined) { updates.push('deposit = ?'); values.push(parseFloat(deposit)); }
    if (description !== undefined) { updates.push('description = ?'); values.push(description); }
    if (features !== undefined) { updates.push('features = ?'); values.push(JSON.stringify(features)); }
    if (images !== undefined) { updates.push('images = ?'); values.push(JSON.stringify(images)); }
    if (status !== undefined) { updates.push('status = ?'); values.push(status); }

    if (updates.length === 0) {
      return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE cars SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(id);

    res.json({
      message: '更新成功',
      data: {
        ...car,
        features: car.features ? JSON.parse(car.features) : [],
        images: car.images ? JSON.parse(car.images) : []
      }
    });
  } catch (error) {
    console.error('Update car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Delete car
router.delete('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;

    const existingCar = db.prepare('SELECT * FROM cars WHERE id = ?').get(id);
    if (!existingCar) {
      return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    }

    // Check if car has active orders
    const activeOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE car_id = ? AND status IN ('pending', 'confirmed', 'active')"
    ).get(id);

    if (activeOrders.count > 0) {
      return res.status(400).json({
        error: '该车辆有待处理的订单，无法删除',
        code: 'HAS_ACTIVE_ORDERS'
      });
    }

    db.prepare('DELETE FROM cars WHERE id = ?').run(id);

    res.json({ message: '删除成功' });
  } catch (error) {
    console.error('Delete car error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get car types (for filter)
router.get('/meta/types', (req, res) => {
  try {
    const types = db.prepare('SELECT DISTINCT type FROM cars').all();
    res.json({ data: types.map(t => t.type) });
  } catch (error) {
    console.error('Get types error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get car brands (for filter)
router.get('/meta/brands', (req, res) => {
  try {
    const brands = db.prepare('SELECT DISTINCT brand FROM cars').all();
    res.json({ data: brands.map(b => b.brand) });
  } catch (error) {
    console.error('Get brands error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
