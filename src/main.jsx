'use client';
import React, {useState,useEffect,useRef,createContext,useContext} from 'react';
import Link from 'next/link';
import {useParams,usePathname,useRouter,useSearchParams} from 'next/navigation';
import {ShoppingBag,Search,UserRound,Menu,X,ArrowLeft,ArrowUpLeft,Heart,Plus,Minus,Shirt,Coffee,Truck,ChevronDown,Check,Instagram,Upload,Trash2,Package,Flower2,MoveLeft,SlidersHorizontal,House,BookOpen,MessageCircle,HelpCircle,ChevronLeft} from 'lucide-react';
import {money,fa} from './data';
import {addItem,setQuantity,cartTotal,editDesign,preferredVariant} from './store';
import {useCart} from './use-cart';
import {SideMenu,StickyCart} from './navigation';
import {lockPageScroll} from './scroll-lock';
import {SiteHeader} from './header';
import {CustomStudio} from './custom-studio';
import {CartPrintPhoto,PrintSpecList} from './print-order';
import {CommerceProvider,useCatalog,assetUrl} from './commerce-context';
import {PriceBreakdown,useCartQuote} from './pricing-ui';
import {useAuth} from './commerce-context';
import {ServerCheckout} from './commerce-ui';
import {CustomerFeaturesProvider,useCustomerFeatures} from './customer-context';
import {CustomerLoginModal} from './customer-modal';
import {CustomerPanel} from './customer-panel';
import {BuyerReviews,ProductReviews} from './customer-reviews';
import {PageHead} from './page-head';
import {collectionCopy} from './search-copy';
import {CollectionGuide} from './collection-guide';
import {HomeHero} from './home-hero';
import {PageSkeleton,SkeletonValue} from './loading-state';
import {Toasts} from './toasts';
import {showToast} from './toast-events';
const Store=createContext();
function Flower({className='',face=true}){return <svg className={className} viewBox="0 0 120 120" fill="none" aria-hidden="true"><g fill="currentColor">{[0,60,120,180,240,300].map(d=><ellipse key={d} cx="60" cy="31" rx="18" ry="27" transform={`rotate(${d} 60 60)`}/>)}</g><circle cx="60" cy="60" r="25" fill="#ffedb7"/>{face&&<g stroke="#493750" strokeWidth="3" strokeLinecap="round"><path d="M51 53v4m18-4v4m-17 9q8 9 16 0"/></g>}</svg>}
function Logo(){const {storefront}=useCatalog();return <Link className="logo botanical-logo" href="/" aria-label="لیشا اسپیس، صفحه‌ی اصلی"><img src={storefront.logo||"/assets/lishaspace-botanical-v2.webp"} width="480" height="480" alt="Lisha space — لیشا اسپیس" decoding="async"/></Link>}
function ButtonLink({to,children,light=false,...rest}){return <Link href={to} className={`button ${light?'light':''}`} {...rest}>{children}<ArrowUpLeft size={20}/></Link>}
export function Storefront({initialCatalog,children}){
 return <CommerceProvider initialCatalog={initialCatalog}><CustomerFeaturesProvider><App>{children}</App></CustomerFeaturesProvider></CommerceProvider>;
}
function notifyCartError(error) {
 // Network failures are reported by tRPC. Handle local validation and exhausted retries here.
 if (error.name !== 'TRPCClientError' || error.data?.code === 'CONFLICT') showToast(error.message, 'warning');
}
function App({children}){
 const [drawer,setDrawer]=useState('');const pathname=usePathname();const catalog=useCatalog();const {customer}=useAuth();const {favorites,favorite,pendingIds:favoriteBusy,requireCustomer,prompt,error:customerError,clearError}=useCustomerFeatures();
 const adminEntry = /^\/admin(?:\/|$)/.test(pathname) && customer?.role !== 'admin';
 const [cart,setCart,cartLoading]=useCart(customer?.role==='customer'?customer.id:null,catalog,notifyCartError);
 useEffect(()=>{setDrawer('');if(!window.location.hash)window.scrollTo({top:0,behavior:'instant'});const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('arrived');observer.unobserve(entry.target)}})},{threshold:.08});document.querySelectorAll('.category-card,.product-card,.article-card').forEach(el=>observer.observe(el));return()=>observer.disconnect()},[pathname]);
 useEffect(()=>{const close=e=>{if(e.key==='Escape')setDrawer('')};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[]);
 const addDirect=async (p,size,qty=1,custom=null,variant)=>{
  if(custom&&!catalog.printingEnabled){showToast('چاپ فعلاً در دسترس نیست.', 'warning');return false}
  const product=catalog.allProducts.find(x=>x.id===(custom?`blank-${custom.kind}`:p.id));
  const v=variant||product?.variants.find(v=>p.variantId?v.id===p.variantId:v.size===size&&(!custom||v.colorId===custom.colorId));
  if(!v||qty<1){showToast('موجودی این رنگ و سایز برای تعداد انتخابی کافی نیست.', 'warning');return false}
  const item={id:p.id,variantId:v.id,size,qty,custom:custom||undefined,key:custom?`custom-${crypto.randomUUID()}`:v.id};
  const saved=await setCart(current=>{
   const existing=current.filter(i=>i.variantId===v.id).reduce((n,i)=>n+i.qty,0);
   if(v.available<existing+qty)throw Error('موجودی این رنگ و سایز برای تعداد انتخابی کافی نیست.');
   return addItem(current,item);
  });
  return !!saved;
 };
 const add=async (...args)=>{if(customer?.role==='customer')return addDirect(...args);requireCustomer(()=>addDirect(...args),'cart');return false;};
 return <Store.Provider value={{cart,setCart,cartLoading,favorites,favorite,favoriteBusy,add,setDrawer}}>{catalog.storefront.announcement&&<div className="announcement"><span>{catalog.storefront.announcement}</span></div>}<SiteHeader logo={<Logo/>} count={cart.reduce((n,x)=>n+x.qty,0)} onOpen={setDrawer}/><main id="main" className={adminEntry ? 'admin-entry' : undefined}>{customerError&&<div className="wrap member-feedback error" role="alert">{customerError}<button aria-label="بستن پیام" onClick={clearError}><X size={17}/></button></div>}{catalog.error&&<div className="wrap notice" role="alert">{catalog.error}<button className="text-link" onClick={catalog.refresh}>تلاش دوباره</button></div>}{children}</main>{!adminEntry && <Footer/>}<StickyCart cart={cart} open={()=>setDrawer('cart')} hidden={Boolean(drawer||prompt)||['/my-account','/wishlist','/admin'].some(p=>pathname.startsWith(p))}/><Toasts/>{drawer&&<Overlay kind={drawer} close={()=>setDrawer('')}/>}<CustomerLoginModal/></Store.Provider>
}
function Home({initialReviews}){const {products,categories,articles,storefront}=useCatalog();
 const featuredCategories=categories.filter(c=>c.featured);
 const featuredArticles=articles.filter(a=>a.featured);
 const featuredProducts=products.filter(p=>p.featured).sort((a,b)=>a.homePosition-b.homePosition);
 const slides = storefront.slides.length ? storefront.slides : featuredProducts.map(p => ({
  image:p.image, title:p.name, description:p.subtitle || p.description, href:'/product/'+p.id+'/', label:'دیدن محصول'
 }));
 return <>
 {slides.length > 0
  ? <HomeHero slides={slides} style={storefront.heroStyle} eyebrow={storefront.heroEyebrow}/>
  : <section className="wrap shop-welcome"><Flower className="shop-welcome-flower"/><h1>{storefront.homeTitle}</h1>{storefront.shopIntro&&<p>{storefront.shopIntro}</p>}<ButtonLink to="/shop/">دیدن فروشگاه</ButtonLink></section>}
 {!!featuredCategories.length&&<section className="section wrap categories"><Heading title={storefront.categoriesTitle}/><div className="category-grid">
  {featuredCategories.map(c=><Category key={c.id} category={c}/>)}
 </div></section>}
 {!!featuredProducts.length&&<section className="section wrap"><div className="section-top"><Heading title={storefront.productsTitle}/><Link className="text-link" href="/shop/">همه‌ی محصولات <ArrowLeft size={19}/></Link></div><div className="product-grid">{featuredProducts.map(p=><ProductCard key={p.id} p={p}/>)}</div></section>}

 {storefront.about&&<section className="section wrap story"><div><h2>{storefront.storyTitle||'قصه‌ی لیشا'}</h2></div><div><p>{storefront.about.split('\n')[0]}</p><Link className="text-link" href="/about/">قصه‌ی لیشا رو بخون <ArrowLeft size={18}/></Link></div><Flower className="story-flower"/></section>}
 <BuyerReviews initialReviews={initialReviews} title={storefront.homeReviewsTitle}/>
 {!!storefront.faqs.length&&<section className="faq-section"><div className="wrap faq-layout"><div><h2>{storefront.homeFaqTitle}</h2><Link className="text-link" href="/faq/">همه‌ی سؤال‌ها <ArrowLeft size={18}/></Link></div><FAQ/></div></section>}
 {!!featuredArticles.length&&<section className="section wrap"><div className="section-top"><Heading title={storefront.homeJournalTitle}/><Link className="text-link" href="/journal/">همه‌ی نوشته‌ها <ArrowLeft size={18}/></Link></div><ArticleCards articles={featuredArticles}/></section>}
 </>}
function Heading({title,english,sub}){return <div className="heading">{english&&<span className="english">{english}</span>}<h2>{title}</h2>{sub&&<p>{sub}</p>}</div>}
function Category({category:c}){
 return <Link className={`category-card ${c.tone}`} href={`/product-category/${c.id}/`}>
  <span className="category-art">{c.image?<img src={assetUrl(c.image)} alt={c.name} loading="lazy"/>:<ShoppingBag/>}</span>
  <div><h3>{c.cardTitle||c.name}</h3>{c.subtitle&&<p>{c.subtitle}</p>}</div>
  <span className="circle-arrow"><ArrowUpLeft/></span>
 </Link>;
}
function ProductCard({p}){
 const {categoryNames:categories}=useCatalog();
 const {favorites,favorite,favoriteBusy}=useContext(Store);
 const saved=favorites.includes(p.id); const price=p.variants.find(v=>v.available>0)?.price??p.price;
 return <article className="product-card keepsake-card">
  <div className="product-image" style={{background:p.color}}>
   <Link href={`/product/${p.id}/`} tabIndex={-1} aria-hidden="true"><img src={assetUrl(p.image)} alt={p.name} loading="lazy"/></Link>
   {p.badge&&<span className="badge">{p.badge}</span>}
   <button className={`heart ${saved?'saved':''}`} aria-label={`علاقه‌مندی ${p.name}`} aria-pressed={saved} disabled={favoriteBusy.includes(p.id)} onClick={()=>favorite(p.id)}><Heart size={19}/></button>
   <span className="picture-corner" aria-hidden="true"><Flower face={false}/></span>
  </div>
  <div className="product-info">
   <div className="card-category"><span className="color-dot" style={{background:p.variants[0]?.colorHex}} aria-hidden="true"/>{categories[p.category]}<span className="category-rule"/></div>
   <Link className="product-title" href={`/product/${p.id}/`}><h3>{p.name}</h3></Link>
   <p className="card-story">{p.available?p.subtitle:'فعلاً ناموجود'}</p>
  </div>
  <Link className="price-ticket" href={`/product/${p.id}/`} aria-label={`دیدن ${p.name}، ${money(price)} تومان`}><span><strong>{money(price)}</strong><small>تومان</small></span><span className="ticket-arrow"><ArrowUpLeft size={18}/></span></Link>
 </article>
}
function Shop({wishlist=false}){const {storefront,products,loading,categoryNames:categories,categories:groups}=useCatalog();const {category}=useParams();const group=groups.find(c=>c.id===category);const copy=group&&collectionCopy(group);const params=useSearchParams();const {favorites}=useContext(Store);const q=params.get('q')||'';const sort=params.get('sort')||'featured';const active=category||params.get('category')||'all';let list=products.filter(p=>(active==='all'||p.category===active)&&(!wishlist||favorites.includes(p.id))&&p.name.includes(q));if(sort==='low')list.sort((a,b)=>a.price-b.price);if(sort==='high')list.sort((a,b)=>b.price-a.price);const update=(k,v)=>{const n=new URLSearchParams(params);v?n.set(k,v):n.delete(k);window.history.replaceState(null,'',window.location.pathname+(n.size?'?'+n:''))};return <><PageHead title={wishlist?'دل‌برده‌های تو':group?.name||'فروشگاه لیشا'} parent={group?{name:'فروشگاه',url:'/shop/'}:null} english="Little things. Lots of love." sub={copy?.description||storefront.shopIntro}/><section className="wrap shop-section"><div className="shop-controls"><div className="filter-tabs">{Object.entries(categories).map(([k,v])=><Link key={k} href={wishlist?`/wishlist/?category=${k}`:k==='all'?'/shop/':`/product-category/${k}/`} className={active===k?'active':''}>{v}</Link>)}</div><div className="search-sort"><label className="search-input"><Search size={18}/><input aria-label="جستجوی محصولات" placeholder="دنبال چی می‌گردی؟" value={q} onChange={e=>update('q',e.target.value)}/></label><select aria-label="مرتب‌سازی" value={sort} onChange={e=>update('sort',e.target.value)}><option value="featured">پیشنهاد لیشا</option><option value="low">ارزان‌ترین</option><option value="high">گران‌ترین</option></select></div></div>{!loading&&<p className="result-count">{fa(list.length)} دلخوشی پیدا شد</p>}{loading?<PageSkeleton variant="products" label="در حال دریافت محصولات"/>:list.length?<div className={`product-grid ${wishlist?'wishlist-grid':''}`}>{list.map(p=><ProductCard p={p} key={p.id}/>)}</div>:group?.guide&&!q?null:<div className="empty"><Search/><h2>{!q&&Object.hasOwn(categories,active)&&active!=='all'?categories[active]:'اینجا هنوز یه چیزی کمه!'}</h2><p>{wishlist?'روی قلب کنار محصولات بزن تا اینجا پیداشون کنی.':!q?'هنوز محصولی در این دسته نیست.':'با یه کلمه‌ی دیگه امتحان کن.'}</p><ButtonLink to="/shop/">دیدن همه‌ی محصولات</ButtonLink></div>}{!!list.length&&<p className="demo-note">موجودی هر رنگ و سایز در صفحهٔ محصول مشخص است.</p>}{group&&!q&&<CollectionGuide category={group}/>}</section></>}
function Product({initialProduct,initialReviews}){
 const {products,loading,categoryNames:categories}=useCatalog();const {id}=useParams();const p=products.find(p=>p.id===id)??(loading?initialProduct:null);
 const firstColor=p?.variants.find(v=>v.available>0)?.colorId??p?.variants[0]?.colorId;
 const [size,setSize]=useState(()=>preferredVariant(p?.variants||[],firstColor)?.size||'');const [colorId,setColorId]=useState('');const [qty,setQty]=useState(1);const [added,setAdded]=useState(false);const guide=useRef();
 const {add,favorite,favorites,favoriteBusy}=useContext(Store);
 useEffect(()=>{
  if(!p)return;
  const color=p.variants.some(v=>v.colorId===colorId)?colorId:firstColor;
  if(colorId&&color!==colorId)setColorId('');
  if(!p.variants.some(v=>v.size===size&&v.colorId===color))setSize(preferredVariant(p.variants,color,size)?.size||'');
 },[p,colorId,size,firstColor]);
 if(!p)return loading?<section className="wrap skeleton-page"><PageSkeleton variant="product" label="در حال دریافت جزئیات محصول"/></section>:<NotFound/>;
 const related=products.filter(x=>x.id!==p.id).slice(0,4);
 const single=p.variants.every(v=>v.size==='تک‌سایز'),colorOptions=[...new Map(p.variants.map(v=>[v.colorId,v])).values()],chosenColor=colorId||firstColor,variant=p.variants.find(v=>v.colorId===chosenColor&&v.size===(single?'تک‌سایز':size)),available=variant?.available||0,unitPrice=variant?.price??p.price;
 const showGuide=()=>{guide.current.open=true;guide.current.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});guide.current.querySelector('summary').focus({preventScroll:true})};
 return <>
  <nav className="wrap product-crumbs" aria-label="مسیر صفحه"><Link href="/shop/">فروشگاه</Link><ChevronLeft size={13}/><Link href={`/product-category/${p.category}/`}>{categories[p.category]}</Link><ChevronLeft size={13}/><span>{p.name}</span></nav>
  <section className="wrap product-detail lovely-product">
   <div className="product-gallery"><div className="product-photo-frame"><span className="photo-label">{p.badge||categories[p.category]}</span><button className="photo-favorite" disabled={favoriteBusy.includes(p.id)} onClick={()=>favorite(p.id)} aria-label="ذخیره در علاقه‌مندی" aria-pressed={favorites.includes(p.id)}><Heart size={21} fill={favorites.includes(p.id)?'currentColor':'none'}/></button><img className="detail-image" src={assetUrl(p.image)} alt={p.name}/><Flower className="product-flower"/><div className="product-photo-caption"><span>یه تیکه از دنیای تو ♡</span><span dir="ltr">LISHA LITTLE JOYS</span></div></div><div className="gallery-note"><Heart size={15}/><span>برای روزهای معمولی، با یه حسِ غیرمعمولی</span></div></div>
   <div className="detail-copy"><span className="eyebrow">{categories[p.category]}</span><h1>{p.name}</h1><p className="product-subtitle">{p.subtitle}</p>{p.description&&p.description.trim()!==p.subtitle?.trim()&&<p className="product-description">{p.description}</p>}
    <div className="product-price-line"><strong className="detail-price">{money(unitPrice)} <small>تومان</small></strong><span><Flower2 size={15}/> یه کوچولو مخصوصِ تو</span></div>
    <div className="product-options"><div className="color-choice"><span>رنگِ دلخوشی‌ت</span><div className="commerce-colors">{colorOptions.map(v=><button key={v.colorId} title={v.colorName} aria-label={v.colorName} aria-pressed={chosenColor===v.colorId} onClick={()=>{setColorId(v.colorId);setSize(preferredVariant(p.variants,v.colorId,size).size);setQty(1);setAdded(false)}} style={{'--swatch':v.colorHex}}><i/>{v.colorName}</button>)}</div></div>
     {!single?<fieldset className="lovely-sizes"><legend>سایزت رو انتخاب کن</legend>{p.sizeGuide&&<button className="size-guide-link" onClick={showGuide}>راهنمای سایز <ArrowUpLeft size={14}/></button>}<div className="size-tiles">{[...new Set(p.variants.filter(v=>v.colorId===chosenColor).map(v=>v.size))].map(x=><label key={x} className={!p.variants.some(v=>v.colorId===chosenColor&&v.size===x&&v.available>0)?'size-unavailable':''}><input type="radio" name="product-size" value={x} checked={size===x} onChange={()=>{setSize(x);setQty(1);setAdded(false)}}/><span><b>{x}</b><Check size={13}/></span></label>)}</div><p className="size-selection">انتخاب تو: <b dir="ltr">{size}</b>{p.sizeGuide&&<span>یه نگاه به راهنمای سایز بنداز ♡</span>}</p></fieldset>:<div className="tote-size"><span><Check size={16}/> تک‌سایز، همراهِ هر روزت</span>{p.sizeGuide&&<button className="text-link" onClick={showGuide}>دیدن ابعاد <ArrowUpLeft size={14}/></button>}</div>}
     <div className="purchase-controls"><div className="purchase-quantity"><span>چند تا دلخوشی؟</span><Quantity value={qty} max={available} change={n=>{setQty(n);setAdded(false)}}/></div><button className={`button add-to-bag ${added?'is-added':''}`} disabled={!available||qty>available} onClick={async()=>setAdded(await add(p,single?'تک‌سایز':size,qty,null,variant))}><span className="add-bag-icon">{added?<Check size={21}/>:<ShoppingBag size={21}/>}</span><span>{!available?'این انتخاب فعلاً ناموجوده':added?'باز هم به سبد اضافه کن':'بیا توی سبدِ من!'}</span><ArrowLeft size={19}/></button></div>
     {added&&<p className="added-confirmation" role="status"><Check size={14}/> به سبدت اضافه شد <Link href="/cart/">دیدن سبد <ArrowLeft size={13}/></Link></p>}
    </div>
    {p.includedPrint&&<p className="included-print-note">چاپ در کادر {fa(p.includedPrint.widthCm)} × {fa(p.includedPrint.heightCm)} سانتی‌متر در قیمت محصول حساب شده است.</p>}<p className="demo-note product-demo">موجودی انتخاب تو {fa(available)} عدد · قیمت‌ها به تومان</p>
    <div className="product-details-list">{[[p.sizeGuide,'راهنمای اندازه',Shirt],[p.care,'روش نگهداری',Heart],[p.shippingNote,'آماده‌سازی و ارسال',Truck]].map(([content,title,Icon],i)=>content?<details key={title} ref={i===0?guide:undefined}><summary><span><Icon size={17}/>{title}</span><Plus size={17}/></summary><p className="store-copy">{content}</p></details>:null)}</div>
   </div>
  </section><ProductReviews key={p.id} product={p} initialReviews={initialReviews}/>{!!related.length&&<section className="section wrap related-products"><Heading title="این دوستاشم ببین" english="You might love these, too"/><div className="product-grid">{related.map(x=><ProductCard key={x.id} p={x}/>)}</div></section>}
 </>;
}
function Quantity({value,change,max=10}){return <div className="quantity"><button aria-label="افزایش تعداد" disabled={value>=Math.min(10,max)} onClick={()=>change(Math.min(10,max,value+1))}><Plus size={16}/></button><span>{fa(value)}</span><button aria-label="کاهش تعداد" disabled={value<=1} onClick={()=>change(Math.max(1,value-1))}><Minus size={16}/></button></div>}

function Custom(){const {add,cart,setCart}=useContext(Store);const {requireCustomer}=useCustomerFeatures();const params=useSearchParams();const selected=cart.find(i=>i.custom&&i.key===params.get('design'));const save=(p,size,qty,custom)=>{if(selected){requireCustomer(()=>setCart(c=>editDesign(c,selected.key,p,size,custom)),'cart')}else add(p,size,qty,custom)};return <><PageHead title="چاپ دلخواه" english="Made by you. Loved by you."/><CustomStudio key={selected?.key||'new'} add={save} initialDesign={selected}/></>}
function CartContents({compact=false}){
 const {cart,setCart,cartLoading}=useContext(Store);const {allProducts,categoryNames:categories}=useCatalog();const {customer,loading:authLoading}=useAuth();const {quote,error:quoteError,busy:quoteBusy}=useCartQuote(cart);const stockFor=item=>allProducts.flatMap(p=>p.variants).find(v=>v.id===item.variantId)?.available||0;const count=cart.reduce((n,item)=>n+item.qty,0);
 if(authLoading||cartLoading)return <PageSkeleton variant="cart" label="در حال دریافت سبد خرید"/>;
 if(!cart.length)return <div className="empty lovely-empty"><div className="empty-bag"><ShoppingBag/><Flower/></div><span className="eyebrow">یه جای خالی برای حال خوب</span><h2>سبدت منتظر یه دلخوشیه!</h2><p>یه کوچولوی دوست‌داشتنی انتخاب کن،<br/>بقیه‌ی قصه رو با هم می‌سازیم.</p><ButtonLink to="/shop/">بریم گوگولی‌ها رو ببینیم</ButtonLink></div>;
 return <div className={`lovely-cart ${compact?'compact-cart':''}`}>
  <div className="cart-list-panel"><div className="cart-list-heading"><h2>انتخاب‌های قشنگت <span>{fa(count)} تا</span></h2>{!compact&&<Link href="/shop/">ادامه‌ی گشت‌وگذار <ArrowLeft size={14}/></Link>}</div><div className="cart-items">{cart.map(item=><article className="cart-item" key={item.key} aria-label={`${item.name}، سایز ${item.size}`}>
   <Link className="cart-image-link" href={item.custom?`/custom-print/?design=${encodeURIComponent(item.key)}`:`/product/${item.id}/`} aria-label={`دیدن ${item.name}`}>{item.custom?.schemaVersion===3?<div className="cart-thumb"><CartPrintPhoto custom={item.custom} size={item.size}/></div>:item.custom?.preview?<img className="cart-thumb custom-preview-thumb" src={item.custom.preview} alt="پیش‌نمایش لباس با طرح‌های تو"/>:item.custom?<div className="cart-thumb"><Shirt/></div>:<img className="cart-thumb" src={assetUrl(item.image)} alt=""/>}</Link>
   <div className="cart-item-info"><span className="cart-item-category">{item.custom?'از خیال تو، روی پارچه':categories[item.category]||'از کالکشن لیشا'}</span><h3><Link href={item.custom?`/custom-print/?design=${encodeURIComponent(item.key)}`:`/product/${item.id}/`}>{item.name}</Link></h3><div className="cart-item-tags"><span>سایز <b dir="auto">{item.size}</b></span><span>{item.custom?(item.custom.colorName||'چاپ دلخواه'):item.colorName||'رنگ انتخابی'}</span></div>{item.custom?.prints&&<details className="cart-print-details"><summary>جزئیات محل‌ها و اندازه‌های چاپ</summary><PrintSpecList custom={item.custom} compact/><Link className="text-link" href={`/custom-print/?design=${encodeURIComponent(item.key)}`}>دیدن لباس و ویرایش</Link></details>}{!item.custom&&item.includedPrint&&<small className="included-print-note">قیمت محصول آماده با چاپ؛ هزینهٔ چاپ جدا اضافه نمی‌شود.</small>}{item.custom?.note&&<p className="cart-design-note">{item.custom.note}</p>}</div>
   <button className="remove-item" aria-label={`حذف ${item.name}، سایز ${item.size}`} onClick={()=>setCart(c=>c.filter(x=>x.key!==item.key))}><Trash2 size={17}/></button>
   {item.pricing&&<div className="cart-item-pricing"><PriceBreakdown value={item.pricing} qty={item.qty}/></div>}
   <div className="cart-item-bottom"><Quantity value={item.qty} max={stockFor(item)} change={qty=>setCart(c=>setQuantity(c,item.key,qty))}/>{item.unavailable?<strong>فعلاً در دسترس نیست</strong>:<strong>{money(item.price*item.qty)} <small>تومان</small></strong>}</div>
  </article>)}</div>{!compact&&<div className="cart-love-note"><Flower/><span>چیزهای کوچیک،<br/><b>حالِ خوبِ بزرگ می‌سازن.</b></span><Heart size={19}/></div>}</div>
  <aside className="cart-receipt" aria-label="خلاصه سبد خرید"><div className="receipt-heading"><div><h2>یه سبد حالِ خوب</h2><small>انتخاب‌های تو، کنار هم ♡</small></div><Flower2 size={28}/></div><div className="receipt-row"><span>تعداد دلخوشی‌ها</span><b>{fa(count)} محصول</b></div><div className="receipt-row"><span>جمع محصولات</span><b>{cart.some(i=>i.unavailable)? "—":<>{money(quote?.totals.productsTotal??cartTotal(cart))} <small>تومان</small></>}</b></div><div className="receipt-row receipt-shipping"><span><Truck size={15}/> هزینه‌ی ارسال</span><span>{quote?.shippingPolicy?.mode==='recipient'?'پرداخت مشتری به حمل‌کننده':quote?.totals.shipping==null?'در مرحلهٔ بعد':`${money(quote.totals.shipping)} تومان`}</span></div><div className="cart-total"><span>جمع سبدت</span><strong>{cart.some(i=>i.unavailable)? "—":<>{money(quote?.totals.finalTotal??quote?.totals.productsTotal??cartTotal(cart))} <small>تومان</small></>}</strong></div>{quoteBusy&&<SkeletonValue label="در حال بررسی قیمت و موجودی…"/>}{quoteError&&<p role="alert" className="error">{quoteError}</p>}<ButtonLink aria-disabled={!compact&&(quoteBusy||!!quoteError)} onClick={e=>{if(!compact&&(quoteBusy||quoteError))e.preventDefault()}} to={compact?'/cart/':'/checkout/'}>{compact?'دیدن سبد خرید':customer?'ادامهٔ خرید و انتخاب درگاه':'ورود یا ساخت حساب و ادامهٔ خرید'}</ButtonLink><p className="receipt-note">{compact?'دلخوشی‌هات اینجا منتظرن ♡':'در مرحلهٔ بعد، جزئیات سفارش را بررسی کن.'}</p><p className="demo-note">مبلغ نهایی را پیش از پرداخت بررسی می‌کنی؛ روش پرداخت ارسال در خلاصهٔ سفارش مشخص است.</p></aside>
 </div>;
}
function Cart(){return <><PageHead title="سبد دلخوشی‌های تو" english="A bag full of happy things" sub="همه‌ی کوچولوهایی که دلت رو بردن، اینجان ♡"/><section className="wrap cart-page"><CartContents/></section></>}
function Checkout(){const {cart,setCart,cartLoading}=useContext(Store);return <ServerCheckout cart={cart} setCart={setCart} cartLoading={cartLoading}/>;}
function Account(){return <CustomerPanel ProductCard={ProductCard}/>}
function FAQ(){const {storefront:{faqs}}=useCatalog();if(!faqs.length)return <NoContent/>;return <div className="faq-list">{faqs.map(({question:q,answer:a},i)=><details key={i}><summary><span><small>{fa(i+1).padStart(2,'۰')}</small>{q}</span><Plus size={18}/></summary><p className="store-copy">{a}</p></details>)}</div>}
function FAQPage(){return <><PageHead title="جواب سؤال‌هات اینجاست" english="A little help, a lot of love"/><section className="wrap narrow section"><FAQ/></section></>}
function About(){const {storefront:s}=useCatalog();return <><PageHead title={s.storyTitle||'قصه‌ی لیشا'} english="Little things, big feelings"/><section className={s.aboutImage?'wrap about-layout section':'wrap narrow section'}><div>{s.about?<p className="store-copy">{s.about}</p>:<NoContent/>}<ButtonLink to="/shop/">دیدن فروشگاه</ButtonLink></div>{s.about&&s.aboutImage&&<img src={s.aboutImage} alt={s.storyTitle||'لیشا'}/>}</section></>}
function Contact(){const {storefront:s}=useCatalog();return <><PageHead title="ارتباط با لیشا" english="Say hello to Lisha"/><section className="wrap narrow contact-card"><Flower/>{s.contact&&<p className="store-copy">{s.contact}</p>}{!s.contact&&!s.links.length&&<NoContent/>}<SocialLinks buttons/>{!!s.faqs.length&&<Link href="/faq/" className="text-link">سؤال‌های پرتکرار <ArrowLeft size={18}/></Link>}</section></>}
function Reviews({initialReviews}){return <><PageHead title="قصه‌های شما و لیشا" english="Your stories belong here" sub="تجربهٔ خریدارها، برای انتخاب قشنگ‌تر تو."/><BuyerReviews all initialReviews={initialReviews}/></>}
function Terms(){const {storefront:s}=useCatalog();return <><PageHead title="قوانین و مقررات" english="A few things to know"/><section className="wrap narrow section">{s.terms?<p className="store-copy">{s.terms}</p>:<NoContent/>}</section></>}
function ArticleCards({articles}){return <div className="article-grid">{articles.map(a=><Link className="article-card" href={`/journal/${a.id}/`} key={a.id}><div><img src={assetUrl(a.image)} alt={a.title} loading="lazy"/></div>{a.tag&&<span>{a.tag}</span>}<h3>{a.title}</h3><span className="text-link">بخونیم <ArrowUpLeft size={18}/></span></Link>)}</div>}
function Journal(){const {articles,storefront}=useCatalog();return <><PageHead title={storefront.journalTitle} sub={storefront.journalIntro}/><section className="wrap section">{articles.length?<ArticleCards articles={articles}/>:<p className="notice">هنوز نوشته‌ای منتشر نشده.</p>}</section></>}

function NotFound(){return <section className="wrap empty not-found"><Flower/><h1>این گوشه هنوز کشف نشده!</h1><p>۴۰۴ • بیا برگردیم به دنیای لیشا.</p><ButtonLink to="/">برگشت به خانه</ButtonLink></section>}
function Overlay({kind,close}){const {products}=useCatalog();const {favorites}=useContext(Store);const [q,setQ]=useState('');const router=useRouter();const dialogRef=useRef();useEffect(()=>{const el=dialogRef.current;const prior=document.activeElement;el.showModal();const onCancel=e=>{e.preventDefault();close()};el.addEventListener('cancel',onCancel);const unlock=lockPageScroll();return()=>{el.removeEventListener('cancel',onCancel);if(el.open)el.close();unlock();prior?.focus({preventScroll:true})}},[]);return <dialog className={`overlay-dialog ${kind}-dialog`} ref={dialogRef} onClick={e=>{if(e.target===e.currentTarget)close()}} aria-label={kind==='cart'?'سبد خرید':kind==='search'?'جستجوی محصولات':'منوی سایت'}><div className="drawer-header"><h2>{kind==='cart'?'سبد دلخوشی‌ها':kind==='search'?'دنبال چه دلخوشی‌ای می‌گردی؟':'دنیای کوچولوی لیشا'}</h2><button onClick={close} className="icon-button" aria-label="بستن"><X/></button></div>{kind==='cart'?<CartContents compact/>:kind==='search'?<><form onSubmit={e=>{e.preventDefault();close();router.push(`/shop/?q=${encodeURIComponent(q)}`)}} className="search-input"><Search/><input autoFocus placeholder="مثلاً گربه، توت‌بگ یا فضانورد..." value={q} onChange={e=>setQ(e.target.value)}/><button type="submit" className="button">جستجو</button></form><div className="search-results">{products.filter(p=>q&&p.name.includes(q)).map(p=><Link onClick={close} key={p.id} href={`/product/${p.id}/`}><img src={assetUrl(p.image)} alt=""/>{p.name}<ArrowLeft size={18}/></Link>)}{q&&!products.some(p=>p.name.includes(q))&&<p>چیزی پیدا نشد؛ یه کلمه‌ی دیگه امتحان کن.</p>}</div></>:<SideMenu close={close} favoriteCount={favorites.length}/>}</dialog>}
function Footer(){const {customer}=useAuth();const {printingEnabled,articles,storefront:s}=useCatalog();const isAdmin=customer?.role==='admin';return <footer><div className="footer-top wrap"><div className="footer-brand"><Logo/>{s.footer&&<p className="store-copy">{s.footer}</p>}</div><div><h3>فروشگاه</h3><Link href="/shop/">همه‌ی محصولات</Link>{printingEnabled&&<Link href="/custom-print/">چاپ دلخواه تو</Link>}{s.about&&<Link href="/about/">قصه‌ی لیشا</Link>}{!!articles.length&&<Link href="/journal/">دفترچه‌ی لیشا</Link>}</div><div><h3>کنارِ توییم</h3>{!!s.faqs.length&&<Link href="/faq/">سؤال‌های پرتکرار</Link>}{!!(s.links.length||s.contact)&&<Link href="/contact/">ارتباط با لیشا</Link>}{s.terms&&<Link href="/terms-and-condition/">قوانین و مقررات</Link>}<Link href={isAdmin?'/admin/':'/my-account/'}>{isAdmin?'مدیریت فروشگاه':'گوشه‌ی کوچولوی تو'}</Link></div>{!!s.links.length&&<div className="footer-social"><Flower/><h3>بیشتر کنار هم باشیم</h3><SocialLinks/></div>}</div><div className="footer-bottom wrap"><span>تمام دلخوشی‌های اینجا متعلق به لیشاست ♡</span><span dir="ltr">© {new Date().getFullYear()} LISHA SPACE</span></div></footer>}
function SocialLinks({buttons=false}){const {storefront}=useCatalog();return storefront.links.map(({href,title},i)=><a key={i} className={buttons?'button':undefined} href={href} target="_blank" rel="noreferrer"><bdi>{title}</bdi><ArrowUpLeft size={16}/></a>)} function NoContent(){const {loading}=useCatalog();return loading?<SkeletonValue label="در حال دریافت اطلاعات…"/>:<p>هنوز اطلاعاتی برای این صفحه ثبت نشده.</p>}
export {Home,Shop,Product,Custom,Cart,Checkout,Account,FAQPage,About,Contact,Reviews,Terms,Journal,NotFound};
