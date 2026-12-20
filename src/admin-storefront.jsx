import React, {useState} from 'react'
import {ArrowUp,ArrowDown,Trash2,Plus,ImagePlus,Save,PanelsTopLeft,MessagesSquare,FileText,Globe,Phone} from 'lucide-react'
import {heroStyles,storefrontTargets} from '../shared/storefront'
import {useCatalog} from './commerce-context'
import {readImageFile} from './print-api'
import {trpc} from './trpc'
import {fa} from './data'
import {SkeletonMark} from './loading-state';
import './storefront.css'

function Field({label,value,onChange,limit,rows,required=false,url=false}){
  const Control=rows?'textarea':'input'
  return <label className="sf-field">{label}<Control value={value} onChange={e=>onChange(e.target.value)} required={required} maxLength={limit} rows={rows} type={rows?undefined:url?'url':'text'} dir={url?'ltr':undefined} pattern={url?'https://.+':undefined}/></label>
}

function Section({icon:Icon,title,children,count,initiallyOpen=false}){
  return <details className="sf-section" open={initiallyOpen}><summary><Icon size={20}/>{title}{count!=null&&<b>{fa(count)}</b>}</summary><div>{children}</div></details>
}

export function StorefrontEditor({initial,refresh}){
 const [form,setForm]=useState(initial)
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const catalog=useCatalog()
 const options=storefrontTargets({...catalog,storefront:form})
 function change(key,value){
   setForm(old=>({...old,[key]:value}))
   setMessage('')
   setError('')
 }
 function field(key,label,limit,rows,required=false){
   return <Field label={label} value={form[key]} onChange={v=>change(key,v)} limit={limit} rows={rows} required={required}/>
 }
 function photo(label,value,onChange,required=false){
   async function upload(e){
     const file=e.target.files?.[0]
     e.target.value=''
     if(!file)return
     setBusy(true)
     setError('')
     setMessage('')
     try {
       if(file.size>5*1024*1024)throw Error('حداکثر حجم عکس ۵ مگابایت است.')
       const {url}=await trpc.admin.media.mutate({image:await readImageFile(file)})
       onChange(url)
     }catch(err){setError(err.message)}finally{setBusy(false)}
   }
   return <div className="sf-image">
     {value?<img src={value} alt={label}/>:<ImagePlus size={30}/>}
     <label className="sf-field">{label}<input type="file" accept="image/png,image/webp,image/jpeg" required={required&&!value} onChange={upload}/></label>
     {value&&<button type="button" className="sf-action" aria-label={'حذف '+label} onClick={()=>onChange('')}><Trash2 size={17}/></button>}
   </div>
 }
 function list(key,title,blank,max,render){
   const rows=form[key]
   function move(i,delta){
     const next=rows.slice()
     next.splice(i+delta,0,next.splice(i,1)[0])
     change(key,next)
   }
   return <>
    {rows.map((entry,i)=><div className="sf-row" key={i}>
     <div className="sf-tools"><strong>{title} {fa(i+1)}</strong>
     <button type="button" className="sf-action" aria-label="انتقال به بالا" disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={17}/></button>
     <button type="button" className="sf-action" aria-label="انتقال به پایین" disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={17}/></button>
     <button type="button" className="sf-action" aria-label={'حذف '+title} onClick={()=>change(key,rows.filter((_,index)=>index!==i))}><Trash2 size={17}/></button></div>
     {render(entry,(name)=>value=>change(key,rows.map((r,index)=>index===i?{...r,[name]:value}:r)))}
    </div>)}
    {rows.length<max&&<button type="button" className="text-link" onClick={()=>change(key,[...rows,blank])}><Plus size={16}/>افزودن {title}</button>}
   </>
 }
 async function submit(e){
   e.preventDefault()
   if(busy)return
   setBusy(true)
   setMessage('')
   setError('')
   try{
    const saved=await trpc.admin.saveStorefront.mutate(form)
    setForm(saved)
    await refresh()
    setMessage('تغییرات ویترین ذخیره شد.')
   }catch(err){setError(err.message)}finally{setBusy(false)}
 }
 return <form className="commerce-card storefront-editor" onSubmit={submit} onInvalidCapture={e=>{const panel=e.target.closest('details');if(panel)panel.open=true}}>
  <h2>ویترین و صفحات</h2>
  <p>با خالی گذاشتن هر بخش، محتوای آن در سایت نمایش داده نمی‌شود.</p>
  <fieldset disabled={busy}>
   <Section title="صفحهٔ اصلی" icon={PanelsTopLeft} initiallyOpen>
    {field('announcement','پیام بالای سایت',160)}
    {field('homeTitle','عنوان صفحهٔ اصلی بدون بنر',100,undefined,true)}
    {field('shopIntro','معرفی کوتاه فروشگاه',240,2)}
    {field('footer','متن پایین سایت',220,2)}
    {photo('نشان فروشگاه',form.logo,v=>change('logo',v))}
    <h3>هیروی صفحهٔ اصلی</h3>
    <fieldset className="sf-hero-styles">
     <legend>سبک نمایش بنر</legend>
     {Object.entries(heroStyles).map(([id,label])=><label key={id} className={form.heroStyle===id?'selected':''}>
       <input type="radio" name="heroStyle" value={id} checked={form.heroStyle===id} onChange={()=>change('heroStyle',id)}/>
       <span className={`sf-hero-sample sf-hero-sample--${id}`} aria-hidden="true"><i/><b/></span>
       <span>{label}</span>
     </label>)}
    </fieldset>
    {field('heroEyebrow','متن بالای عنوان بنر',60)}
    <p>اگر بنری نگذاری، محصولات انتخاب‌شده برای خانه نمایش داده می‌شوند. بنر مقصد منتشرنشده در سایت پنهان می‌ماند.</p>
    {list('slides','بنر',{title:'',description:'',label:'',image:'',href:'/shop/'},12,(entry,bind)=><>
      {photo('تصویر بنر',entry.image,bind('image'),true)}
      <Field label="عنوان بنر" required limit={70} value={entry.title} onChange={bind('title')}/>
      <Field label="توضیحات بنر" rows={2} limit={250} value={entry.description} onChange={bind('description')}/>
      <div className="sf-pair"><Field label="متن دکمه" limit={50} value={entry.label} onChange={bind('label')}/>
      <label className="sf-field">مقصد دکمه<select value={entry.href} onChange={e=>bind('href')(e.target.value)}>
       {!options.some(([path])=>entry.href===path)&&<option value={entry.href}>مقصد غیرفعال</option>}
       {options.map(([path,label])=><option key={path} value={path}>{label}</option>)}
      </select></label></div>
    </>)}
   </Section>
   <Section title="عنوان بخش‌های خانه و دفترچه" icon={FileText}>
    {field('categoriesTitle','عنوان دسته‌ها در خانه',100,undefined,true)}
    {field('productsTitle','عنوان محصولات در خانه',100,undefined,true)}
    {field('homeReviewsTitle','عنوان نظر خریداران در خانه',100,undefined,true)}
    {field('homeFaqTitle','عنوان سؤال‌های پرتکرار در خانه',100,undefined,true)}
    {field('homeJournalTitle','عنوان نوشته‌ها در خانه',100,undefined,true)}
    {field('journalTitle','عنوان صفحهٔ دفترچه',100,undefined,true)}
    {field('journalIntro','معرفی صفحهٔ دفترچه',400,3)}
   </Section>
   <Section title="دربارهٔ فروشگاه و قوانین" icon={FileText}>
    {field('storyTitle','عنوان صفحهٔ دربارهٔ ما',100)}
    {field('about','متن دربارهٔ ما، با نمایش سطر اول در خانه',12000,6)}
    {photo('تصویر دربارهٔ ما',form.aboutImage,v=>change('aboutImage',v))}
    {field('terms','قوانین و مقررات',25000,7)}
   </Section>
   <Section title="ارتباط و شبکه‌های اجتماعی" icon={Phone} count={form.links.length}>
    {field('contact','اطلاعات تماس',3000,4)}
    {list('links','پیوند',{title:'',href:''},16,(entry,bind)=><div className="sf-pair">
      <Field label="عنوان پیوند" required limit={60} value={entry.title} onChange={bind('title')}/>
      <Field label="نشانی کامل با https://" required url limit={500} value={entry.href} onChange={bind('href')}/>
    </div>)}
   </Section>
   <Section title="سؤال‌های پرتکرار" icon={MessagesSquare} count={form.faqs.length}>
    {list('faqs','سؤال',{question:'',answer:''},60,(entry,bind)=><>
     <Field label="پرسش" required limit={240} value={entry.question} onChange={bind('question')}/>
     <Field label="پاسخ" required rows={3} limit={3000} value={entry.answer} onChange={bind('answer')}/>
    </>)}
   </Section>
   <Section title="سئوی صفحهٔ اصلی" icon={Globe}>
    {field('seoTitle','عنوان صفحهٔ اصلی',100)}
    {field('seoDescription','توضیحات جستجو',200,3)}
   </Section>
  </fieldset>
  <div className="sf-save">
   <button className="button" type="submit" disabled={busy}>{busy?<SkeletonMark/>:<Save size={17}/>} {busy?'در حال ذخیره…':'ذخیرهٔ ویترین'}</button>
   {error&&<span className="error" role="alert">{error}</span>}
   {message&&<span role="status">{message}</span>}
  </div>
 </form>
}
