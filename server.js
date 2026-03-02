require('dotenv').config();
const express = require('express');
const sql = require('mssql');
const path = require('path');
const fs = require('fs');

// --- Parse DB password from command-line args ---
// Usage: npm run start -- --db-password=secret
//    or: node server.js --db-password=secret
const args = process.argv.slice(2);
const pwArg = args.find(a => a.startsWith('--db-password='));
if (!pwArg) {
  console.error('Error: --db-password=<password> argument is required.');
  console.error('Usage: npm run start -- --db-password=<password>');
  process.exit(1);
}
const DB_PASSWORD = pwArg.split('=').slice(1).join('=');

// --- DB config ---
const DB_CONFIG = {
  server:   process.env.DB_HOST || 'localhost',
  port:     process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : undefined,
  user:     process.env.DB_USER || 'sa',
  password: DB_PASSWORD,
  database: process.env.DB_NAME || 'your_database',
  options: {
    instanceName:           process.env.DB_INSTANCE || undefined,
    trustServerCertificate: true,
    encrypt:                false,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

// --- Read SQL query from file at startup ---
const SQL_PATH = path.join(__dirname, 'sql', 'cur_month_deliveries.sql');
const SQL_PATH_ARRIVALS = path.join(__dirname, 'sql', 'upcoming_arrivals.sql');
const QUERY = fs.readFileSync(SQL_PATH, 'utf8');
const QUERY_ARRIVALS = fs.readFileSync(SQL_PATH_ARRIVALS, 'utf8');
const SQL_PATH_RECENT_ORDERS = path.join(__dirname, 'sql', 'recent_orders.sql');
const QUERY_RECENT_ORDERS = fs.readFileSync(SQL_PATH_RECENT_ORDERS, 'utf8');
const SQL_PATH_RECENT_QUOTES = path.join(__dirname, 'sql', 'recent_quotes.sql');
const QUERY_RECENT_QUOTES = fs.readFileSync(SQL_PATH_RECENT_QUOTES, 'utf8');
const SQL_PATH_SALES_REPS = path.join(__dirname, 'sql', 'sales_reps.sql');
const QUERY_SALES_REPS = fs.readFileSync(SQL_PATH_SALES_REPS, 'utf8');
const SQL_PATH_CONTRACT_AMOUNT = path.join(__dirname, 'sql', 'contract_amount.sql');
const QUERY_CONTRACT_AMOUNT = fs.readFileSync(SQL_PATH_CONTRACT_AMOUNT, 'utf8');
const SQL_PATH_QUOTE_PREVIEW = path.join(__dirname, 'sql', 'quote_preview.sql');
const QUERY_QUOTE_PREVIEW = fs.readFileSync(SQL_PATH_QUOTE_PREVIEW, 'utf8');
const SQL_PATH_QUOTE_PREVIEW_DETAILS = path.join(__dirname, 'sql', 'quote_preview_details.sql');
const QUERY_QUOTE_PREVIEW_DETAILS = fs.readFileSync(SQL_PATH_QUOTE_PREVIEW_DETAILS, 'utf8');
const SQL_PATH_RECENT_UPCOMING_EVENTS = path.join(__dirname, 'sql', 'recent_upcoming_events.sql');
const QUERY_RECENT_UPCOMING_EVENTS = fs.readFileSync(SQL_PATH_RECENT_UPCOMING_EVENTS, 'utf8');

// --- Create connection pool ---
const pool = new sql.ConnectionPool(DB_CONFIG);
const poolConnect = pool.connect();

pool.on('error', err => console.error('SQL pool error:', err));

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// Compute current fiscal month parameters.
// Each fiscal month starts on the 21st of the previous calendar month.
// e.g. fiscal month 202602 runs from 20260121 to 20260220.
function getFiscalMonthParams() {
  const now = new Date();
  const year  = now.getFullYear();
  const month = now.getMonth() + 1; // 1-based
  const day   = now.getDate();

  // If today is on or after the 21st, the fiscal month is the next calendar month.
  // If today is before the 21st, the fiscal month is the current calendar month.
  let fiscalYear, fiscalMonth;
  if (day >= 21) {
    if (month === 12) {
      fiscalYear  = year + 1;
      fiscalMonth = 1;
    } else {
      fiscalYear  = year;
      fiscalMonth = month + 1;
    }
  } else {
    fiscalYear  = year;
    fiscalMonth = month;
  }

  // fiscalMonth as YYYYMM
  const fiscalMonthNum = fiscalYear * 100 + fiscalMonth;
  
  // Start of fiscal month: 21st of the previous calendar month
  let startYear, startMonth;
  if (fiscalMonth === 1) {
    startYear  = fiscalYear - 1;
    startMonth = 12;
  } else {
    startYear  = fiscalYear;
    startMonth = fiscalMonth - 1;
  }
  const fiscalMonthStart = startYear * 10000 + startMonth * 100 + 21;

  return { fiscalMonthNum, fiscalMonthStart };
}

app.get('/api/contract_amount', async (req, res) => {
  try {
    await poolConnect;
    const result = await pool.request()
      .query(QUERY_CONTRACT_AMOUNT);
    res.json({ updated_at: new Date().toISOString(), contract_amounts: result.recordset });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/cur_month_deliveries', async (req, res) => {
  try {
    await poolConnect;
    const { fiscalMonthNum } = getFiscalMonthParams();
    const result = await pool.request()
      .input('fiscalMonth',      sql.Int, fiscalMonthNum)
      .query(QUERY);
    res.json({ updated_at: new Date().toISOString(), deliveries: result.recordset });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/upcoming_arrivals', async (req, res) => {
  try {
    await poolConnect;
    const result = await pool.request()
      .input('today', sql.Int, parseInt(new Date().toISOString().slice(0,10).replace(/-/g,''), 10)) // YYYYMMDD as int
      .input('salesRepCode', sql.NVarChar, '999999')
      .query(QUERY_ARRIVALS);
    res.json({ updated_at: new Date().toISOString(), deliveries: result.recordset });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dashboard', async (req, res) => {
  try {
    await poolConnect;
    const today = parseInt(new Date().toISOString().slice(0,10).replace(/-/g,''), 10);
    const salesRepCode = req.query.salesRepCode;

    const requestQuotes = await pool.request()
      .input('salesRepCode', sql.NVarChar, salesRepCode)
      .query(QUERY_RECENT_QUOTES);
    
    const requestOrders = await pool.request()
      .input('salesRepCode', sql.NVarChar, salesRepCode)
      .query(QUERY_RECENT_ORDERS);
      
      const requestArrivals = await pool.request()
      .input('salesRepCode', sql.NVarChar, salesRepCode)
      .query(QUERY_RECENT_UPCOMING_EVENTS);
    // .input('today', sql.Int, today)

    res.json({
      updated_at: new Date().toISOString(),
      recentQuotes: requestQuotes.recordset,
      recentOrders: requestOrders.recordset,
      upcomingArrivals: requestArrivals.recordset,
    });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/sales_reps', async (req, res) => {
  try {
    await poolConnect;
    const result = await pool.request()
      .query(QUERY_SALES_REPS);
    res.json({ updated_at: new Date().toISOString(), salesReps: result.recordset });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/quote_preview', async (req, res) => {
  try {
    const { denpyouNo } = req.query;
    if (!denpyouNo) {
      return res.status(400).json({ error: 'denpyouNo is required' });
    }
    await poolConnect;
    const result = await pool.request()
      .input('denpyouNo', sql.NVarChar, denpyouNo)
      .query(QUERY_QUOTE_PREVIEW);
    const result_details = await pool.request()
      .input('denpyouNo', sql.NVarChar, denpyouNo)
      .query(QUERY_QUOTE_PREVIEW_DETAILS);
    res.json({
      quote: result.recordset[0] || {},
      details: result_details.recordset
    });
  } catch (err) {
    console.error('DB error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  try {
    await pool.close();
    console.log('Database pool closed.');
  } catch (err) {
    console.error('Error closing pool:', err.message);
  }
  process.exit(0);
});

app.listen(PORT, () => {
  const instance = process.env.DB_INSTANCE ? `\\${process.env.DB_INSTANCE}` : '';
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Connecting to SQL Server: ${DB_CONFIG.server}${instance} / ${DB_CONFIG.database}`);
});