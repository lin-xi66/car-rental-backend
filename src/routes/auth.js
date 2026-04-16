import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { generateToken, authMiddleware } from '../middleware/auth.js';

const router = Router();

// User registration
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: '邮箱格式不正确', code: 'INVALID_EMAIL' });
    }

    const phoneRegex = /^1[3-9]\d{9}$/;
    if (!phoneRegex.test(phone)) {
      return res.status(400).json({ error: '手机号格式不正确', code: 'INVALID_PHONE' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少6位', code: 'PASSWORD_TOO_SHORT' });
    }

    const existingUser = await db.get('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser) {
      return res.status(400).json({ error: '该邮箱已被注册', code: 'EMAIL_EXISTS' });
    }

    const userId = uuidv4();
    await db.query(
      'INSERT INTO users (id, name, email, phone, password_hash) VALUES ($1, $2, $3, $4, $5)',
      [userId, name, email, phone, password]
    );

    const token = generateToken({ userId, email, name, role: 'user' });

    res.status(201).json({
      message: '注册成功',
      data: { token, user: { id: userId, name, email, phone, role: 'user' } }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// User login
router.post('/login', async (req, res) => {
  try {
    const { loginAccount, password } = req.body;

    if (!loginAccount || !password) {
      return res.status(400).json({ error: '请填写登录账号和密码', code: 'MISSING_FIELDS' });
    }

    let user = await db.get('SELECT * FROM users WHERE email = $1', [loginAccount]);
    if (!user) {
      user = await db.get('SELECT * FROM users WHERE phone = $1', [loginAccount]);
    }
    if (!user) {
      return res.status(401).json({ error: '账号或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    if (password !== user.password_hash) {
      return res.status(401).json({ error: '账号或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    const token = generateToken({
      userId: user.id, email: user.email, name: user.name, phone: user.phone, role: user.role
    });

    res.json({
      message: '登录成功',
      data: { token, user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role } }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get current user info
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await db.get('SELECT id, name, email, phone, role, created_at FROM users WHERE id = $1', [req.user.userId]);
    if (!user) return res.status(404).json({ error: '用户不存在', code: 'USER_NOT_FOUND' });
    res.json({ data: user });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Update user profile
router.put('/profile', authMiddleware, async (req, res) => {
  try {
    const { name, phone } = req.body;
    const userId = req.user.userId;

    const updates = [];
    const values = [];
    let paramCount = 1;

    if (name) { updates.push(`name = $${paramCount++}`); values.push(name); }
    if (phone) {
      const phoneRegex = /^1[3-9]\d{9}$/;
      if (!phoneRegex.test(phone)) return res.status(400).json({ error: '手机号格式不正确', code: 'INVALID_PHONE' });
      updates.push(`phone = $${paramCount++}`); values.push(phone);
    }

    if (updates.length === 0) return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(userId);

    await db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${paramCount}`, values);
    const user = await db.get('SELECT id, name, email, phone, role FROM users WHERE id = $1', [userId]);

    res.json({ message: '更新成功', data: user });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Change password
router.put('/password', authMiddleware, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const userId = req.user.userId;

    if (!oldPassword || !newPassword) return res.status(400).json({ error: '请填写所有字段', code: 'MISSING_FIELDS' });
    if (newPassword.length < 6) return res.status(400).json({ error: '新密码至少6位', code: 'PASSWORD_TOO_SHORT' });

    const user = await db.get('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (!user || oldPassword !== user.password_hash) {
      return res.status(401).json({ error: '原密码错误', code: 'INVALID_PASSWORD' });
    }

    await db.query('UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [newPassword, userId]);

    res.json({ message: '密码修改成功' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin login
router.post('/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) return res.status(400).json({ error: '请填写用户名和密码', code: 'MISSING_FIELDS' });

    const admin = await db.get('SELECT * FROM admins WHERE username = $1', [username]);
    if (!admin) return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });

    if (password !== admin.password_hash) return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });

    const token = generateToken({ userId: admin.id, username: admin.username, name: admin.name, role: 'admin' });

    res.json({
      message: '登录成功',
      data: { token, admin: { id: admin.id, username: admin.username, name: admin.name, role: admin.role } }
    });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Create new admin
router.post('/admin/create', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限执行此操作', code: 'FORBIDDEN' });

    const { username, password, name } = req.body;
    if (!username || !password || !name) return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    if (username.length < 3) return res.status(400).json({ error: '用户名至少3位', code: 'USERNAME_TOO_SHORT' });
    if (password.length < 6) return res.status(400).json({ error: '密码至少6位', code: 'PASSWORD_TOO_SHORT' });

    const existingAdmin = await db.get('SELECT id FROM admins WHERE username = $1', [username]);
    if (existingAdmin) return res.status(400).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });

    const adminId = 'admin-' + uuidv4().substring(0, 8);
    await db.query('INSERT INTO admins (id, username, password_hash, name) VALUES ($1, $2, $3, $4)', [adminId, username, password, name]);

    res.status(201).json({ message: '管理员账号创建成功', data: { id: adminId, username, name, role: 'admin' } });
  } catch (error) {
    console.error('Create admin error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// List all admins
router.get('/admin/list', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限执行此操作', code: 'FORBIDDEN' });
    const admins = await db.all('SELECT id, username, name, role, created_at FROM admins');
    res.json({ data: admins });
  } catch (error) {
    console.error('List admins error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
