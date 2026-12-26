export type PublicReview={id:string;productId:string;author:string;rating:number;body:string;createdAt:string};
export type Review=PublicReview&{orderId:string;status:'pending'|'approved'|'rejected'|'hidden';reason?:string;moderatedAt?:string;moderatedBy?:string};
export type BusinessDetails={addressConfirmed:boolean;street:string;locality:string;region:string;postalCode:string;country:string;shippingConfirmed:boolean;handlingMin:string;handlingMax:string;transitMin:string;transitMax:string;returnsConfirmed:boolean;returnCategory:''|'none'|'finite'|'unlimited';returnDays:string;returnMethod:''|'mail'|'store';refundType?:''|'FullRefund'|'ExchangeRefund'|'StoreCreditRefund';returnFees:''|'free'|'customer'};
export type Brand={bankBin?:string;heroEyebrow?:string;heroCta?:string;heroCaption?:string;heroStamp?:string;featuredTitle?:string;storyTitle?:string;storyImage?:string;journalTitle?:string;benefits?:string;business?:BusinessDetails;demo?:boolean;name:string;tagline:string;description:string;logo:string;favicon:string;shareImage:string;color:string;accent:string;phone:string;email:string;address:string;zalo:string;facebook:string;bankName:string;bankAccount:string;bankHolder:string;seoTitle:string;seoDescription:string;heroTitle:string;heroText:string;heroImage:string;story:string;shippingText:string;returnsText:string;privacyText:string;draft?:Partial<Brand>};
export type ProductOptionChoice={id:string;name:string;priceDelta:number;active:boolean};
export type ProductOptionGroup={id:string;name:string;type:'single'|'multiple';min:number;max:number;active:boolean;choices:ProductOptionChoice[]};
export type Product={id:string;name:string;sku:string;category:string;collections:string[];price:number;stock:number;unit:string;image:string;description:string;storage:string;mode:'fixed'|'quote';active:boolean;featured:boolean;optionGroups?:ProductOptionGroup[];noteEnabled?:boolean};
export type Collection={sortOrder?:number;id:string;name:string;description:string;image:string};
export type Campaign={mobileImage?:string;id:string;title:string;text:string;image:string;href:string;startsAt:string;endsAt:string;active:boolean};
export type Article={id:string;title:string;summary:string;body:string;image:string;published:boolean};
export type Coupon={code:string;percent:number;minimum:number;maxDiscount:number;limit:number;used:number;endsAt:string;active:boolean};
export type Order={
  ops?:{handover?:{by:string;at:string};packed?:{by:string;at:string};codCheck?:{by:string;at:string;amount:number};gift?:{boxes:number;pack:string;card:string;version:number};lots?:{code:string;qty:number}[];operator?:string;channel?:string;cost?:number;actualFee?:number;manualDiscount?:number;ready?:boolean;restocked?:boolean;failures?:{reason:string;at:string;tracking?:string}[]};
  carrier?:string;tracking?:string;
  refundedBy?:string;
  refundedAt?:string;
  refundReference?:string;
  refundReason?:string;
  paymentCode?:string;paidAt?:string;paymentSource?:string;sepayTransactionId?:string;paymentExpiresAt?:string;delivery?:{date:string;slot:string};id:string;number:string;key:string;fingerprint:string;createdAt:string;customer:{name:string;phone:string;address:string;region:string;note:string};items:{
    id:string;name:string;unit:string;quantity:number;price:number;
    options?:{id:string;name:string;groupId:string;groupName:string;priceDelta:number}[];
    note?:string;
  }[];subtotal:number;shipping:number;discount:number;total:number;coupon:string;payment:'cod'|'bank'|'cash';status:string;paymentStatus:string;note:string;brand:{name:string;phone:string;bankName:string;bankAccount:string;bankHolder:string;bankBin?:string};utm:string};
export type TrackedOrder = Pick<Order,
 'number'|'carrier'|'tracking'|'status'|'paymentStatus'|'total'|'createdAt'|'items'|'delivery'|'paymentExpiresAt'|'payment'|'paymentCode'|'paidAt'|'brand'
> & {pickupAddress?:string;reviewedProductIds?:string[]};
export type Inquiry={quantity?:number;id:string;createdAt:string;name:string;phone:string;email:string;message:string;type:'contact'|'quote'|'after_sales';productId:string;orderId:string;status:string;assignee:string};
export type ShopState={salesMode?:'trial'|'paused'|'open';payments?:{enabled:boolean;accountNumber:string;gateway:string;bankBin:string};reviews?:Review[];notifications?:{enabled:boolean;phone:string;enabledAt?:string;command?:string;requestId?:string};zaloStatus?:{state:string;message?:string;qr?:string;expiresAt?:number;updatedAt:string};notificationLog?:Record<string,{sent:boolean;attempts:number;at:string;retryAt:number}>;brand:Brand;brandHistory:Brand[];products:Product[];collections:Collection[];campaigns:Campaign[];articles:Article[];coupons:Coupon[];orders:Order[];inquiries:Inquiry[];admins:{id:string;email:string;role:'owner'|'staff'|'editor'}[];audit:{at:string;actor:string;action:string}[];shipping:{fee:number;freeFrom:number;regionLabel:string;enabled:boolean;paymentMinutes?:number;scheduleEnabled?:boolean;exceptions?:{date:string;slot?:string;closed:boolean;capacity?:number;boxLimit?:number}[];pickup?:{enabled:boolean;address:string;start:string;end:string;capacity:number};leadHours?:number;maxDays?:number;slots?:{label:string;start:string;boxLimit?:number;capacity:number}[]};rate:{[key:string]:{count:number;until:number}};events:{name:string;at:string;source:string}[]};
export type PublicData=Pick<ShopState,'salesMode'|'brand'|'products'|'collections'|'campaigns'|'articles'|'shipping'>&{reviews?:PublicReview[]};
