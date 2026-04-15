import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { authMiddleware, adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get orders for current user
router.get('/', authMiddleware, (req, res) => {
  try {
    const { status } = req.query;
    const userId = req.user.userId;

    let sql = 'SELECT * FROM orders WHERE user_id = ?';
    const params = [userId];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }

    sql += ' ORDER BY created_at DESC';

    const orders = db.prepare(sql).all(...params);

    // Get car and store details for each order
    const ordersWithDetails = orders.map(order => {
      const car = db.prepare('SELECT id, name, brand, images FROM cars WHERE id = ?').get(order.car_id);
      const pickupStore = db.prepare('SELECT id, name, address, phone, hours FROM stores WHERE id = ?').get(order.pickup_store_id);
      const returnStore = db.prepare('SELECT id, name, address, phone, hours FROM stores WHERE id = ?').get(order.return_store_id);

      return {
        ...order,
        car: car ? { ...car, images: car.images ? JSON.parse(car.images) : [] } : null,
        pickup_store: pickupStore,
        return_store: returnStore
      };
    });

    res.json({ data: ordersWithDetails, total: ordersWithDetails.length });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get single order
router.get('/:id', authMiddleware, (req, res) => {
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);

    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    // Check if user owns this order (unless admin)
    if (req.user.role !== 'admin' && order.user_id !== req.user.userId) {
      return res.status(403).json({ error: '无权访问此订单', code: 'FORBIDDEN' });
    }

    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(order.car_id);
    const pickupStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(order.pickup_store_id);
    const returnStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(order.return_store_id);
    const user = db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(order.user_id);

    res.json({
      data: {
        ...order,
        car: car ? { ...car, features: car.features ? JSON.parse(car.features) : [], images: car.images ? JSON.parse(car.images) : [] } : null,
        pickup_store: pickupStore,
        return_store: returnStore,
        user: user ? { id: user.id, name: user.name, email: user.email, phone: user.phone } : null
      }
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Create order
router.post('/', authMiddleware, (req, res) => {
  try {
    const {
      car_id, pickup_store_id, return_store_id,
      pickup_date, return_date,
      pickup_location, return_location,
      contact_name, contact_phone, contact_id_card,
      notes
    } = req.body;

    // Validation
    if (!car_id || !pickup_store_id || !return_store_id || !pickup_date || !return_date) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }

    if (!contact_name || !contact_phone) {
      return res.status(400).json({ error: '请填写联系人信息', code: 'MISSING_CONTACT' });
    }

    // Check car availability
    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(car_id);
    if (!car) {
      return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    }

    if (car.status !== 'available') {
      return res.status(400).json({ error: '车辆不可用', code: 'CAR_UNAVAILABLE' });
    }

    // Check dates
    const pickupDate = new Date(pickup_date);
    const returnDate = new Date(return_date);
    if (returnDate <= pickupDate) {
      return res.status(400).json({ error: '还车日期必须晚于取车日期', code: 'INVALID_DATES' });
    }

    // Calculate days and total amount
    const days = Math.ceil((returnDate - pickupDate) / (1000 * 60 * 60 * 24));
    const totalAmount = days * car.price_per_day;
    const depositAmount = car.deposit;

    // Check for conflicting orders
    const conflictOrders = db.prepare(`
      SELECT COUNT(*) as count FROM orders 
      WHERE car_id = ? 
      AND status IN ('pending', 'confirmed', 'active')
      AND NOT (return_date <= ? OR pickup_date >= ?)
    `).get(car_id, pickup_date, return_date);

    if (conflictOrders.count > 0) {
      return res.status(400).json({ error: '该时间段车辆已被预订', code: 'DATE_CONFLICT' });
    }

    const orderId = uuidv4();

    db.prepare(`
      INSERT INTO orders (
        id, user_id, car_id, pickup_store_id, return_store_id,
        pickup_date, return_date, pickup_location, return_location,
        total_amount, deposit_amount,
        contact_name, contact_phone, contact_id_card,
        notes, status, payment_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid')
    `).run(
      orderId, req.user.userId, car_id, pickup_store_id, return_store_id,
      pickup_date, return_date, pickup_location || '', return_location || '',
      totalAmount, depositAmount,
      contact_name, contact_phone, contact_id_card || '',
      notes || ''
    );

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);

    res.status(201).json({
      message: '订单创建成功',
      data: {
        ...order,
        car: { ...car, images: car.images ? JSON.parse(car.images) : [] },
        days,
        user: { id: req.user.userId, name: req.user.name, email: req.user.email }
      }
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Cancel order
router.put('/:id/cancel', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    if (order.user_id !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({ error: '无权取消此订单', code: 'FORBIDDEN' });
    }

    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(400).json({ error: '当前状态无法取消订单', code: 'CANNOT_CANCEL' });
    }

    db.prepare(`
      UPDATE orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(id);

    // If car was locked, make it available again
    if (order.payment_status === 'paid') {
      // Refund logic would go here in a real system
    }

    res.json({ message: '订单已取消' });
  } catch (error) {
    console.error('Cancel order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Process payment (with optional coupon)
router.post('/:id/pay', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { payment_method, coupon_code, actual_amount } = req.body;

    if (!payment_method) {
      return res.status(400).json({ error: '请选择支付方式', code: 'MISSING_PAYMENT_METHOD' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    if (order.user_id !== req.user.userId) {
      return res.status(403).json({ error: '无权支付此订单', code: 'FORBIDDEN' });
    }

    if (order.payment_status === 'paid') {
      return res.status(400).json({ error: '订单已支付', code: 'ALREADY_PAID' });
    }

    let finalAmount = actual_amount || order.total_amount;
    let couponId = null;
    let couponDiscount = 0;

    // Process coupon if provided
    if (coupon_code) {
      const coupon = db.prepare(`
        SELECT c.*, uc.id as user_coupon_id FROM coupons c
        JOIN user_coupons uc ON c.id = uc.coupon_id
        WHERE c.code = ? AND uc.user_id = ? AND uc.status = 'unused'
        AND c.valid_from <= datetime('now') AND c.valid_until >= datetime('now')
      `).get(coupon_code, req.user.userId);

      if (coupon && finalAmount >= coupon.min_amount) {
        // Calculate discount
        if (coupon.type === 'fixed') {
          couponDiscount = coupon.value;
        } else {
          couponDiscount = Math.min(
            (finalAmount * coupon.value) / 100,
            coupon.max_discount || Infinity
          );
        }
        
        // Apply discount
        finalAmount = Math.max(0, finalAmount - couponDiscount);
        
        // Mark coupon as used
        db.prepare(`
          UPDATE user_coupons SET status = 'used', used_at = datetime('now'), order_id = ?
          WHERE id = ?
        `).run(id, coupon.user_coupon_id);
        
        couponId = coupon.id;
      }
    }

    // Update payment status
    db.prepare(`
      UPDATE orders 
      SET payment_status = 'paid', payment_method = ?, total_amount = ?, 
          coupon_id = ?, coupon_discount = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(payment_method, finalAmount, couponId, couponDiscount, id);

    // Update order status to confirmed
    db.prepare(`
      UPDATE orders SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(id);

    // Update car status
    db.prepare(`
      UPDATE cars SET status = 'rented', updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(order.car_id);

    res.json({
      message: '支付成功',
      data: { 
        order_id: id, 
        payment_status: 'paid', 
        payment_method,
        original_amount: actual_amount || order.total_amount,
        discount: couponDiscount,
        final_amount: finalAmount
      }
    });
  } catch (error) {
    console.error('Pay order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Cancel order
router.put('/:id/cancel', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    if (order.user_id !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({ error: '无权取消此订单', code: 'FORBIDDEN' });
    }

    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(400).json({ error: '当前状态无法取消订单', code: 'CANNOT_CANCEL' });
    }

    // Start transaction
    db.exec('BEGIN TRANSACTION');
    
    try {
      // Update order status
      db.prepare(`
        UPDATE orders SET status = 'cancelled', cancel_reason = ?, 
        cancelled_at = datetime('now'), updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(reason || '', id);

      // Release used coupon
      if (order.coupon_id) {
        db.prepare(`
          UPDATE user_coupons SET status = 'unused', used_at = NULL, order_id = NULL
          WHERE coupon_id = ? AND order_id = ?
        `).run(order.coupon_id, id);
      }

      // Make car available again
      db.prepare(`
        UPDATE cars SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(order.car_id);

      db.exec('COMMIT');

      // Calculate refund if paid
      let refundAmount = 0;
      if (order.payment_status === 'paid') {
        refundAmount = order.total_amount;
        // In real system, process refund via payment gateway
      }

      res.json({ 
        message: '订单已取消',
        data: { refund_amount: refundAmount }
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (error) {
    console.error('Cancel order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Add review table
db.exec(`
  CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    car_id TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    content TEXT,
    service_rating INTEGER,
    vehicle_rating INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (car_id) REFERENCES cars(id)
  );
`);

// Create review for completed order
router.post('/:id/review', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { rating, content, service_rating, vehicle_rating } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: '请提供1-5星的评分', code: 'INVALID_RATING' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    if (order.user_id !== req.user.userId) {
      return res.status(403).json({ error: '无权评价此订单', code: 'FORBIDDEN' });
    }

    if (order.status !== 'completed') {
      return res.status(400).json({ error: '只能评价已完成的订单', code: 'ORDER_NOT_COMPLETED' });
    }

    // Check if already reviewed
    const existing = db.prepare('SELECT id FROM reviews WHERE order_id = ?').get(id);
    if (existing) {
      return res.status(400).json({ error: '您已评价过此订单', code: 'ALREADY_REVIEWED' });
    }

    const reviewId = `rv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    db.prepare(`
      INSERT INTO reviews (id, order_id, user_id, car_id, rating, content, service_rating, vehicle_rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(reviewId, id, req.user.userId, order.car_id, rating, content || '', service_rating || rating, vehicle_rating || rating);

    res.status(201).json({ 
      success: true,
      message: '评价成功',
      data: { id: reviewId }
    });
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get reviews for a car
router.get('/car/:carId/reviews', (req, res) => {
  try {
    const { carId } = req.params;
    const { limit = 10 } = req.query;

    const reviews = db.prepare(`
      SELECT r.*, u.name as user_name
      FROM reviews r
      JOIN users u ON r.user_id = u.id
      WHERE r.car_id = ?
      ORDER BY r.created_at DESC
      LIMIT ?
    `).all(carId, parseInt(limit));

    // Get average rating
    const stats = db.prepare(`
      SELECT 
        COUNT(*) as total,
        AVG(rating) as avg_rating,
        AVG(service_rating) as avg_service,
        AVG(vehicle_rating) as avg_vehicle
      FROM reviews WHERE car_id = ?
    `).get(carId);

    res.json({
      success: true,
      data: {
        reviews,
        stats: {
          total: stats.total,
          avgRating: stats.avg_rating ? Math.round(stats.avg_rating * 10) / 10 : 0,
          avgService: stats.avg_service ? Math.round(stats.avg_service * 10) / 10 : 0,
          avgVehicle: stats.avg_vehicle ? Math.round(stats.avg_vehicle * 10) / 10 : 0
        }
      }
    });
  } catch (error) {
    console.error('Get reviews error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// ============ Admin Routes ============

// Admin: Get all orders
router.get('/admin/all', adminAuthMiddleware, (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let sql = `
      SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone,
             c.name as car_name, c.brand as car_brand, c.images as car_images,
             p.name as pickup_store_name, r.name as return_store_name
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      LEFT JOIN cars c ON o.car_id = c.id
      LEFT JOIN stores p ON o.pickup_store_id = p.id
      LEFT JOIN stores r ON o.return_store_id = r.id
      WHERE 1=1
    `;
    const params = [];

    if (status) {
      sql += ' AND o.status = ?';
      params.push(status);
    }

    sql += ' ORDER BY o.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    const orders = db.prepare(sql).all(...params);

    // Get total count
    let countSql = 'SELECT COUNT(*) as total FROM orders WHERE 1=1';
    const countParams = [];
    if (status) {
      countSql += ' AND status = ?';
      countParams.push(status);
    }
    const { total } = db.prepare(countSql).get(...countParams);

    res.json({
      data: orders.map(order => ({
        ...order,
        car_images: order.car_images ? JSON.parse(order.car_images) : []
      })),
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    console.error('Admin get orders error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update order status
router.put('/admin/:id/status', adminAuthMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['pending', 'confirmed', 'active', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: '无效的订单状态', code: 'INVALID_STATUS' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    }

    db.prepare(`
      UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(status, id);

    // Update car status based on order status
    if (status === 'completed' || status === 'cancelled') {
      db.prepare(`
        UPDATE cars SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(order.car_id);
    } else if (status === 'active') {
      db.prepare(`
        UPDATE cars SET status = 'rented', updated_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(order.car_id);
    }

    res.json({ message: '订单状态已更新' });
  } catch (error) {
    console.error('Admin update order status error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Get dashboard stats
router.get('/admin/stats', adminAuthMiddleware, (req, res) => {
  try {
    const stats = {
      total_orders: db.prepare('SELECT COUNT(*) as count FROM orders').get().count,
      pending_orders: db.prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'pending'").get().count,
      active_orders: db.prepare("SELECT COUNT(*) as count FROM orders WHERE status IN ('confirmed', 'active')").get().count,
      completed_orders: db.prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'completed'").get().count,
      total_revenue: db.prepare("SELECT COALESCE(SUM(total_amount), 0) as sum FROM orders WHERE payment_status = 'paid'").get().sum,
      total_cars: db.prepare('SELECT COUNT(*) as count FROM cars').get().count,
      available_cars: db.prepare("SELECT COUNT(*) as count FROM cars WHERE status = 'available'").get().count,
      total_users: db.prepare('SELECT COUNT(*) as count FROM users').get().count
    };

    // Recent orders
    const recentOrders = db.prepare(`
      SELECT o.*, u.name as user_name, c.name as car_name
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      LEFT JOIN cars c ON o.car_id = c.id
      ORDER BY o.created_at DESC
      LIMIT 10
    `).all();

    // Monthly revenue (last 6 months)
    const monthlyRevenue = db.prepare(`
      SELECT 
        strftime('%Y-%m', created_at) as month,
        COUNT(*) as orders,
        SUM(total_amount) as revenue
      FROM orders
      WHERE payment_status = 'paid'
      AND created_at >= date('now', '-6 months')
      GROUP BY strftime('%Y-%m', created_at)
      ORDER BY month DESC
    `).all();

    // Order status distribution
    const statusDistribution = db.prepare(`
      SELECT status, COUNT(*) as count FROM orders GROUP BY status
    `).all();

    res.json({
      data: {
        stats,
        recentOrders,
        monthlyRevenue,
        statusDistribution
      }
    });
  } catch (error) {
    console.error('Admin get stats error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
