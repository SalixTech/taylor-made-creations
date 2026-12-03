"use client";
import {useWebsiteDocumentLink} from "./useWebsiteDocumentLink";
import { getElementHref } from "@/owner/canvas-hyperlinks";
import {getInlineTextRuns,inlineTextStyleCSS,inlineTextStyleAttributes,getInlineTextSource,type InlineTextStyle} from "@/owner/rich-text";

import {commissionStatusTemplateKey} from "@/owner/commission-status-value";
import {commissionStatusRequestHref,isCommissionLabelHeading} from "@/owner/commission-status-block";
import {WEBSITE_WORKSPACE} from "@/owner/website-workspace-config";
import {isWebsiteDocumentHref} from "@/owner/model";
import {ButtonPresentation,buttonPresentationProps} from "./ButtonPresentation";
import type {ButtonAppearance} from "@/owner/button-import";
import { useCanvasSceneNode, canvasNodeAttributes } from "./CanvasSceneContext";
import {resolveCanvasLayout} from "@/owner/canvas-layout";
import {CanvasScene,CanvasFlowSlot,PricesStatusSlot,type CanvasMarker,type ForceCanvasSlot} from "./CanvasScene";
import { PhotoLoading } from "./PhotoLoading";

import {LayoutAppearance} from "./LayoutAppearance";
import { GeometryBox } from "./GeometryBox";
import { resolveElementAppearance } from "@/owner/appearance";
import { validElementBox } from "@/owner/box-geometry";
import CommissionForm from "./CommissionForm";
import { Dialog as OwnerDialog } from "@/owner/OwnerDialog";
import Image from "next/image";
import Link from "next/link";
import { cloneElement, createContext, useContext, useState, useLayoutEffect, useRef, Fragment, type ReactElement, type ReactNode, type CSSProperties } from "react";
import { useFursuitGalleryView } from "@/components/FursuitGallery";
import { PremadeGallery } from "@/components/PremadeGallery";
import { useOwnerMediaSource } from "@/owner/media-client";
import { parseInlineLinks, templateSupportsInlineLinks } from "@/owner/inline-links";
import { getOwnerSocialLinks } from "@/owner/social-links";
import { Brand, SpadeMark } from "@/components/Brand";
import { PremadeTags, PremadePurchaseInfo, PremadeListingLink } from "./PremadeProduct";
import { premadeHref, thirdPartyListingUrl } from "./storefront-model";
import { SiteFontLoader } from "./SiteFontLoader";
import { CopyrightRange } from "./Copyright";
import { FooterCredits } from "./FooterCredits";
import termStyles from "@/components/Terms.module.css";
import { COMMISSION_STATUSES, isSafeImageSource, type OwnerContent, type OwnerPage, type PageBlock } from "@/owner/model";
import { useNavigationDisclosure } from "./use-navigation-disclosure";
import { DropdownChevron } from "./DropdownChevron";
import { getHeaderNavigation } from "@/owner/header-navigation";
import { getPreviewPage, OWNER_PREVIEW_ROOT, resolveSiteDestination } from "@/owner/preview-model";
import styles from "@/owner/OwnerSitePreview.module.css";
import flowStyles from "./SiteContent.module.css";
import { getTemplateText, getTemplateImage, getTemplateLink, getSiteThemeStyle, getSiteThemeAttributes, resolveSiteDesign, getElementAppearanceStyle, getElementAppearanceAttributes, getImageAppearanceStyle, getImageFrameStyle, type ElementAppearance } from "@/owner/site-design";

import {useMobileSiteLayout} from "@/owner/use-mobile-site-layout";

export type SiteRenderMode = "public" | "private-preview" | "editor";
type RenderOptions = { forceCanvasSlots?:ForceCanvasSlot; onEditCommissionForm?: () => void; mode: SiteRenderMode; mobileLayout?: boolean; editable?: boolean; onNavigate?: (page: OwnerPage) => void };
const ContainingLinkContext = createContext(false);
const RenderContext = createContext<RenderOptions>({ mode: "private-preview" });
/** Adds no DOM when uncustomized; semantic targets keep outer cards separate
 * from nested copy, and the same saved appearance renders in public mode. */
function CanvasTarget({content,styleKey,children,inline=false,image=false,textDefaultsFrom}: {content:OwnerContent;styleKey:string;children:ReactElement;inline?:boolean;image?:boolean;textDefaultsFrom?:string}) {
  const {mode,editable,mobileLayout}=useContext(RenderContext),ownAppearance=resolveElementAppearance(content.contentOverrides?.styles?.[styleKey],!!mobileLayout),target=`canvas:${styleKey}`;
  // A new live-status label follows the original value's typography, not its box
  // position, dimensions or background. Per-copy appearance remains authoritative.
  const source=textDefaultsFrom?resolveElementAppearance(content.contentOverrides?.styles?.[textDefaultsFrom],!!mobileLayout):undefined;
  const appearance=source?{textColor:source.textColor,font:source.font,fontId:source.fontId,fontSize:source.fontSize,textSize:source.textSize,align:source.align,...ownAppearance}:ownAppearance;
  const href=getElementHref(content,styleKey),contained=useContext(ContainingLinkContext);
  const child=children as ReactElement<{children?:ReactNode}>;
  // Preserve the semantic/style-bearing leaf. Never wrap a native interactive control.
  const linked=href&&!contained&&!/^layout\.contact-row:/.test(styleKey)&&!/^layout\.gallery:[^:]+:photo$/.test(styleKey)&&typeof child.type==="string"&&!["a","button","input","textarea","select","summary"].includes(child.type)
    ? cloneElement(child,{children:<ElementLink content={content} href={href} image={image}>{child.props.children}</ElementLink>}) : children;
  return <LayoutAppearance appearance={appearance} inline={inline} image={image} target={target} editable={mode==="editor"&&editable}>{linked}</LayoutAppearance>;
}
export function ElementLink({content,href,children,image=false}:{content:OwnerContent;href?:string;children:ReactNode;image?:boolean}) {
  const contained=useContext(ContainingLinkContext),{mode}=useContext(RenderContext);
  // Unavailable/hidden destinations leave the authored content visible but inert.
  const destination=href?resolveSiteDestination(content,href,mode==="public"?"public":"preview"):null;
  return destination&&!contained?<ContentLink content={content} href={href!} className={image?"element-image-link":"inline-content-link"}>{children}</ContentLink>:<>{children}</>;
}
function useDestination(content: OwnerContent, href: string) {
  const { mode } = useContext(RenderContext);
  return resolveSiteDestination(content, href, mode === "public" ? "public" : "preview");
}
function ContentLink({ content, href, children, className, editTarget, appearance: rawAppearance, navPageId, buttonDesignId, buttonAppearance, accessibleLabel }: { content: OwnerContent; href: string; children: ReactNode; className?: string; editTarget?: string; appearance?: ElementAppearance; navPageId?: string;buttonDesignId?:string;buttonAppearance?:ButtonAppearance;accessibleLabel?:string }) {
  const { mode, onNavigate, editable, mobileLayout } = useContext(RenderContext);
  const contained=useContext(ContainingLinkContext);
  const [documentError,setDocumentError]=useState("");
  const appearance=resolveElementAppearance(rawAppearance,!!mobileLayout);
  const edit = { "data-owner-nav-page": mode === "editor" && editable ? navPageId : undefined, ...(editTarget ? editorTarget(mode === "editor" && editable && !validElementBox(appearance?.box), editTarget, "link label and destination") : {}), ...appearanceProps(appearance) };
  const design=buttonAppearance??content.buttonDesigns?.find(item=>item.id===buttonDesignId);
  const buttonProps=buttonPresentationProps(design);
  if(design)className=`${className??""} ${buttonProps.className}`;
  const presentation=<ContainingLinkContext value={true}><ButtonPresentation appearance={design}>{children}</ButtonPresentation></ContainingLinkContext>;
  if(editTarget?.startsWith("canvas:layout.block:")&&editTarget.endsWith(":link")) Object.assign(edit,{"data-owner-button-face":true});
  if(design){Object.assign(edit,{"data-button-preset":buttonProps["data-button-preset"],"data-site-sized-button":editTarget?.startsWith("canvas:layout.block:")&&design.preset!=="plain"?true:undefined});edit.style={...edit.style,...buttonProps.style};}
  const destination = useDestination(content, editTarget?.startsWith("canvas:") ? getElementHref(content,editTarget.slice(7),href) ?? href : href);
  const wrapped = (element: ReactNode) => <GeometryBox inline={editTarget !== "template-link:home.pricesCard" && editTarget !== "template-link:home.careCard"} appearance={appearance} box={appearance?.box} target={editTarget} contentMode={editTarget?.startsWith("canvas:layout.block:")&&design&&design.preset!=="plain"?"button":"reflow"} editable={mode === "editor" && editable}>{element}</GeometryBox>;
  if (contained) return <>{children}</>;
  if (!destination) return mode === "public" ? null : wrapped(<span className={styles.muted} {...edit}>{presentation} <small>(destination unavailable)</small></span>);
  if(isWebsiteDocumentHref(destination.href)&&(mode!=="public"||WEBSITE_WORKSPACE==="beta"))return wrapped(<><a {...edit} aria-label={design?.artwork?accessibleLabel:undefined} href={destination.href} className={className} onClick={event=>{event.preventDefault();if(mode==="editor"&&editable)return;void import("@/owner/website-document-client").then(({downloadWebsiteDocument})=>downloadWebsiteDocument(destination.href)).catch(()=>setDocumentError(getTemplateText(content,"site.pdfFailureMessage")));}}>{presentation}</a>{documentError&&<span role="alert">{documentError}</span>}</>);
  if (destination.kind !== "page") return wrapped(<a {...edit} aria-label={design?.artwork?accessibleLabel:undefined} href={destination.href} className={className} download={destination.kind === "download" || undefined} target={destination.kind === "external" && destination.href.startsWith("https:") ? "_blank" : undefined} rel={destination.kind === "external" ? "noopener noreferrer" : undefined}>{presentation}</a>);
  return wrapped(<Link {...edit} aria-label={design?.artwork?accessibleLabel:undefined} href={destination.href} className={className} onClick={event => {
    if (mode !== "editor") return;
    event.preventDefault();
    const url = new URL(destination.href, "https://preview.invalid");
    const slug = url.pathname.replace(/^\/taylor\/preview\/?/, "");
    const target = getPreviewPage(content, slug ? [decodeURIComponent(slug)] : []);
    if (target) onNavigate?.(target);
  }}>{presentation}</Link>);
}

function InlineLinkedText({ content, text, fieldId, offset=0, links=true }: { content: OwnerContent; text: string;fieldId?:string;offset?:number;links?:boolean }) {
  const {mobileLayout}=useContext(RenderContext),contained=useContext(ContainingLinkContext);
  const source=fieldId?getInlineTextSource(content,fieldId):null;
  const effectiveLinks=links&&source?.links!==false;
  const length=Array.from(effectiveLinks?parseInlineLinks(text).map(p=>p.text).join(''):text).length;
  const styled=fieldId&&source&&content.contentOverrides?.inlineStyles?.[fieldId];
  const parts=styled?getInlineTextRuns(content,fieldId!,!!mobileLayout).filter(run=>run.end>offset&&run.start<offset+length).map(run=>({...run,text:Array.from(run.text).slice(Math.max(0,offset-run.start),Math.min(run.end,offset+length)-run.start).join('')})):(effectiveLinks?parseInlineLinks(text):[{text}]);
  return <ElementLink content={content} href={fieldId?getElementHref(content,fieldId):undefined}>{groupInlineParts(parts).map((group,index)=>{const ownDecoration=!!group.href&&group.parts.some(part=>part.style?.underline!==undefined);const nodes=group.parts.map((part,partIndex)=>ownDecoration||part.style&&Object.keys(part.style).length?<span key={partIndex} data-inline-link-run={ownDecoration||undefined} {...inlineTextStyleAttributes(part.style)} style={inlineTextStyleCSS(part.style) as CSSProperties}>{part.text}</span>:<Fragment key={partIndex}>{part.text}</Fragment>);return group.href&&!contained?<ContentLink key={index} content={content} href={group.href} className={`inline-content-link${ownDecoration?" inline-styled-link":""}`}>{nodes}</ContentLink>:<Fragment key={index}>{nodes}</Fragment>;})}</ElementLink>;
}
/** Display-only separators never change canonical digit formatting offsets. */
function InlinePriceAmount({content,amount,fieldId,suffix=''}:{content:OwnerContent;amount:number;fieldId:string;suffix?:string}){
 const {mobileLayout}=useContext(RenderContext),source=String(amount),record=content.contentOverrides?.inlineStyles?.[fieldId];
 const runs=record?.text===source&&getInlineTextSource(content,fieldId)?.source===source?getInlineTextRuns(content,fieldId,!!mobileLayout):[{text:source,style:undefined}],integerLength=source.split('.')[0].length;
 const currencyColor=runs[0]?.style?.color,currencyStyle=currencyColor?{color:currencyColor}:undefined;
 let index=0;return <>{currencyStyle?<span data-owner-price-currency="true" {...inlineTextStyleAttributes(currencyStyle)} style={inlineTextStyleCSS(currencyStyle) as CSSProperties}>$</span>:'$'}<span data-owner-inline-value="true">{runs.map((run,runIndex)=><Fragment key={runIndex}>{Array.from(run.text).map(character=>{const at=index++,comma=at>0&&at<integerLength&&(integerLength-at)%3===0;return <Fragment key={at}>{comma?<span data-owner-price-separator="true" {...inlineTextStyleAttributes(run.style?.color?{color:run.style.color}:undefined)} style={inlineTextStyleCSS(run.style?.color?{color:run.style.color}:undefined) as CSSProperties}>,</span>:null}{run.style&&Object.keys(run.style).length?<span {...inlineTextStyleAttributes(run.style)} style={inlineTextStyleCSS(run.style) as CSSProperties}>{character}</span>:character}</Fragment>;})}</Fragment>)}</span>{suffix?(currencyStyle?<span data-owner-price-suffix="true" {...inlineTextStyleAttributes(currencyStyle)} style={inlineTextStyleCSS(currencyStyle) as CSSProperties}>{suffix}</span>:suffix):null}</>;
}
function groupInlineParts(parts:{text:string;href?:string;style?:InlineTextStyle}[]){const groups:{href?:string;parts:typeof parts}[]=[];for(const part of parts){const group=groups.at(-1);if(group&&group.href===part.href)group.parts.push(part);else groups.push({href:part.href,parts:[part]});}return groups;}
function richParagraphParts(text:string){let cursor=0;return text.split(/\n\s*\n/).map(paragraph=>{const at=text.indexOf(paragraph,cursor);cursor=at+paragraph.length;return{paragraph,offset:Array.from(parseInlineLinks(text.slice(0,at)).map(p=>p.text).join('')).length};});}
function RichParagraphs({content,text,fieldId,tag}:{content:OwnerContent;text:string;fieldId:string;tag:'li'|'p'}){const Tag=tag;return <>{richParagraphParts(text).filter(({paragraph})=>tag!=="p"||!!paragraph).map(({paragraph,offset},index)=><Tag key={index}><InlineLinkedText content={content} text={paragraph} fieldId={fieldId} offset={offset}/></Tag>)}</>;}


const money = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function editorTarget(editable: boolean | undefined, target: string, label: string) {
  return editable ? { "data-owner-edit": target, tabIndex: 0, "aria-label": `Edit ${label}` } : {};
}

function appearanceProps(appearance?: ElementAppearance) {
  const visual=validElementBox(appearance?.box)?{...appearance,widthPercent:undefined,heightPercent:undefined}:appearance;
  return { ...getElementAppearanceAttributes(visual), style: getElementAppearanceStyle(visual) };
}

/** Repeated functional copy keeps the existing containing scene identity. */
function TemplateLeaf({content,field,variables}:{content:OwnerContent;field:string;variables?:Record<string,string>}){const {mode,editable,mobileLayout}=useContext(RenderContext);return <LayoutAppearance appearance={resolveElementAppearance(content.contentOverrides?.styles?.[field],!!mobileLayout)} inline><span {...editorTarget(mode==="editor"&&editable,`template-text:${field}`,"display text")}><InlineLinkedText content={content} text={getTemplateText(content,field,variables)} fieldId={`template:${field}`} links={templateSupportsInlineLinks(field)}/></span></LayoutAppearance>;}
/** Hub availability is not editable text. Existing typography remains usable,
 * while an item-level color wins over older nested template/run colors. */
function CommissionStatusValue({content,styleKey,perCopyAlignment=false}:{content:OwnerContent;styleKey:string;perCopyAlignment?:boolean}) {
  const {mobileLayout}=useContext(RenderContext),mobile=!!mobileLayout;
  const field=commissionStatusTemplateKey(content.site.commissionStatus),value=getTemplateText(content,field)||content.site.commissionStatus;
  const sourceAppearance=resolveElementAppearance(content.contentOverrides?.styles?.[field],mobile);
  const ownAppearance=resolveElementAppearance(content.contentOverrides?.styles?.[styleKey],mobile),color=ownAppearance?.textColor;
  // Only an explicit per-copy alignment overrides nested template alignment.
  // Original banners and copies without an override retain their exact style.
  const align=perCopyAlignment?ownAppearance?.align:undefined;
  const appearance=color||align?{...sourceAppearance,...(color?{textColor:undefined}:{}),...(align?{align:undefined}:{})}:sourceAppearance;
  const savedRuns=getInlineTextRuns(content,`template:${field}`,mobile);
  const runs=savedRuns.map(run=>run.text).join("")===value?savedRuns:[{text:value,style:undefined}];
  return <LayoutAppearance appearance={appearance} inline><span data-owner-status-value="true">{runs.map((run,index)=>{
    const style=color&&run.style?{...run.style,color:undefined}:run.style;
    return <span key={index} {...inlineTextStyleAttributes(style)} style={inlineTextStyleCSS(style)}>{run.text}</span>;
  })}</span></LayoutAppearance>;
}
export function TemplateText({ content, field, variables }: { content: OwnerContent; field: string; variables?: Record<string, string> }) {
  const { mode, editable, mobileLayout } = useContext(RenderContext);
  const appearance = resolveElementAppearance(content.contentOverrides?.styles?.[field],!!mobileLayout), target = `template-text:${field}`;
  const text = <InlineLinkedText content={content} text={getTemplateText(content,field,variables)} fieldId={`template:${field}`} links={templateSupportsInlineLinks(field)}/>;
  return <GeometryBox inline appearance={appearance} box={appearance?.box} target={target} editable={mode === "editor" && editable}><span {...editorTarget(mode === "editor" && editable && !validElementBox(appearance?.box), target, "page text")} {...appearanceProps(appearance)}>{text}</span></GeometryBox>;
}
export function TemplateLink({ content, field, className = "text-link", children }: { content: OwnerContent; field: string; className?: string; children?: ReactNode }) {
  const link = getTemplateLink(content, field);
  return <ContentLink content={content} href={link.href} buttonDesignId={link.buttonDesignId} buttonAppearance={link.buttonAppearance} accessibleLabel={link.label} className={className} editTarget={`template-link:${field}`} appearance={content.contentOverrides?.styles?.[field]}>{children ?? <InlineLinkedText content={content} text={link.label} fieldId={`link:${field}`} links={false}/>}</ContentLink>;
}
function CoreText({ content, styleKey, children }: { content: OwnerContent; styleKey: string; children: ReactNode }) {
  const { mode, editable, mobileLayout } = useContext(RenderContext), appearance = resolveElementAppearance(content.contentOverrides?.styles?.[styleKey],!!mobileLayout);
  return <GeometryBox inline appearance={appearance} box={appearance?.box} target={`core-text:${styleKey}`} editable={mode === "editor" && editable}><span {...editorTarget(mode === "editor" && editable && !validElementBox(appearance?.box), `core-text:${styleKey}`, "text box")} {...appearanceProps(appearance)}>{typeof children==="string"?<InlineLinkedText content={content} text={children} fieldId={`core:${styleKey}`}/>:children}</span></GeometryBox>;
}
function TemplateImage({ content, field }: { content: OwnerContent; field: string }) {
  const { mode, editable, mobileLayout } = useContext(RenderContext);
  const photo = getTemplateImage(content, field);
  const appearance = resolveElementAppearance(content.contentOverrides?.styles?.[field],!!mobileLayout);
  return <GeometryBox contentMode="image" appearance={appearance} box={appearance?.box} target={`template-image:${field}`} editable={mode === "editor" && editable}><div {...editorTarget(mode === "editor" && editable && !validElementBox(appearance?.box), `template-image:${field}`, "template image")}><ElementLink content={content} href={getElementHref(content,field)} image><PreviewImage content={content} key={photo.src} src={photo.src} alt={photo.alt} appearance={appearance} /></ElementLink></div></GeometryBox>;
}

type IntroProps={ content: OwnerContent; page: OwnerPage; eyebrow: ReactNode; title: string; children?: ReactNode; editTarget?: string };
function Intro(props:IntroProps){return buildIntro(props,useContext(RenderContext));}
function buildIntro({content,page,eyebrow,title,children,editTarget="page"}:IntroProps,{mode,editable,mobileLayout}:RenderOptions){
  const appearance = resolveElementAppearance(page.titleAppearance ?? content.contentOverrides?.styles?.[`${page.builtinKey}.title`],!!mobileLayout);
  const boxed = validElementBox(appearance?.box);
  const titleAppearance = boxed ? { ...appearance, widthPercent: undefined, heightPercent: undefined } : appearance;
  const followsTitle=Object.values(resolveCanvasLayout(content,page,!!mobileLayout)).some(entry=>!entry.removed&&entry.flowAttachment==="after-page-title");
  const titleNode=<h1 {...appearanceProps(titleAppearance)}><GeometryBox inline appearance={appearance} box={appearance?.box} target="page-title" editable={mode === "editor" && editable}><span {...editorTarget(mode === "editor" && editable && !boxed, "page-title", "page title")}><InlineLinkedText content={content} text={title} fieldId={`page:${page.id}:title`}/></span></GeometryBox></h1>;
  return <CanvasTarget content={content} styleKey={`layout.page:${page.id}:intro`}><div className="page-intro" style={followsTitle?{maxWidth:"none"}:undefined} data-owner-content-editor={editTarget}><p className="eyebrow">{eyebrow}</p>{followsTitle?<div className={flowStyles.titleStatusRow}>{titleNode}<CanvasFlowSlot/></div>:titleNode}{children && <div className="intro-copy" style={followsTitle?{maxWidth:750}:undefined}>{children}</div>}</div></CanvasTarget>;
}

function PreviewImage({ content, src, alt, hero = false, imageStyle, appearance, layoutAppearance = true }: { content:OwnerContent; src: string; alt: string; hero?: boolean; imageStyle?: CSSProperties; appearance?: ElementAppearance; layoutAppearance?: boolean }) {
  const { mode } = useContext(RenderContext);
  const [failed, setFailed] = useState(false);
  const media = useOwnerMediaSource(src, mode !== "public");
  if (!isSafeImageSource(src) || failed || media.error) return <div className={styles.unavailable} role="status"><TemplateLeaf content={content} field="site.photoUnavailable" variables={{alt}}/></div>;
  if (!media.src) return <div className={styles.unavailable} role="status"><PhotoLoading label={<TemplateLeaf content={content} field="site.photoLoading"/>} /></div>;
  const imageAppearance = appearance && (!layoutAppearance||validElementBox(appearance.box)) ? { ...appearance, widthPercent: undefined, heightPercent: undefined } : appearance;
  return <div data-owner-image-frame className={`${styles.image} ${hero ? styles.hero : ""}`} {...appearanceProps(imageAppearance)} style={{ ...getElementAppearanceStyle(imageAppearance), ...getImageFrameStyle(appearance) }}>
    <Image src={media.src} alt={alt} fill unoptimized loading={hero ? "eager" : "lazy"} fetchPriority={hero ? "high" : undefined} style={{ ...imageStyle, ...getImageAppearanceStyle(appearance) }} sizes={hero ? "(max-width:1140px) 95vw, 1084px" : "(max-width:650px) 94vw, 700px"} onError={() => setFailed(true)} />
  </div>;
}


/** Empty authored rectangle: its geometry is independent of content and remains a legal parent. */
function CanvasSpaceSurface({target,widthPx,heightPx,box,style,editable,...rest}:{target:string;widthPx:number;heightPx:number;box?:import("@/owner/box-geometry").ElementBox;style:CSSProperties;editable:boolean}) {
  const scene=useCanvasSceneNode(target),placement=scene?.placement;
  return <div {...rest} {...(!box&&!placement?canvasNodeAttributes(scene):{})} data-owner-edit={editable&&!box&&!placement?target:undefined} data-owner-canvas-space="true" aria-hidden={editable?undefined:true} style={{...style,width:placement?"100%":box?"100%":widthPx,height:placement?.heightPx??box?.heightPx??heightPx,position:"relative",minWidth:0}}/>;
}
/** The action is an explicit scene marker so its label retains its own styling
 * identity, while a closed/hidden commission route can never remain clickable. */
export function CommissionStatusAction({content,target,children,accessibleLabel}:{content:OwnerContent;target:string;children:ReactNode;accessibleLabel?:string}){
 const {mode,editable,mobileLayout}=useContext(RenderContext),[open,setOpen]=useState<string|null>(null),live=useRef<{href:string|null;target:string;mode:SiteRenderMode}|null>(null);
 const href=commissionStatusRequestHref(content,mode),appearance=resolveElementAppearance(content.contentOverrides?.styles?.[target.slice(7)],!!mobileLayout);
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useLayoutEffect(()=>{live.current={href,target,mode};setOpen(null);return()=>{live.current=null;};},[href,mode,target]);
 if(!href)return null;
 const override=getElementHref(content,target.replace(/^canvas:/,''));
 const action=override?<ContentLink content={content} href={override} className="button status-action" accessibleLabel={accessibleLabel}>{children}</ContentLink>:mode==='editor'?<button type="button" className="button status-action" aria-label={accessibleLabel?.trim()?undefined:"Request a commission"} onClick={()=>{if(live.current?.href===href&&live.current.target===target&&live.current.mode==='editor')setOpen(href);}}>{children}</button>:<Link className="button status-action" aria-label={accessibleLabel?.trim()?undefined:"Request a commission"} href={href}>{children}</Link>;
 return <><LayoutAppearance appearance={appearance} target={target} editable={mode==='editor'&&!!editable}>{action}</LayoutAppearance>{open===href&&mode==='editor'&&<OwnerDialog title="Commission form preview" wide maximizable onClose={()=>setOpen(null)} actions={<button type="button" className="button" onClick={()=>setOpen(null)}>Close preview</button>}><CommissionForm previewContent={content} additionalPartsQuantities={content.site.additionalPartsQuantities===true} configuration={content.commissionForm??{}}/></OwnerDialog>}</>;
}
/** Hidden, transient insertion measurements reuse the real renderer for every Hub state. */
export function CommissionStatusSizingSamples({content,blockId,mobile}:{content:OwnerContent;blockId:string;mobile:boolean}){
 const block=content.pages.flatMap(page=>page.blocks).find(item=>item.id===blockId);
 if(block?.type!=="commission-status"||!block.textOnly)return null;
 const theme={design:resolveSiteDesign(content.design,mobile)};
 return <RenderContext value={{mode:"editor",editable:false,mobileLayout:mobile}}><div className={`selected-design ${styles.editorFrame}`} data-site-render-mode="editor" {...getSiteThemeAttributes(theme)} style={getSiteThemeStyle(theme)}>{COMMISSION_STATUSES.map(status=>{
  const sample={...content,site:{...content.site,commissionStatus:status}};
  return <div key={status} data-owner-status-size={status} style={{width:"max-content",maxWidth:"none"}}><ContentBlocks blocks={[block]} content={sample}/></div>;
 })}</div></RenderContext>;
}
type BlocksProps={blocks:readonly PageBlock[];content:OwnerContent;presentation?:"terms"|"care"};
export function ContentBlocks(props:BlocksProps){return buildContentBlocks(props,useContext(RenderContext));}
function buildContentBlocks({blocks,content,presentation}:BlocksProps,{mode,editable,mobileLayout}:RenderOptions){
  const pageId=blocks===content.footerBlocks?'shared-footer':content.pages.find(page=>page.blocks===blocks)?.id ?? content.pages.find(page=>blocks.length>0&&page.blocks.some(block=>block===blocks[0]))?.id;
  const ordered=blocks.map((block,index)=>({block,index})).sort((a,b)=>(mobileLayout?(a.block.mobileOrder??a.index)-(b.block.mobileOrder??b.index):a.index-b.index)||a.index-b.index);
  const parent=(block:PageBlock)=>mobileLayout&&block.mobileParentId!==undefined?block.mobileParentId:block.parentId??null;
  const child=(block:PageBlock,part:string,node:ReactElement,image=false)=><CanvasTarget content={content} styleKey={`layout.block:${pageId}:${block.id}:${part}`} inline={node.type==="span"||node.type==="strong"} image={image}>{node}</CanvasTarget>;
  const render=(parentId:string|null,ancestors:ReadonlySet<string>=new Set()):ReactNode=>ordered.filter(({block})=>parent(block)===parentId).map(({block})=>{
    if(ancestors.has(block.id))return null;
    const appearance=resolveElementAppearance(block.appearance,!!mobileLayout),boxed=validElementBox(appearance?.box);
    const visual=boxed?{...appearance,widthPercent:undefined,heightPercent:undefined}:appearance;
    const edit={...editorTarget(mode==="editor"&&editable&&!boxed,`block:${block.id}`,`${block.type} block`),...appearanceProps(visual)};
    const element=(()=>{
      if(block.type==="commission-status"){
       const labelId=`commission-status-${pageId}-${block.id}`,field=(key:string)=>`block:${pageId}:${block.id}:${key}`;
       if(block.textOnly)return <div {...edit} className={styles.block}>{<CanvasTarget content={content} styleKey={`layout.block:${pageId}:${block.id}:status-value`} textDefaultsFrom="layout.commissions.statusValue"><h2 className={`status-text-value ${content.site.commissionStatus==='Closed'?'status-closed':content.site.commissionStatus==='Waitlist'?styles.waitlist:'status-available'}`} style={{margin:0}}><CommissionStatusValue perCopyAlignment content={content} styleKey={`layout.block:${pageId}:${block.id}:status-value`}/></h2></CanvasTarget>}</div>;
       return <section {...edit} className="status-panel" aria-labelledby={labelId}><div className="status-summary">{child(block,'status-label',<span id={labelId} className="status-label"><InlineLinkedText content={content} text={block.label} fieldId={field('label')} links={false}/></span>)}{child(block,'status-value',<h2 className={content.site.commissionStatus==='Closed'?'status-closed':content.site.commissionStatus==='Waitlist'?styles.waitlist:'status-available'}><CommissionStatusValue content={content} styleKey={`layout.block:${pageId}:${block.id}:status-value`}/></h2>)}</div>{child(block,'status-note',<p className="status-copy"><InlineLinkedText content={content} text={block.note} fieldId={field('note')}/></p>)}<CommissionStatusAction content={content} accessibleLabel={block.actionLabel} target={`canvas:layout.block:${pageId}:${block.id}:status-action`}>{child(block,'status-action-label',<span><InlineLinkedText content={content} text={block.actionLabel} fieldId={field('actionLabel')} links={false}/></span>)}</CommissionStatusAction></section>;
      }
      if(block.type==="section")return <section {...edit} className={styles.block} data-owner-section-frame={block.id}>{block.heading&&child(block,"heading",<h2><InlineLinkedText content={content} text={block.heading} fieldId={`block:${pageId}:${block.id}:heading`}/></h2>)}<div data-owner-section-id={mode==="editor"&&editable?block.id:undefined} style={{minHeight:mode==="editor"&&editable?64:undefined}}>{render(block.id,new Set([...ancestors,block.id]))}</div></section>;
      if(block.type==="heading")return block.level===3?<h3 {...edit} id={`block-${block.id}`} className={styles.block} data-commission-label={isCommissionLabelHeading(block.id)||undefined}><ElementLink content={content} href={getElementHref(content,`layout.block:${pageId}:${block.id}:text`)}><InlineLinkedText content={content} text={block.text} fieldId={`block:${pageId}:${block.id}:text`}/></ElementLink></h3>:<h2 {...edit} id={`block-${block.id}`} className={styles.block}><ElementLink content={content} href={getElementHref(content,`layout.block:${pageId}:${block.id}:text`)}><InlineLinkedText content={content} text={block.text} fieldId={`block:${pageId}:${block.id}:text`}/></ElementLink></h2>;
      if(block.type==="divider")return <hr data-site-section-divider="true" {...edit} className={styles.divider}/>;
      if(block.type==="canvas-space")return <CanvasSpaceSurface target={`block:${block.id}`} widthPx={block.widthPx} heightPx={block.heightPx} box={appearance?.box} style={getElementAppearanceStyle(visual)} editable={mode==="editor"&&!!editable}/>;
      if(block.type==="spacer")return <div {...edit} aria-hidden={mode==="editor"&&editable?undefined:true} style={{...getElementAppearanceStyle(visual),height:block.size==="small"?16:block.size==="large"?64:32}}/>;
      if(block.type==="list"){const List=block.style==="numbered"?"ol":"ul";return <List {...edit} className={styles.contentList}>{block.items.map((item,index)=><li key={index}><CanvasTarget inline content={content} styleKey={`layout.block:${pageId}:${block.id}:list-${index}`}><span><InlineLinkedText content={content} text={item} fieldId={`author:block:${pageId}:${block.id}:list-${index}`}/></span></CanvasTarget></li>)}</List>;}
      if(block.type==="faq")return <section {...edit} className={styles.faq}>{block.items.map(item=><details key={item.id} open={mode==="editor"&&editable?true:undefined}><summary onClick={mode==="editor"&&editable?event=>event.preventDefault():undefined}>{child(block,`faq-${item.id}-question`,<span><InlineLinkedText content={content} text={item.question} fieldId={`author:block:${pageId}:${block.id}:faq-${item.id}-question`}/></span>)}</summary>{child(block,`faq-${item.id}-answer`,<p><InlineLinkedText content={content} text={item.answer} fieldId={`author:block:${pageId}:${block.id}:faq-${item.id}-answer`}/></p>)}</details>)}</section>;
      if(block.type==="feature")return <section {...edit} className={`${styles.feature} ${block.imageSide==="right"?styles.imageRight:""}`}>{child(block,"photo",<div><PreviewImage content={content} key={block.src} src={block.src} alt={block.alt} appearance={appearance} layoutAppearance={false}/></div>,true)}<div>{block.heading&&child(block,"heading",<h2><InlineLinkedText content={content} text={block.heading} fieldId={`block:${pageId}:${block.id}:heading`}/></h2>)}{child(block,"body",<p><InlineLinkedText content={content} text={block.body} fieldId={`block:${pageId}:${block.id}:body`}/></p>)}</div></section>;
      if(block.type==="text"&&presentation==="terms"){
        if(block.id==="terms-agreement")return <p {...edit} className={termStyles.agreement}><InlineLinkedText content={content} text={block.body} fieldId={`block:${pageId}:${block.id}:body`}/></p>;
        return <section {...edit} id={`block-${block.id}`} className={termStyles.section}>{block.heading&&child(block,"heading",<h2><InlineLinkedText content={content} text={block.heading} fieldId={`block:${pageId}:${block.id}:heading`}/></h2>)}{block.body&&child(block,"body",<ul><RichParagraphs content={content} text={block.body} fieldId={`block:${pageId}:${block.id}:body`} tag="li"/></ul>)}</section>;
      }
      if(block.type==="text"&&presentation==="care")return <section {...edit} id={`block-${block.id}`} className={styles.careBlock}>{block.heading&&child(block,"heading",<h2><InlineLinkedText content={content} text={block.heading} fieldId={`block:${pageId}:${block.id}:heading`}/></h2>)}{child(block,"body",<div><RichParagraphs content={content} text={block.body} fieldId={`block:${pageId}:${block.id}:body`} tag="p"/></div>)}</section>;
      if(block.type==="text")return <section {...edit} id={`block-${block.id}`} className={styles.block}>{block.heading&&child(block,"heading",<h2><InlineLinkedText content={content} text={block.heading} fieldId={`block:${pageId}:${block.id}:heading`}/></h2>)}{block.body&&child(block,"body",<p><InlineLinkedText content={content} text={block.body} fieldId={`block:${pageId}:${block.id}:body`}/></p>)}</section>;
      if(block.type==="image")return <figure {...edit} className={styles.block}>{child(block,"photo",<div><PreviewImage content={content} key={block.src} src={block.src} alt={block.alt} appearance={appearance} layoutAppearance={false}/></div>,true)}{block.caption&&child(block,"caption",<figcaption><InlineLinkedText content={content} text={block.caption} fieldId={`block:${pageId}:${block.id}:caption`}/></figcaption>)}</figure>;
      if(block.type==="link")return <div {...edit} className={styles.block}><ContentLink content={content} href={block.href} buttonDesignId={block.buttonDesignId} buttonAppearance={block.buttonAppearance} accessibleLabel={block.label} className="text-link" editTarget={`canvas:layout.block:${pageId}:${block.id}:link`} appearance={content.contentOverrides?.styles?.[`layout.block:${pageId}:${block.id}:link`]}><InlineLinkedText content={content} text={block.label} fieldId={`block:${pageId}:${block.id}:label`} links={false}/></ContentLink></div>;
      return null;
    })();
    return <GeometryBox key={block.id} appearance={appearance} box={appearance?.box} target={`block:${block.id}`} contentMode={block.type==="link"?"button":"reflow"} editable={mode==="editor"&&editable}>{element}</GeometryBox>;
  });
  return <div className={presentation?styles.structuredBlocks:styles.blocks} data-owner-section-id={mode==="editor"&&editable?"__root":undefined}>{render(null)}</div>;
}

function HomePreview({content,page}:{content:OwnerContent;page:OwnerPage}) {
  const {home}=content,{mode,editable,mobileLayout}=useContext(RenderContext),photoCredit=getTemplateText(content,"home.photoCredit");
  const imageAppearance=resolveElementAppearance(content.contentOverrides?.styles?.["home.image"],!!mobileLayout);
  return <PageScene content={content} page={page}><>
    <CanvasTarget content={content} styleKey="layout.home.intro"><section className="home-intro"><p className="eyebrow"><CoreText content={content} styleKey="home.eyebrow">{home.eyebrow}</CoreText></p><h1><span className="original-style-title"><CoreText content={content} styleKey="home.title">{home.title}</CoreText></span></h1><p><CoreText content={content} styleKey="home.description">{home.description}</CoreText></p><CanvasTarget content={content} styleKey="layout.home.actions"><div className="actions"><TemplateLink content={content} field="home.galleryButton" className="button"/><TemplateLink content={content} field="home.pricesButton"/></div></CanvasTarget></section></CanvasTarget>
    <GeometryBox contentMode="image" appearance={imageAppearance} box={imageAppearance?.box} target="home-image" editable={mode==="editor"&&editable}><section className="home-art" aria-label={`${content.site.name} fursuit collage`} {...editorTarget(mode==="editor"&&editable&&!validElementBox(imageAppearance?.box),"home-image","home page photo and caption")}><ElementLink content={content} href={getElementHref(content,"home.image")} image><PreviewImage content={content} key={home.image.src} src={home.image.src} alt={home.image.alt} hero appearance={imageAppearance}/></ElementLink>{(home.caption.trim()||photoCredit.trim())&&<div className="image-caption">{home.caption.trim()&&<CoreText content={content} styleKey="home.caption">{home.caption}</CoreText>}{photoCredit.trim()&&<span className="image-caption-credit"><TemplateText content={content} field="home.photoCredit"/></span>}</div>}</section></GeometryBox>
    <CanvasTarget content={content} styleKey="layout.home.commissionStrip"><section className="commission-strip"><div><p className="eyebrow"><TemplateText content={content} field="home.stripEyebrow"/></p><h2><TemplateText content={content} field="home.stripTitle"/></h2><p><TemplateText content={content} field="home.stripBody"/></p></div><TemplateLink content={content} field="home.commissionsButton" className="button outline"/></section></CanvasTarget>
    <CanvasTarget content={content} styleKey="layout.home.linkCards"><section className="home-links"><TemplateLink content={content} field="home.pricesCard" className=""><span><TemplateText content={content} field="home.pricesEyebrow"/></span><CanvasTarget content={content} styleKey="layout.home.pricesCardTitle"><h3><InlineLinkedText content={content} text={getTemplateLink(content,"home.pricesCard").label} fieldId="link:home.pricesCard" links={false}/></h3></CanvasTarget><p><TemplateText content={content} field="home.pricesBody"/></p></TemplateLink><TemplateLink content={content} field="home.careCard" className=""><span><TemplateText content={content} field="home.careEyebrow"/></span><CanvasTarget content={content} styleKey="layout.home.careCardTitle"><h3><InlineLinkedText content={content} text={getTemplateLink(content,"home.careCard").label} fieldId="link:home.careCard" links={false}/></h3></CanvasTarget><p><TemplateText content={content} field="home.careBody"/></p></TemplateLink></section></CanvasTarget>
    {(page.blocks.length>0||mode==="editor"&&editable)&&<div className="page-shell home-extra-content" style={{minHeight:page.blocks.length?0:32,paddingBottom:page.blocks.length?undefined:0}}><ContentBlocks blocks={page.blocks} content={content}/></div>}
  </></PageScene>;
}
function PricesPreview({content,page}:{content:OwnerContent;page:OwnerPage}) {
  const examplesPage=content.pages.find(item=>item.builtinKey==="examples"&&!item.trashedAt);
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="prices.eyebrow"/>} title={page.title} editTarget="prices"><p><CoreText content={content} styleKey="prices.intro">{content.prices.intro}</CoreText></p></Intro>
    <PricesStatusSlot/>
    <CanvasTarget content={content} styleKey="layout.prices.grid"><div className="price-grid">{content.prices.groups.map((group,index)=><CanvasTarget key={group.id} content={content} styleKey={`layout.price-group:${group.id}`}><section className="price-card"><CanvasTarget inline content={content} styleKey={`layout.price-group:${group.id}:number`}><span className="eyebrow"><TemplateLeaf content={content} field="prices.groupNumber" variables={{number:String(index+1).padStart(2,"0")}}/></span></CanvasTarget><CanvasTarget content={content} styleKey={`layout.price-group:${group.id}:title`}><h2><InlineLinkedText content={content} text={group.title} fieldId={`price-group:${group.id}:title`} links={false}/></h2></CanvasTarget><CanvasTarget content={content} styleKey={`layout.price-group:${group.id}:note`}><p><InlineLinkedText content={content} text={group.note} fieldId={`price-group:${group.id}:note`} links={false}/></p></CanvasTarget>
      {examplesPage&&<ContentLink content={content} className="text-link example-link" href={`/${examplesPage.slug}#${encodeURIComponent(group.title.toLowerCase())}`} editTarget={`canvas:layout.price-group:${group.id}:examples`} appearance={content.contentOverrides?.styles?.[`layout.price-group:${group.id}:examples`]}><TemplateText content={content} field="prices.exampleLabel" variables={{category:group.title.toLowerCase()}}/></ContentLink>}
      {group.items.map(item=><CanvasTarget key={item.id} content={content} styleKey={`layout.price-item:${item.id}`}><div className="price-item"><div><CanvasTarget content={content} styleKey={`layout.price-item:${item.id}:name`}><h3><InlineLinkedText content={content} text={item.name} fieldId={`price-item:${item.id}:name`} links={false}/></h3></CanvasTarget><CanvasTarget content={content} styleKey={`layout.price-item:${item.id}:detail`}><p><InlineLinkedText content={content} text={item.detail} fieldId={`price-item:${item.id}:detail`} links={false}/></p></CanvasTarget></div><CanvasTarget inline content={content} styleKey={`layout.price-item:${item.id}:amount`}><strong><InlinePriceAmount content={content} amount={item.price} fieldId={`price-item:${item.id}:amount`}/><small><TemplateText content={content} field="prices.startingAt"/></small></strong></CanvasTarget></div></CanvasTarget>)}
    </section></CanvasTarget>)}</div></CanvasTarget>
    <div className="two-columns">{([['parts',content.prices.parts],['extras',content.prices.extras]] as const).map(([title,items])=><CanvasTarget key={title} content={content} styleKey={`layout.prices.${title}`}><section><h2><TemplateText content={content} field={`prices.${title}Title`}/></h2><dl className="price-list">{items.map(item=><CanvasTarget key={item.id} content={content} styleKey={`layout.price-${title}:${item.id}`}><div><dt><CanvasTarget inline content={content} styleKey={`layout.price-${title}:${item.id}:name`}><span><InlineLinkedText content={content} text={item.name} fieldId={`price-${title}:${item.id}:name`} links={false}/></span></CanvasTarget></dt><dd><CanvasTarget inline content={content} styleKey={`layout.price-${title}:${item.id}:amount`}><span><InlinePriceAmount content={content} amount={item.price} fieldId={`price-${title}:${item.id}:amount`} suffix={title==="parts"?"+":""}/></span></CanvasTarget></dd></div></CanvasTarget>)}</dl></section></CanvasTarget>)}</div>
    <ContentBlocks blocks={page.blocks} content={content}/><CanvasTarget content={content} styleKey="layout.prices.end"><div className="end-note"><h2><TemplateText content={content} field="prices.endTitle"/></h2><p><TemplateText content={content} field="prices.endBody"/></p><TemplateLink content={content} field="prices.commissionsButton" className="button"/></div></CanvasTarget>
  </div></CanvasTarget></PageScene>;
}

function GalleryPreview({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  const { mode, editable } = useContext(RenderContext);
  const photos = content.gallery.filter(photo => ((mode === "editor" && editable) || photo.visible) && isSafeImageSource(photo.src));
  const galleryView=useFursuitGalleryView({photos,pdfFailureMessage:getTemplateText(content,"site.pdfFailureMessage"),photoHref:photo=>{const href=getElementHref(content,`layout.gallery:${photo.id}:photo`);return href?resolveSiteDestination(content,href,mode==="public"?"public":"preview")?.href:undefined;},showNumbers:content.gallerySettings?.showNumbers!==false,renderText:(key,variables)=><TemplateLeaf content={content} field={key} variables={variables}/>,renderName:photo=><span {...editorTarget(mode==="editor"&&editable,`canvas:layout.gallery:${photo.id}:name`,"gallery name")}><ElementLink content={content} href={getElementHref(content,`layout.gallery:${photo.id}:name`)}><InlineLinkedText content={content} text={photo.name} fieldId={`author:galleryName:${photo.id}`} links={false}/></ElementLink></span>,renderNumber:(photo,index,count)=><InlineLinkedText content={content} text={photo.displayNumber?.trim()||String(count-index).padStart(2,"0")} fieldId={`author:gallery:${photo.id}`} links={false}/>,unoptimized:true,privateMedia:mode!=="public",editor:mode==="editor"&&editable,decorate:(photo,part,element)=><CanvasTarget key={`${photo.id}-${part}`} content={content} styleKey={`layout.gallery:${photo.id}${part==="card"?"":`:${part}`}`} image={part==="photo"}>{element}</CanvasTarget>});
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="gallery.eyebrow" />} title={page.title}><p><TemplateText content={content} field="gallery.intro" /></p></Intro>
    <CanvasTarget content={content} styleKey="layout.gallery.grid"><div>{photos.length ? galleryView : null}</div></CanvasTarget>{!photos.length && <div className="empty-state"><h2><TemplateText content={content} field="gallery.emptyTitle" /></h2><p><TemplateText content={content} field="gallery.emptyBody" /></p></div>}
    <ContentBlocks blocks={page.blocks} content={content} />
    <CanvasTarget content={content} styleKey="layout.gallery.end"><div className="end-note"><h2><TemplateText content={content} field="gallery.endTitle" /></h2><TemplateLink content={content} field="gallery.commissionsButton" /></div></CanvasTarget>
  </div></CanvasTarget></PageScene>;
}

function CommissionsPreview({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  const { mode, editable, onEditCommissionForm } = useContext(RenderContext);
  const [formOpen, setFormOpen] = useState(false);
  const formAction = (field: "commissions.requestButton" | "commissions.formButton", className: string) => <CanvasTarget content={content} styleKey={`layout.${field}`}>{getElementHref(content,`layout.${field}`) ? <ContentLink content={content} href={getElementHref(content,`layout.${field}`)!} className={className}><TemplateText content={content} field={field}/></ContentLink> : mode === "editor" ? <button type="button" className={className} onClick={() => setFormOpen(true)}><TemplateText content={content} field={field} /></button> : <Link className={className} href={`${mode === "public" ? "" : OWNER_PREVIEW_ROOT}/${encodeURIComponent(page.slug)}/request`}><TemplateText content={content} field={field} /></Link>}</CanvasTarget>;
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="commissions.eyebrow" />} title={page.title}><p><TemplateText content={content} field="commissions.intro" /></p></Intro>
    <CanvasTarget content={content} styleKey="layout.commissions.status"><section className="status-panel" aria-labelledby="owner-preview-status-label" {...editorTarget(mode === "editor" && editable, "status", "commission status")}><div className="status-summary"><span id="owner-preview-status-label" className="status-label"><TemplateText content={content} field="commissions.statusLabel" /></span><CanvasTarget content={content} styleKey="layout.commissions.statusValue"><h2 className={content.site.commissionStatus === "Closed" ? "status-closed" : content.site.commissionStatus === "Waitlist" ? styles.waitlist : "status-available"}><CommissionStatusValue content={content} styleKey="layout.commissions.statusValue"/></h2></CanvasTarget></div><CanvasTarget content={content} styleKey="layout.commissions.statusNote"><p className="status-copy"><InlineLinkedText content={content} text={content.site.statusNote} fieldId="author:site:statusNote" /></p></CanvasTarget>
      {content.site.commissionStatus === "Open!" && formAction("commissions.requestButton", "button status-action")}
    </section></CanvasTarget>
    <CanvasTarget content={content} styleKey="layout.commissions.columns"><div className="two-columns"><CanvasTarget content={content} styleKey="layout.commissions.steps"><section><h2><TemplateText content={content} field="commissions.stepsTitle" /></h2><ol className="steps"><li><CanvasTarget content={content} styleKey="layout.commissions.step1"><div><h3><TemplateText content={content} field="commissions.stepOneTitle" /></h3><p><TemplateText content={content} field="commissions.stepOneBody" /></p></div></CanvasTarget></li><li><CanvasTarget content={content} styleKey="layout.commissions.step2"><div><h3><TemplateText content={content} field="commissions.stepTwoTitle" /></h3><p><TemplateText content={content} field="commissions.stepTwoBody" /></p><TemplateLink content={content} field="commissions.pricesLink" /></div></CanvasTarget></li><li><CanvasTarget content={content} styleKey="layout.commissions.step3"><div><h3><TemplateText content={content} field="commissions.stepThreeTitle" /></h3><p><TemplateText content={content} field="commissions.stepThreeBody" /></p><TemplateLink content={content} field="commissions.termsLink" /></div></CanvasTarget></li></ol></section></CanvasTarget>
      <CanvasTarget content={content} styleKey="layout.commissions.form"><section className="form-preview">{mode !== "public" && (onEditCommissionForm ? <button type="button" className="button outline" onClick={onEditCommissionForm}>Edit commission form</button> : mode === "private-preview" ? <Link className="button outline" href="/taylor/commission-form">Edit commission form</Link> : null)}<span className="eyebrow"><TemplateText content={content} field="commissions.formEyebrow" /></span><h2><TemplateText content={content} field="commissions.formTitle" /></h2><p><TemplateText content={content} field="commissions.formBody" /></p>{formAction("commissions.formButton", "button")}</section></CanvasTarget></div></CanvasTarget>
    {formOpen && <OwnerDialog title="Commission form preview" wide maximizable onClose={() => setFormOpen(false)} actions={<button type="button" className="button" onClick={() => setFormOpen(false)}>Close preview</button>}><CommissionForm previewContent={content} additionalPartsQuantities={content.site.additionalPartsQuantities === true} configuration={content.commissionForm ?? {}} /></OwnerDialog>}
    <ContentBlocks blocks={page.blocks} content={content} />
  </div></CanvasTarget></PageScene>;
}

function PremadesPreview({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  const { mode, editable } = useContext(RenderContext);
  const listings = mode === "editor" && editable ? content.premades : content.site.showPremades ? content.premades.filter(item => item.visible && !item.isDraft) : [];
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="premades.eyebrow" />} title={page.title}><p><TemplateText content={content} field="premades.intro" /></p></Intro>
    {mode === "editor" && editable && !content.site.showPremades && <p className={styles.editorNotice}>Premades are hidden from the public site. You can still edit your listings here.</p>}
    {content.site.catalogMode && <p className="storefront-notice"><TemplateText content={content} field="premades.catalogBanner"/></p>}
    {listings.some(item => item.soldChannel === "con") && <p className="storefront-notice"><TemplateText content={content} field="premades.conventionBanner"/></p>}
    {listings.length ? <CanvasTarget content={content} styleKey="layout.premades.grid"><div className="gallery-grid">{listings.map(item => <CanvasTarget key={item.id} content={content} styleKey={`layout.premade:${item.id}`}><article className={styles.listing} {...editorTarget(mode === "editor" && editable, `premade:${item.id}`, `${item.name} premade`)}>
      {mode === "editor" && editable && !item.visible && <p className={styles.editorNotice}>Hidden listing · only visible while editing</p>}
      <CanvasTarget content={content} image styleKey={`layout.premade:${item.id}:photo`}><div><PremadeGallery content={content} renderCaption={photo=><InlineLinkedText content={content} text={photo.alt} fieldId={`author:premadePhoto:${item.id}:${photo.id}`} links={false}/>} renderText={(key,variables)=><TemplateLeaf content={content} field={key} variables={variables}/>} key={`${item.id}-${item.coverPhotoId ?? item.image}`} item={item} mode={mode} listingHref={getElementHref(content,`layout.premade:${item.id}:destination`) ? resolveSiteDestination(content,getElementHref(content,`layout.premade:${item.id}:destination`)!,mode==="public"?"public":"preview")?.href : mode === "public" ? (!content.site.catalogMode && thirdPartyListingUrl(item)) || premadeHref(page, item) : undefined} external={getElementHref(content,`layout.premade:${item.id}:destination`) ? /^https?:/.test(getElementHref(content,`layout.premade:${item.id}:destination`)!) : mode === "public" && !content.site.catalogMode && Boolean(thirdPartyListingUrl(item))} /></div></CanvasTarget><CanvasTarget content={content} styleKey={`layout.premade:${item.id}:tags`}><div><PremadeTags item={item} content={content} renderTag={(tag,index)=><span {...editorTarget(mode==="editor"&&editable,`canvas:layout.premade:${item.id}:tag-${index}`,"listing tag")}><ElementLink content={content} href={getElementHref(content,`layout.premade:${item.id}:tag-${index}`)}><InlineLinkedText content={content} text={tag} fieldId={`author:premadeTag:${item.id}:${index}`} links={false}/></ElementLink></span>} renderText={(key,variables)=><TemplateLeaf content={content} field={key} variables={variables}/>} /></div></CanvasTarget><CanvasTarget content={content} styleKey={`layout.premade:${item.id}:title`}><h2>{mode === "public" ? <PremadeListingLink content={content} page={page} item={item}><InlineLinkedText content={content} text={item.name} fieldId={`author:premade:${item.id}:name`} links={false}/></PremadeListingLink> : <ElementLink content={content} href={getElementHref(content,`layout.premade:${item.id}:destination`)}><InlineLinkedText content={content} text={item.name} fieldId={`author:premade:${item.id}:name`} links={false}/></ElementLink>}</h2></CanvasTarget><CanvasTarget content={content} styleKey={`layout.premade:${item.id}:body`}><p><InlineLinkedText content={content} text={item.description} fieldId={`author:premade:${item.id}:description`}/></p></CanvasTarget>{item.price !== null && <CanvasTarget content={content} styleKey={`layout.premade:${item.id}:price`}><p className={styles.price}>{money(item.price)} <TemplateLeaf content={content} field="premades.currencyLabel"/></p></CanvasTarget>}<CanvasTarget content={content} styleKey={`layout.premade:${item.id}:purchase`}><div>{mode === "public" ? <PremadeListingLink content={content} page={page} item={item} /> : <PremadePurchaseInfo content={content} item={item} mode={mode} preview renderText={(key,variables)=><TemplateLeaf content={content} field={key} variables={variables}/>} />}</div></CanvasTarget>
    </article></CanvasTarget>)}</div></CanvasTarget>
      : <div className="empty-state"><SpadeMark /><h2><TemplateText content={content} field="premades.emptyTitle" /></h2><p><TemplateText content={content} field="premades.emptyBody" /></p><TemplateLink content={content} field="premades.galleryLink" /></div>}
    <ContentBlocks blocks={page.blocks} content={content} />
  </div></CanvasTarget></PageScene>;
}

function ContactPreview({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  const { mode, editable, mobileLayout } = useContext(RenderContext);
  const {openDocument,documentError}=useWebsiteDocumentLink(mode,getTemplateText(content,"site.pdfFailureMessage"));
  const { site } = content;
  const contacts = getOwnerSocialLinks(content);
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="contact.eyebrow" />} title={page.title}><p><TemplateText content={content} field="contact.intro" /></p></Intro>
    <CanvasTarget content={content} styleKey="layout.contact.columns"><div className="two-columns"><CanvasTarget content={content} styleKey="layout.contact.details"><section className="contact-details" {...editorTarget(mode === "editor" && editable, "contact", "contact details")}><h2><TemplateText content={content} field="contact.detailsTitle" /></h2>{site.telegram && <p><TemplateText content={content} field="contact.detailsBody" /></p>}
      {contacts.filter(contact => contact.value).map(contact => {
        const href=getElementHref(content,`layout.contact-row:${contact.id}`,contact.url);const destination = href ? resolveSiteDestination(content, href, mode === "public" ? "public" : "preview") : null;
        return <CanvasTarget key={contact.id} content={content} styleKey={`layout.contact-row:${contact.id}`}>{destination ? <a className="contact-row" href={destination.href} onClick={event=>openDocument(destination.href,event)} target={destination.kind==="external"&&destination.href.startsWith("https:")?"_blank":undefined} rel="noopener noreferrer"><CanvasTarget inline content={content} styleKey={`layout.contact-row:${contact.id}:label`}><span>{site.socialLinks === undefined ? <TemplateText content={content} field={`contact.${contact.id}Label`} /> : <InlineLinkedText content={content} text={contact.label} fieldId={`author:contact:${contact.id}:label`} links={false}/>}</span></CanvasTarget><CanvasTarget inline content={content} styleKey={`layout.contact-row:${contact.id}:value`}><strong><InlineLinkedText content={content} text={contact.value} fieldId={`author:contact:${contact.id}:value`} links={false}/> {contact.url?.startsWith("mailto:") ? "" : "↗"}</strong></CanvasTarget></a>
          : <div className="contact-row" key={contact.id}><CanvasTarget inline content={content} styleKey={`layout.contact-row:${contact.id}:label`}><span>{site.socialLinks === undefined ? <TemplateText content={content} field={`contact.${contact.id}Label`} /> : <InlineLinkedText content={content} text={contact.label} fieldId={`author:contact:${contact.id}:label`} links={false}/>}</span></CanvasTarget><CanvasTarget inline content={content} styleKey={`layout.contact-row:${contact.id}:value`}><strong><InlineLinkedText content={content} text={contact.value} fieldId={`author:contact:${contact.id}:value`} links={false}/></strong></CanvasTarget></div>}</CanvasTarget>;
      })}
      {documentError&&<p role="alert">{documentError}</p>}
      {!contacts.some(contact => contact.value) && <p><TemplateText content={content} field="contact.noMethods"/></p>}
    </section></CanvasTarget><CanvasTarget content={content} styleKey="layout.contact.form"><section className="form-preview"><h2><TemplateText content={content} field="contact.formTitle" /></h2><p><TemplateLeaf content={content} field="contact.unconnectedMessage"/></p><fieldset disabled><label><TemplateText content={content} field="contact.nameLabel" /><input placeholder={getTemplateText(content, "contact.namePlaceholder")} {...appearanceProps(resolveElementAppearance(content.contentOverrides?.styles?.["contact.namePlaceholder"],mobileLayout)) } /></label><label><TemplateText content={content} field="contact.emailFieldLabel" /><input type="email" placeholder={getTemplateText(content, "contact.emailPlaceholder")} {...appearanceProps(resolveElementAppearance(content.contentOverrides?.styles?.["contact.emailPlaceholder"],mobileLayout)) } /></label><label><TemplateText content={content} field="contact.messageLabel" /><textarea rows={5} placeholder={getTemplateText(content, "contact.messagePlaceholder")} {...appearanceProps(resolveElementAppearance(content.contentOverrides?.styles?.["contact.messagePlaceholder"],mobileLayout)) } /></label><button disabled className="button" type="button"><TemplateLeaf content={content} field="contact.unconnectedButton"/></button></fieldset></section></CanvasTarget></div></CanvasTarget>
    <ContentBlocks blocks={page.blocks} content={content} />
  </div></CanvasTarget></PageScene>;
}

function ExamplesPreview({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className="page-shell"><Intro content={content} page={page} eyebrow={<TemplateText content={content} field="examples.eyebrow" />} title={page.title}><p><TemplateText content={content} field="examples.intro" /></p></Intro>
    {["heads", "partials", "fullsuits"].map(id => <CanvasTarget key={id} content={content} styleKey={`layout.examples.${id}`}><section className="example-section" id={id}><h2><TemplateText content={content} field={`examples.${id}Title`} /></h2><TemplateImage content={content} field={`examples.${id}`} /><TemplateLink content={content} field="examples.pricesLink" className="text-link example-link" /></section></CanvasTarget>)}
    <ContentBlocks blocks={page.blocks} content={content} /><TemplateLink content={content} field="examples.galleryButton" className="button" />
  </div></CanvasTarget></PageScene>;
}


function Scene({content,page,children,chrome=false}:{content:OwnerContent;page:OwnerPage;children:ReactNode;chrome?:boolean}){
 const options=useContext(RenderContext);
 const markers=siteContentCanvasMarkers(options);
 return <CanvasScene content={content} scope={chrome?'chrome':page} mobile={!!options.mobileLayout} editable={options.mode==='editor'&&options.editable} markers={markers} forceCanvasSlots={options.forceCanvasSlots}>{children}</CanvasScene>;
}
export function siteContentCanvasMarkers(options:RenderOptions):CanvasMarker[]{return [
 {type:CommissionStatusAction,target:p=>typeof p.target==='string'?p.target:null},
 {type:CanvasTarget,target:p=>`canvas:${p.styleKey}`},{type:TemplateText,target:p=>`template-text:${p.field}`},{type:TemplateLink,target:p=>`template-link:${p.field}`},{type:CoreText,target:p=>`core-text:${p.styleKey}`},{type:TemplateImage,target:p=>`template-image:${p.field}`},{type:ContentLink,target:p=>typeof p.editTarget==='string'?p.editTarget:null},{type:GeometryBox,target:p=>typeof p.target==='string'?p.target:null},
 {type:Intro,target:()=>null,expand:p=>buildIntro(p as IntroProps,options)},
 {type:ContentBlocks,target:()=>null,expand:p=>buildContentBlocks(p as BlocksProps,options)}];
}
function PageScene(props:{content:OwnerContent;page:OwnerPage;children:ReactNode}){return <Scene {...props}/>;}

function ContentPageBody({ content, page }: { content: OwnerContent; page: OwnerPage }) {
  switch (page.builtinKey) {
    case "home": return <HomePreview content={content} page={page} />;
    case "prices": return <PricesPreview content={content} page={page} />;
    case "gallery": return <GalleryPreview content={content} page={page} />;
    case "commissions": return <CommissionsPreview content={content} page={page} />;
    case "premades": return <PremadesPreview content={content} page={page} />;
    case "contact": return <ContactPreview content={content} page={page} />;
    case "examples": return <ExamplesPreview content={content} page={page} />;
    default: return <PageScene content={content} page={page}><CanvasTarget content={content} styleKey={`layout.page:${page.id}:shell`}><div className={`page-shell ${page.builtinKey ? "narrow" : ""} ${page.builtinKey === "terms" ? termStyles.terms : page.builtinKey === "suitcare" ? styles.carePage : ""}`}>
      <Intro content={content} page={page} eyebrow={page.builtinKey ? <TemplateText content={content} field={`${page.builtinKey}.eyebrow`} /> : content.site.name.toUpperCase()} title={page.title} />
      {page.blocks.length ? <ContentBlocks content={content} blocks={page.blocks} presentation={page.builtinKey === "terms" ? "terms" : page.builtinKey === "suitcare" ? "care" : undefined} /> : <div className="empty-state"><h2><TemplateText content={content} field="site.emptyTitle" /></h2><p><TemplateText content={content} field="site.emptyBody" /></p></div>}
      {!page.blocks.length && <ContentBlocks content={content} blocks={page.blocks} />}
    </div></CanvasTarget></PageScene>;
  }
}

export interface ContentPageProps { forceCanvasSlots?:ForceCanvasSlot; layoutViewport?: "desktop"|"mobile"; children?: ReactNode; onEditCommissionForm?: () => void; content: OwnerContent; page: OwnerPage; mode?: SiteRenderMode; editable?: boolean; onNavigate?: (page: OwnerPage) => void }
/** No persistence or requests: always renders exactly the supplied content, including unsaved edits. */
export function ContentPage({ content, page, mode = "private-preview", editable = false, onNavigate, layoutViewport, forceCanvasSlots }: ContentPageProps) {
  const mobileLayout=useMobileSiteLayout(content.design?.mobileLayoutEnabled===true,layoutViewport);
  return <RenderContext value={{ mode, editable, onNavigate, mobileLayout, forceCanvasSlots }}><ContentPageBody content={content} page={page} /></RenderContext>;
}
export function SiteContentFrame({ content, page, mode = "private-preview", editable = false, onNavigate, children, onEditCommissionForm, layoutViewport, forceCanvasSlots }: ContentPageProps) {
  const mobileLayout=useMobileSiteLayout(content.design?.mobileLayoutEnabled===true,layoutViewport);
  const themedContent={design:resolveSiteDesign(content.design,mobileLayout)};
  const root = mode === "public" ? "/" : OWNER_PREVIEW_ROOT;
  const navigation = getHeaderNavigation(content);
  const dropdown = useNavigationDisclosure(`${mode}:${page.id}:${editable}`);
  return <RenderContext value={{ mode, editable, onNavigate, onEditCommissionForm, mobileLayout, forceCanvasSlots }}><div className={`selected-design ${mode === "editor" ? styles.editorFrame : ""}`} data-site-render-mode={mode} {...getSiteThemeAttributes(themedContent)} style={getSiteThemeStyle(themedContent)}>
    <SiteFontLoader fonts={content.fonts} privateFonts={mode !== "public"} />
    <Scene chrome content={content} page={page}><CanvasTarget content={content} styleKey="layout.site.header"><header className={`site-header ${styles.siteHeader}`} {...editorTarget(mode === "editor" && editable, "site", "site header and navigation")}><div className="header-inner"><CanvasTarget content={content} styleKey="layout.site.headerBrand"><div onClick={event => { if (mode === "editor") { event.preventDefault(); const home = getPreviewPage(content, []); if (home) onNavigate?.(home); } }}><Brand pdfFailureMessage={getTemplateText(content,"site.pdfFailureMessage")} href={resolveSiteDestination(content,getElementHref(content,"site.brand",root)??root,mode==="public"?"public":"preview")?.href??root} name={content.site.name} nameNode={<InlineLinkedText content={content} text={content.site.name} fieldId="author:site:name" links={false}/>} logo={getTemplateImage(content, "site.logo")} privateMedia={mode !== "public"} appearance={resolveElementAppearance(content.contentOverrides?.styles?.["site.brand"],mobileLayout)} logoAppearance={resolveElementAppearance(content.contentOverrides?.styles?.["site.logo"],mobileLayout)} editable={mode === "editor" && editable} /></div></CanvasTarget><div className={`header-right ${styles.menu}`}><span className="small-label"><TemplateText content={content} field="site.headerTagline" /></span><CanvasTarget content={content} styleKey="layout.site.navigation"><nav aria-label="Site preview navigation">{navigation.main.map(item => <ContentLink key={item.id} content={content} navPageId={item.pageId} editTarget={`canvas:layout.navigation:${item.id}`} appearance={content.contentOverrides?.styles?.[`layout.navigation:${item.id}`]} href={item.href}>{item.id==="trello-board"?<TemplateText content={content} field="site.trelloLabel"/>:<InlineLinkedText content={content} text={item.label} fieldId={`author:navigation:${item.id}`} links={false}/>}</ContentLink>)}{content.site.moreEnabled && navigation.more.length > 0 && <CanvasTarget content={content} styleKey="layout.site.more"><details ref={dropdown} className="nav-more" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); event.currentTarget.removeAttribute("open"); event.currentTarget.querySelector("summary")?.focus(); } }} onClick={event => { if (event.target instanceof HTMLElement && event.target.closest("a")) event.currentTarget.removeAttribute("open"); }}><summary><TemplateText content={content} field="site.moreLabel"/> <DropdownChevron className="nav-more-chevron" /></summary><div className="nav-more-menu">{navigation.more.map(item => <ContentLink key={item.id} content={content} navPageId={item.pageId} editTarget={`canvas:layout.navigation:${item.id}`} appearance={content.contentOverrides?.styles?.[`layout.navigation:${item.id}`]} href={item.href}>{item.id==="trello-board"?<TemplateText content={content} field="site.trelloLabel"/>:<InlineLinkedText content={content} text={item.label} fieldId={`author:navigation:${item.id}`} links={false}/>}</ContentLink>)}</div></details></CanvasTarget>}</nav></CanvasTarget></div></div></header></CanvasTarget>
    {children ?? <ContentPageBody content={content} page={page} />}
    <CanvasTarget content={content} styleKey="layout.site.footer"><footer className={styles.siteFooter}><div className="footer-top"><CanvasTarget content={content} styleKey="layout.site.footerBrand"><div onClick={event => { if (mode === "editor") { event.preventDefault(); const home = getPreviewPage(content, []); if (home) onNavigate?.(home); } }}><Brand pdfFailureMessage={getTemplateText(content,"site.pdfFailureMessage")} footer href={resolveSiteDestination(content,getElementHref(content,"site.brand",root)??root,mode==="public"?"public":"preview")?.href??root} name={content.site.name} nameNode={<InlineLinkedText content={content} text={content.site.name} fieldId="author:site:name" links={false}/>} logo={getTemplateImage(content, "site.logo")} privateMedia={mode !== "public"} appearance={resolveElementAppearance(content.contentOverrides?.styles?.["site.brand"],mobileLayout)} logoAppearance={resolveElementAppearance(content.contentOverrides?.styles?.["site.logo"],mobileLayout)} editable={mode === "editor" && editable} /></div></CanvasTarget><span><TemplateText content={content} field="site.footerTagline" /></span></div><div className="footer-bottom"><span><CopyrightRange renderText={variables=><TemplateText content={content} field="site.copyrightFormat" variables={variables}/>}/> <span {...editorTarget(mode === "editor" && editable, "site", "business name")}><ElementLink content={content} href={getElementHref(content,"site.brand")}><InlineLinkedText content={content} text={content.site.name} fieldId="author:site:name" links={false}/></ElementLink></span><TemplateText content={content} field="site.rightsReserved"/></span><div><TemplateLink content={content} field="site.footerTerms" className="" /><TemplateLink content={content} field="site.footerContact" className="" /></div></div>{!!content.footerBlocks?.length&&<ContentBlocks blocks={content.footerBlocks} content={content}/>}<ContainingLinkContext value={true}><FooterCredits content={content} mode={mode} designCredit={<TemplateText content={content} field="site.designCredit"/>} platformCredit={<TemplateText content={content} field="site.platformCredit"/>}/></ContainingLinkContext></footer></CanvasTarget>
  </Scene></div></RenderContext>;
}
export function SiteContentBlocks({ content, blocks, presentation, mode = "public" }: { content: OwnerContent; blocks: readonly PageBlock[]; presentation?: "terms" | "care"; mode?: SiteRenderMode }) {
  const mobileLayout=useMobileSiteLayout(content.design?.mobileLayoutEnabled===true);
  return <RenderContext value={{ mode,mobileLayout }}><ContentBlocks content={content} blocks={blocks} presentation={presentation} /></RenderContext>;
}

export function PublicSiteContentContext({children,mobile}:{children:ReactNode;mobile:boolean}){return <RenderContext value={{mode:"public",mobileLayout:mobile}}>{children}</RenderContext>;}
