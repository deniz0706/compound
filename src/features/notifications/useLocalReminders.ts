import { useCallback, useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { localDateString } from '../../domain/date'

export interface LocalReminder { id:string; title:string; body:string; date:string; kind:'due'|'budget'|'backup' }
function notificationId(value:string):number{
 let hash=0
 for(let index=0;index<value.length;index++)hash=(Math.imul(hash,31)+value.charCodeAt(index))|0
 return 81000000+(Math.abs(hash)%900000)
}
function atNine(date:string):Date{
 const [year,month,day]=date.split('-').map(Number)
 return new Date(year,month-1,day,9,0,0,0)
}
export function useLocalReminders(reminders:LocalReminder[],budgetWarnings:string[]){
 const [enabled,setEnabled]=useState(()=>typeof localStorage!=='undefined'&&localStorage.getItem('compound.local-reminders')==='enabled')
 const [status,setStatus]=useState('Kapalı')
 const inAppReminders=useMemo(()=>reminders.filter(item=>item.date<=localDateString(new Date(Date.now()+7*86400000))).sort((a,b)=>a.date.localeCompare(b.date)),[reminders])
 const enable=useCallback(async()=>{
  if(!Capacitor.isNativePlatform()){setStatus('PWA: uygulama içi hatırlatmalar');return}
  const permission=await LocalNotifications.checkPermissions()
  const granted=permission.display==='granted'?permission:await LocalNotifications.requestPermissions()
  if(granted.display!=='granted'){setStatus('Bildirim izni verilmedi');return}
  localStorage.setItem('compound.local-reminders','enabled')
  setEnabled(true);setStatus('Android bildirimleri açık')
 },[])
 const disable=useCallback(async()=>{
  if(Capacitor.isNativePlatform()){
   const pending=await LocalNotifications.getPending()
   const owned=pending.notifications.filter(item=>item.id>=81000000&&item.id<81900000)
   if(owned.length)await LocalNotifications.cancel({notifications:owned.map(item=>({id:item.id}))})
  }
  localStorage.removeItem('compound.local-reminders');setEnabled(false);setStatus('Kapalı')
 },[])
 useEffect(()=>{
  if(!enabled||!Capacitor.isNativePlatform())return
  let cancelled=false
  void (async()=>{
   try{
    const permission=await LocalNotifications.checkPermissions()
    if(permission.display!=='granted'){setStatus('Bildirim izni kapalı');return}
    const now=new Date(),today=localDateString(now)
    const pending=await LocalNotifications.getPending()
    const owned=pending.notifications.filter(item=>item.id>=81000000&&item.id<81900000)
    if(owned.length)await LocalNotifications.cancel({notifications:owned.map(item=>({id:item.id}))})
    const queue=reminders.filter(item=>item.date>=today).map(item=>({id:notificationId(item.id),title:item.title,body:item.body,schedule:{at:atNine(item.date)}})).filter(item=>item.schedule.at.getTime()>now.getTime())
    for(const warning of budgetWarnings.slice(0,5))queue.push({id:notificationId('budget:'+warning),title:'COMPOUND · Bütçe uyarısı',body:warning,schedule:{at:new Date(Date.now()+60_000)}})
    const nextMonth=new Date(now.getFullYear(),now.getMonth()+1,1,10,0,0,0)
    queue.push({id:notificationId('backup:'+localDateString(nextMonth)),title:'COMPOUND · Yedek hatırlatması',body:'Finansal verilerinin güncel bir yedeğini almayı unutma.',schedule:{at:nextMonth}})
    if(!cancelled&&queue.length)await LocalNotifications.schedule({notifications:queue.slice(0,60)})
    if(!cancelled)setStatus('Android bildirimleri açık')
   }catch(error){if(!cancelled)setStatus(error instanceof Error?'Bildirimler ayarlanamadı: '+error.message:'Bildirimler ayarlanamadı')}
  })()
  return()=>{cancelled=true}
 },[enabled,reminders,budgetWarnings])
 return {enabled,status,enable,disable,inAppReminders}
}
