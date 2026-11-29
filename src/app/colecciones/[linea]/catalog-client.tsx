"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import "./catalog.css";
import { addConfiguredProduct, type PublicProduct } from "@/lib/cart-client";
import { useSiteLanguage } from "@/lib/language-client";
import { configuredUnitPriceCents, configuredPhotoPriceCents, isStandardNotebook, isStandardNotebookDiscOption, type ConfiguredChoice, type CommercialProduct } from "@/lib/commerce";
import { storePrivatePhotos, deletePrivatePhotos, type PendingPhoto, type PhotoReference } from "@/lib/private-cart-photos";


import {PhotoEditor,DiscPicker,PaperPreview,type PhotoDraft} from "@/app/photo-configuration";

function ProductConfigurator({ product }: { product: PublicProduct }) {
  const {language} = useSiteLanguage();
  const en = language === "en";
  const money = (cents: number) => new Intl.NumberFormat(en ? "en-MX" : "es-MX", {style:"currency",currency:"MXN"}).format(cents/100);
  const [choices, setChoices] = useState<ConfiguredChoice[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [success, setSuccess] = useState("");
  const [photos,setPhotos]=useState<PhotoDraft[]>([]);
  const [showVideo,setShowVideo]=useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [activeImage, setActiveImage] = useState(0);
  const gallery=[...new Set([product.imageUrl,...(product.galleryImageUrls??[])].filter((x):x is string=>Boolean(x)))];
  const selectedImage=gallery[activeImage]??gallery[0];

  function toggle(groupId: string, optionId: string, selection: "single" | "multiple") {
    setChoices(old => {
      const found = old.some(c => c.groupId === groupId && c.optionId === optionId);
      if (selection === "single") return [{ groupId, optionId, units: 1 }, ...old.filter(c => c.groupId !== groupId)];
      return found ? old.filter(c => c.groupId !== groupId || c.optionId !== optionId) : [...old, { groupId, optionId, units: 1 }];
    });
    setSuccess(""); setError("");
  }

  const photoPrice=(()=>{try{return configuredPhotoPriceCents(product,photos)}catch{return null}})();
  const basePrice = (() => {
    try{return configuredUnitPriceCents({...product,baseMaterials:[],status:"published"} as CommercialProduct,choices);}
    catch{return null;}
  })();
  const price=basePrice===null||photoPrice===null?null:basePrice+photoPrice;
  const subtotal=price===null?null:price*(Number.isSafeInteger(quantity)&&quantity>0?quantity:0);
  async function add() {
    if (adding) return;
    setError(""); setSuccess(""); setAdding(true);
    const id=crypto.randomUUID();let attachments:PhotoReference[]=[];
    try {
      if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1000) throw new Error(en ? "Invalid product quantity." : "Cantidad de productos no válida.");
      configuredPhotoPriceCents(product,photos);
      configuredUnitPriceCents({...product,baseMaterials:[],status:"published"} as CommercialProduct,choices);
      const toStore:PendingPhoto[]=photos.map(p=>{if(!p.file)throw new Error("Falta archivo.");return {...p,file:p.file};});
      attachments=await storePrivatePhotos(id,toStore);
      addConfiguredProduct(product,choices,quantity,attachments,id);
      setSuccess(en ? "Added to your cart." : "Añadido al carrito compartido.");
      setPhotos([]);
    } catch (e) {
      if(attachments.length)void deletePrivatePhotos(id,attachments).catch(()=>{});
      const message = e instanceof Error ? e.message : "";
      setError(message.startsWith("Invalid option count") ? (en ? "Choose the required options, or ask the owner to enable standard purchase." : "Selecciona las opciones obligatorias o solicita habilitar la compra estándar.") : message || (en ? "Could not add item." : "No se pudo agregar el producto."));
    } finally {setAdding(false);}
  }

  return (
    <article className="catalog__product">
      <div className="catalog__media">
        {selectedImage ? <>
          {isStandardNotebook(product)?<button type="button" className="catalog__image-link" onClick={()=>setShowVideo(v=>!v)} aria-expanded={showVideo} aria-label={en?"View product video":"Ver video del producto"}>
            <img className="catalog__image" src={selectedImage} alt={product.title} loading="lazy"/>
          </button>:<a href={selectedImage} className="catalog__image-link" target="_blank" rel="noopener noreferrer"><img className="catalog__image" src={selectedImage} alt={product.title} loading="lazy"/></a>}
          {showVideo&&isStandardNotebook(product)&&<div className="catalog__video">
            {product.videoUrl?<video src={product.videoUrl} controls autoPlay playsInline preload="metadata" style={{width:"100%",maxHeight:"70vh"}}/>:<p role="status">{en?"Product video coming soon.":"Video del producto pendiente de publicación."}</p>}
            <button type="button" onClick={()=>setShowVideo(false)}>{en?"Close":"Cerrar"}</button>
          </div>}
          {gallery.length>1&&<div className="catalog__gallery" aria-label={en?"Product image gallery":"Galería de fotografías del producto"}>
            {gallery.map((url,i)=><button type="button" key={url} aria-label={(en?"View photo ":"Ver fotografía ")+(i+1)}
              aria-pressed={activeImage===i} className={"catalog__gallery-button"+(activeImage===i?" is-active":"")}
              onClick={()=>setActiveImage(i)}>
              <img src={url} alt="" loading="lazy"/>
            </button>)}
          </div>}
          <p className="catalog__image-hint">{isStandardNotebook(product)?(en?"Tap the photo to view the video.":"Toca la fotografía para ver el video."):(en?"Tap the photo to view it full size.":"Toca la fotografía para verla completa.")}</p>
        </> : <div className="catalog__placeholder" aria-hidden="true">ATHELIER</div>}
      </div>
      <div className="catalog__details">
        <h3>{product.title}</h3>
        {product.description && <p>{product.description}</p>}
        <div className="catalog__price">{en ? "From" : "Desde"} {money(product.basePriceCents)} <small>{en ? "VAT included where applicable" : "IVA incluido cuando aplique"}</small></div>
        {product.allowBasePurchase&&<button type="button" className="catalog__standard" onClick={()=>{setChoices([]);setError("");setSuccess("");}}>{en ? "Standard product — no extras" : "Producto estándar — sin adicionales"}{choices.length===0?" ✓":""}</button>}
        {product.optionGroups.map(group => <fieldset key={group.id} className="catalog__fieldset">
          <legend>{group.title}{group.required ? " *" : ""}</legend>
          <DiscPicker product={product} group={group} choices={choices} onChange={next=>{setChoices(next);setError("");setSuccess("");}} en={en}/>
          {group.options.filter(o=>!isStandardNotebookDiscOption(product,o)).map(option => {
            const active = choices.find(c=>c.groupId===group.id && c.optionId===option.id);
            return <div className="catalog__choice" key={option.id}>
              <label>
                <input type={group.selection === "single" ? "radio" : "checkbox"}
                  name={product.id+"-"+group.id} checked={Boolean(active)}
                  onChange={()=>toggle(group.id,option.id,group.selection)}/>
                <span>{option.label} <small>+ {money(option.priceCents)}{option.pricingMode==="perUnit"?(en ? " / unit" : " / unidad"):""}</small></span>
              </label>
              {active && option.pricingMode === "perUnit" && <input type="number" min="1"
                max={1000}
                value={active.units??1} aria-label={(en?"Quantity of ":"Cantidad de ")+option.label} onChange={e=>{
                  const units=Number(e.target.value);
                  if(!Number.isSafeInteger(units)||units<1||units>1000){setError(en?"Enter a valid quantity.":"Ingresa una cantidad válida.");return;}
                  setError("");setSuccess("");
                  setChoices(old=>old.map(c=>c.groupId===group.id&&c.optionId===option.id?{...c,units}:c));
                }}/>}
            </div>;
          })}
          {isStandardNotebook(product)&&<PaperPreview group={group} choices={choices} en={en}/>}
        </fieldset>)}
        {(product.photoSlots?.length??0)>0&&<PhotoEditor product={product} photos={photos} onChange={setPhotos} onError={setError} en={en} disabled={adding}/>}
        <div className="catalog__bottom">
          <label>{en ? "Quantity" : "Cantidad"}<input type="number" min="1" max="1000" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>
          <div><span>{en ? "Configured unit price" : "Precio unitario configurado"}</span><strong>{price===null?"—":money(price)} / {en ? "item" : "pieza"}</strong></div>
          <div className="catalog__subtotal"><span>{en ? "Subtotal" : "Subtotal"} ({quantity} {en ? "items" : "piezas"})</span><strong>{subtotal===null?"—":money(subtotal)}</strong></div>
          <button type="button" disabled={adding||price===null} onClick={()=>void add()}>{adding ? (en ? "Saving..." : "Guardando…") : (en ? "Add to cart" : "Agregar al carrito")}</button>
        </div>
        {success && <p className="catalog__success" role="status">{success} <Link href="/carrito">{en ? "View cart" : "Ver carrito"}</Link></p>}
        {error && <p className="catalog__error" role="alert">{error}</p>}
      </div>
    </article>
  );
}

export default function CollectionCatalog({ linea }: { linea: string }) {
  const {language} = useSiteLanguage();
  const en = language === "en";
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    fetch("/api/catalog/"+linea, { cache:"no-store" }).then(async r => {
      if (!r.ok) throw new Error("Catálogo no disponible");
      const data: {items:PublicProduct[]} = await r.json();
      if (live) setProducts(data.items);
    }).catch(()=>{}).finally(()=>{if(live)setLoading(false)});
    return ()=>{live=false};
  },[linea]);
  return (
    <section className="catalog" aria-label={en ? "Product catalogue" : "Catálogo comercial"}>
      <div className="catalog__heading"><h2>{en ? "Catalogue" : "Catálogo"}</h2><Link href="/carrito">{en ? "View my cart ↗" : "Ver mi carrito ↗"}</Link></div>
      {loading ? <p>{en ? "Loading products…" : "Consultando productos…"}</p> :
        products.length ? <div className="catalog__list">{products.map(p=><ProductConfigurator key={p.id} product={p}/>)}</div> :
        <p className="catalog__empty">{en ? "Products will appear here when the owners publish them. This collection is still being prepared." : "Los productos aparecerán aquí cuando el propietario los publique. Por ahora, seguimos preparando esta colección."}</p>}
    </section>
  );
}
