import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const db = new Database(join(__dirname, '..', 'data', 'car-rental.db'));

// Enable UTF-8 encoding for Chinese characters
db.pragma('encoding = "UTF-8"');

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  -- Users table
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Cars table
  CREATE TABLE IF NOT EXISTS cars (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    type TEXT NOT NULL,
    seats INTEGER NOT NULL,
    transmission TEXT NOT NULL,
    fuel TEXT NOT NULL,
    price_per_day REAL NOT NULL,
    deposit REAL DEFAULT 0,
    description TEXT,
    features TEXT,
    images TEXT,
    status TEXT DEFAULT 'available',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Stores table
  CREATE TABLE IF NOT EXISTS stores (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    phone TEXT NOT NULL,
    hours TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Orders table
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    car_id TEXT NOT NULL,
    pickup_store_id TEXT NOT NULL,
    return_store_id TEXT NOT NULL,
    pickup_date TEXT NOT NULL,
    return_date TEXT NOT NULL,
    pickup_location TEXT,
    return_location TEXT,
    status TEXT DEFAULT 'pending',
    total_amount REAL NOT NULL,
    deposit_amount REAL DEFAULT 0,
    payment_method TEXT,
    payment_status TEXT DEFAULT 'unpaid',
    contact_name TEXT,
    contact_phone TEXT,
    contact_id_card TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (car_id) REFERENCES cars(id),
    FOREIGN KEY (pickup_store_id) REFERENCES stores(id),
    FOREIGN KEY (return_store_id) REFERENCES stores(id)
  );

  -- Admin users table (separate from regular users)
  CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT DEFAULT 'admin',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed initial data
const carCount = db.prepare('SELECT COUNT(*) as count FROM cars').get();
if (carCount.count === 0) {
  const seedCars = db.prepare(`
    INSERT INTO cars (id, name, brand, type, seats, transmission, fuel, price_per_day, deposit, description, features, images, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cars = [
    {
      id: 'car-001',
      name: '宝马5系',
      brand: '宝马',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '汽油',
      price: 680,
      deposit: 5000,
      desc: '豪华中大型轿车，品牌力强，驾乘舒适，适合商务接待。',
      features: JSON.stringify(['全景天窗', '真皮座椅', 'GPS导航', '倒车影像', '定速巡航', '无钥匙进入']),
      images: JSON.stringify(['https://picsum.photos/seed/bmw5/800/600'])
    },
    {
      id: 'car-002',
      name: '特斯拉Model Y',
      brand: '特斯拉',
      type: 'SUV',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 450,
      deposit: 8000,
      desc: '智能纯电动SUV，续航560公里，加速迅猛，科技感十足。',
      features: JSON.stringify(['Autopilot辅助驾驶', '全景玻璃车顶', '15英寸中控屏', '电动尾门', 'V2L外放电']),
      images: JSON.stringify(['https://picsum.photos/seed/tesla/800/600'])
    },
    {
      id: 'car-003',
      name: '路虎揽胜运动版',
      brand: '路虎',
      type: 'SUV',
      seats: 5,
      transmission: '自动',
      fuel: '汽油',
      price: 1280,
      deposit: 15000,
      desc: '全地形豪华SUV，越野性能卓越，内饰奢华，空间宽敞。',
      features: JSON.stringify(['全地形反馈系统', '空气悬挂', 'Terrain Response 2', '英国之宝音响', '后排娱乐系统']),
      images: JSON.stringify(['https://picsum.photos/seed/rangerover/800/600'])
    },
    {
      id: 'car-004',
      name: '丰田凯美瑞混动',
      brand: '丰田',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '油电混合',
      price: 320,
      deposit: 3000,
      desc: '省油耐用的中型轿车，百公里油耗仅4.1L，家用首选。',
      features: JSON.stringify(['Toyota Safety Sense', 'HUD抬头显示', 'JBL音响', '座椅加热通风', '能量回收系统']),
      images: JSON.stringify(['https://picsum.photos/seed/camry/800/600'])
    },
    {
      id: 'car-005',
      name: '奔驰V级',
      brand: '奔驰',
      type: 'MPV',
      seats: 7,
      transmission: '自动',
      fuel: '柴油',
      price: 780,
      deposit: 8000,
      desc: '豪华商务MPV，空间宽敞，座椅舒适，适合家庭出行或商务接待。',
      features: JSON.stringify(['电动侧滑门', '柏林之声', '独立座椅', '小桌板', '分区空调', '氛围灯']),
      images: JSON.stringify(['https://picsum.photos/seed/mercedesmpv/800/600'])
    },
    {
      id: 'car-006',
      name: '保时捷718',
      brand: '保时捷',
      type: '跑车',
      seats: 2,
      transmission: '自动',
      fuel: '汽油',
      price: 1680,
      deposit: 20000,
      desc: '经典中置发动机跑车，操控精准，声浪迷人，回头率100%。',
      features: JSON.stringify(['Sport Chrono组件', 'Sport Seats', 'BOSE音响', '动力转向升级', '运动排气']),
      images: JSON.stringify(['https://picsum.photos/seed/porsche718/800/600'])
    },
    {
      id: 'car-007',
      name: '大众途昂',
      brand: '大众',
      type: 'SUV',
      seats: 7,
      transmission: '自动',
      fuel: '汽油',
      price: 480,
      deposit: 5000,
      desc: '德系大七座SUV，空间表现出色，性价比高，适合全家出行。',
      features: JSON.stringify(['全景影像', '自适应巡航', '车道保持', '电动尾门', '12英寸中控屏']),
      images: JSON.stringify(['https://picsum.photos/seed/teramont/800/600'])
    },
    {
      id: 'car-008',
      name: '比亚迪汉EV',
      brand: '比亚迪',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 380,
      deposit: 5000,
      desc: '国产高端纯电动车，续航605公里，配置丰富，刀片电池安全可靠。',
      features: JSON.stringify(['DiPilot智能驾驶', 'Dilink智能网联', '刀片电池', 'Brembo刹车', 'HiFi级丹拿音响']),
      images: JSON.stringify(['https://picsum.photos/seed/bydhan/800/600'])
    },
    {
      id: 'car-009',
      name: '奥迪A6L',
      brand: '奥迪',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '汽油',
      price: 720,
      deposit: 6000,
      desc: '科技感十足的豪华中大型轿车，矩阵式LED大灯，虚拟座舱设计。',
      features: JSON.stringify(['矩阵式LED大灯', '12.3英寸全液晶仪表', 'MMI导航plus', 'Bang & Olufsen音响', '自适应巡航']),
      images: JSON.stringify(['https://picsum.photos/seed/audi/800/600'])
    },
    {
      id: 'car-010',
      name: '小米SU7 Max',
      brand: '小米',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 520,
      deposit: 8000,
      desc: '小米首款纯电轿跑，续航800公里，零百加速2.78秒，智能化领先。',
      features: JSON.stringify(['Xiaomi Pilot智能驾驶', '骁龙8295芯片', '16.1英寸3K中控屏', '电动尾翼', '氛围灯']),
      images: JSON.stringify(['https://picsum.photos/seed/xiaomisu7/800/600'])
    },
    {
      id: 'car-011',
      name: '理想L9',
      brand: '理想',
      type: 'SUV',
      seats: 6,
      transmission: '自动',
      fuel: '增程式',
      price: 880,
      deposit: 10000,
      desc: '家庭智能旗舰SUV，大六座设计，冰箱沙发大彩电，宜商宜家。',
      features: JSON.stringify(['理想AD Max智能驾驶', '后排15.7英寸娱乐屏', '车载冰箱', 'Nappa真皮座椅', '空气悬挂']),
      images: JSON.stringify(['https://picsum.photos/seed/lixiang/800/600'])
    },
    {
      id: 'car-012',
      name: '蔚来ET7',
      brand: '蔚来',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 680,
      deposit: 8000,
      desc: '高端智能电动轿车，换电模式，续航1000公里，格调十足。',
      features: JSON.stringify(['NIO Pilot全自动驾驶', 'NOMI智能助手', 'HUD抬头显示', '后排座椅按摩', '环绕音响']),
      images: JSON.stringify(['https://picsum.photos/seed/nio/800/600'])
    },
    {
      id: 'car-013',
      name: '问界M9',
      brand: '华为',
      type: 'SUV',
      seats: 6,
      transmission: '自动',
      fuel: '增程式',
      price: 980,
      deposit: 12000,
      desc: '华为赋能的全尺寸SUV，鸿蒙座舱，智能驾驶领先，百万级体验。',
      features: JSON.stringify(['华为ADS 2.0智驾', '鸿蒙座舱', '零重力座椅', '投影大灯', '智慧大灯']),
      images: JSON.stringify(['https://picsum.photos/seed/huawei/800/600'])
    },
    {
      id: 'car-014',
      name: '坦克500',
      brand: '长城',
      type: 'SUV',
      seats: 5,
      transmission: '自动',
      fuel: '汽油',
      price: 580,
      deposit: 8000,
      desc: '硬派越野SUV，非承载式车身，三把锁，越野能力出色。',
      features: JSON.stringify(['智能四驱', '前后差速锁', '坦克转弯', '蠕行模式', '涉水感应']),
      images: JSON.stringify(['https://picsum.photos/seed/tank/800/600'])
    },
    {
      id: 'car-015',
      name: '红旗H9',
      brand: '红旗',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '汽油',
      price: 880,
      deposit: 10000,
      desc: '东方豪华旗舰轿车，直瀑式前脸，气场强大，适合重要场合。',
      features: JSON.stringify(['东方美学设计', '空气悬挂', '红旗智联系统', '老板键', '星空顶棚']),
      images: JSON.stringify(['https://picsum.photos/seed/hongqi/800/600'])
    },
    {
      id: 'car-016',
      name: '极氪001',
      brand: '极氪',
      type: '轿车',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 580,
      deposit: 6000,
      desc: '国产猎装纯电轿跑，续航712公里，操控出色，科技感强。',
      features: JSON.stringify(['ZAD自动驾驶辅助', '雅马哈音响', 'EC天幕', '智能座椅', '热泵空调']),
      images: JSON.stringify(['https://picsum.photos/seed/zeekr/800/600'])
    },
    {
      id: 'car-017',
      name: '小鹏G9',
      brand: '小鹏',
      type: 'SUV',
      seats: 5,
      transmission: '自动',
      fuel: '纯电动',
      price: 520,
      deposit: 6000,
      desc: '超快充智能SUV，充电5分钟续航200公里，XNGP智能驾驶。',
      features: JSON.stringify(['XNGP智能驾驶', '800V超快充', '5D音乐座舱', '智能香氛系统', '电动后拖车钩']),
      images: JSON.stringify(['https://picsum.photos/seed/xpeng/800/600'])
    },
    {
      id: 'car-018',
      name: '岚图梦想家',
      brand: '岚图',
      type: 'MPV',
      seats: 7,
      transmission: '自动',
      fuel: '增程式',
      price: 680,
      deposit: 8000,
      desc: '中式豪华新能源MPV，大七座，魔毯空气悬挂，乘坐舒适。',
      features: JSON.stringify(['百万级魔毯空悬', '零重力座椅', '智能空气管理', '丹拿音响', '车载冰箱']),
      images: JSON.stringify(['https://picsum.photos/seed/lotustype/800/600'])
    },
    {
      id: 'car-019',
      name: '腾势D9',
      brand: '比亚迪',
      type: 'MPV',
      seats: 7,
      transmission: '自动',
      fuel: '纯电动',
      price: 720,
      deposit: 10000,
      desc: '智能豪华纯电MPV，超大空间，旋转中控大屏，宜商宜家。',
      features: JSON.stringify(['D9智能驾驶', '7屏互联', '电动侧滑门', '车载投影', '定制冰箱']),
      images: JSON.stringify(['https://picsum.photos/seed/denza/800/600'])
    },
    {
      id: 'car-020',
      name: '法拉利Roma',
      brand: '法拉利',
      type: '跑车',
      seats: 2,
      transmission: '自动',
      fuel: '汽油',
      price: 3880,
      deposit: 50000,
      desc: '意式优雅跑车，2+2座布局，融合经典与现代，舒适性出众。',
      features: JSON.stringify(['Manettino驾驶模式', 'HMI侧屏', '跃马家族式设计', '碳纤维车身', '运动排气']),
      images: JSON.stringify(['https://picsum.photos/seed/ferrari/800/600'])
    }
  ];

  cars.forEach(car => {
    seedCars.run(
      car.id, car.name, car.brand, car.type, car.seats,
      car.transmission, car.fuel, car.price, car.deposit,
      car.desc, car.features, car.images, 'available'
    );
  });
}

// Seed stores
const storeCount = db.prepare('SELECT COUNT(*) as count FROM stores').get();
if (storeCount.count === 0) {
  const seedStores = db.prepare(`
    INSERT INTO stores (id, name, address, city, district, phone, hours, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stores = [
    // 上海门店
    { id: 'store-001', name: '驰行租车·浦东机场店', address: '浦东机场T2航站楼到达层', city: '上海', district: '浦东新区', phone: '021-88880001', hours: '24小时营业', lat: 31.1443, lng: 121.8083 },
    { id: 'store-002', name: '驰行租车·静安寺店', address: '静安区南京西路1788号', city: '上海', district: '静安区', phone: '021-88880002', hours: '08:00-22:00', lat: 31.2234, lng: 121.4544 },
    { id: 'store-003', name: '驰行租车·虹桥枢纽店', address: '虹桥机场T2航站楼P7停车库', city: '上海', district: '长宁区', phone: '021-88880003', hours: '24小时营业', lat: 31.1968, lng: 121.3256 },
    { id: 'store-004', name: '驰行租车·陆家嘴店', address: '浦东新区世纪大道100号', city: '上海', district: '浦东新区', phone: '021-88880004', hours: '08:00-20:00', lat: 31.2399, lng: 121.4995 },
    { id: 'store-005', name: '驰行租车·徐家汇店', address: '徐汇区漕溪北路331号中金国际广场', city: '上海', district: '徐汇区', phone: '021-88880005', hours: '08:00-22:00', lat: 31.2061, lng: 121.4368 },
    // 北京门店
    { id: 'store-006', name: '驰行租车·首都机场店', address: '首都机场T3航站楼P2停车楼', city: '北京', district: '顺义区', phone: '010-88880006', hours: '24小时营业', lat: 40.0799, lng: 116.6031 },
    { id: 'store-007', name: '驰行租车·国贸CBD店', address: '朝阳区建国门外大街1号国贸三期', city: '北京', district: '朝阳区', phone: '010-88880007', hours: '08:00-22:00', lat: 39.9088, lng: 116.4584 },
    { id: 'store-008', name: '驰行租车·中关村店', address: '海淀区中关村大街27号', city: '北京', district: '海淀区', phone: '010-88880008', hours: '09:00-21:00', lat: 39.9855, lng: 116.3125 },
    // 广州门店
    { id: 'store-009', name: '驰行租车·白云机场店', address: '白云机场T2航站楼到达大厅', city: '广州', district: '白云区', phone: '020-88880009', hours: '24小时营业', lat: 23.3924, lng: 113.2990 },
    { id: 'store-010', name: '驰行租车·天河城店', address: '天河区天河路208号天河城广场', city: '广州', district: '天河区', phone: '020-88880010', hours: '10:00-22:00', lat: 23.1365, lng: 113.3367 },
    // 深圳门店
    { id: 'store-011', name: '驰行租车·宝安机场店', address: '宝安机场P3停车楼一层', city: '深圳', district: '宝安区', phone: '0755-88880011', hours: '24小时营业', lat: 22.6393, lng: 113.8101 },
    { id: 'store-012', name: '驰行租车·南山科技园店', address: '南山区科技园南区深南大道9789号', city: '深圳', district: '南山区', phone: '0755-88880012', hours: '08:00-22:00', lat: 22.5312, lng: 113.9298 },
    // 杭州门店
    { id: 'store-013', name: '驰行租车·萧山机场店', address: '萧山机场T4航站楼到达层', city: '杭州', district: '萧山区', phone: '0571-88880013', hours: '24小时营业', lat: 30.2294, lng: 120.4330 },
    { id: 'store-014', name: '驰行租车·西湖湖滨店', address: '上城区平海路100号湖滨银泰', city: '杭州', district: '上城区', phone: '0571-88880014', hours: '09:00-23:00', lat: 30.2486, lng: 120.1528 },
    // 成都门店
    { id: 'store-015', name: '驰行租车·双流机场店', address: '双流机场T2航站楼P2停车区', city: '成都', district: '双流区', phone: '028-88880015', hours: '24小时营业', lat: 30.3124, lng: 103.9442 },
    { id: 'store-016', name: '驰行租车·春熙路店', address: '锦江区春熙路IFS国际金融中心', city: '成都', district: '锦江区', phone: '028-88880016', hours: '10:00-22:00', lat: 30.6574, lng: 104.1368 }
  ];

  stores.forEach(store => {
    seedStores.run(store.id, store.name, store.address, store.city, store.district, store.phone, store.hours, store.lat, store.lng);
  });
}

// Seed admin user
const adminCount = db.prepare('SELECT COUNT(*) as count FROM admins').get();
if (adminCount.count === 0) {
  db.prepare('INSERT INTO admins (id, username, password, name) VALUES (?, ?, ?, ?)').run(
    'admin-001', 'admin', 'admin123', '系统管理员'
  );
}

// Seed test users
const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get();
if (userCount.count === 0) {
  const seedUsers = db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash)
    VALUES (?, ?, ?, ?, ?)
  `);

  const users = [
    { id: 'user-001', name: '张伟', email: 'zhangwei@test.com', phone: '13800138001', password: '123456' },
    { id: 'user-002', name: '李娜', email: 'lina@test.com', phone: '13800138002', password: '123456' },
    { id: 'user-003', name: '王强', email: 'wangqiang@test.com', phone: '13800138003', password: '123456' },
    { id: 'user-004', name: '刘芳', email: 'liufang@test.com', phone: '13800138004', password: '123456' },
    { id: 'user-005', name: '陈明', email: 'chenming@test.com', phone: '13800138005', password: '123456' }
  ];

  users.forEach(user => {
    seedUsers.run(user.id, user.name, user.email, user.phone, user.password);
  });
}

// Seed sample orders
const orderCount = db.prepare('SELECT COUNT(*) as count FROM orders').get();
if (orderCount.count === 0) {
  const seedOrders = db.prepare(`
    INSERT INTO orders (id, user_id, car_id, pickup_store_id, return_store_id, pickup_date, return_date, status, total_amount, deposit_amount, payment_method, payment_status, contact_name, contact_phone, contact_id_card)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const orders = [
    { id: 'order-001', user_id: 'user-001', car_id: 'car-001', pickup_store_id: 'store-001', return_store_id: 'store-002', pickup_date: '2026-04-10', return_date: '2026-04-13', status: 'completed', total: 2040, deposit: 5000, payment: '支付宝', pay_status: 'paid', contact_name: '张伟', contact_phone: '13800138001', id_card: '310101199001011234' },
    { id: 'order-002', user_id: 'user-002', car_id: 'car-002', pickup_store_id: 'store-003', return_store_id: 'store-004', pickup_date: '2026-04-12', return_date: '2026-04-14', status: 'active', total: 900, deposit: 8000, payment: '微信支付', pay_status: 'paid', contact_name: '李娜', contact_phone: '13800138002', id_card: '310101199202022345' },
    { id: 'order-003', user_id: 'user-003', car_id: 'car-005', pickup_store_id: 'store-006', return_store_id: 'store-007', pickup_date: '2026-04-15', return_date: '2026-04-18', status: 'pending', total: 2340, deposit: 8000, payment: '银行卡', pay_status: 'paid', contact_name: '王强', contact_phone: '13800138003', id_card: '110101199303033456' },
    { id: 'order-004', user_id: 'user-001', car_id: 'car-004', pickup_store_id: 'store-002', return_store_id: 'store-005', pickup_date: '2026-04-08', return_date: '2026-04-09', status: 'completed', total: 320, deposit: 3000, payment: '支付宝', pay_status: 'paid', contact_name: '张伟', contact_phone: '13800138001', id_card: '310101199001011234' },
    { id: 'order-005', user_id: 'user-004', car_id: 'car-006', pickup_store_id: 'store-001', return_store_id: 'store-003', pickup_date: '2026-04-14', return_date: '2026-04-16', status: 'active', total: 3360, deposit: 20000, payment: '微信支付', pay_status: 'paid', contact_name: '刘芳', contact_phone: '13800138004', id_card: '44010119940404567' },
    { id: 'order-006', user_id: 'user-005', car_id: 'car-007', pickup_store_id: 'store-009', return_store_id: 'store-010', pickup_date: '2026-04-11', return_date: '2026-04-13', status: 'completed', total: 960, deposit: 5000, payment: '支付宝', pay_status: 'paid', contact_name: '陈明', contact_phone: '13800138005', id_card: '44010119950505678' },
    { id: 'order-007', user_id: 'user-002', car_id: 'car-009', pickup_store_id: 'store-006', return_store_id: 'store-008', pickup_date: '2026-04-16', return_date: '2026-04-20', status: 'pending', total: 2880, deposit: 6000, payment: '银行卡', pay_status: 'unpaid', contact_name: '李娜', contact_phone: '13800138002', id_card: '310101199202022345' },
    { id: 'order-008', user_id: 'user-003', car_id: 'car-011', pickup_store_id: 'store-013', return_store_id: 'store-014', pickup_date: '2026-04-10', return_date: '2026-04-12', status: 'cancelled', total: 1760, deposit: 10000, payment: '微信支付', pay_status: 'refunded', contact_name: '王强', contact_phone: '13800138003', id_card: '110101199303033456' }
  ];

  orders.forEach(order => {
    seedOrders.run(
      order.id, order.user_id, order.car_id, order.pickup_store_id, order.return_store_id,
      order.pickup_date, order.return_date, order.status, order.total, order.deposit,
      order.payment, order.pay_status, order.contact_name, order.contact_phone, order.id_card
    );
  });
}

export default db;
