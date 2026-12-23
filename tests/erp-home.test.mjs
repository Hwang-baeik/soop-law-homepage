import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import ts from "typescript";

async function compile(file) {
  return ts.transpileModule(await fs.readFile(new URL("../lib/"+file+".ts", import.meta.url),"utf8"), {
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
  }).outputText;
}
const url = s => "data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const {dashboard, firms, records} = await import(url((await compile("erp-home")).replace("./term-notices",url(await compile("term-notices")))));
const today="2026-12-23";
const row={company_id:"a",company_name:"A",target_date:today,source_type:"officer",title:"이사"};
const event={...row,kind:"officer",target_day:today,created_at:"2026-12-16T01:00:00Z"};
const lists=(events=[],rows=[row])=>dashboard({rows,events},today).lists;

test("separate AGM reminders and rights, group officers and include day 45",()=>{
 const data=lists([], [row,row,{...row,target_date:"2027-02-06"},{...row,target_date:"2027-02-07"},
 {...row,target_date:null,reminder_date:today},{...row,target_date:null,reminder_date:"2027-01-01"},
 {...row,source_type:"term_item"}]);
 assert.equal(firms(data[1]),1);
 assert.equal(records(data[1]),3);
 assert.deepEqual([2,3,4,9].map(i=>data[i].length),[1,1,1,1]);
});
test("follow up seven days after mail, preserve manual dates and closed states",()=>{
 const mail={...event,stage:"mail"};
 assert.equal(lists([mail])[6].length,1);
 assert.equal(lists([mail,{...event,stage:"waiting",next_date:"2026-12-24"}])[5].length,0);
 assert.equal(lists([mail,{...event,stage:"closed"}])[5].length,0);
 assert.equal(lists([{...event,stage:"contacted",next_date:today}],[])[6].length,1);
});
test("one win per case even after source updates, using first win date in Seoul",()=>{
 const won={...event,stage:"won"};
 assert.equal(lists([won,won],[])[8].length,1);
 assert.equal(lists([won,{...won,created_at:"2026-11-30T14:59:59Z"}])[8].length,0);
 assert.equal(lists([won,{...won,created_at:"2026-11-30T15:00:00Z"}])[8].length,1);
 assert.equal(lists([{...won,stage:"open"},won])[8].length,0);
});
