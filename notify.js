const {TWILIO_SID:sid,TWILIO_TOKEN:tok,TWILIO_FROM:from,GMAIL_USER:user,GMAIL_APP_PASSWORD:pass}=process.env;
const mail=user&&pass?require('nodemailer').createTransport({service:'gmail',auth:{user,pass}}):null,sms=sid&&tok&&from;
async function send(phone,email,text){
 const jobs=[];
 if(sms)jobs.push(fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(sid+':'+tok).toString('base64')},body:new URLSearchParams({To:'+91'+phone,From:from,Body:text})}).then(r=>{if(!r.ok)throw Error('SMS failed: '+r.status)}));
 if(mail)jobs.push(mail.sendMail({from:user,to:email,subject:'Petition update',text}));
 const r=await Promise.allSettled(jobs);r.forEach(x=>x.reason&&console.error(x.reason.message));
 return r.some(x=>x.status==='fulfilled');}
module.exports={send,live:!!(sms||mail)};
