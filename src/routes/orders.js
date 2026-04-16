import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { authMiddleware, adminAuthMiddleware } from '../middleware/auth.js';

const router = Router();

// Get orders for current user
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { status } = req.query;
    const userId = req.user.userId;
    let sql = 'SELECT * FROM orders WHERE user_id = $1';
    const params = [userId];
    let p = 2;
    if (status) { sql += ` AND status = $${p++}`; params.push(status); }
    sql += ' ORDER BY created_at DESC';
    const orders = await db.all(sql, params);

    const ordersWithDetails = await Promise.all(orders.map(async order => {
      const car = await db.get('SELECT id, name, brand, images FROM cars WHERE id = $1', [order.car_id]);
      const pickupStore = await db.get('SELECT id, name, address, phone, hours FROM stores WHERE id = $1', [order.pickup_store_id]);
      const returnStore = await db.get('SELECT id, name, address, phone, hours FROM stores WHERE id = $1', [order.return_store_id]);
      return { ...order, car: car ? { ...car, images: car.images ? JSON.parse(car.images) : [] } : null, pickup_store: pickupStore, return_store: returnStore };
    }));

    res.json({ data: ordersWithDetails, total: ordersWithDetails.length });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get single order
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const order = await db.get('SELECT * FROM orders WHERE id = $1', [req.params.id]);
    if (!order) return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    if (req.user.role !== 'admin' && order.user_id !== req.user.userId) {
      return res.status(403).json({ error: '无权访问此订单', code: 'FORBIDDEN' });
    }
    const car = await db.get('SELECT * FROM cars WHERE id = $1', [order.car_id]);
    const pickupStore = await db.get('SELECT * FROM stores WHERE id = $1', [order.pickup_store_id]);
    const returnStore = await db.get('SELECT * FROM stores WHERE id = $1', [order.return_store_id]);
    const user = await db.get('SELECT id, name, email, phone FROM users WHERE id = $1', [order.user_id]);
    res.json({ data: { ...order, car: car ? { ...car, features: JSON.parse(car.features || '[]'), images: JSON.parse(car.images || '[]') } : null, pickup_store: pickupStore, return_store: returnStore, user } });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Create order
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { car_id, pickup_store_id, return_store_id, pickup_date, return_date, pickup_location, return_location, contact_name, contact_phone, contact_id_card, notes } = req.body;
    if (!car_id || !pickup_store_id || !return_store_id || !pickup_date || !return_date) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }
    if (!contact_name || !contact_phone) {
      return res.status(400).json({ error: '请填写联系人信息', code: 'MISSING_CONTACT' });
    }
    const car = await db.get('SELECT * FROM cars WHERE id = $1', [car_id]);
    if (!car) return res.status(404).json({ error: '车辆不存在', code: 'CAR_NOT_FOUND' });
    if (car.status !== 'available') return res.status(400).json({ error: '车辆不可用', code: 'CAR_UNAVAILABLE' });

    const pickupDate = new Date(pickup_date);
    const returnDate = new Date(return_date);
    if (returnDate <= pickupDate) return res.status(400).json({ error: '还车日期必须晚于取车日期', code: 'INVALID_DATES' });

    const days = Math.ceil((returnDate - pickupDate) / (1000 * 60 * 60 * 24));
    const totalAmount = days * car.price_per_day;

    const conflictOrders = await db.get(
      "SELECT COUNT(*) as count FROM orders WHERE car_id = $1 AND status IN ('pending', 'confirmed', 'active') AND NOT (return_date <= $2 OR pickup_date >= $3)",
      [car_id, pickup_date, return_date]
    );
    if (parseInt(conflictOrders.count) > 0) return res.status(400).json({ error: '该时间段车辆已被预订', code: 'DATE_CONFLICT' });

    const orderId = uuidv4();
    await db.query(
      `INSERT INTO orders (id, user_id, car_id, pickup_store_id, return_store_id, pickup_date, return_date, pickup_location, return_location, total_amount, deposit_amount, contact_name, contact_phone, contact_id_card, notes, status, payment_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'pending','unpaid')`,
      [orderId, req.user.userId, car_id, pickup_store_id, return_store_id, pickup_date, return_date, pickup_location || '', return_location || '', totalAmount, car.deposit, contact_name, contact_phone, contact_id_card || '', notes || '']
    );

    const order = await db.get('SELECT * FROM orders WHERE id = $1', [orderId]);
    res.status(201).json({ message: '订单创建成功', data: { ...order, car: { ...car, images: JSON.parse(car.images || '[]') }, days } });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Cancel order
router.put('/:id/cancel', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const order = await db.get('SELECT * FROM orders WHERE id = $1', [id]);
    if (!order) return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    if (order.user_id !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({ error: '无权取消此订单', code: 'FORBIDDEN' });
    }
    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(400).json({ error: '当前状态无法取消订单', code: 'CANNOT_CANCEL' });
    }
    await db.query("UPDATE orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [id]);
    await db.query("UPDATE cars SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [order.car_id]);
    const refundAmount = order.payment_status === 'paid' ? order.total_amount : 0;
    res.json({ message: '订单已取消', data: { refund_amount: refundAmount } });
  } catch (error) {
    console.error('Cancel order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Process payment
router.post('/:id/pay', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { payment_method, coupon_code, actual_amount } = req.body;
    if (!payment_method) return res.status(400).json({ error: '请选择支付方式', code: 'MISSING_PAYMENT_METHOD' });

    const order = await db.get('SELECT * FROM orders WHERE id = $1', [id]);
    if (!order) return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    if (order.user_id !== req.user.userId) return res.status(403).json({ error: '无权支付此订单', code: 'FORBIDDEN' });
    if (order.payment_status === 'paid') return res.status(400).json({ error: '订单已支付', code: 'ALREADY_PAID' });

    let finalAmount = actual_amount || order.total_amount;
    let couponDiscount = 0;

    if (coupon_code) {
      const coupon = await db.get(
        `SELECT c.*, uc.id as user_coupon_id FROM coupons c
         JOIN user_coupons uc ON c.id = uc.coupon_id
         WHERE c.code = $1 AND uc.user_id = $2 AND uc.status = 'unused'
         AND c.valid_from <= NOW() AND c.valid_until >= NOW()`,
        [coupon_code, req.user.userId]
      );
      if (coupon && finalAmount >= coupon.min_amount) {
        couponDiscount = coupon.type === 'fixed' ? coupon.value : Math.min((finalAmount * coupon.value) / 100, coupon.max_discount || Infinity);
        finalAmount = Math.max(0, finalAmount - couponDiscount);
        await db.query("UPDATE user_coupons SET status = 'used', used_at = NOW(), order_id = $1 WHERE id = $2", [id, coupon.user_coupon_id]);
      }
    }

    await db.query("UPDATE orders SET payment_status = 'paid', payment_method = $1, total_amount = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3", [payment_method, finalAmount, id]);
    await db.query("UPDATE orders SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [id]);
    await db.query("UPDATE cars SET status = 'rented', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [order.car_id]);

    res.json({ message: '支付成功', data: { order_id: id, payment_status: 'paid', payment_method, final_amount: finalAmount, discount: couponDiscount } });
  } catch (error) {
    console.error('Pay order error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Create review
router.post('/:id/review', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, content, service_rating, vehicle_rating } = req.body;
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: '请提供1-5星的评分', code: 'INVALID_RATING' });

    const order = await db.get('SELECT * FROM orders WHERE id = $1', [id]);
    if (!order) return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    if (order.user_id !== req.user.userId) return res.status(403).json({ error: '无权评价此订单', code: 'FORBIDDEN' });
    if (order.status !== 'completed') return res.status(400).json({ error: '只能评价已完成的订单', code: 'ORDER_NOT_COMPLETED' });

    const existing = await db.get('SELECT id FROM order_reviews WHERE order_id = $1', [id]);
    if (existing) return res.status(400).json({ error: '您已评价过此订单', code: 'ALREADY_REVIEWED' });

    const reviewId = `rv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    await db.query(
      'INSERT INTO order_reviews (id, order_id, user_id, car_id, rating, comment) VALUES ($1,$2,$3,$4,$5,$6)',
      [reviewId, id, req.user.userId, order.car_id, rating, content || '']
    );
    res.status(201).json({ success: true, message: '评价成功', data: { id: reviewId } });
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Get all orders
router.get('/admin/all', adminAuthMiddleware, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let sql = `SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone,
               c.name as car_name, c.brand as car_brand, c.images as car_images,
               p.name as pickup_store_name, r.name as return_store_name
               FROM orders o
               LEFT JOIN users u ON o.user_id = u.id
               LEFT JOIN cars c ON o.car_id = c.id
               LEFT JOIN stores p ON o.pickup_store_id = p.id
               LEFT JOIN stores r ON o.return_store_id = r.id
               WHERE 1=1`;
    const params = [];
    let p = 1;
    if (status) { sql += ` AND o.status = $${p++}`; params.push(status); }
    sql += ` ORDER BY o.created_at DESC LIMIT $${p++} OFFSET $${p++}`;
    params.push(parseInt(limit), offset);

    const orders = await db.all(sql, params);
    const countParams = [];
    let countSql = 'SELECT COUNT(*) as total FROM orders WHERE 1=1';
    if (status) { countSql += ` AND status = $1`; countParams.push(status); }
    const countResult = await db.get(countSql, countParams);
    const total = parseInt(countResult.total);

    res.json({ data: orders.map(o => ({ ...o, car_images: o.car_images ? JSON.parse(o.car_images) : [] })), total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) });
  } catch (error) {
    console.error('Admin get orders error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Update order status
router.put('/admin/:id/status', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const validStatuses = ['pending', 'confirmed', 'active', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) return res.status(400).json({ error: '无效的订单状态', code: 'INVALID_STATUS' });

    const order = await db.get('SELECT * FROM orders WHERE id = $1', [id]);
    if (!order) return res.status(404).json({ error: '订单不存在', code: 'ORDER_NOT_FOUND' });
    await db.query('UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [status, id]);
    if (status === 'completed' || status === 'cancelled') {
      await db.query("UPDATE cars SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [order.car_id]);
    } else if (status === 'active') {
      await db.query("UPDATE cars SET status = 'rented', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [order.car_id]);
    }
    res.json({ message: '订单状态已更新' });
  } catch (error) {
    console.error('Admin update order status error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin: Get dashboard stats
router.get('/admin/stats', adminAuthMiddleware, async (req, res) => {
  try {
    const [total_orders, pending_orders, active_orders, completed_orders, total_revenue, total_cars, available_cars, total_users] = await Promise.all([
      db.get('SELECT COUNT(*) as count FROM orders'),
      db.get("SELECT COUNT(*) as count FROM orders WHERE status = 'pending'"),
      db.get("SELECT COUNT(*) as count FROM orders WHERE status IN ('confirmed', 'active')"),
      db.get("SELECT COUNT(*) as count FROM orders WHERE status = 'completed'"),
      db.get("SELECT COALESCE(SUM(total_amount), 0) as sum FROM orders WHERE payment_status = 'paid'"),
      db.get('SELECT COUNT(*) as count FROM cars'),
      db.get("SELECT COUNT(*) as count FROM cars WHERE status = 'available'"),
      db.get('SELECT COUNT(*) as count FROM users')
    ]);

    const stats = {
      total_orders: parseInt(total_orders.count),
      pending_orders: parseInt(pending_orders.count),
      active_orders: parseInt(active_orders.count),
      completed_orders: parseInt(completed_orders.count),
      total_revenue: parseFloat(total_revenue.sum),
      total_cars: parseInt(total_cars.count),
      available_cars: parseInt(available_cars.count),
      total_users: parseInt(total_users.count)
    };

    const recentOrders = await db.all(`
      SELECT o.*, u.name as user_name, c.name as car_name
      FROM orders o LEFT JOIN users u ON o.user_id = u.id LEFT JOIN cars c ON o.car_id = c.id
      ORDER BY o.created_at DESC LIMIT 10`);

    const monthlyRevenue = await db.all(`
      SELECT TO_CHAR(created_at, 'YYYY-MM') as month, COUNT(*) as orders, SUM(total_amount) as revenue
      FROM orders WHERE payment_status = 'paid' AND created_at >= NOW() - INTERVAL '6 months'
      GROUP BY TO_CHAR(created_at, 'YYYY-MM') ORDER BY month DESC`);

    const statusDistribution = await db.all('SELECT status, COUNT(*) as count FROM orders GROUP BY status');

    res.json({ data: { stats, recentOrders, monthlyRevenue, statusDistribution } });
  } catch (error) {
    console.error('Admin get stats error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
