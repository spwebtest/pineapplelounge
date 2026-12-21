export function pick(last, count, random=Math.random) {
  const options=Array.from({length:count},(_,i)=>i).filter(i=>i!==last);
  return options[Math.floor(random()*options.length)];
}
// Offer one random UK day per four-day block, with a gap between blocks.
export function suggestion(now,seed) {
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(now);
  const d=Object.fromEntries(day.map(p=>[p.type,p.value]));
  const n=Date.UTC(+d.year,+d.month-1,+d.day)/86400000;
  const offset=Math.floor(Math.abs(Math.sin(Math.floor(n/4)+seed)*10000)%3);
  return n%4===offset;
}
