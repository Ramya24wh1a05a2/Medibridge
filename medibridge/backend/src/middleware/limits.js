const rateLimit=require('express-rate-limit');
const base={standardHeaders:true,legacyHeaders:false};
const deny=text=>(req,res)=>res.status(429).json({error:text});
// Wrong-password guessing: 10 failed logins per 15 minutes per IP
exports.authLimiter=rateLimit({...base,windowMs:15*60*1000,limit:10,skipSuccessfulRequests:true,handler:deny('Too many failed attempts. Please try again in 15 minutes.')});
// Account creation: 20 per hour per IP
exports.registerLimiter=rateLimit({...base,windowMs:60*60*1000,limit:20,handler:deny('Too many accounts created from this network. Please try again later.')});
// AI and upload routes (cost money / CPU): 40 per 10 minutes per user
exports.aiLimiter=rateLimit({...base,windowMs:10*60*1000,limit:40,keyGenerator:req=>'u'+(req.user?req.user.id:'anon'),handler:deny('You are sending requests too quickly. Please wait a few minutes.')});