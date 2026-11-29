/**
 * Athelier commerce domain (V0.4.1 Mexico).
 * Pure domain types/calculations only. No seeded business data, auth bypasses,
 * Firestore writes or customer-facing prices are introduced in this release.
 * Currency stored as integer minor units (cents) to prevent floating-point drift.
 */
import type { LineId } from "./brand";

export type Id = string;
export type MoneyCents = number;
export type BaseUnit = "sheet" | "piece" | "gram" | "millilitre" | "centimetre";

/** User-defined base unit or a derived purchasing unit, e.g. 1 pack = 100 sheets. */
export interface CatalogUnit {
  id: Id;
  name: string;
  symbol: string;
  kind: "base" | "derived";
  baseUnitId?: Id;
  unitsPerUnit: number;
  active: boolean;
}
export type PurchaseCostScope = "wholePurchase" | "perPackage";

export interface Supplier {
  id: Id;
  name: string;
  active: boolean;
}

export interface Material {
  id: Id;
  name: string;
  baseUnit?: BaseUnit; // Legacy units prior to configurable catalog
  baseUnitId?: Id; // Preferred: references CatalogUnit where kind === "base"
  lines: LineId[]; // tags, not automatic assignment to a product
  active: boolean;
}

export interface MaterialPresentation {
  id: Id;
  materialId: Id;
  name: string; // e.g. ream, box, roll
  unitsPerPackage: number; // e.g. 1000 sheets per ream
  unitId?: Id; // Optional reference to a user-defined derived CatalogUnit
  active?: boolean;
}

export interface Purchase {
  id: Id;
  materialId: Id;
  presentationId: Id;
  supplierId: Id;
  purchasedAt: string; // ISO 8601
  packages: number;
  unitsPerPackageSnapshot: number; // immutable historical quantity
  unitIdSnapshot?: Id | null;
  presentationNameSnapshot?: string;
  grossCents?: MoneyCents; // gross price actually paid, populated on new purchases
  vatTreatment?: "standard" | "zero" | "exempt"; // recorded tax treatment on new purchases
  amountCents: MoneyCents; // net of tax; historical records retain original value
  taxCents: MoneyCents;
  costScope: PurchaseCostScope; // whole purchase or each package
  currency: "MXN";
}

export type PricingMode = "fixed" | "perUnit";
export interface ProductOption {
  id: Id;
  label: string;
  priceCents: MoneyCents;
  pricingMode: PricingMode;
  imageUrl?: string;
}
export interface ProductOptionGroup {
  id: Id;
  title: string;
  selection: "single" | "multiple";
  required: boolean;
  minSelections?: number;
  maxSelections?: number;
  options: ProductOption[];
}
export interface BillOfMaterialsLine {
  materialId: Id;
  unitsConsumed: number;
  wastageRate?: number; // 0 to 1
}
export interface PhotoSlot {
  id: Id;
  label: string;
  maxFiles: number;
}
export interface CommercialProduct {
  /** Enables the base item with no optional additions without bypassing required groups for other products. */
  allowBasePurchase?: boolean;
  photoSlots?: PhotoSlot[];
  id: Id;
  title: string;
  basePriceCents: MoneyCents;
  currency: "MXN";
  lineIds: LineId[];
  status: "draft" | "published" | "archived";
  optionGroups: ProductOptionGroup[];
  baseMaterials: BillOfMaterialsLine[];
}
export interface ConfiguredChoice { groupId: Id; optionId: Id; units?: number }
export type PhotoPaper = "opalina" | "photographic" | "laminated";
export interface PhotoPrint { paper?: PhotoPaper; copies?: number }
export interface PhotoAttachment extends PhotoPrint { id: string; slotId: string; slotLabel: string; fileName: string }
export interface CartLineSnapshot {
  /** File bytes remain private in this browser pending a secure order submission backend. */
  photoAttachments?: PhotoAttachment[];
  id: Id;
  productId: Id;
  productTitle: string;
  selections: ConfiguredChoice[];
  unitPriceCents: MoneyCents;
  quantity: number;
  currency: "MXN";
  // Immutable snapshot: later catalog edits never silently change an order.
}

function validNonnegative(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) throw new Error(field + " must be nonnegative and finite");
  return value;
}
function validInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(field + " must be a nonnegative safe integer");
  return value;
}

export function purchaseUnitCount(purchase: Purchase): number {
  const packages = validNonnegative(purchase.packages, "packages");
  const units = validNonnegative(purchase.unitsPerPackageSnapshot, "unitsPerPackageSnapshot");
  const result = packages * units;
  if (!Number.isFinite(result) || result <= 0) throw new Error("Purchase must contain positive units");
  return result;
}
export function purchaseTotalCostCents(purchase: Purchase, includeTax = false): number {
  const factor = purchase.costScope === "perPackage" ? purchase.packages : 1;
  validNonnegative(factor, "packages");
  const subtotal = validInteger(purchase.amountCents, "amountCents") * factor;
  const taxes = includeTax ? validInteger(purchase.taxCents, "taxCents") * factor : 0;
  const total = subtotal + taxes;
  if (!Number.isSafeInteger(total)) throw new Error("Cost overflow");
  return total;
}

/** Weighted unit cost for a material over a date range. No price overwrites. */
export function weightedUnitCost(
  purchases: Purchase[],
  materialId: Id,
  range?: { from?: string; to?: string; includeTax?: boolean }
): number | null {
  const lots = purchases.filter((p) =>
    p.materialId === materialId &&
    (!range?.from || p.purchasedAt >= range.from) &&
    (!range?.to || p.purchasedAt <= range.to)
  );
  if (!lots.length) return null;
  const units = lots.reduce((sum, p) => sum + purchaseUnitCount(p), 0);
  const cents = lots.reduce((sum, p) => sum + purchaseTotalCostCents(p, range?.includeTax ?? false), 0);
  return cents / units;
}

/** Sales prices are decided by the owner, not derived from material costs. */
/** Existing standard notebook is eligible without a data migration. Explicit false in Firestore overrides the legacy default. */
/** Shared policy for the standard notebook. */
export const NOTEBOOK_INCLUDED_OPALINA = 12;
export const NOTEBOOK_EXTRA_OPALINA_LIMIT = 90;
export const MAX_REQUEST_PHOTOS = 250;
export const MAX_PHOTO_COPIES = 1000;
export const NOTEBOOK_INNER_SLOT = "standard-notebook-inner";
export function isStandardNotebook(product: {title:string}): boolean {
  return normalizeNotebookText(product.title)==="libreta personalizada estandar";
}
export function photoSlotsForProduct(product: {title:string;photoSlots?:PhotoSlot[]}): PhotoSlot[] {
  if(!isStandardNotebook(product)) return product.photoSlots ?? [];
  const defaults = [
    {id:"standard-notebook-cover",label:"Portada",maxFiles:1},
    {id:"standard-notebook-back",label:"Contraportada",maxFiles:1},
    {id:NOTEBOOK_INNER_SLOT,label:"Hojas interiores",maxFiles:MAX_REQUEST_PHOTOS-2},
  ];
  const existing=product.photoSlots?.length ? product.photoSlots : defaults;
  const slots=existing.map(s=>s.id===NOTEBOOK_INNER_SLOT?{...s,maxFiles:MAX_REQUEST_PHOTOS-2}:s);
  return slots.some(s=>s.id===NOTEBOOK_INNER_SLOT)?slots:[...slots,defaults[2]];
}
export function isNotebookInterior(product:{title:string}, slotId:string):boolean {
  return isStandardNotebook(product)&&slotId===NOTEBOOK_INNER_SLOT;
}
export function configuredPhotoPriceCents(product: {title:string;photoSlots?:PhotoSlot[]}, photos: Array<PhotoPrint & {slotId:string}>): number {
  const slots=photoSlotsForProduct(product);
  const limit=isStandardNotebook(product)?MAX_REQUEST_PHOTOS:10;
  if(photos.length>limit)throw new Error("Demasiados archivos de fotografías.");
  let opalina=0, photographic=0, laminated=0;
  const counts=new Map<string,number>();
  for(const photo of photos){
    const slot=slots.find(s=>s.id===photo.slotId);
    if(!slot)throw new Error("Sección de fotografías no válida.");
    const count=(counts.get(slot.id)??0)+1;counts.set(slot.id,count);
    if(count>slot.maxFiles)throw new Error("Demasiadas fotografías en "+slot.label+".");
    if(!isNotebookInterior(product,slot.id)){
      if(photo.paper!==undefined||photo.copies!==undefined)throw new Error("Tipo de papel y copias sólo para hojas interiores.");
      continue;
    }
    const copies=photo.copies??1, paper=photo.paper??"opalina";
    if(!Number.isSafeInteger(copies)||copies<1||copies>MAX_PHOTO_COPIES)throw new Error("Cantidad de copias no válida.");
    if(paper==="opalina")opalina+=copies;
    else if(paper==="photographic")photographic+=copies;
    else if(paper==="laminated")laminated+=copies;
    else throw new Error("Tipo de papel no válido.");
  }
  if(opalina>NOTEBOOK_INCLUDED_OPALINA+NOTEBOOK_EXTRA_OPALINA_LIMIT)throw new Error("Máximo 102 impresiones en opalina (12 incluidas y 90 adicionales).");
  return Math.max(0,opalina-NOTEBOOK_INCLUDED_OPALINA)*500+photographic*1000+laminated*1500;
}
export function permitsBasePurchase(product: Pick<CommercialProduct,"title"|"allowBasePurchase">): boolean {
  if(product.allowBasePurchase===true)return true;
  if(product.allowBasePurchase===false)return false;
  return product.title.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()==="libreta personalizada estandar";
}
/** Optional colored discs are a single pack of eight, never mixed. */
export const STANDARD_NOTEBOOK_DISC_LIMIT = 8;
function normalizeNotebookText(text:string):string{
  return text.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
}
const discColors=["rosa","azul","rojo","verde","amarillo"] as const;
function discColor(option:Pick<ProductOption,"label">):string|undefined{
  return normalizeNotebookText(option.label).match(/^discos?\s+(?:color\s+)?(rosa|azul|rojo|verde|amarillo)s?$/)?.[1];
}
export function isStandardNotebookDiscOption(product:Pick<CommercialProduct,"title">,option:Pick<ProductOption,"label"|"pricingMode">):boolean{
  return isStandardNotebook(product)&&!!discColor(option);
}
export function isLegacyNotebookPhotoOption(product:{title:string},option:Pick<ProductOption,"label">):boolean{
  return isStandardNotebook(product)&&/^fotografias?\s/.test(normalizeNotebookText(option.label));
}
export function notebookOptionGroups(product:Pick<CommercialProduct,"title"|"optionGroups">):ProductOptionGroup[]{
  if(!isStandardNotebook(product))return product.optionGroups;
  const groups=product.optionGroups.map(g=>({...g,options:g.options.filter(o=>!isLegacyNotebookPhotoOption(product,o))}));
  const discGroup=groups.find(g=>g.options.some(o=>isStandardNotebookDiscOption(product,o)));
  if(discGroup){
    const existing=groups.flatMap(g=>g.options).filter(o=>isStandardNotebookDiscOption(product,o));
    const reference=existing.find(o=>discColor(o)==="rosa")??existing[0];
    for(const color of discColors){
      if(!existing.some(o=>discColor(o)===color))discGroup.options.push({id:"standard-disc-"+color,label:"Discos color "+color,priceCents:reference.priceCents,pricingMode:reference.pricingMode});
    }
  }
  return groups.filter(g=>g.options.length>0);
}
export function notebookDiscQuota(product:Pick<CommercialProduct,"title"|"optionGroups">, choices:ConfiguredChoice[]):{selected:number;remaining:number;maximum:number}|null{
  const ids=new Set(notebookOptionGroups(product).flatMap(g=>g.options.filter(o=>isStandardNotebookDiscOption(product,o)).map(o=>g.id+":"+o.id)));
  if(!ids.size)return null;
  const selected=choices.reduce((n,c)=>n+(ids.has(c.groupId+":"+c.optionId)?(c.units??1):0),0);
  return {selected,remaining:STANDARD_NOTEBOOK_DISC_LIMIT-selected,maximum:STANDARD_NOTEBOOK_DISC_LIMIT};
}
export function configuredUnitPriceCents(product: CommercialProduct, choices: ConfiguredChoice[]): number {
  // Only products explicitly enabled by their owner can be purchased without any additions.
  // Selecting any option restores the normal required-group validation.
  const baseOnly = choices.length === 0 && permitsBasePurchase(product);
  let total = validInteger(product.basePriceCents, "basePriceCents");
  const currentGroups = notebookOptionGroups(product);
  const groups = new Map(currentGroups.map((group) => [group.id, group]));
  const selectionCount = new Map<string, number>();
  const visited = new Set<string>();
  for (const choice of choices) {
    const group = groups.get(choice.groupId);
    if (!group) throw new Error("Unknown configuration group");
    const option = group.options.find((item) => item.id === choice.optionId);
    if (!option) throw new Error("Unknown configuration option");
    const key = choice.groupId + ":" + choice.optionId;
    if (visited.has(key)) throw new Error("Duplicate option");
    visited.add(key);
    const count = (selectionCount.get(group.id) ?? 0) + 1;
    selectionCount.set(group.id, count);
    const units = option.pricingMode === "perUnit" ? validInteger(choice.units ?? 1, "units") : 1;
    if(isStandardNotebookDiscOption(product,option) && choice.units!==STANDARD_NOTEBOOK_DISC_LIMIT)
      throw new Error("DISC_LIMIT_EXCEEDED: selecciona 8 discos de un solo color.");
    total += validInteger(option.priceCents, "priceCents") * units;
  }
  const discQuota=notebookDiscQuota(product,choices);
  if(discQuota && (!Number.isSafeInteger(discQuota.selected) || (discQuota.selected!==0 && discQuota.selected!==discQuota.maximum)))
    throw new Error("DISC_LIMIT_EXCEEDED: maximum 8 discs per notebook");
  for (const group of currentGroups) {
    const count = selectionCount.get(group.id) ?? 0;
    // The owner may allow a standard base product while keeping e.g. "Tipo de hojas" required.
    // Only explicitly named add-on groups become optional when standard purchase is enabled.
    const addonGroup = /^(adicionales?|extras?|complementos?|secciones)$/i.test(group.title.trim());
    const min = permitsBasePurchase(product) && addonGroup ? 0 : Math.max(group.required ? 1 : 0, group.minSelections ?? 0);
    const max = Math.min(group.selection === "single" ? 1 : Infinity, group.maxSelections ?? Infinity);
    if ((!baseOnly && count < min) || count > max) throw new Error("Invalid option count: " + group.id);
  }
  if (!Number.isSafeInteger(total)) throw new Error("Price overflow");
  return total;
}
export function materialCostEstimateCents(
  recipe: BillOfMaterialsLine[],
  unitCosts: Readonly<Record<Id, number>>
): number | null {
  let result = 0;
  for (const part of recipe) {
    const unitCost = unitCosts[part.materialId];
    if (unitCost === undefined) return null;
    const loss = part.wastageRate ?? 0;
    if (!Number.isFinite(loss) || loss < 0 || loss >= 1) throw new Error("Invalid wastage rate");
    result += validNonnegative(part.unitsConsumed, "unitsConsumed") / (1 - loss) * validNonnegative(unitCost, "unitCost");
  }
  return Math.round(result);
}
