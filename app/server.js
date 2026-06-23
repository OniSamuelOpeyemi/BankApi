/**
 * BankAPI Mock Server — Industry-level test target
 * Intentional bugs seeded (labelled with // BUG: comments)
 * for realistic test discovery experience
 */

const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger.json');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-bank-key-change-in-prod';

// ─── SECURITY MIDDLEWARE ────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json());

// Rate limiting — 100 req/15min per IP
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
app.use('/api/', limiter);

// Request logger (for test debugging)
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ─── IN-MEMORY DATABASE ─────────────────────────────────────────────
// Simulates a real DB — resets on server restart (good for test isolation)
let db = {
  users: [
    {
      id: 'usr_001',
      email: 'james@banktest.com',
      // password: BankTest@123
      password: bcrypt.hashSync('BankTest@123', 10),
      name: 'James Evans',
      role: 'customer',
      locked: false
    },
    {
      id: 'usr_002',
      email: 'admin@banktest.com',
      // password: Admin@456
      password: bcrypt.hashSync('Admin@456', 10),
      name: 'Bank Admin',
      role: 'admin',
      locked: false
    }
  ],
  accounts: [
    {
      id: 'acc_001',
      userId: 'usr_001',
      accountNumber: '0123456789',
      type: 'savings',
      balance: 500000.00,   // NGN
      currency: 'NGN',
      status: 'active'
    },
    {
      id: 'acc_002',
      userId: 'usr_001',
      accountNumber: '9876543210',
      type: 'current',
      balance: 250000.00,
      currency: 'NGN',
      status: 'active'
    }
  ],
  transactions: [
    {
      id: 'txn_001',
      fromAccountId: 'acc_001',
      toAccountId: 'acc_002',
      amount: 10000.00,
      type: 'transfer',
      description: 'Salary savings',
      status: 'completed',
      createdAt: new Date(Date.now() - 86400000).toISOString()
    }
  ],
  loginAttempts: {}  // track brute force
};

// ─── AUTH MIDDLEWARE ────────────────────────────────────────────────
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function authorizeOwner(req, res, next) {
  // Verify the user owns the account they're accessing
  const account = db.accounts.find(a => a.id === req.params.accountId);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  if (account.userId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: you do not own this account' });
  }
  req.account = account;
  next();
}

// ─── SWAGGER DOCS ──────────────────────────────────────────────────
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// ─── HEALTH CHECK ──────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development'
  });
});

// ══════════════════════════════════════════════════════════════════════
// AUTH ENDPOINTS
// ══════════════════════════════════════════════════════════════════════

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  // Input validation
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Brute force protection — lock after 5 failed attempts
  const attempts = db.loginAttempts[email] || 0;
  if (attempts >= 5) {
    return res.status(429).json({ error: 'Account temporarily locked. Too many failed login attempts.' });
  }

  const user = db.users.find(u => u.email === email);

  if (!user || !bcrypt.compareSync(password, user.password)) {
    db.loginAttempts[email] = attempts + 1;
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  if (user.locked) {
    return res.status(403).json({ error: 'Account is locked. Contact support.' });
  }

  // Reset attempts on successful login
  db.loginAttempts[email] = 0;

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  res.json({
    token,
    expiresIn: 3600,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
});

// POST /api/auth/logout
app.post('/api/auth/logout', authenticate, (_req, res) => {
  // In production: add token to blacklist
  res.json({ message: 'Logged out successfully' });
});

// POST /api/auth/refresh
app.post('/api/auth/refresh', authenticate, (req, res) => {
  const token = jwt.sign(
    { id: req.user.id, email: req.user.email, role: req.user.role },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  res.json({ token, expiresIn: 3600 });
});

// ══════════════════════════════════════════════════════════════════════
// ACCOUNT ENDPOINTS
// ══════════════════════════════════════════════════════════════════════

// GET /api/accounts — list user's accounts
app.get('/api/accounts', authenticate, (req, res) => {
  const accounts = db.accounts
    .filter(a => a.userId === req.user.id)
    .map(({ id, accountNumber, type, balance, currency, status }) =>
      ({ id, accountNumber, type, balance, currency, status }));
  res.json({ accounts, count: accounts.length });
});

// GET /api/accounts/:accountId — get single account
app.get('/api/accounts/:accountId', authenticate, authorizeOwner, (req, res) => {
  const { id, accountNumber, type, balance, currency, status } = req.account;
  res.json({ id, accountNumber, type, balance, currency, status });
});

// GET /api/accounts/:accountId/balance
app.get('/api/accounts/:accountId/balance', authenticate, authorizeOwner, (req, res) => {
  res.json({
    accountId: req.account.id,
    balance: req.account.balance,
    currency: req.account.currency,
    asOf: new Date().toISOString()
  });
});

// ══════════════════════════════════════════════════════════════════════
// TRANSFER ENDPOINTS  — BUGS SEEDED HERE
// ══════════════════════════════════════════════════════════════════════

// POST /api/transfers
app.post('/api/transfers', authenticate, (req, res) => {
  const { fromAccountId, toAccountId, amount, description } = req.body;

  // Validation
  if (!fromAccountId || !toAccountId || amount === undefined) {
    return res.status(400).json({ error: 'fromAccountId, toAccountId and amount are required' });
  }

  // BUG #1: Amount validation accepts negative numbers → allows funds to be stolen
  // A test should catch: POST /transfers with amount: -5000 increases balance
  if (typeof amount !== 'number') {
    return res.status(400).json({ error: 'Amount must be a number' });
  }

  const fromAccount = db.accounts.find(a => a.id === fromAccountId);
  const toAccount = db.accounts.find(a => a.id === toAccountId);

  if (!fromAccount) return res.status(404).json({ error: 'Source account not found' });
  if (!toAccount) return res.status(404).json({ error: 'Destination account not found' });

  // Authorization check
  if (fromAccount.userId !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own the source account' });
  }

  // BUG #2: Race condition — no mutex/lock on balance check
  // Concurrent transfers can overdraw the account
  // A load test with JMeter will expose this
  if (fromAccount.balance < amount) {
    return res.status(422).json({ error: 'Insufficient funds', balance: fromAccount.balance });
  }

  // Execute transfer
  fromAccount.balance = parseFloat((fromAccount.balance - amount).toFixed(2));
  toAccount.balance = parseFloat((toAccount.balance + amount).toFixed(2));

  const transaction = {
    id: `txn_${uuidv4().slice(0, 8)}`,
    fromAccountId,
    toAccountId,
    amount,
    type: 'transfer',
    description: description || 'Transfer',
    status: 'completed',
    createdAt: new Date().toISOString()
  };
  db.transactions.push(transaction);

  // BUG #3: Response leaks internal account IDs of OTHER users
  // Should only return transaction ID + status, not full account data
  res.status(201).json({
    transaction,
    fromBalance: fromAccount.balance,
    toBalance: toAccount.balance  // ← BUG: leaks recipient's balance to sender
  });
});

// GET /api/transfers/:transactionId
app.get('/api/transfers/:transactionId', authenticate, (req, res) => {
  const txn = db.transactions.find(t => t.id === req.params.transactionId);
  if (!txn) return res.status(404).json({ error: 'Transaction not found' });

  // Check user owns one of the accounts
  const userAccountIds = db.accounts
    .filter(a => a.userId === req.user.id)
    .map(a => a.id);

  if (!userAccountIds.includes(txn.fromAccountId) && !userAccountIds.includes(txn.toAccountId)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  res.json(txn);
});

// ══════════════════════════════════════════════════════════════════════
// TRANSACTION HISTORY
// ══════════════════════════════════════════════════════════════════════

// GET /api/accounts/:accountId/transactions
app.get('/api/accounts/:accountId/transactions', authenticate, authorizeOwner, (req, res) => {
  const { page = 1, limit = 10, type } = req.query;
  const pageNum = parseInt(page);
  const limitNum = Math.min(parseInt(limit), 100); // cap at 100

  let transactions = db.transactions.filter(
    t => t.fromAccountId === req.params.accountId || t.toAccountId === req.params.accountId
  );

  if (type) transactions = transactions.filter(t => t.type === type);

  // Sort newest first
  transactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const total = transactions.length;
  const paginated = transactions.slice((pageNum - 1) * limitNum, pageNum * limitNum);

  res.json({
    transactions: paginated,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// ─── RESET ENDPOINT (test isolation) ─────────────────────────────
// Lets tests reset DB state between runs
app.post('/api/test/reset', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ error: 'Not available in production' });
  }
  // Reset balances
  db.accounts[0].balance = 500000.00;
  db.accounts[1].balance = 250000.00;
  db.transactions = db.transactions.slice(0, 1);
  db.loginAttempts = {};
  res.json({ message: 'Database reset to initial state' });
});

// ─── ERROR HANDLER ────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error', requestId: uuidv4() });
});

// ─── SERVE FRONTEND ──────────────────────────────────────
app.use(express.static(__dirname));


// ─── 404 ──────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, () => {
  console.log(`BankAPI running on http://localhost:${PORT}`);
  console.log(`Swagger docs: http://localhost:${PORT}/docs`);
});

module.exports = app; // for testing
