"use client";
import {useEffect,useState} from "react";
import {configuredPhotoPriceCents,isNotebookInterior,isStandardNotebookDiscOption,MAX_PHOTO_COPIES,type ConfiguredChoice,type ProductOptionGroup,type PhotoPaper} from "@/lib/commerce";
import type {PublicProduct} from "@/lib/cart-client";
import {readPrivatePhoto,validateCustomerPhotos,type PhotoReference} from "@/lib/private-cart-photos";
export type PhotoDraft=PhotoReference & {file?:File};
function PhotoPreview({photo,itemId}:{photo:PhotoDraft;itemId?:string}){
  const [url,setUrl]=useState("");
  useEffect(()=>{
    let active=true,objectUrl="";
    setUrl("");
    async function load(){
      try{
        const file=photo.file??(itemId?await readPrivatePhoto(itemId,photo):undefined);
        if(!file||!active)return;
        objectUrl=URL.createObjectURL(file);setUrl(objectUrl);
      }catch{}
    }
    void load();
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[photo.file,photo.id,photo.fileName,itemId]);
  return url?<img src={url} alt="" style={{width:72,height:72,objectFit:"contain",borderRadius:6}}/>:null;
}
export function PhotoEditor({product,photos,onChange,onError,en,disabled,itemId}:{product:PublicProduct;photos:PhotoDraft[];onChange:(next:PhotoDraft[])=>void;onError:(message:string)=>void;en:boolean;disabled:boolean;itemId?:string}){
  const money=(cents:number)=>new Intl.NumberFormat(en?"en-MX":"es-MX",{style:"currency",currency:"MXN"}).format(cents/100);
  function update(next:PhotoDraft[]){
    onChange(next);
    try{configuredPhotoPriceCents(product,next);onError("");}catch(e){onError(e instanceof Error?e.message:"Fotografías no válidas.");}
  }
  const price=(()=>{try{return configuredPhotoPriceCents(product,photos)}catch{return null}})();
  const interior=photos.filter(p=>isNotebookInterior(product,p.slotId));
  const opalina=interior.filter(p=>(p.paper??"opalina")==="opalina").reduce((n,p)=>n+(p.copies??1),0);
  return <div className="catalog__photos">
    <h4>{en?"Your photos for personalization":"Tus fotografías para personalización"}</h4>
    <p>{en?"Photos stay private on this device until you submit the request.":"Las fotografías permanecen privadas en este dispositivo hasta que envíes la solicitud."}</p>
    {product.photoSlots?.map(slot=><fieldset key={slot.id} disabled={disabled} style={{border:"1px solid #e7ccc3",borderRadius:8,margin:"12px 0",padding:10,minWidth:0}}>
      <legend>{slot.label}</legend>
      {isNotebookInterior(product,slot.id)&&<p>{en?"12 opalina prints included; up to 90 additional at MXN $5 each. Photo paper $10; laminated $15.":"12 impresiones en opalina incluidas; hasta 90 adicionales a $5 MXN c/u. Papel fotográfico $10; enmicado $15."}</p>}
      {photos.filter(p=>p.slotId===slot.id).map(photo=><div key={photo.id} style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8,padding:"10px 0",borderBottom:"1px solid #e7ccc3"}}>
        <PhotoPreview photo={photo} itemId={itemId}/><span style={{overflowWrap:"anywhere",flex:"1 1 120px"}}>{photo.fileName}</span>
        {isNotebookInterior(product,slot.id)&&<>
          <label>{en?"Paper":"Papel"} <select value={photo.paper??"opalina"} onChange={e=>update(photos.map(p=>p.id===photo.id?{...p,paper:e.target.value as PhotoPaper}:p))}>
            <option value="opalina">Opalina</option><option value="photographic">{en?"Photo paper":"Fotográfico"} ($10)</option><option value="laminated">{en?"Laminated photo":"Fotográfico enmicado"} ($15)</option>
          </select></label>
          <label>{en?"Copies":"Copias"} <input type="number" min={1} max={MAX_PHOTO_COPIES} value={photo.copies??1} style={{width:70}} onChange={e=>{const copies=Number(e.target.value);if(Number.isSafeInteger(copies)&&copies>=1&&copies<=MAX_PHOTO_COPIES)update(photos.map(p=>p.id===photo.id?{...p,copies}:p));}}/></label>
        </>}
        <button type="button" onClick={()=>update(photos.filter(p=>p.id!==photo.id))}>{en?"Remove":"Eliminar"}</button>
        <label>{en?"Replace":"Reemplazar"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;const error=validateCustomerPhotos([file],1);if(error){onError(error);return;}update(photos.map(p=>p.id===photo.id?{...p,id:crypto.randomUUID(),file,fileName:file.name}:p));}}/></label>
      </div>)}
      <label>{en?"Add photos":"Agregar fotografías"} <input type="file" accept="image/jpeg,image/png,image/webp" multiple={slot.maxFiles>1} disabled={disabled||photos.filter(p=>p.slotId===slot.id).length>=slot.maxFiles} onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";
        const error=validateCustomerPhotos(files,slot.maxFiles-photos.filter(p=>p.slotId===slot.id).length);
        if(error){onError(error);return;}
        update([...photos,...files.map(file=>({id:crypto.randomUUID(),slotId:slot.id,slotLabel:slot.label,fileName:file.name,file,...(isNotebookInterior(product,slot.id)?{paper:"opalina" as const,copies:1}:{})}))]);
      }}/></label>
    </fieldset>)}
    {product.photoSlots?.some(s=>isNotebookInterior(product,s.id))&&<p role="status">{en?"Opalina included":"Opalina incluidas"}: {Math.min(opalina,12)}/12 · {en?"Additional":"Adicionales"}: {Math.max(0,opalina-12)}/90 · {en?"Prints":"Impresiones"}: {interior.reduce((n,p)=>n+(p.copies??1),0)} · {en?"Photo extras":"Adicional de fotografías"}: <strong>{price===null?"—":money(price)}</strong></p>}
  </div>;
}
export function DiscPicker({product,group,choices,onChange,en}:{product:PublicProduct;group:ProductOptionGroup;choices:ConfiguredChoice[];onChange:(choices:ConfiguredChoice[])=>void;en:boolean}){
  const options=group.options.filter(o=>isStandardNotebookDiscOption(product,o));
  if(!options.length)return null;
  const money=(cents:number)=>new Intl.NumberFormat(en?"en-MX":"es-MX",{style:"currency",currency:"MXN"}).format(cents/100);
  const current=choices.find(c=>c.groupId===group.id&&options.some(o=>o.id===c.optionId)&&c.units===8);
  const hasOld=choices.some(c=>c.groupId===group.id&&options.some(o=>o.id===c.optionId));
  return <label style={{display:"block",margin:"8px 0"}}>{en?"Disc color (8 matching discs)":"Color de discos (8 del mismo color)"}
    <select style={{display:"block",maxWidth:"100%",padding:8}} value={current?.optionId??(hasOld?"invalid":"")} onChange={e=>{
      const id=e.target.value;
      const rest=choices.filter(c=>!product.optionGroups.some(g=>g.id===c.groupId&&g.options.some(o=>o.id===c.optionId&&isStandardNotebookDiscOption(product,o))));
      onChange(id?[...rest,{groupId:group.id,optionId:id,units:8}]:rest);
    }}>
      {hasOld&&!current&&<option value="invalid" disabled>{en?"Choose a new color":"Selecciona nuevamente el color"}</option>}
      <option value="">{en?"Standard discs (no extra)":"Discos estándar (sin adicional)"}</option>
      {options.map(o=><option key={o.id} value={o.id}>{o.label} — {money(o.priceCents*(o.pricingMode==="perUnit"?8:1))} / 8</option>)}
    </select>
  </label>;
}
export function PaperPreview({group,choices,en}:{group:ProductOptionGroup;choices:ConfiguredChoice[];en:boolean}){
  if(!/tipo de hojas/i.test(group.title))return null;
  const option=group.options.find(o=>choices.some(c=>c.groupId===group.id&&c.optionId===o.id));
  if(!option)return null;
  const label=option.label.toLowerCase();
  const line="linear-gradient(to bottom,transparent 95%,#b9bac2 95%)";
  const grid="linear-gradient(to right,transparent 95%,#b9bac2 95%),"+line;
  const background=label.includes("punto")?"radial-gradient(#a0a0a8 1px,transparent 1px)":label.includes("raya")?line:label.includes("cuadro")?grid:"none";
  const size=label.includes("grande")?"24px 24px":label.includes("raya")?"100% 18px":"12px 12px";
  return <figure style={{margin:"12px 0"}}>
    {option.imageUrl?<img src={option.imageUrl} alt={option.label} style={{maxWidth:"100%",maxHeight:240,objectFit:"contain"}}/>:<div role="img" aria-label={option.label} style={{width:"min(100%,240px)",height:160,backgroundColor:"white",backgroundImage:background,backgroundSize:size,border:"1px solid #d7c7bf",borderRadius:4}}/>}
    <figcaption>{option.label}{option.imageUrl?"":en?" — illustrative preview":" — vista ilustrativa"}</figcaption>
  </figure>;
}
