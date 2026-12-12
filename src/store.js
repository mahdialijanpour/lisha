import {cartDesignPrice} from '../shared/pricing.js';

// Persisted cart selections are repriced against the live catalog.
export function refreshCart(cart, {allProducts,pricing}) {
  if (!cart.length) return cart;
  return cart.flatMap(item=>{
    const product=allProducts.find(p=>p.id===(item.custom?'blank-'+item.custom.kind:item.id));
    const variant=product?.variants.find(v=>item.variantId?v.id===item.variantId:v.size===item.size&&(!item.custom||v.colorId===item.custom.colorId));
    if(item.custom){
      const quote=variant&&pricing&&item.custom.schemaVersion===3?cartDesignPrice(variant.price??product.price,item.custom,pricing):null;
      // Preserve previously uploaded artwork even if the blank or tariff has been withdrawn.
      return [syncDesignColor({...item,name:product?.name??item.custom.model?.name,image:product?.image??item.custom.model?.image,variantId:variant?.id??item.variantId,pricing:quote,price:quote?.unitTotal??null,unavailable:!quote})];
    }
    if(!variant || product.type!=='ready')return [];
    return [{...product,qty:item.qty,key:variant.id,size:variant.size,colorId:variant.colorId,colorName:variant.colorName,price:variant.price??product.price,variantId:variant.id}];
  });
}
export function addItem(cart,item){const found=cart.find(x=>x.key===item.key);return found?cart.map(x=>x.key===item.key?{...x,qty:Math.min(10,x.qty+item.qty)}:x):[...cart,item];}
export function setQuantity(cart,key,qty){return qty<=0?cart.filter(x=>x.key!==key):cart.map(x=>x.key===key?{...x,qty:Math.min(10,qty)}:x);}
export function cartTotal(cart){return cart.reduce((sum,x)=>sum+x.price*x.qty,0);}

// Keep older saved carts and edited designs aligned with the actual print color.
export function syncDesignColor(item) {
  const design = item.custom;
  if (!design?.colorId || (item.colorId === design.colorId && item.colorName === design.colorName)) return item;
  return { ...item, colorId: design.colorId, colorName: design.colorName };
}

export function editDesign(cart, key, product, size, custom) {
  return cart.map(item => item.key === key && item.custom
    ? syncDesignColor({ ...item, ...product, size, custom })
    : item);
}

export function preferredVariant(variants, colorId, size) {
  const options = variants.filter(v => v.colorId === colorId);
  return options.find(v => v.size === size && v.available > 0)
    ?? options.find(v => v.available > 0)
    ?? options.find(v => v.size === size)
    ?? options[0];
}
