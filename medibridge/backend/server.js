require('dotenv').config();
const express=require('express'),helmet=require('helmet'),path=require('path'),bcrypt=require('bcryptjs'),db=require('./src/config/db');
const app=express();
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'1mb'}));
app.use('/api/auth',require('./src/routes/auth'));
app.use('/api/reports',require('./src/routes/reports'));
app.use('/api/chat',require('./src/routes/chat'));
app.use('/api/translate',require('./src/routes/translate'));
app.use(express.static(path.join(__dirname,'..','frontend')));
app.use((e,req,res,next)=>{if(e.code==='LIMIT_FILE_SIZE'){e.status=413;e.message='That file is larger than 10 MB.';}console.error(e.status?e.message:e);res.status(e.status||500).json({error:e.message||'Server error'});});

// Optional built-in login, created on start when DEFAULT_EMAIL / DEFAULT_PASSWORD are set in .env
async function seed(){
  const email=process.env.DEFAULT_EMAIL,pw=process.env.DEFAULT_PASSWORD;
  if(!email||!pw)return;
  // The sample password is published in the README, so never create a login with it
  if(pw==='Medi@12345')return console.warn('Default login not created: change DEFAULT_PASSWORD in .env or remove it.');
  const[r]=await db.query('SELECT id FROM users WHERE email=?',[email]);
  if(!r.length){
    await db.query('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',['Admin',email,await bcrypt.hash(pw,12)]);
    console.log('Default login created:',email);
  }
}
const port=process.env.PORT||3000;
app.listen(port,()=>{console.log('MediBridge on http://localhost:'+port);seed().catch(e=>console.error('Could not create default login:',e.message));});