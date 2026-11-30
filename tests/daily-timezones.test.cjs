const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const source=path.join(__dirname,'..','daily.js');
for(const timezone of ['Asia/Jakarta','America/New_York','America/Los_Angeles','Europe/London','Asia/Kolkata','Pacific/Kiritimati']) {
 test('00:00 UTC global synchronized reset and calendar streak in '+timezone,()=>{
  execFileSync(process.execPath,['-e',`
   const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
   const c=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);const D=c.window.DailyGame;
   for(const [year,month,date] of [[2026,10,3],[2026,2,8],[2026,10,1],[2027,0,1],[2028,2,1]]) {
    const at=new Date(Date.UTC(year,month,date,0,0,0));
    const before=new Date(at.getTime()-1000);
    const label=year+'-'+String(month+1).padStart(2,'0')+'-'+String(date).padStart(2,'0');
    assert.equal(D.day(before),D.previous(label));assert.equal(D.day(at),label);
    assert.equal(D.nextReset(before).getTime(),at.getTime());
    const tomorrow=new Date(Date.UTC(year,month,date+1,0,0,0));assert.equal(D.nextReset(at).getTime(),tomorrow.getTime());
    assert.equal(D.remaining(new Date(at.getTime()-30*60*1000)),'0h 30m');
    assert.equal(D.streak([D.previous(label),label],label).current,2);
   }
  `,source],{env:{...process.env,TZ:timezone},stdio:'pipe'});
 });
}
test('Global 00:00 UTC reset stays synchronized across DST transitions and timezones',()=>{
 execFileSync(process.execPath,['-e',`
  const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
  const c=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);const D=c.window.DailyGame;
  assert.equal(D.remaining(new Date('2026-03-08T00:00:00Z')),'24h 0m');
  assert.equal(D.remaining(new Date('2026-11-01T00:00:00Z')),'24h 0m');
  assert.equal(D.day(new Date('2026-11-02T23:59:59Z')),'2026-11-02');
  assert.equal(D.day(new Date('2026-11-03T00:00:00Z')),'2026-11-03');
 `,source],{env:{...process.env,TZ:'America/New_York'},stdio:'pipe'});
});
