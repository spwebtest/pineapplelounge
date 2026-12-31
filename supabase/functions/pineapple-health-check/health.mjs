// The owner RPC authorizes every check before the bot token is used.
// No client-selected URLs, Telegram methods, chat IDs or message bodies.
const project='https://gbmsovbnvokdqxvihyek.supabase.co';
const webhook=project+'/functions/v1/pineapple-telegram-bot';
const origins=new Set(['https://thepineapplelounge.co.uk','https://www.thepineapplelounge.co.uk']);
const required=['message','callback_query','poll','poll_answer'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const result=(id,label,state,detail)=>({id,label,state,detail});

function databaseChecks(data){
  const {clocks:c,artwork:a,alerts:n}=data;
  const schedules=(state,detail)=>result('schedules','Bot Hub schedules',state,detail);
  const artwork=(state,detail)=>result('artwork','Theme & command media',state,detail);
  const delivery=(state,detail)=>result('delivery','Bot Hub deliveries',state,detail);
  return [
    result('database','Website database','ok','Owner access and database connection confirmed.'),
    !c||!count(c.total)||!c.total||!count(c.paused)||!count(c.missing)||c.paused+c.missing>c.total
      ?schedules('unknown','Couldn’t read schedule settings.')
      :schedules(c.missing?'error':c.paused?'review':'ok',
        (c.total-c.missing-c.paused)+' of '+c.total+' clocks enabled. '+(c.missing?c.missing+' missing. ':'')+
        (c.paused?c.paused+' paused. ':'')+'Enabled clocks still need approved bookings.'),
    !a||!count(a.total)||!count(a.ready)||!count(a.missing)||a.missing>a.total
      ?artwork('unknown','Couldn’t check the saved files.')
      :artwork(a.missing||!a.ready?'review':'ok',a.ready+' ready themes. '+a.missing+' of '+a.total+
         ' file references need checking. Covers ready theme artwork, seven days of approved photo bookings and enabled command attachments.'),
    !count(n)?delivery('unknown','Couldn’t check recent delivery alerts.')
      :delivery(n?'review':'ok',n?n+' delivery '+(n===1?'alert':'alerts')+'. Check the test topics before retrying.':'No current delivery alerts in the Bot Hub database.')
  ];
}

async function telegramChecks(token,fetcher,now){
  const bot=(state,detail)=>result('telegram','Telegram bot',state,detail);
  const hook=(state,detail)=>result('webhook','Telegram connection',state,detail);
  if(!token)return [bot('error','The bot token is unavailable.'),hook('unknown','Connection check skipped.')];
  async function read(method){
    try{
      const r=await fetcher('https://api.telegram.org/bot'+token+'/'+method,
        {method:'GET',redirect:'error',signal:AbortSignal.timeout(4500)});
      if(!r.ok)return r.status===401||r.status===404?false:null;
      const body=await r.json();
      return body?.ok===true?body.result:null;
    }catch{return null;}
  }
  const [me,info]=await Promise.all([read('getMe'),read('getWebhookInfo')]);
  const identity=me===false?bot('error','Telegram did not recognise the bot token.'):
    !me?bot('unknown','Telegram did not confirm the bot identity.'):
    me.is_bot!==true||String(me.id)!==token.split(':')[0]||String(me.username).toLowerCase()!=='pineappleloungebot'
      ?bot('error','Telegram returned a different bot identity.')
      :bot('ok','Telegram confirmed @PineappleLoungeBot.');
  let status;
  if(!info||typeof info.url!=='string'||!count(info.pending_update_count)){
    status=hook('unknown','Couldn’t confirm incoming message delivery.');
  }else if(info.url!==webhook){
    status=hook('error',info.url?'Telegram points to a different webhook.':'No Telegram webhook is registered.');
  }else if(info.allowed_updates!=null&&(!Array.isArray(info.allowed_updates)||
    (info.allowed_updates.length&&!required.every(t=>info.allowed_updates.includes(t))))){
    status=hook('error','The webhook is missing required chat, button or poll updates.');
  }else{
    const pending=info.pending_update_count;
    const recent=[info.last_error_date,info.last_synchronization_error_date].some(t=>count(t)&&t>0&&t*1000>now-86400000);
    status=hook(recent||pending?'review':'ok','Webhook matches. '+pending+' incoming updates waiting.'+
      (recent?' Telegram recorded an error in the last 24 hours.':''));
  }
  return [identity,status];
}

export function createHealthHandler(env,fetcher=fetch){
  return async req=>{
    const origin=req.headers.get('origin');
    const headers={'Cache-Control':'no-store',Vary:'Origin',
      'Access-Control-Allow-Headers':'authorization, apikey, content-type',
      'Access-Control-Allow-Methods':'POST, OPTIONS'};
    const reply=(status,body={ok:false})=>Response.json(body,{status,headers});
    if(origin&&!origins.has(origin))return reply(403);
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(req.method!=='POST')return reply(405);
    const auth=req.headers.get('authorization'),apikey=req.headers.get('apikey');
    if(!auth||!/^Bearer [A-Za-z0-9._~-]+$/i.test(auth)||!apikey)return reply(401);
    if(env('SUPABASE_URL')!==project)return reply(503);
    try{
      if((await req.text()).trim()!=='{}')return reply(400);
      // PostgREST validates the incoming session and the private function
      // checks the same owner identity as Command Manager. Fail closed.
      const response=await fetcher(project+'/rest/v1/rpc/pine_health_status_v1',{
        method:'POST',headers:{Authorization:auth,apikey,'Content-Type':'application/json'},
        body:'{}',redirect:'error',signal:AbortSignal.timeout(7000)
      });
      if(!response.ok)return reply([401,403].includes(response.status)?response.status:503);
      const data=await response.json();
      if(data?.ok!==true||typeof data.checkedAt!=='string'||!Number.isFinite(Date.parse(data.checkedAt)))return reply(503);
      const [db,...checks]=databaseChecks(data);
      const tg=await telegramChecks(env('TELEGRAM_BOT_TOKEN'),fetcher,Date.parse(data.checkedAt));
      return reply(200,{ok:true,checkedAt:data.checkedAt,checks:[db,...tg,...checks]});
    }catch{return reply(503);}
  };
}
