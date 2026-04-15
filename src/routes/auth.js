import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';
import { generateToken, authMiddleware } from '../middleware/auth.js';

const router = Router();

// User registration
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    // Validation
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

    // Check if email already exists
    const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingUser) {
      return res.status(400).json({ error: '该邮箱已被注册', code: 'EMAIL_EXISTS' });
    }

    // 直接存储密码（不加密）
    const userId = uuidv4();

    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, name, email, phone, password);

    // Generate token
    const token = generateToken({ userId, email, name, role: 'user' });

    res.status(201).json({
      message: '注册成功',
      data: {
        token,
        user: { id: userId, name, email, phone, role: 'user' }
      }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// User login (支持邮箱或手机号登录)
router.post('/login', async (req, res) => {
  try {
    const { loginAccount, password } = req.body;

    if (!loginAccount || !password) {
      return res.status(400).json({ error: '请填写登录账号和密码', code: 'MISSING_FIELDS' });
    }

    // 先尝试邮箱查找，再尝试手机号查找
    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(loginAccount);
    if (!user) {
      user = db.prepare('SELECT * FROM users WHERE phone = ?').get(loginAccount);
    }
    if (!user) {
      return res.status(401).json({ error: '账号或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    // 直接比较密码（不加密）
    if (password !== user.password_hash) {
      return res.status(401).json({ error: '账号或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    const token = generateToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role
    });

    res.json({
      message: '登录成功',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role
        }
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Get current user info
router.get('/me', authMiddleware, (req, res) => {
  try {
    const user = db.prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?').get(req.user.userId);
    
    if (!user) {
      return res.status(404).json({ error: '用户不存在', code: 'USER_NOT_FOUND' });
    }

    res.json({ data: user });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Update user profile
router.put('/profile', authMiddleware, (req, res) => {
  try {
    const { name, phone } = req.body;
    const userId = req.user.userId;

    const updates = [];
    const values = [];

    if (name) {
      updates.push('name = ?');
      values.push(name);
    }

    if (phone) {
      const phoneRegex = /^1[3-9]\d{9}$/;
      if (!phoneRegex.test(phone)) {
        return res.status(400).json({ error: '手机号格式不正确', code: 'INVALID_PHONE' });
      }
      updates.push('phone = ?');
      values.push(phone);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: '没有要更新的字段', code: 'NO_UPDATES' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    values.push(userId);

    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const user = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(userId);

    res.json({ message: '更新成功', data: user });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Admin login
router.post('/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '请填写用户名和密码', code: 'MISSING_FIELDS' });
    }

    const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
    if (!admin) {
      return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    if (password !== admin.password) {
      return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });
    }

    const token = generateToken({
      userId: admin.id,
      username: admin.username,
      name: admin.name,
      role: 'admin'
    });

    res.json({
      message: '登录成功',
      data: {
        token,
        admin: {
          id: admin.id,
          username: admin.username,
          name: admin.name,
          role: admin.role
        }
      }
    });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// Create new admin account (requires admin authentication)
router.post('/admin/create', authMiddleware, async (req, res) => {
  try {
    // Check if current user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: '无权限执行此操作', code: 'FORBIDDEN' });
    }

    const { username, password, name } = req.body;

    if (!username || !password || !name) {
      return res.status(400).json({ error: '请填写所有必填字段', code: 'MISSING_FIELDS' });
    }

    if (username.length < 3) {
      return res.status(400).json({ error: '用户名至少3位', code: 'USERNAME_TOO_SHORT' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少6位', code: 'PASSWORD_TOO_SHORT' });
    }

    // Check if username already exists
    const existingAdmin = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
    if (existingAdmin) {
      return res.status(400).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
    }

    const adminId = 'admin-' + uuidv4().substring(0, 8);

    db.prepare(`
      INSERT INTO admins (id, username, password, name)
      VALUES (?, ?, ?, ?)
    `).run(adminId, username, password, name);

    res.status(201).json({
      message: '管理员账号创建成功',
      data: {
        id: adminId,
        username,
        name,
        role: 'admin'
      }
    });
  } catch (error) {
    console.error('Create admin error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

// List all admins (requires admin authentication)
router.get('/admin/list', authMiddleware, (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: '无权限执行此操作', code: 'FORBIDDEN' });
    }

    const admins = db.prepare('SELECT id, username, name, role, created_at FROM admins').all();

    res.json({ data: admins });
  } catch (error) {
    console.error('List admins error:', error);
    res.status(500).json({ error: '服务器错误', code: 'SERVER_ERROR' });
  }
});

export default router;
