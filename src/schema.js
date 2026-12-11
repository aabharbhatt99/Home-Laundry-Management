// Database tables. Run automatically on first request (both SQLite at home and Cloudflare D1).
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT,
  email_reminders INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service TEXT NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service TEXT NOT NULL,
  shop TEXT,
  bill_no TEXT,
  given_on TEXT NOT NULL,
  remind_days INTEGER,
  ready_on TEXT,
  returned_on TEXT,
  pieces_returned INTEGER,
  asked_amount REAL,
  note TEXT,
  photo TEXT,
  share_token TEXT,
  created_by INTEGER,
  returned_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS batch_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  unit_price REAL NOT NULL,
  qty INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL,
  service TEXT NOT NULL,
  batch_id INTEGER,
  amount REAL NOT NULL,
  method TEXT,
  paid_on TEXT NOT NULL,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  last_message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bi_batch ON batch_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_pay_batch ON payments(batch_id);
`;

export const DEFAULT_ITEMS = {
  laundry: [
    ['Shirt', 15], ['Trousers / jeans', 15], ['Kurta', 20], ['T-shirt', 10],
    ['Bedsheet', 30], ['Towel', 10], ['Saree (ironing)', 40]
  ],
  dry: [
    ['Blazer / coat', 180], ['Suit (2 piece)', 300], ['Silk saree', 100], ['Sherwani', 350],
    ['Lehenga', 400], ['Sweater', 120], ['Blanket', 250]
  ]
};
