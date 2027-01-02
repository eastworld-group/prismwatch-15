import {test,expect} from '@playwright/test';
import {open, own, kit, settled, tap, lost, outside} from './help';
for (const width of [390,320]) test('first pass compact screens '+width,async({page})=>{
 test.setTimeout(180000);
 await page.setViewportSize({width,height:width===390?844:568});
 const errors=await open(page);
 const k=kit('rook',4);
 await own(page,{...k,runs:32,coins:1100,bag:{...k.bag,'rook-0:4':2,'rook-1:3':1}});
 const snap=async(name:string)=>{
  await settled(page);
  await page.screenshot({path:'shots/'+(process.env['REVIEW']??'after')+'-'+width+'-'+name+'.png'});
  expect.soft(await outside(page),name).toEqual([]);
 };
 await settled(page);
 await tap(page,'tab-rewards');await tap(page,'page-goals');await snap('missions');
 await tap(page,'tab-rusty');await tap(page,'page-robots');await snap('crew');
 await tap(page,'page-wall');await snap('wall');
 await tap(page,'page-items');await tap(page,'slot-gun');await snap('weapons');
 await page.locator('.pm-sheet .pm-close').tap();await settled(page);
 await lost(page);await page.waitForTimeout(2000);await snap('report');
 expect(errors).toEqual([]);
});

test('old Android preferences cannot shake or vibrate during a boss warning',async({page},info)=>{
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'vibrate',{configurable:true,writable:true,value:()=>{
    document.documentElement.dataset['vibrated']='yes'; return true;
  }});
 });
 const errors=await open(page);
 await page.evaluate(()=>{
  const {session,meta}=window;
  meta.act({kind:'settings',settings:{steady:false,vibration:true,shake:true}});
  session.actions.setPaused(false);
  session.actions.setSpeed(4);
  Object.assign(session.state,{wave:15,waveTick:0});
 });
 await page.waitForFunction(()=>window.session.state.boss?.duel);
 await page.waitForTimeout(390);
 const during=await page.evaluate(()=>window.session.state.waveTick);
 expect(during).toBeLessThan(5);
 await page.screenshot({path:'shots/'+info.project.name+'-warning.png'});
 await page.waitForFunction(()=>!!window.session.state.boss?.attack);
 await expect(page.locator('html')).not.toHaveAttribute('data-vibrated','yes');
 expect(errors).toEqual([]);
});

test('Home play after the first loss always opens starter selection',async({page})=>{
 const errors=await open(page);
 await lost(page);
 await settled(page); // Results guard against carry-over taps for 450 ms.
 await page.locator('.pm-results .pm-ways').getByRole('button',{name:'Home',exact:true}).tap();
 await settled(page);
 await tap(page,'play');
 await expect(page.locator('.pm-choices .pm-first-card')).toHaveCount(3);
 expect(errors).toEqual([]);
});
