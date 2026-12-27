const r=require('express').Router(),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),fs=require('fs'),db=require('../config/db'),auth=require('../middleware/auth'),{authLimiter,registerLimiter}=require('../middleware/limits');
const token=u=>jwt.sign({id:u.id,name:u.name},process.env.JWT_SECRET,{expiresIn:'8h'});
const COMMON=['password','password1','password123','12345678','123456789','qwerty123','abcd1234','11111111','1234567890'];
// Rules: 8-72 characters, at least one letter and one number, not a very common password or the email itself
function pwProblem(pw,email){
  if(pw.length<8)return 'Password must be at least 8 characters.';
  if(pw.length>72)return 'Password must be 72 characters or fewer.';
  if(!/[A-Za-z]/.test(pw)||!/\d/.test(pw))return 'Password needs at least one letter and one number.';
  if(COMMON.includes(pw.toLowerCase())||pw.toLowerCase()===email)return 'That password is too easy to guess. Please choose another one.';
  return '';
}
r.post('/register',registerLimiter,async(req,res,next)=>{try{
  const name=String(req.body.name||'').trim().slice(0,100),email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||'');
  if(!name||!/^\S+@\S+\.\S+$/.test(email))return res.status(400).json({error:'Enter your name and a valid email address.'});
  const bad=pwProblem(password,email);if(bad)return res.status(400).json({error:bad});
  const[ex]=await db.query('SELECT id FROM users WHERE email=?',[email]);
  if(ex.length)return res.status(409).json({error:'That email is already registered'});
  const[x]=await db.query('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',[name,email,await bcrypt.hash(password,12)]);
  res.json({token:token({id:x.insertId,name}),name});
}catch(e){next(e)}});
r.post('/login',authLimiter,async(req,res,next)=>{try{
  const[[u]]=await db.query('SELECT * FROM users WHERE email=?',[String(req.body.email||'').trim().toLowerCase()]);
  if(!u||!(await bcrypt.compare(String(req.body.password||''),u.password_hash)))return res.status(401).json({error:'Email or password is incorrect'});
  res.json({token:token(u),name:u.name});
}catch(e){next(e)}});
r.get('/me',auth,async(req,res,next)=>{try{
  const[[u]]=await db.query('SELECT name,email FROM users WHERE id=?',[req.user.id]);
  if(!u)return res.status(401).json({error:'Please log in again'});
  const[[c]]=await db.query('SELECT COUNT(*) AS n FROM reports WHERE user_id=?',[req.user.id]);
  res.json({...u,reports:c.n});
}catch(e){next(e)}});
// Permanently deletes the account, uploaded files, results, summaries and chats (rows cascade from the user)
r.delete('/me',auth,authLimiter,async(req,res,next)=>{try{
  const[[u]]=await db.query('SELECT password_hash FROM users WHERE id=?',[req.user.id]);
  if(!u)return res.status(401).json({error:'Please log in again'});
  if(!(await bcrypt.compare(String(req.body.password||''),u.password_hash)))return res.status(403).json({error:'Password is incorrect'});
  const[files]=await db.query('SELECT file_path FROM reports WHERE user_id=?',[req.user.id]);
  files.forEach(f=>fs.unlink(f.file_path,()=>{}));
  const[docs]=await db.query('SELECT file_path FROM chat_documents WHERE user_id=?',[req.user.id]);
  docs.forEach(f=>fs.unlink(f.file_path,()=>{}));
  await db.query('DELETE FROM users WHERE id=?',[req.user.id]);
  res.json({ok:true});
}catch(e){next(e)}});
module.exports=r;
