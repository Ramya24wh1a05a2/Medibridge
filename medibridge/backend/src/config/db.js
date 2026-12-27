// SQLite database (built into Node 22.13+). Data lives in backend/medibridge.db.
const{DatabaseSync}=require('node:sqlite'),path=require('path');
const d=new DatabaseSync(path.join(__dirname,'../../medibridge.db'));
d.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,report_date TEXT,file_path TEXT NOT NULL,raw_text TEXT,explanation TEXT,verified INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id,report_date);
CREATE TABLE IF NOT EXISTS test_results(id INTEGER PRIMARY KEY AUTOINCREMENT,report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,test_name TEXT NOT NULL,value REAL NOT NULL,unit TEXT,ref_low REAL,ref_high REAL);
CREATE INDEX IF NOT EXISTS idx_results_report ON test_results(report_id);
CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,report_id INTEGER REFERENCES reports(id) ON DELETE SET NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS chat_documents(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL,kind TEXT NOT NULL DEFAULT 'other',file_name TEXT,file_path TEXT NOT NULL,extracted_text TEXT,verified_text TEXT,verified INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,sources TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
// Same interface as mysql2 (returns [rows] or [{insertId,affectedRows}]), so routes stay unchanged
exports.query=async(sql,params=[])=>{
  sql=sql.trim();
  if(/VALUES\s*\?$/i.test(sql)){
    const rows=params[0],n=rows[0].length;
    sql=sql.replace(/VALUES\s*\?$/i,'VALUES '+rows.map(()=>'('+Array(n).fill('?').join(',')+')').join(','));
    params=rows.flat();
  }
  const st=d.prepare(sql);
  if(/^select/i.test(sql))return[st.all(...params)];
  const r=st.run(...params);
  return[{insertId:Number(r.lastInsertRowid),affectedRows:Number(r.changes)}];
};
