import React,{useEffect} from 'react';
import Link from 'next/link';
import {NavLink} from './nav-link';
import {usePathname} from 'next/navigation';
import {ShoppingBag,Heart,UserRound,Shirt,Paintbrush,ArrowLeft,ArrowUpLeft,House,BookOpen,MessageCircle,HelpCircle,ChevronLeft,Flower2,Coffee} from 'lucide-react';
import {money,fa} from './data';
import {assetUrl,useAuth,useCatalog} from './commerce-context';
import {cartTotal} from './store';

export function SideMenu({close,favoriteCount}){
 const {categories,articles,storefront:s,printingEnabled}=useCatalog();const {customer}=useAuth();const isAdmin=customer?.role==='admin';
 return <nav className="menu-content" aria-label="بخش‌های فروشگاه">
  <div className="menu-welcome"><span>یه دور توی دنیای قشنگمون بزن ♡</span><NavLink href="/" onClick={close}><House size={16}/>خانه</NavLink></div>
  <div className="menu-personal menu-personal-top"><NavLink href="/wishlist/" onClick={close}><Heart size={18}/><span>علاقه‌مندی‌ها</span><b>{fa(favoriteCount)}</b></NavLink><NavLink href={isAdmin?'/admin/':'/my-account/'} onClick={close}><UserRound size={18}/><span>{isAdmin?'مدیریت فروشگاه':'پروفایل من'}</span><ChevronLeft size={15}/></NavLink></div>
  <div className="menu-group-label"><span>یه دلخوشی پیدا کن</span><span>۰۱</span></div>
  <NavLink className="menu-shop-link" href="/shop/" onClick={close}><span className="menu-icon"><ShoppingBag size={21}/></span><span><strong>همه‌ی گوگولی‌ها</strong><small>یک عالمه طرح برای دنیای تو</small></span><ArrowLeft size={20}/></NavLink>
  {!!categories.length&&<div className="menu-categories">
   {categories.map(c=><NavLink key={c.id} href={`/product-category/${c.id}/`} onClick={close}>
     {c.image?<img src={assetUrl(c.image)} alt=""/>:<i className="menu-category-art" aria-hidden="true"><ShoppingBag/></i>}
     <span>{c.name}{c.subtitle&&<small>{c.subtitle}</small>}</span><ChevronLeft size={15}/>
   </NavLink>)}
  </div>}
  {printingEnabled&&<NavLink className="menu-custom" href="/custom-print/" onClick={close}><Paintbrush size={24}/><span><strong>دورس و هودی با طرح خودت</strong><small>این یکی رو خودت طراحی کن!</small></span></NavLink>}
  <div className="menu-group-label"><span>بیشتر با هم آشنا بشیم</span><span>۰۲</span></div>
  <div className="menu-explore">{[s.about&&['/about/','قصه‌ی لیشا',Flower2],articles.length>0&&['/journal/','دفترچه‌ی لیشا',BookOpen],s.faqs.length>0&&['/faq/','سؤال‌های پرتکرار',HelpCircle],(s.contact||s.links.length)&&['/contact/','ارتباط با ما',MessageCircle]].filter(Boolean).map(([url,title,Icon])=><NavLink href={url} key={url} onClick={close}><Icon size={17}/>{title}<ChevronLeft size={14}/></NavLink>)}</div>
  <div className="menu-bottom"><Link href="/reviews/" onClick={close}>قصه‌های شما</Link>{s.terms&&<Link href="/terms-and-condition/" onClick={close}>قوانین و مقررات</Link>}</div>
 </nav>;
}

export function StickyCart({cart,open,hidden}){
 const pathname=usePathname();
 const visible=cart.length>0&&!/^\/(cart|checkout|admin|payment-result)(\/|$)/.test(pathname);
 useEffect(()=>{document.body.classList.toggle('has-cart-dock',visible);return()=>document.body.classList.remove('has-cart-dock')},[visible]);
 if(!visible||hidden)return null;
 const count=cart.reduce((sum,item)=>sum+item.qty,0);
 return <aside className="cart-dock" aria-label="خلاصه‌ی سبد خرید">
  <button className="dock-summary" onClick={open} aria-label={`باز کردن سبد خرید با ${fa(count)} محصول`}>
   <span className="dock-bag"><ShoppingBag size={23}/><b>{fa(count)}</b></span>
   <span className="dock-copy"><strong>یه سبد حالِ خوب!</strong><small>{fa(count)} تا دلخوشی منتظرته</small></span>
   <span className="dock-thumbs" aria-hidden="true">{cart.slice(0,3).map(item=><span key={item.key}>{item.image?<img src={assetUrl(item.image)} alt=""/>:<Shirt size={22}/>}</span>)}{cart.length>3&&<b>+{fa(cart.length-3)}</b>}</span>
  </button>
  <div className="dock-total"><small>جمع سبدت</small><strong>{cart.some(i=>i.unavailable)?'نیاز به بررسی':<>{money(cartTotal(cart))}<span> تومان</span></>}</strong></div>
  <Link className="dock-action" href="/cart/">دیدن سبد<ArrowLeft size={19}/></Link>
 </aside>;
}
