'use client';
import React,{useEffect,useId,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {LockKeyhole,ArrowLeft,Check,Package,RefreshCw,Truck,Download,Heart,MapPin,UserRound,ShoppingBag,ChevronDown,PencilLine,MessageCircle,ShieldCheck,Flower2,Eye,EyeOff} from 'lucide-react';
import {useAuth,useCatalog,assetUrl} from './commerce-context';
import {trpc} from './trpc';
import {orderItems} from './print-api';
import {useCartQuote} from './pricing-ui';
import {OrderReview,CartPrintPhoto} from './print-order';
import {money,fa} from './data';
import {PageSkeleton,SkeletonValue,SkeletonMark} from './loading-state';
export const statusNames={pending_manual_payment:'منتظر دریافت وجه خارج از سایت',pending_review:'در انتظار بررسی فروشگاه',pending_print_review:'در انتظار بررسی چاپ',awaiting_payment:'آمادهٔ پرداخت',paid:'پرداخت موفق',processing:'در حال آماده‌سازی',shipped:'ارسال شده',completed:'تکمیل شده',cancelled:'لغو شده',paid_stock_issue:'پرداخت موفق؛ نیازمند پیگیری موجودی'};
function DemoPassword({ code, onChange }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="demo-password">
      <label htmlFor={id}>رمز ورود دمو</label>
      <div className="demo-password-field">
        <input
          id={id} type={visible ? 'text' : 'password'} inputMode="numeric"
          autoComplete="current-password" dir="ltr" value={code}
          onChange={e => onChange(e.target.value)}
          required maxLength={6} minLength={6} placeholder="رمز شش‌رقمی دمو"
        />
        <button type="button" className="password-visibility" aria-controls={id}
          aria-label={visible ? 'پنهان کردن رمز' : 'نمایش رمز'}
          onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

export function LoginCard({ context = 'account' }) {
  const auth = useAuth();
  const router = useRouter();
  const isAdmin = context === 'admin';
  const isDemo = auth.mode === 'demo';
  const login = isAdmin ? trpc.auth.admin : trpc.auth;
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!challenge) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((challenge.sentAt + challenge.retryAfter * 1000 - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  async function request() {
    setBusy(true);
    setError('');
    try {
      const result = await login.request.mutate({ phone });
      setChallenge({ ...result, sentAt: Date.now() });
      setCode('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!isDemo && !challenge) return request();
    setBusy(true);
    setError('');
    try {
      const result = isDemo
        ? await login.demo.mutate({ phone, code })
        : await login.verify.mutate({ phone, code, challengeId: challenge.challengeId });
      auth.setCustomer(result.customer);
      if (result.customer.role === 'admin') router.replace('/admin/');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (auth.loading) return <PageSkeleton variant="login" label="در حال بررسی ورود" />;

  const canVerify = isDemo || Boolean(challenge);
  let submitLabel = isAdmin ? 'دریافت کد ورود مدیریت' : 'دریافت کد ورود';
  if (canVerify) submitLabel = isAdmin ? 'ورود به پنل مدیریت' : 'ورود به حساب مشتری';
  const adminGuide = isDemo
    ? 'با شمارهٔ مدیر و رمز دمو وارد شو.'
    : challenge ? 'کد شش‌رقمی رو وارد کن.' : 'برای ورود، شمارهٔ موبایل مدیر رو وارد کن.';

  return (
    <form className={`login-card commerce-card${isAdmin ? ' admin-login-card' : ''}`} onSubmit={submit}>
      {isAdmin ? (
        <header className="admin-login-heading">
          <h1>ورود مدیریت</h1>
          <p>{adminGuide}</p>
        </header>
      ) : (
        <>
          <span className="commerce-icon"><LockKeyhole /></span>
          <span className="eyebrow">خوش اومدی به لیشا ♡</span>
          <h2>{context === 'checkout' ? 'با یه شماره، ادامه بده' : 'ورود یا ثبت‌نام مشتری'}</h2>
          <p>{isDemo
            ? 'با شماره و رمز ثابت حساب دمو وارد شو.'
            : 'شماره‌ات را وارد کن تا با تأیید کد، وارد حساب شوی یا حساب تازه بسازی.'}</p>
        </>
      )}
      {isDemo && !isAdmin && <p className="notice">نسخهٔ نمایشی فعال است. پیامکی ارسال نمی‌شود.</p>}
      {auth.mode === 'development' && <p className="notice">حالت تست محلی فعال است. کد در فایل توسعهٔ سرور ذخیره می‌شود.</p>}
      {auth.mode === 'unavailable' && <p className="notice">ورود پیامکی پس از اتصال پنل پیامک فعال می‌شود.</p>}
      <label>
        {isAdmin ? 'شماره موبایل مدیر' : 'شماره موبایل'}
        <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="09xxxxxxxxx"
          value={phone} readOnly={Boolean(challenge)} onChange={e => setPhone(e.target.value)}
          required maxLength={18} />
      </label>
      {isDemo && <DemoPassword code={code} onChange={setCode} />}
      {challenge && (
        <>
          <label>
            کد شش‌رقمی
            <input autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr"
              className="otp-input" value={code} onChange={e => setCode(e.target.value)}
              required maxLength={6} placeholder="_ _ _ _ _ _" />
          </label>
          <div className="inline-actions">
            <button type="button" className="text-link" disabled={busy}
              onClick={() => { setChallenge(null); setCode(''); setError(''); }}>ویرایش شماره</button>
            <button type="button" className="text-link" disabled={busy || remaining > 0} onClick={request}>
              {remaining ? `ارسال دوباره در ${fa(remaining)} ثانیه` : 'ارسال دوبارهٔ کد'}
            </button>
          </div>
        </>
      )}
      {(error || auth.error) && <p className="error" role="alert">{error || auth.error}</p>}
      <button className="button" disabled={busy || auth.mode === 'unavailable'}>
        {busy ? 'یه لحظه…' : submitLabel}
        {busy ? <SkeletonMark /> : <ArrowLeft size={17} />}
      </button>
      {isAdmin && <Link className="text-link admin-login-back" href="/">برگشت به فروشگاه <ArrowLeft size={16} /></Link>}
    </form>
  );
}
export function GatewayChoice({value,onChange}){
 const {payment}=useCatalog();const groupId=useId();const provider=payment?.provider;if(!provider)return <p className="notice">درگاه پرداخت در دسترس نیست.</p>;const label=provider==='zarinpal'?'زرین‌پال':provider;return <fieldset className="gateway-choice"><legend>درگاه پرداخت را انتخاب کن</legend><label className={`gateway-option ${value===provider?'selected':''}`}><input type="radio" name={`payment-gateway-${groupId}`} aria-label={`پرداخت با ${label}`} value={provider} checked={value===provider} onChange={()=>onChange(provider)}/><span className="gateway-mark" aria-hidden="true">{label[0]}</span><span><b>{label}</b><small>{!payment?.available?'هنوز به فروشگاه متصل نشده':payment.sandbox?'پرداخت آزمایشی':'پرداخت امن با کارت بانکی'}</small></span><LockKeyhole size={18}/></label><small className="gateway-help">فقط درگاه‌های متصل به فروشگاه قابل پرداخت هستند.</small></fieldset>;
}
function PurchaseSteps({step}){return <ol className="purchase-steps" aria-label="مراحل خرید">{['سبد خرید','ورود به حساب','آدرس و سفارش','پرداخت'].map((title,i)=><li className={i<step?'done':i===step?'current':''} key={title} aria-current={i===step?'step':undefined}><span>{i<step?<Check size={15}/>:fa(i+1)}</span><div><small>مرحلهٔ {fa(i+1)}</small><b>{title}</b></div></li>)}</ol>}
export function OrderCard({order,onChange}){
 const {payment}=useCatalog();const [provider,setProvider]=useState('');const selectedProvider=provider||payment?.provider;const {customer}=useAuth();const canPay=customer?.id===order.customerId,canInquire=canPay||customer?.role==='admin';const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const custom=order.items.some(i=>i.custom),address=order.customer.address;
 async function action(kind){setBusy(true);setError('');try{const result=kind==='pay'?await trpc.orders.pay.mutate({id:order.id,provider:selectedProvider,expectedTotal:order.totals.finalTotal}):await trpc.orders.retry.mutate(order.id);if(kind==='pay')window.location.assign(result.redirectUrl);else onChange?.(result)}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <article className="commerce-card customer-order"><div className="order-card-head"><div><small>سفارش تو</small><b dir="ltr">{order.id}</b><small>{new Date(order.orderDate||order.createdAt).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'})}</small></div><span className={`order-status status-${order.status}`}>{statusNames[order.status]||order.status}</span></div>{order.source?.type==='external'&&<span className="external-channel">سفارش {({instagram:'اینستاگرام',in_person:'حضوری',phone:'تلفنی',other:'سایر کانال‌ها'})[order.source.channel]}{order.source.externalReference&&` · ${order.source.externalReference}`}</span>}<div className="order-amounts"><p>محصولات <b>{money(order.totals.baseProducts)} تومان</b></p>{(custom||order.totals.printingSurcharge>0)&&<p>چاپ <b>{order.totals.printingSurcharge===null?'پس از بررسی':`${money(order.totals.printingSurcharge)} تومان`}</b></p>}<p className="shipping-cost">ارسال <b>{order.shippingPolicy?.mode==='recipient'?'پرداخت توسط مشتری به حمل‌کننده':order.totals.shipping===null?'پس از بررسی':`${money(order.totals.shipping)} تومان`}</b></p><p className="final-amount">مبلغ نهایی <b>{order.totals.finalTotal===null?'در انتظار تأیید':`${money(order.totals.finalTotal)} تومان`}</b></p></div>{canPay&&order.status==='awaiting_payment'&&order.paymentStatus!=='paid'&&<><GatewayChoice value={selectedProvider} onChange={setProvider}/><button className="button" disabled={busy||!payment?.available||!selectedProvider} onClick={()=>action('pay')}>{payment?.sandbox?'پرداخت آزمایشی':'پرداخت امن سفارش'}<LockKeyhole size={17}/></button>{!payment?.available&&<p className="notice">درگاه هنوز متصل نیست؛ سفارش تو ثبت شده و محفوظ است.</p>}</>}{order.paymentStatus==='paid'&&<p className="paid-note"><Check size={17}/>{order.source?.type==='external'?'دریافت وجه توسط مدیر ثبت شد · رسید':'پرداخت تأیید شد · کد مرجع'} <b dir="ltr">{order.paymentReference}</b></p>}{order.refundRequired&&<p className="error" role="alert">این پرداخت نیاز به پیگیری فروشگاه برای تأمین موجودی یا بازگشت وجه دارد.</p>}{canInquire&&order.payments?.some(p=>['pending','uncertain','verifying'].includes(p.status))&&<button className="text-link" disabled={busy} onClick={()=>action('retry-payment')}><RefreshCw size={15}/>استعلام نتیجهٔ پرداخت</button>}{custom&&!order.productionApproved&&<p className="checkout-total-note">فایل‌ها و امکان اجرای چاپ پیش از تولید بررسی می‌شوند.</p>}{order.trackingCode&&<p className="tracking"><Truck size={18}/>کد پیگیری مرسوله: <b dir="auto">{order.trackingCode}</b></p>}{order.payments?.[0]?.status==='failed'&&<p className="notice">آخرین پرداخت تأیید نشد؛ می‌توانی دوباره تلاش کنی.</p>}{error&&<p className="error" role="alert">{error}</p>}<details><summary>جزئیات سفارش{custom&&' و فایل‌های چاپ'}</summary><p>{order.customer.name} · <b dir="ltr">{order.customer.phone}</b></p>{address&&<p>{[address.province,address.city,address.street].filter(Boolean).join('، ')}{address.postalCode&&<> · کدپستی {address.postalCode}</>}</p>}<OrderReview items={order.items}/>{order.customer.note&&<p>{order.customer.note}</p>}{custom&&order.production?.approvalNote&&<p>تأیید چاپ: {order.production.approvalNote}</p>}<div className="inline-actions"><a className="text-link" href={`/api/orders/${order.id}`} download={`${order.id}.json`}><Download size={15}/>جزئیات کامل</a><a className="text-link" href={order.printTicketUrl} target="_blank" rel="noreferrer">برگهٔ سفارش</a></div></details></article>;
}
function CheckoutShell({step=2,title='یه قدم تا رسیدنِ دلخوشی‌ت',description='نشونی رو بنویس؛ بقیهٔ راهش با ما ♡',children}){
 useEffect(()=>{document.title=`${title} | لیشا`},[title]);
 return <section className="wrap checkout-page"><nav className="checkout-breadcrumbs" aria-label="مسیر تسویه‌حساب"><Link href="/">خانه</Link><span>/</span><Link href="/cart/">سبد خرید</Link><span>/</span><span>تکمیل سفارش</span></nav><div className="checkout-heading"><div><span className="checkout-eyebrow"><Heart size={14}/>با عشق، برای تو</span><h1>{title}</h1><p>{description}</p></div><div className="checkout-love-stamp" aria-hidden="true"><Flower2/><span>یه بسته<br/>حالِ خوب!</span></div></div><PurchaseSteps step={step}/>{children}</section>;
}
function CheckoutReceipt({cart,quote,busy,error}){
 const [expanded,setExpanded]=useState(false);
 useEffect(()=>{const media=window.matchMedia('(min-width: 801px)'),change=()=>setExpanded(media.matches);change();media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[]);
 const count=cart.reduce((n,i)=>n+i.qty,0),totals=quote?.totals,recipient=quote?.shippingPolicy?.mode==='recipient';
 return <aside className="checkout-receipt" aria-label="خلاصه و مبلغ سفارش" aria-busy={busy}><div className="checkout-receipt-head"><span className="checkout-bag-icon"><ShoppingBag size={24}/><i>{fa(count)}</i></span><div><small>انتخاب‌های قشنگت</small><h2>یه سبد حالِ خوب</h2></div><Link href="/cart/" className="checkout-edit" aria-label="ویرایش سبد خرید" title="ویرایش سبد خرید"><PencilLine size={18}/></Link></div><details className="checkout-items" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}><summary><span>{fa(count)} دلخوشی توی سبدت</span><ChevronDown size={16}/></summary><div className={`checkout-item-list${cart.length<=3?' is-short':''}`}>{cart.map((cached,index)=>{const item=quote?.items?.[index]??cached,printCount=item.custom?.placements?.length??Object.keys(item.custom?.prints||{}).length,color=item.color?.name||item.colorName||item.custom?.colorName;return <div className="checkout-mini-item" key={cached.key||index}><div className="checkout-item-photo">{item.custom?.schemaVersion===3?<CartPrintPhoto custom={item.custom} size={item.size}/>:item.custom?.preview?<img src={item.custom.preview} alt={item.name}/>:item.image?<img src={assetUrl(item.image)} alt={item.name}/>:<Package size={28}/>} <b>{fa(item.qty)}</b></div><div className="checkout-item-copy"><h3>{item.name}</h3><p>{color&&<>{color}<span>·</span></>}سایز <b dir="auto">{item.size}</b></p>{printCount>0&&<small>{fa(printCount)} محل چاپ دلخواه</small>}{item.unitPrice!=null&&<strong>{money(item.unitPrice*item.qty)} <small>تومان</small></strong>}</div></div>})}</div></details><div className="checkout-price-lines"><p><span>محصولات</span><b>{totals?<>{money(totals.baseProducts)} <small>تومان</small></>:busy?<SkeletonValue decorative/>:'نیازمند بررسی'}</b></p>{totals?.printingSurcharge>0&&<p><span>چاپ‌های دلخواه</span><b>{money(totals.printingSurcharge)} <small>تومان</small></b></p>}{totals&&!recipient&&<p><span>هزینهٔ ارسال</span><b>{busy?<SkeletonValue decorative/>:totals?.shipping==null?'پس از تأیید':`${money(totals.shipping)} تومان`}</b></p>}</div>{recipient&&<div className="checkout-shipping-note"><Truck size={20}/><div><b>هزینهٔ ارسال با مشتری</b><p>هنگام تحویل، مستقیم به حمل‌کننده پرداخت می‌کنی.</p></div></div>}<div className="checkout-pay-total" aria-live="polite"><span>مبلغ قابل پرداخت<small>همهٔ مبلغ‌ها به تومان هستند</small></span><strong>{busy?<SkeletonValue decorative/>:error?'نیازمند بررسی':totals?.finalTotal==null?'پس از تأیید':<>{money(totals.finalTotal)}<small>تومان</small></>}</strong></div>{busy&&<span className="skeleton-status" role="status">در حال بررسی قیمت و موجودی…</span>}{error&&<p className="error checkout-quote-error" role="alert">{error}<Link href="/cart/">بررسی و ویرایش سبد <ArrowLeft size={14}/></Link></p>}<div className="checkout-receipt-foot"><LockKeyhole size={14}/><span>مبلغ نهایی را پیش از رفتن به درگاه می‌بینی.</span></div></aside>;
}
export function ServerCheckout({cart,setCart,cartLoading}){
 const {customer,loading,logout}=useAuth();const catalog=useCatalog();const {quote,error:quoteError,busy:quoteBusy}=useCartQuote(cart);const [saved,setSaved]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);const request=useRef(null),flight=useRef(false);
 async function submit(e){e.preventDefault();if(flight.current||quoteBusy||quoteError||!quote)return;const form=new FormData(e.currentTarget),submitted=cart.map(i=>({...i}));const body={expectedTotal:quote.totals.finalTotal,expectedProductsTotal:quote.totals.productsTotal,confirmed:form.get('confirmed')==='on',customer:Object.fromEntries(['name','phone','province','city','street','postalCode','note'].map(key=>[key,form.get(key)])),items:orderItems(submitted)};const fingerprint=JSON.stringify(body);if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,key:crypto.randomUUID()};flight.current=true;setBusy(true);setError('');try{const result=await trpc.checkout.mutate({...body,idempotencyKey:request.current.key});setSaved(result);setCart(current=>current.filter(item=>!submitted.some(s=>s.key===item.key&&JSON.stringify(s)===JSON.stringify(item))));catalog.refresh();window.scrollTo({top:0,behavior:'instant'})}catch(e){setError(e.message);catalog.refresh()}finally{setBusy(false);flight.current=false}}
 if(saved&&saved.customerId===customer?.id)return <CheckoutShell step={3} title="سفارشت به لیشا رسید!" description="رسیدت ثبت شد؛ حالا مبلغ و درگاه رو بررسی کن و قدم آخر رو بردار."><div className="checkout-saved"><div className="checkout-saved-ribbon"><span><Check size={19}/></span>جزئیات این سفارش همیشه توی حسابت می‌مونه.</div><OrderCard order={saved} onChange={setSaved}/><Link className="text-link" href={customer?.role==='admin'?'/admin/':'/my-account/?tab=orders'}>دیدن سفارش‌ها <ArrowLeft size={16}/></Link></div></CheckoutShell>;
 if(loading||cartLoading)return <CheckoutShell step={cartLoading?2:1}><PageSkeleton variant="checkout" label="در حال آماده‌سازی تسویه‌حساب"/></CheckoutShell>;
 if(!cart.length)return <CheckoutShell step={0} title="یه جای خالی برای دلخوشی" description="اول یه دوست کوچولو برای خودت انتخاب کن؛ بعد اینجا منتظرتیم."><div className="checkout-empty"><div className="checkout-empty-art" aria-hidden="true"><ShoppingBag/><Heart/><span>♡</span></div><h2>سبدت هنوز یه کوچولو خالیه!</h2><Link className="button" href="/shop/">بریم یه دلخوشی پیدا کنیم <ArrowLeft size={18}/></Link>{catalog.printingEnabled&&<Link className="text-link" href="/custom-print/">یا طرح خودت رو بساز</Link>}</div></CheckoutShell>;
 const custom=cart.some(i=>i.custom),legacy=cart.some(i=>i.custom&&i.custom.schemaVersion!==3);
 const receipt=<CheckoutReceipt cart={cart} quote={quote} busy={quoteBusy} error={quoteError}/>;
 if(customer?.role==='admin')return <CheckoutShell step={1} title="ورود با حساب مشتری" description="برای تکمیل خرید، از مدیریت خارج شو و با شمارهٔ مشتری وارد شو.">
  <div className="checkout-grid checkout-guest-grid">{receipt}
   <div className="checkout-guest">
    <div className="commerce-card login-card">
     <span className="commerce-icon"><ShieldCheck/></span>
     <h2>با حساب مدیر وارد شدی</h2>
     <button className="button" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await logout()}catch(e){setError(e.message)}finally{setBusy(false)}}}>خروج و ورود به حساب مشتری</button>
     <Link href="/admin/" className="text-link">برگشت به مدیریت فروشگاه</Link>
     {error&&<p role="alert">{error}</p>}
    </div>
   </div>
  </div>
 </CheckoutShell>;
 if(!customer)return <CheckoutShell step={1} title="یه سلام، تا ادامهٔ قصه" description="با شماره‌ات وارد شو؛ سبد قشنگت همین‌جا منتظرته."><div className="checkout-grid checkout-guest-grid">{receipt}<div className="checkout-guest"><LoginCard context="checkout"/><div className="checkout-trust"><ShieldCheck size={19}/><p>با تأیید شماره، حسابت ساخته می‌شه و رسید سفارشت همیشه در دسترسته.</p></div></div></div></CheckoutShell>;
 return <CheckoutShell><div className="checkout-grid">{receipt}<form className="checkout-address-card" onSubmit={submit}><div className="checkout-form-section"><div className="checkout-section-heading"><span><UserRound size={21}/></span><div><h2>این دلخوشی برای کیه؟</h2><p>نام و شمارهٔ کسی که بسته رو تحویل می‌گیره.</p></div><small>۰۱</small></div><div className="checkout-field-grid"><label>نام و نام خانوادگی گیرنده<input name="name" defaultValue={customer.name} required minLength="3" maxLength="80" autoComplete="shipping name" placeholder="نام کامل گیرنده"/></label><label>شماره موبایل گیرنده<input name="phone" type="tel" defaultValue={customer.phone} required dir="ltr" inputMode="tel" autoComplete="shipping tel" maxLength="18" placeholder="09xxxxxxxxx"/></label></div></div><div className="checkout-form-section"><div className="checkout-section-heading"><span><MapPin size={21}/></span><div><h2>کجا به دستت برسه؟</h2><p>یه نشونی دقیق، برای رسیدن یه بستهٔ دوست‌داشتنی.</p></div><small>۰۲</small></div><div className="checkout-field-grid"><label>استان<input name="province" required maxLength="60" autoComplete="shipping address-level1" placeholder="نام استان"/></label><label>شهر<input name="city" required maxLength="60" autoComplete="shipping address-level2" placeholder="نام شهر"/></label><label className="checkout-full-field">آدرس کامل<textarea name="street" required minLength="10" maxLength="600" autoComplete="shipping street-address" rows="3" placeholder="خیابان، کوچه، پلاک و واحد رو بنویس…"/></label><label className="checkout-postcode">کدپستی ده‌رقمی<input name="postalCode" required minLength="10" maxLength="10" pattern="[0-9۰-۹٠-٩]{10}" inputMode="numeric" dir="ltr" autoComplete="shipping postal-code" placeholder="کدپستی ده‌رقمی"/><small>کدپستی نشانیِ گیرنده، بدون فاصله</small></label></div><details className="checkout-optional-note"><summary><MessageCircle size={17}/><span>نکته‌ای برای سفارشت داری؟</span><small>اختیاری</small><ChevronDown size={16}/></summary><label><span className="checkout-sr-only">یادداشت سفارش</span><textarea name="note" rows="2" maxLength="1000" placeholder="هر چیزی که بهتره دربارهٔ سفارشت بدونیم…"/></label></details></div><details className="checkout-design-review"><summary><span><Package size={18}/>{custom?'بررسی طرح‌ها و جزئیات سفارش':'نگاهی به جزئیات سفارش'}</span><ChevronDown size={17}/></summary><OrderReview items={quote?.items??cart}/></details><label className="checkout-confirm"><input type="checkbox" name="confirmed" required/><span><b>همه‌چیز همونیه که می‌خوام ♡</b><small>آدرس، رنگ و سایز محصول‌ها را بررسی کردم.{custom&&' فایل اصلی، محل و اندازهٔ چاپ‌ها را هم تأیید می‌کنم.'}</small></span></label>{legacy&&<p className="error" role="alert">فایل اصلی طرح قدیمی را در طراح لباس دوباره بارگذاری کن.</p>}{error&&<p className="error" role="alert">{error}</p>}<div className="checkout-submit-area"><div className="checkout-submit-total"><span>مبلغ قابل پرداخت</span><strong>{quoteBusy?<SkeletonValue decorative/>:quoteError?'نیازمند بررسی':quote?.totals.finalTotal==null?'پس از تأیید':<>{money(quote.totals.finalTotal)} <small>تومان</small></>}</strong></div><button className="button checkout-submit" disabled={busy||legacy||quoteBusy||!!quoteError||!quote}><span><LockKeyhole size={18}/>{busy?'داریم سفارشت رو ثبت می‌کنیم…':'ثبت سفارش و انتخاب درگاه'}</span>{busy?<SkeletonMark/>:<ArrowLeft size={20}/>}</button><p><ShieldCheck size={14}/>این مرحله سفارش را ثبت می‌کند؛ پرداخت در قدم بعد انجام می‌شود.</p></div></form></div></CheckoutShell>;
}
export function PaymentResult(){
 const params=useSearchParams();const {customer,loading}=useAuth();const [result,setResult]=useState({key:'',order:null,error:''});const sequence=useRef(0);const id=params.get('order'),key=`${id}:${customer?.id||''}`;const current=result.key===key,order=current?result.order:null,error=current?result.error:'';
 async function load(notify = false){const run=++sequence.current;setResult({key,order:null,error:''});try{if(!/^LC-[A-F0-9]{16}$/.test(id||''))throw Error('شناسه سفارش معتبر نیست.');const next=await trpc.orders.detail.query(id, { context: notify ? { successMessage: 'وضعیت سفارش به‌روز شد.' } : {} });if(run===sequence.current)setResult({key,order:next,error:''})}catch(e){if(run===sequence.current)setResult({key,order:null,error:e.message})}}
 useEffect(()=>{if(customer)load();return()=>{sequence.current++}},[key]);
 useEffect(()=>{if(order)document.title=`${order.paymentStatus==='paid'?'پرداخت موفق':order.payments?.[0]?.status==='failed'?'پرداخت انجام نشد':'وضعیت پرداخت'} | لیشا`},[order]);
 if(loading)return <section className="wrap skeleton-page"><PageSkeleton variant="login" label="در حال بررسی حساب برای پیگیری پرداخت"/></section>;
 if(!customer)return <section className="wrap account-commerce"><h1>پیگیری وضعیت پرداخت</h1><LoginCard/></section>;
 if(!order&&!error)return <section className="wrap skeleton-page"><PageSkeleton variant="list" label="در حال دریافت وضعیت پرداخت"/></section>;
 return <section className="wrap checkout-success"><div className={`commerce-success payment-outcome ${order?.paymentStatus==='paid'?'outcome-paid':order?.payments?.[0]?.status==='failed'?'outcome-failed':''}`}><span className="commerce-icon">{order?.paymentStatus==='paid'?<Check/>:<RefreshCw/>}</span><h1>{order?.paymentStatus==='paid'?'پرداختت با موفقیت انجام شد ♡':order?.payments?.[0]?.status==='failed'?'پرداخت انجام نشد':'وضعیت پرداخت تو'}</h1><p>{order?.paymentStatus==='paid'?'رسید و جزئیات سفارش در پروفایلت ذخیره شده است.':order?.payments?.[0]?.status==='failed'?'سفارشت محفوظ است؛ می‌توانی مبلغ و درگاه را بررسی و دوباره تلاش کنی.':'وضعیت از سرور دریافت می‌شود؛ اگر نتیجه مشخص نیست، استعلام پرداخت را بزن.'}</p></div>{error&&<p className="error" role="alert">{error}</p>}{order&&<OrderCard order={order} onChange={next=>setResult({key,order:next,error:''})}/>}<div className="inline-actions"><button className="text-link" onClick={()=>load(true)}><RefreshCw size={16}/>دریافت وضعیت تازه</button><Link className="text-link" href="/my-account/?tab=orders">سفارش‌های من</Link></div></section>;
}
