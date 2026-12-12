import test from 'node:test';
import assert from 'node:assert/strict';
import {addItem,setQuantity,cartTotal,editDesign,syncDesignColor,preferredVariant} from '../src/store.js';
test('different sizes remain separate, same size combines and totals stay correct',()=>{
 let cart=addItem([],{key:'cat-M',price:890000,qty:1});
 cart=addItem(cart,{key:'cat-L',price:890000,qty:2});
 cart=addItem(cart,{key:'cat-M',price:890000,qty:2});
 assert.equal(cart.length,2); assert.equal(cart[0].qty,3); assert.equal(cartTotal(cart),4450000);
});
test('quantity is capped at ten and removing an item changes the total',()=>{
 let cart=addItem([],{key:'tote',qty:9,price:390000});
 cart=addItem(cart,{key:'tote',qty:5,price:390000});
 assert.equal(cart[0].qty,10);assert.equal(cartTotal(cart),3900000);
 cart=setQuantity(cart,'tote',0);assert.equal(cart.length,0);assert.equal(cartTotal(cart),0);
});

test('editing a print changes the selected variant and repairs older color mismatches',()=>{
 const original={key:'a',variantId:'lilac-M',qty:2,colorId:'lilac',custom:{colorId:'lilac'}};
 const other={key:'b',qty:1};
 const custom={colorId:'black',colorName:'مشکی',prints:{front:{assetId:'original'}}};
 const [edited,unchanged]=editDesign([original,other],'a',{variantId:'black-L'},'L',custom);
 assert.equal(edited.colorId,'black');
 assert.equal(edited.colorName,custom.colorName);
 assert.equal(edited.variantId,'black-L');
 assert.equal(edited.qty,2);
 assert.equal(edited.size,'L');
 assert.equal(edited.custom.prints.front.assetId,'original');
 assert.equal(unchanged,other);
 assert.equal(syncDesignColor({...original,custom}).colorId,'black');
 assert.equal(original.colorId,'lilac');
});

test('a change of color selects a matching in-stock size when possible',()=>{
 const options=[{colorId:'red',size:'M',available:1},{colorId:'blue',size:'M',available:0},{colorId:'blue',size:'L',available:1}];
 assert.equal(preferredVariant(options,'blue','M').size,'L');
 assert.equal(preferredVariant(options,'red','L').size,'M');
 assert.equal(preferredVariant(options,'unknown','S'),undefined);
});
