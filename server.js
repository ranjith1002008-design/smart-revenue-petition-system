const express=require('express'),crypto=require('crypto'),path=require('path'),{DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync(process.env.DB||path.join(__dirname,'data-v3.db'));
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE,name TEXT,role TEXT CHECK(role IN('admin','officer')),hash TEXT);
CREATE TABLE IF NOT EXISTS petitions(id INTEGER PRIMARY KEY,pno TEXT UNIQUE,name TEXT NOT NULL,phone TEXT NOT NULL,village TEXT,category TEXT,subject TEXT,description TEXT,status TEXT DEFAULT 'Received',officer INTEGER REFERENCES users(id),created TEXT,updated TEXT,due TEXT,disposed TEXT,email TEXT);
CREATE TABLE IF NOT EXISTS files(pid INTEGER PRIMARY KEY REFERENCES petitions(id),name TEXT,mime TEXT,data TEXT);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,pid INTEGER REFERENCES petitions(id),status TEXT,remark TEXT,public_note TEXT,actor TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS feedback(pid INTEGER PRIMARY KEY REFERENCES petitions(id),rating INTEGER,comment TEXT,at TEXT);
CREATE INDEX IF NOT EXISTS ix ON petitions(officer,status);`);
const S=['Received','Allocated','Under Enquiry','Action Taken','Disposed'],V=['Thuckalay','Kulasekharam','Kaliyakkavilai','Colachel','Marthandam','Thiruvattar'],C=['Land & Patta','Certificates','Pension','Water Supply','Encroachment'];
const now=()=>new Date().toISOString(),add=(d,n)=>new Date(+new Date(d)+n*864e5).toISOString(),SLA=+process.env.SLA_DAYS||30;
const hash=(p,s=crypto.randomBytes(16).toString('hex'))=>s+':'+crypto.scryptSync(p,s,32).toString('hex');
const ok=(p,h)=>crypto.timingSafeEqual(Buffer.from(hash(p,h.split(':')[0])),Buffer.from(h));
const hist=(pid,st,remark,note,actor,at=now())=>db.prepare('INSERT INTO history(pid,status,remark,public_note,actor,at)VALUES(?,?,?,?,?,?)').run(pid,st,remark,note,actor,at);
function create(b,at=now(),actor='citizen'){
 const y=at.slice(0,4),n=db.prepare('SELECT count(*) c FROM petitions WHERE pno LIKE ?').get(`KKR/${y}/%`).c+1,pno=`KKR/${y}/${String(n).padStart(6,'0')}`;
 const id=Number(db.prepare('INSERT INTO petitions(pno,name,phone,village,category,subject,description,created,updated,due)VALUES(?,?,?,?,?,?,?,?,?,?)').run(pno,b.name,b.phone,b.village,b.category,b.subject,b.description,at,at,add(at,SLA)).lastInsertRowid);
 hist(id,'Received','','Petition registered',actor,at);return{id,pno};}
const who=i=>['Arun','Priya','Karthik','Divya','Suresh','Lakshmi','Vignesh','Meena','Joseph','Mary','Abdul','Fathima','Selvam','Kavitha','Ramesh','Anitha','Murugan','Sangeetha','David','Revathi','Ganesh','Nisha','Prakash','Deepa','Manikandan','Shalini','Antony','Bhavani','Senthil','Jency'][i%30]+' '+'ARSMKPTVJN'[Math.floor(i/30)%10]+'.';
if(!db.prepare('SELECT 1 FROM users').get()){
 db.exec('BEGIN');
 const u=db.prepare('INSERT INTO users(username,name,role,hash)VALUES(?,?,?,?)');
 u.run('admin','Demo Admin','admin',hash('Admin@123'));
 for(let i=1;i<=6;i++)u.run('officer'+i,'Demo Officer '+i,'officer',hash('Officer@123'));
 for(let i=0;i<2700;i++){
  const age=Math.floor((2699-i)/30),at=add(now(),-age),c=C[i%5];
  const {id}=create({name:who(i),phone:'90000'+String(i).padStart(5,'0'),village:V[(i*7)%6],category:c,subject:c+' request (demo)',description:'Fictional demo petition.'},at,'seed');
  const stage=age>40?(i%11?4:2):Math.min(4,(i*13)%(Math.floor(age/7)+2));
  const off=stage?2+i%6:null,part=age*(.3+(i%5)/10);
  for(let s=1;s<=stage;s++)hist(id,S[s],'',S[s],'seed',add(at,part*s/stage));
  db.prepare('UPDATE petitions SET status=?,officer=?,updated=?,disposed=? WHERE id=?').run(S[stage],off,stage?add(at,part):at,stage==4?add(at,part):null,id);
  if(stage==4&&i%4==0)db.prepare('INSERT INTO feedback VALUES(?,?,?,?)').run(id,2+(i/4)%4,'Demo feedback',add(at,part));
 }
 const r=create({name:'Ranjith',phone:'7338858033',village:'Thuckalay',category:'Certificates',subject:'Community certificate request (demo)',description:'Demo petition.'},now(),'seed');
 db.prepare("UPDATE petitions SET status='Under Enquiry',officer=2 WHERE id=?").run(r.id);hist(r.id,'Under Enquiry','','Enquiry started','seed');
 db.exec('COMMIT');}
const view=p=>{const t=Date.now(),open=p.status!=='Disposed',left=Math.ceil((new Date(p.due)-t)/864e5),idle=Math.floor((t-new Date(p.updated))/864e5),why=[];let score=0;
 if(open){if(left<0){score+=5;why.push(`${-left} days past due date`)}else if(left<=5){score+=2;why.push(`due in ${left} days`)}
  if(idle>=10){score+=2;why.push(`no update for ${idle} days`)}if(!p.officer){score+=1;why.push('no officer assigned')}}
 return{...p,sla:!open?'Closed':left<0?'Overdue':left<=5?'Due soon':'On track',risk:!open?'-':score>=4?'High':score>=2?'Medium':'Low',why:why.join('; ')}};
const {send,live}=require('./notify'),otps=new Map();
const app=express(),sessions=new Map(),hits=new Map();
app.use(express.json({limit:'3mb'}));app.set('trust proxy',1);app.use(express.static(path.join(__dirname,'../frontend')));
const bad=(res,e,c=400)=>res.status(c).json({error:e});
const limit=(req,res,next)=>{const k=req.ip+req.path,t=Date.now(),a=(hits.get(k)||[]).filter(x=>t-x<6e4);a.push(t);hits.set(k,a);a.length>20?bad(res,'Too many attempts. Wait a minute.',429):next()};
const auth=(req,res,next)=>{const s=sessions.get(req.headers.authorization);if(!s||s.exp<Date.now())return bad(res,'Please log in',401);req.user=s.user;next()};
app.post('/api/otp',limit,async(req,res)=>{const{phone,email}=req.body||{};
 if(!/^[6-9]\d{9}$/.test(phone)||!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email))return bad(res,'Enter a valid mobile number and email.');
 const code=String(crypto.randomInt(100000,1000000));otps.set(phone,{code,email,exp:Date.now()+6e5,tries:0});
 const sent=await send(phone,email,`Petition portal verification code: ${code}. Valid for 10 minutes.`);
 if(live&&!sent)return bad(res,'Could not send the code. Try again.',502);
 res.json(live?{}:{demoCode:code})});
app.post('/api/petitions',limit,(req,res)=>{const b=req.body||{},o=otps.get(b.phone);
 if(!o||o.exp<Date.now()||++o.tries>5||o.code!==b.code)return bad(res,'Wrong or expired code.');
 let f=null;if(b.file){const d=String(b.file.data||''),h=Buffer.from(d.slice(0,8),'base64').toString('hex'),mime=h.startsWith('25504446')?'application/pdf':h.startsWith('ffd8ff')?'image/jpeg':h.startsWith('89504e47')?'image/png':null;
  if(!mime||d.length>2.8e6)return bad(res,'Attach a PDF, JPG or PNG under 2 MB.');f=[String(b.file.name).slice(0,100),mime,d]}
 if(!['name','subject','description'].every(k=>typeof b[k]==='string'&&b[k].trim()&&b[k].length<=2000)||!/^\d{10}$/.test(b.phone)||!V.includes(b.village)||!C.includes(b.category))return bad(res,'Fill every field and use a 10-digit phone number.');
 const dup=db.prepare("SELECT count(*) c FROM petitions WHERE phone=? AND category=? AND status!='Disposed'").get(b.phone,b.category).c;
 const r=create(b);otps.delete(b.phone);
 db.prepare('UPDATE petitions SET email=? WHERE id=?').run(o.email,r.id);if(f)db.prepare('INSERT INTO files VALUES(?,?,?,?)').run(r.id,...f);
 send(b.phone,o.email,`Your petition is received. ID: ${r.pno}`);res.json({...r,possibleDuplicates:dup})});
const verified=(req,res)=>{const p=db.prepare('SELECT * FROM petitions WHERE pno=?').get(String(req.body.pno||'').trim().toUpperCase());if(p&&p.phone.slice(-4)===req.body.last4)return p;bad(res,'No petition matches those details.',404)};
app.post('/api/track',limit,(req,res)=>{const p=verified(req,res);if(!p)return;
 res.json({subject:p.subject,status:p.status,timeline:db.prepare('SELECT status,public_note note,at FROM history WHERE pid=? ORDER BY at,id').all(p.id),rated:!!db.prepare('SELECT 1 FROM feedback WHERE pid=?').get(p.id)})});
app.post('/api/feedback',limit,(req,res)=>{const p=verified(req,res);if(!p)return;const r=+req.body.rating;
 if(p.status!=='Disposed'||!(Number.isInteger(r)&&r>=1&&r<=5))return bad(res,'Rate 1 to 5 after disposal.');
 try{db.prepare('INSERT INTO feedback VALUES(?,?,?,?)').run(p.id,r,String(req.body.comment||'').slice(0,500),now());res.json({ok:1})}catch{bad(res,'Feedback already submitted.')}});
app.post('/api/login',limit,(req,res)=>{const{username,password}=req.body||{},u=db.prepare('SELECT * FROM users WHERE username=?').get(String(username));
 if(!u||!ok(String(password),u.hash))return bad(res,'Wrong username or password.',401);
 const token=crypto.randomBytes(24).toString('hex'),user={id:u.id,name:u.name,role:u.role};sessions.set(token,{user,exp:Date.now()+288e5});res.json({token,user})});
app.post('/api/logout',auth,(req,res)=>{sessions.delete(req.headers.authorization);res.json({ok:1})});
const mine=u=>{const o=u.role==='officer';return db.prepare('SELECT * FROM petitions'+(o?' WHERE officer=?':'')+' ORDER BY created DESC').all(...(o?[u.id]:[])).map(view)};
app.get('/api/list',auth,(req,res)=>{const{q='',status='',sla='',page=1}=req.query;
 const r=mine(req.user).filter(p=>(!status||p.status===status)&&(!sla||p.sla===sla||p.risk===sla)&&[p.pno,p.name,p.village,p.subject].join(' ').toLowerCase().includes(String(q).toLowerCase()));
 res.json({total:r.length,rows:r.slice((page-1)*15,page*15)})});
app.get('/api/stats',auth,(req,res)=>{const all=mine(req.user),isA=req.user.role==='admin',done=all.filter(p=>p.disposed),days=p=>(new Date(p.disposed)-new Date(p.created))/864e5,avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
 const group=k=>all.reduce((o,p)=>(o[p[k]]=(o[p[k]]||0)+1,o),{});
 const fb=db.prepare('SELECT p.officer,f.rating FROM feedback f JOIN petitions p ON p.id=f.pid').all().filter(f=>isA||f.officer===req.user.id);
 const officers=db.prepare("SELECT id,name FROM users WHERE role='officer'").all().filter(o=>isA||o.id===req.user.id).map(o=>{const a=all.filter(p=>p.officer===o.id),d=a.filter(p=>p.disposed),ot=d.length?d.filter(p=>p.disposed<=p.due).length/d.length:0,rate=a.length?d.length/a.length:0,q=avg(fb.filter(f=>f.officer===o.id).map(f=>f.rating))/5;
  return{...o,assigned:a.length,done:d.length,pending:a.length-d.length,days:avg(d.map(days)).toFixed(1),onTime:Math.round(ot*100),score:Math.round(50*ot+30*rate+20*q)}}).sort((a,b)=>b.score-a.score);
 res.json({total:all.length,pending:all.length-done.length,enquiry:all.filter(p=>p.status==='Under Enquiry').length,disposed:done.length,overdue:all.filter(p=>p.sla==='Overdue').length,avgDays:avg(done.map(days)).toFixed(1),rating:avg(fb.map(f=>f.rating)).toFixed(1),status:group('status'),village:group('village'),category:group('category'),officers})});
const get=(req,res)=>{const p=db.prepare('SELECT * FROM petitions WHERE id=?').get(+req.params.id);if(p&&(req.user.role==='admin'||p.officer===req.user.id))return p;bad(res,'Not found',404)};
app.get('/api/p/:id',auth,(req,res)=>{const p=get(req,res);if(p)res.json({...view(p),file:db.prepare('SELECT name,mime,data FROM files WHERE pid=?').get(p.id),timeline:db.prepare('SELECT * FROM history WHERE pid=? ORDER BY at,id').all(p.id)})});
app.post('/api/p/:id/assign',auth,(req,res)=>{if(req.user.role!=='admin')return bad(res,'Admin only',403);const p=get(req,res);if(!p)return;const o=db.prepare("SELECT * FROM users WHERE id=? AND role='officer'").get(+req.body.officer);
 if(!o||p.status==='Disposed')return bad(res,'Choose an officer for an open petition.');
 const st=p.status==='Received'?'Allocated':p.status;db.prepare('UPDATE petitions SET officer=?,status=?,updated=? WHERE id=?').run(o.id,st,now(),p.id);hist(p.id,st,'Assigned to '+o.name,'Assigned to an officer',req.user.name);if(p.email)send(p.phone,p.email,`Petition ${p.pno} has been assigned to an officer.`);res.json({ok:1})});
app.post('/api/p/:id/status',auth,(req,res)=>{const p=get(req,res);if(!p)return;const{status,remark='',note=''}=req.body,i=S.indexOf(status);
 if(!p.officer||p.status==='Disposed'||i<2||i<S.indexOf(p.status)||!String(remark).trim())return bad(res,'Assign first, move forward only, and add a remark.');
 db.prepare('UPDATE petitions SET status=?,updated=?,disposed=? WHERE id=?').run(status,now(),i===4?now():null,p.id);hist(p.id,status,String(remark).slice(0,1000),String(note).slice(0,500),req.user.name);if(p.email)send(p.phone,p.email,`Petition ${p.pno} status: ${status}. ${String(note).slice(0,100)}`);res.json({ok:1})});
app.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
