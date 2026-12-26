// Normalise only for comparison. Keep the original spelling, emoji and spacing
// in the actual greeting, labels and private answers.
const comparable=value=>String(value??'').normalize('NFKC')
  .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu,'')
  .replace(/[\p{Cc}\s]+/gu,' ').trim().toLocaleLowerCase('en-GB');

export const visibleText=value=>comparable(value).length>0;

export function reviewText({messages,faq}){
  const issues=[];
  messages.forEach((text,i)=>{
    if(text.split('{name}').length!==2){
      issues.push({field:'greeting',i,text:'Use {name} exactly once in message '+(i+1)+'.'});
    }else if(text.length>650){
      issues.push({field:'greeting',i,text:'Shorten message '+(i+1)+' to 650 characters.'});
    }
  });
  const seen=new Map();
  faq.forEach(({label,answer},i)=>{
    const button=comparable(label),number=i+1;
    if(!button||label.length>32){
      issues.push({field:'faqLabel',i,text:'Give question '+number+' a visible button label of up to 32 characters.'});
    }else if(seen.has(button)){
      // A wording warning never prevents the owner from turning features off.
      issues.push({field:'faqLabel',i,warning:true,
        text:'Questions '+seen.get(button)+' and '+number+' have the same button label.'});
    }else seen.set(button,number);
    if(!visibleText(answer)||answer.length>200){
      issues.push({field:'faqAnswer',i,text:'Add a private answer of up to 200 characters for question '+number+'.'});
    }
  });
  return issues;
}
