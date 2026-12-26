import {z} from 'zod';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../lib/shop/seed.ts';
import {placeOrder} from '../lib/shop/commerce.ts';
import {submitReview,moderateReview,publicReviews,reviewSummary} from '../lib/shop/reviews.ts';
import {structuredData,serializeJsonLd} from '../lib/shop/structured-data.ts';
function fixture(){const s=initialState();const o=placeOrder(s,{items:[{id:'com-tuoi',quantity:1}],customer:{name:'Khách thử',phone:'0901234567',address:'12 Phố Huế',region:'hanoi',note:''},payment:'cod',key:crypto.randomUUID()});o.status='completed';o.paymentStatus='paid';const b={number:o.number,phone:o.customer.phone,productId:'com-tuoi',author:'Khách thử',rating:4,body:'Cốm thơm, gói hàng cẩn thận.'};return {s,o,b};}
test('review requires matching order, phone, completed payment and purchased product',()=>{const {s,o,b}=fixture();for(const bad of [{phone:'0901111111'},{number:'UNKNOWN'},{productId:'banh-com'}])assert.throws(()=>submitReview(s,{...b,...bad}));for(const status of ['new','shipping','cancelled']){o.status=status;assert.throws(()=>submitReview(s,b));}o.status='completed';o.paymentStatus='unpaid';assert.throws(()=>submitReview(s,b));o.paymentStatus='paid';assert.equal(submitReview(s,b).status,'pending');});
test('validates rating, author and text; ignores client supplied approval',()=>{const {s,b}=fixture();for(const bad of [{rating:0},{rating:6},{rating:2.5},{rating:'5'},{author:' '},{body:'short'},{body:'x'.repeat(2001)}])assert.throws(()=>submitReview(s,{...b,...bad}));submitReview(s,{...b,status:'approved',orderId:'forged'});assert.equal(s.reviews![0].status,'pending');assert.deepEqual(publicReviews(s),[]);assert.throws(()=>submitReview(s,b));});
test('moderation preserves original content and requires hiding/rejection reasons',()=>{const {s,b}=fixture();const r=submitReview(s,b);assert.throws(()=>moderateReview(s,{id:r.id,status:'hidden'},'owner'));moderateReview(s,{id:r.id,status:'approved',rating:5,body:'replaced'},'owner');assert.equal(publicReviews(s)[0].rating,4);assert.equal(publicReviews(s)[0].body,b.body);assert.equal(s.reviews![0].moderatedBy,'owner');assert.deepEqual(Object.keys(publicReviews(s)[0]).sort(),['id','productId','author','rating','body','createdAt'].sort());moderateReview(s,{id:r.id,status:'hidden',reason:'Thông tin riêng tư'},'owner');assert.equal(publicReviews(s).length,0);moderateReview(s,{id:r.id,status:'approved'},'owner');s.products[0].active=false;assert.equal(publicReviews(s).length,0);});
const reviewProduct = z.looseObject({
 aggregateRating:z.object({reviewCount:z.number(),ratingValue:z.number()}).optional(),
 review:z.array(z.object({author:z.object({name:z.string()}),reviewBody:z.string()})).optional()
});
test('aggregate and JSON-LD use approved reviews only, and disappear after last hidden',()=>{const {s,b}=fixture();const r=submitReview(s,{...b,body:'Thử </script><script>alert(1)</script>'});const data=()=>({...s,reviews:publicReviews(s)});const product=()=>reviewProduct.parse(structuredData(data(),['san-pham','com-tuoi'])!['@graph'].find(p=>p['@type']==='Product'));
 assert.equal(product().aggregateRating,undefined);moderateReview(s,{id:r.id,status:'approved'},'owner');assert.equal(product().aggregateRating!.reviewCount,1);assert.equal(product().aggregateRating!.ratingValue,4);assert.equal(product().review![0].author.name,b.author);assert.ok(!serializeJsonLd(product()).includes('</script>'));assert.equal(product().review![0].reviewBody,s.reviews![0].body);
 s.reviews!.push({...s.reviews![0],id:'pending',rating:1,status:'pending'});assert.equal(reviewSummary(publicReviews(s),'com-tuoi').rating,4);s.reviews!.push({...s.reviews![0],id:'second',rating:5});assert.equal(product().aggregateRating!.ratingValue,4.5);assert.equal(product().aggregateRating!.reviewCount,2);
 s.shipping.enabled=false;assert.equal(product().offers,undefined);assert.equal(product().aggregateRating!.reviewCount,2);s.shipping.enabled=true;
 for(const id of [r.id,'second'])moderateReview(s,{id,status:'hidden',reason:'Test'},'owner');assert.equal(product().aggregateRating,undefined);assert.equal(product().review,undefined);
});
