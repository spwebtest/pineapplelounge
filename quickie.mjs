// Keep the public question and host answer separate.
export const cards = [
 ['Emoji film','🐀 👨‍🍳 🇫🇷','Ratatouille'],
 ['Emoji film','👴 🎈 🏠','Up'],
 ['Emoji film','🚌 💣 5️⃣0️⃣','Speed'],
 ['Missing letters','Scottish place · S _ I _ L _ N _','Stirling'],
 ['Missing letters','Scottish place · K _ L _ A _ N _ C _','Kilmarnock'],
 ['One word','Which word goes before cake, suit and wish?','Birthday'],
 ['One word','Which word goes after sun, moon and traffic?','Light'],
 ['One word','Which word goes before room, work and mate?','Class (classroom, classwork, classmate)'],
 ['Quick maths','I double a number, add 6 and get 32. What was the number?','13'],
 ['Quick maths','A pineapple and a melon cost £5. The melon costs £1 more. How much is the pineapple?','£2'],
 ['Wrong ’un','Which one breaks the pattern? 3, 6, 12, 24, 46, 96','46 — it should be 48.'],
 ['Scramble','Unscramble the Scottish city · B E E D R A N E','Aberdeen'],
 ['Scramble','Unscramble the fruit · P E N P A L I P E','Pineapple'],
 ['Quick maths','You pass the runner in second place. Where are you now?','Second'],
 ['Connections','What links a piano, a map and a padlock?','Keys'],
 ['Connections','What links a river, a cave and a face?','A mouth.']
];
export function pick(last, random=Math.random) {
  const options=cards.map((_,i)=>i).filter(i=>i!==last);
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
