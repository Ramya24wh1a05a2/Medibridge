// Shared upload settings: PDF, PNG or JPG up to 10 MB, saved with a random name
const multer=require('multer'),crypto=require('crypto'),path=require('path');
const OK={'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'};
module.exports=multer({
  storage:multer.diskStorage({destination:path.join(__dirname,'../../uploads'),filename:(q,f,cb)=>cb(null,crypto.randomBytes(16).toString('hex')+(OK[f.mimetype]||''))}),
  limits:{fileSize:10*1024*1024},
  fileFilter:(q,f,cb)=>OK[f.mimetype]?cb(null,true):cb(Object.assign(new Error('Only PDF, PNG or JPG files are allowed'),{status:400}))
});
