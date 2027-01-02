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
