// Supported photo templates and print limits. Product details and offsets come from the store.
export const specVersion = 'lisha-print-3.2';
export const models = {
  sweatshirts: {name:'دورس'},
  hoodies: {name:'هودی',drawstrings:false},
};
export function printableGarments(products) {
  return products.filter(p => p.type === 'custom' && p.status === 'active' && Object.hasOwn(models, p.kind)
    && p.id === 'blank-' + p.kind && p.variants.length);
}
export function printingEnabled(products, pricing) {
  return Boolean(pricing && printableGarments(products).length);
}
export const parts = {front:'جلوی لباس',back:'پشت لباس',rightSleeve:'آستین راست',leftSleeve:'آستین چپ',hood:'کلاه هودی'};
export const views = {front:'روبه‌رو',right:'سمت راست',back:'پشت',left:'سمت چپ'};
const slot = (part,name,view,anchor,maxW,maxH,px,py,extra={}) => ({part,name,view,anchor,maxWidthCm:maxW,maxHeightCm:maxH,photoCenter:{x:px,y:py},...extra});
// Photo coordinates are visual only and never sent as physical measurements.
// +x is the wearer's left; +y is towards the hem. Origin is defined by each anchor.
export const slots = {
 'front.center':slot('front','وسط سینه','front','وسط درز یقه جلو',20,30,50,46,{fixedFrame:true}),
 'front.upperRight':slot('front','بالا راست','front','وسط درز یقه جلو',10,10,37,35),
 'front.upperLeft':slot('front','بالا چپ','front','وسط درز یقه جلو',10,10,63,35),
 'front.pocket':slot('front','روی جیب','front','وسط درز یقه جلو',20,12,50,73,{hoodieOnly:true}),
 'front.pocketRight':slot('front','سمت راست جیب','front','وسط درز یقه جلو',7,10,35,73,{hoodieOnly:true}),
 'front.pocketLeft':slot('front','سمت چپ جیب','front','وسط درز یقه جلو',7,10,65,73,{hoodieOnly:true}),
 'back.center':slot('back','وسط پشت','back','وسط درز یقه پشت',20,30,50,57,{fixedFrame:true}),
 'rightSleeve.upper':slot('rightSleeve','بالای آستین','right','وسط درز سرشانه راست',10,12,49,39),
 'rightSleeve.middle':slot('rightSleeve','وسط آستین','right','وسط درز سرشانه راست',10,16,49,58),
 'rightSleeve.lower':slot('rightSleeve','پایین آستین','right','وسط درز سرشانه راست',8,10,49,78),
 'leftSleeve.upper':slot('leftSleeve','بالای آستین','left','وسط درز سرشانه چپ',10,12,51,39),
 'leftSleeve.middle':slot('leftSleeve','وسط آستین','left','وسط درز سرشانه چپ',10,16,51,58),
 'leftSleeve.lower':slot('leftSleeve','پایین آستین','left','وسط درز سرشانه چپ',8,10,51,78),
 'hood.right':slot('hood','سمت راست کلاه','right','وسط تاج کلاه، سمت راست',10,10,48,14,{hoodieOnly:true}),
 'hood.left':slot('hood','سمت چپ کلاه','left','وسط تاج کلاه، سمت چپ',10,10,52,14,{hoodieOnly:true}),
 'hood.center':slot('hood','وسط کلاه','back','وسط تاج کلاه، پشت',10,10,50,18,{hoodieOnly:true})
};
export const slotIds = (kind,part) => Object.hasOwn(models,kind)?Object.keys(slots).filter(id=>(!slots[id].hoodieOnly||kind==='hoodies')&&(!part||slots[id].part===part)):[];
export const printEntries = custom => Object.entries(custom?.prints||{}).filter(([id,p])=>slots[id]&&slotIds(custom.kind).includes(id)&&p.assetId);
export function fitDimensions(slotId,widthCm,pixelWidth,pixelHeight){
 const s=slots[slotId], ratio=pixelHeight/pixelWidth;
 const maxWidth=Math.floor(Math.min(s.maxWidthCm,s.maxHeightCm/ratio)*100)/100;
 const width=s.fixedFrame?maxWidth:Math.max(Math.min(.5,maxWidth),Math.min(maxWidth,Number(widthCm)||Math.min(16,maxWidth)));
 return {widthCm:Math.round(width*100)/100,heightCm:Math.round(width*ratio*100)/100,maxWidthCm:Math.floor(maxWidth*100)/100};
}
export function productionPlacement(slotId,print,asset,offsets){
 const s=slots[slotId];const dimensions=fitDimensions(slotId,print.widthCm,asset.width,asset.height);
 return {slotId,part:s.part,partName:parts[s.part],positionName:s.name,view:s.view,unit:'cm',widthCm:dimensions.widthCm,heightCm:dimensions.heightCm,...(s.fixedFrame?{printFrameCm:{width:s.maxWidthCm,height:s.maxHeightCm},fit:'contain'}:{}),rotationDegrees:0,anchor:s.anchor,centerOffsetCm:offsets?.[slotId]?{...offsets[slotId]}:null,coordinateConvention:'wearer-left +x; towards-hem +y; offsets locate artwork center',keepAspectRatio:true,crop:'none',background:'preserve-original',assetId:asset.id,fileName:asset.fileName,pixelWidth:asset.width,pixelHeight:asset.height,sourcePixelWidth:asset.sourcePixelWidth||asset.width,sourcePixelHeight:asset.sourcePixelHeight||asset.height,exifOrientation:asset.exifOrientation||1,autoOrientOriginal:true,effectiveDpi:Math.round(asset.width/(dimensions.widthCm/2.54)),sha256:asset.sha256,bytes:asset.bytes,mime:asset.mime,originalUrl:asset.originalUrl,previewUrl:asset.previewUrl};
}
export const calibration = {version:'placement-2',status:'requires_supplier_confirmation',unit:'cm',notice:'جای دقیق طرح با توجه به درزها و اندازهٔ لباس پیش از چاپ بررسی می‌شود.'};
