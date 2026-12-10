import { useCallback, useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { localDateString } from '../../domain/date'

export interface LocalReminder { id:string; title:string; body:string; date:string; kind:'due'|'budget'|'backup' }
export type ReminderLeadDays = 0 | 1 | 3 | 7
export const REMINDER_LEAD_OPTIONS: ReminderLeadDays[] = [0, 1, 3, 7]
export function getReminderScheduleDate(date:string, daysBefore:ReminderLeadDays, time:string):Date {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new TypeError('Hatırlatma tarihi veya saati geçersiz.')
 const [year,month,day]=date.split('-').map(Number)
 const [hour,minute]=time.split(':').map(Number)
 const original=new Date(Date.UTC(year,month-1,day,12))
 if(original.getUTCFullYear()!==year||original.getUTCMonth()!==month-1||original.getUTCDate()!==day)throw new TypeError('Hatırlatma tarihi geçersiz.')
 const target=new Date(Date.UTC(year,month-1,day-daysBefore,12))
 return new Date(target.getUTCFullYear(),target.getUTCMonth(),target.getUTCDate(),hour,minute,0,0)
}
function notificationId(value:string):number{
 let hash=0
 for(let index=0;index<value.length;index++)hash=(Math.imul(hash,31)+value.charCodeAt(index))|0
 return 81000000+(Math.abs(hash)%900000)
}
export function useLocalReminders(reminders:LocalReminder[],budgetWarnings:string[]){
 const [enabled,setEnabled]=useState(()=>typeof localStorage!=='undefined'&&localStorage.getItem('compound.local-reminders')==='enabled')
 const [status,setStatus]=useState('Kapalı')
 const [daysBefore,setDaysBefore]=useState<ReminderLeadDays>(()=>{const value=Number(typeof localStorage!=='undefined'?localStorage.getItem('compound.reminder-days-before')??'1':'1');return REMINDER_LEAD_OPTIONS.includes(value as ReminderLeadDays)?value as ReminderLeadDays:1})
 const [reminderTime,setReminderTime]=useState(()=>{const value=typeof localStorage!=='undefined'?localStorage.getItem('compound.reminder-time')??'09:00':'09:00';return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)?value:'09:00'})
 const updateDaysBefore=useCallback((value:ReminderLeadDays)=>{setDaysBefore(value);localStorage.setItem('compound.reminder-days-before',String(value))},[])
 const updateReminderTime=useCallback((value:string)=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return;setReminderTime(value);localStorage.setItem('compound.reminder-time',value)},[])
 const inAppReminders=useMemo(()=>{const today=localDateString();const through=localDateString(new Date(Date.now()+7*86400000));return reminders.map(item=>({...item,date:item.kind==='due'?localDateString(getReminderScheduleDate(item.date,daysBefore,reminderTime)):item.date})).filter(item=>item.date>=today&&item.date<=through).sort((a,b)=>a.date.localeCompare(b.date))},[reminders,daysBefore,reminderTime])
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
    const queue=reminders.filter(item=>item.date>=today).map(item=>({id:notificationId(item.id),title:item.title,body:item.body,schedule:{at:getReminderScheduleDate(item.date,item.kind==='due'?daysBefore:0,reminderTime)}})).filter(item=>item.schedule.at.getTime()>now.getTime())
    for(const warning of budgetWarnings.slice(0,5))queue.push({id:notificationId('budget:'+warning),title:'COMPOUND · Bütçe uyarısı',body:warning,schedule:{at:new Date(Date.now()+60_000)}})
    if(!cancelled&&queue.length)await LocalNotifications.schedule({notifications:queue.slice(0,60)})
    if(!cancelled)setStatus('Android bildirimleri açık')
   }catch(error){if(!cancelled)setStatus(error instanceof Error?'Bildirimler ayarlanamadı: '+error.message:'Bildirimler ayarlanamadı')}
  })()
  return()=>{cancelled=true}
 },[enabled,reminders,budgetWarnings,daysBefore,reminderTime])
 return {enabled,status,enable,disable,inAppReminders,daysBefore,reminderTime,updateDaysBefore,updateReminderTime}
}
