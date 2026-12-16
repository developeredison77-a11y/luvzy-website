import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TextWithLinks, englishLocale, englishText, type MessageKey } from '../text';
import { LegalDocumentNotices } from './LegalDocumentParts';
import { MaybeSkeleton, SkeletonScope } from './SkeletonScope';
import { SKELETON_FAQS, SKELETON_FAQ_CATEGORIES } from './skeletonData';
import { useLegalDocument, type FaqCategory, type FaqDocument, type FaqItem, type FaqLink } from './useLegalDocument';
import './help-faq.css';

const iconMarkup: Record<string, ReactNode> = {
 search:<><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></>,
 'arrow-up-right':<path d="M7 17 17 7M8 7h9v9"/>,
 'arrow-right':<path d="M5 12h14m-6-6 6 6-6 6"/>,
 'chevron-down':<path d="m6 9 6 6 6-6"/>,
 plus:<path d="M12 5v14M5 12h14"/>,
 heart:<path d="M20.5 4.8a5.6 5.6 0 0 0-7.9 0L12 5.4l-.6-.6a5.6 5.6 0 0 0-7.9 7.9L12 21l8.5-8.3a5.6 5.6 0 0 0 0-7.9Z"/>,
 'shield-check':<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></>,
 video:<><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/></>,
 wallet:<><rect x="3" y="6" width="18" height="15" rx="3"/><path d="M3 10h18M16 15h1M7 6V4h11"/></>,
 'user-round':<><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
 'message-circle':<><path d="M20 11.5a8.5 8.5 0 0 1-12.7 7.4L3 20l1.1-4.3A8.5 8.5 0 1 1 20 11.5Z"/><path d="M8 12h8"/></>,
 settings:<><circle cx="12" cy="12" r="3"/><path d="m18.5 6.5 1.5 1.5-1.1 2a8 8 0 0 1 0 4l1.1 2-2.1 2.1-2-1.1a8 8 0 0 1-4 0l-2 1.1L7.8 16l1.1-2a8 8 0 0 1 0-4l-1.1-2L10 5.9l2 1.1a8 8 0 0 1 4 0l2-1.1Z"/></>,
 'badge-indian-rupee':<><circle cx="12" cy="12" r="9"/><path d="M8 7h8m-8 3h8m-5 6 4 2M10 7c5 0 5 8 0 8"/></>,
 sparkles:<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>,
 'life-buoy':<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5.6 5.6 3.5 3.5m5.8 5.8 3.5 3.5m-12.8 0 3.5-3.5m5.8-5.8 3.5-3.5"/></>,
 lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
 menu:<path d="M4 7h16M4 12h16M4 17h16"/>,
 x:<path d="M6 6l12 12M18 6 6 18"/>,
 'book-open':<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14"/>,
 headphones:<path d="M3 13v-2a9 9 0 0 1 18 0v2M4 13h3v7H4Zm13 0h3v7h-3Z"/>,
};
const Icon=({name,className='icon'}:{name:string;className?:string})=><svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconMarkup[name]||iconMarkup.heart}</svg>;
const NO_FAQS:FaqItem[]=[],NO_CATEGORIES:FaqCategory[]=[];
/** The page a FAQ answer points to; the backend sends these literal values instead of the page guessing from the English text. */
const faqLinkTarget:Record<FaqLink,{href:string;label:MessageKey}>={'privacy-policy':{href:'/privacy-policy',label:'help.page.read_privacy'},'terms-of-service':{href:'/terms',label:'help.page.view_terms'}};
const quick:{category:string;name:MessageKey;desc:MessageKey;icon:string}[]=[{category:'account',name:'help.page.quick_account',desc:'help.page.quick_account_desc',icon:'user-round'},{category:'video',name:'help.page.quick_video',desc:'help.page.quick_video_desc',icon:'video'},{category:'safety',name:'help.page.quick_safety',desc:'help.page.quick_safety_desc',icon:'shield-check'},{category:'technical',name:'help.page.quick_technical',desc:'help.page.quick_technical_desc',icon:'life-buoy'}];
const popular:{id:string;category:string;text:MessageKey}[]=[{id:'faq-03',category:'account',text:'help.page.popular_otp'},{id:'faq-19',category:'video',text:'help.page.popular_video_charge'},{id:'faq-24',category:'coins',text:'help.page.popular_missing_coins'},{id:'faq-34',category:'safety',text:'help.page.popular_report'}];

/** Help & FAQ. Members who still need help write to the team from /contact-us (the contact section at the bottom). */
export default function LuvzyHelpFAQ(){
 const t=englishText;
 const doc=useLegalDocument<FaqDocument>('faq');
 const {locale,direction}=englishLocale();
 const loading=doc.status==='loading';
 // While the document loads, the same layout renders placeholder topics and answers inside a skeleton scope.
 const faqs=doc.data?.faqs??(loading?SKELETON_FAQS:NO_FAQS),categories=doc.data?.categories??(loading?SKELETON_FAQ_CATEGORIES:NO_CATEGORIES);
 const countFor=(id:string)=>faqs.filter(item=>item.category===id).length;
 // `/help?topic=<category id>` (e.g. from the Safety center) opens the FAQ on that topic.
 const [searchParams]=useSearchParams(),linkedTopic=searchParams.get('topic'),initialTopic=categories.some(c=>c.id===linkedTopic)?linkedTopic!:'all';
 const [category,setCategory]=useState(initialTopic),[query,setQuery]=useState(''),[openItems,setOpenItems]=useState<string[]>([]);
 const faqRef=useRef<HTMLElement>(null), searchRef=useRef<HTMLInputElement>(null);
 // Follows the link's topic (also when only the query changes); deferred so it runs after the app's scroll-to-top.
 useEffect(()=>{if(initialTopic==='all')return;setCategory(initialTopic);setQuery('');const timer=window.setTimeout(()=>faqRef.current?.scrollIntoView({block:'start'}),50);return()=>window.clearTimeout(timer);},[initialTopic]);
 const filtered=useMemo(()=>faqs.filter(item=>(category==='all'||item.category===category)&&(`${item.question} ${item.answer}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))),[faqs,category,query]);
 const groups=categories.filter(group=>filtered.some(item=>item.category===group.id));
 const allExpanded=filtered.length>0&&filtered.every(item=>openItems.includes(item.id));
 function chooseCategory(id:string,clearSearch=false){setCategory(id);if(clearSearch)setQuery('');setOpenItems([]);faqRef.current?.scrollIntoView({behavior:'smooth',block:'start'});}
 function openPopular(item:{id:string;category:string}){setCategory(item.category);setQuery('');setOpenItems([item.id]);faqRef.current?.scrollIntoView({behavior:'smooth',block:'start'});setTimeout(()=>document.getElementById(item.id)?.scrollIntoView({behavior:'smooth',block:'center'}),50)}
 function toggleFaq(id:string){setOpenItems(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}
 return <div className="luvzy-help">
 <main id="top"><section className="hero"><div className="container hero-grid"><div className="hero-text"><span className="eyebrow"><Icon name="sparkles"/> {"THE LUVZY HELP CENTER"}</span><h1><TextWithLinks k="help.page.hero_title" params={{accent:<span className="gradient">{"little questions."}</span>,br:<br/>}}/></h1><p>{"Everything you need for smoother conversations, safer connections, and a better LUVZY experience — all in one place."}</p><form className="help-search" role="search" onSubmit={e=>{e.preventDefault();faqRef.current?.scrollIntoView({behavior:'smooth',block:'start'})}}><label htmlFor="faq-search" className="sr-only">{"Search help articles"}</label><Icon name="search"/><input ref={searchRef} id="faq-search" value={query} type="search" onChange={e=>{setQuery(e.target.value);setCategory('all')}} autoComplete="off" placeholder={"Search topics, questions, or keywords…"}/><button type="submit">{"Search"} <Icon name="arrow-right"/></button></form><div className="search-hint"><span>{"Popular:"}</span>{popular.map(item=><button key={item.id} className="popular-chip" onClick={()=>openPopular(item)}>{t(item.text)} <Icon name="arrow-up-right"/></button>)}</div></div><div className="hero-art" aria-hidden="true"><div className="orb orb-one"/><div className="orb orb-two"/><div className="art-star art-star-one">✦</div><div className="art-star art-star-two">✧</div><div className="art-card"><div className="art-card-head"><span className="art-round-icon"><Icon name="heart"/></span><div><strong>{"You're in good hands."}</strong><small>{"Your LUVZY guide"}</small></div><span className="art-online"/></div><div className="art-bubble art-question">{"What if I need help?"}</div><div className="art-bubble art-answer">{"We’ve got answers for that"} <span>♡</span></div><div className="art-typing"><i/><i/><i/></div></div><div className="mini-ticket"><Icon name="shield-check"/> {"A safer space starts with clarity"}</div></div></div></section>
 <section className="quick-section"><div className="container"><div className="section-overline">{"START HERE"}</div><div className="quick-section-heading"><h2>{"What can we help you with?"}</h2><p>{"Jump into the topic that feels right."}</p></div><div className="quick-grid">{quick.map(item=><button className="quick-card" key={item.category} onClick={()=>chooseCategory(item.category,true)}><span className="quick-icon"><Icon name={item.icon}/></span><span className="quick-card-copy"><strong>{t(item.name)}</strong><small>{t(item.desc)}</small></span><span className="quick-arrow"><Icon name="arrow-up-right"/></span></button>)}</div></div></section>
 <section className="help-section" id="faq" ref={faqRef}><div className="container"><div className="section-overline">{"FREQUENTLY ASKED QUESTIONS"}</div><div className="faq-heading"><div><h2>{"Answers, without the guesswork."}</h2><p>{"Browse by topic or search for something specific."}</p></div><div className="answer-total"><strong>{doc.data?`${faqs.length}+`:<SkeletonScope tag="span" label="">{'100+'}</SkeletonScope>}</strong><span>{"helpful answers"}</span></div></div><MaybeSkeleton skeleton={loading}><div className="faq-layout"><aside className="faq-sidebar" aria-label={"FAQ categories"}><div className="sidebar-title">{"BROWSE TOPICS"}</div><button className={'category-button '+(category==='all'?'selected':'')} onClick={()=>chooseCategory('all')} aria-pressed={category==='all'}><Icon name="book-open"/><span>{"All questions"}</span><span className="cat-count">{faqs.length}</span></button>{categories.map(item=><button key={item.id} className={'category-button '+(category===item.id?'selected':'')} onClick={()=>chooseCategory(item.id)} aria-pressed={category===item.id}><Icon name={item.icon}/><span>{item.label}</span><span className="cat-count">{countFor(item.id)}</span></button>)}<div className="side-tip"><Icon name="lock"/><span>{"Never share your password, OTP or complete payment details with anyone."}</span></div></aside><div className="faq-content"><LegalDocumentNotices doc={doc}/><div className="faq-tools"><div><span id="result-label" role="status" aria-live="polite">{filtered.length?t('help.page.showing',{count:filtered.length}):"No answers found"}</span><p id="category-subtitle">{query.trim()?t('help.page.results_for',{query:query.trim()}):category==='all'?"Clear answers to your most common questions.":t('help.page.browsing',{topic:categories.find(c=>c.id===category)?.label||{t:'help.page.this_topic'}})}</p></div><button className="expand-button" disabled={!filtered.length} onClick={()=>setOpenItems(allExpanded?[]:filtered.map(x=>x.id))}>{allExpanded?"Collapse all":"Expand all"} <Icon name="chevron-down"/></button></div>{groups.map(group=><section className="faq-group" key={group.id} data-group={group.id} {...doc.attrs} aria-labelledby={'group-'+group.id}><div className="faq-group-head"><span className="group-icon"><Icon name={group.icon}/></span><div><h3 id={'group-'+group.id}>{group.label}</h3><p>{group.description}</p></div></div><div className="faq-items">{filtered.filter(i=>i.category===group.id).map(item=><details className="faq-item" key={item.id} id={item.id} open={openItems.includes(item.id)} onToggle={e=>{if(e.currentTarget.open!==openItems.includes(item.id))toggleFaq(item.id)}}><summary><span className="faq-q">{item.question}</span><span className="faq-plus"><Icon name="plus"/></span></summary><div className="faq-answer"><p>{item.answer}</p>{item.links?.map(link=>faqLinkTarget[link]&&<a key={link} href={faqLinkTarget[link].href} lang={locale} dir={direction}>{t(faqLinkTarget[link].label)} <Icon name="arrow-up-right"/></a>)}</div></details>)}</div></section>)}{!loading&&doc.status==='ready'&&!filtered.length&&<div className="no-results"><Icon name="search"/><h3>{"We couldn't find a match"}</h3><p>{"Try a shorter search or browse all of our help topics."}</p><button className="reset-button" onClick={()=>{setQuery('');setCategory('all');searchRef.current?.focus()}}>{"View all questions"} <Icon name="arrow-right"/></button></div>}</div></div></MaybeSkeleton></div></section>
 <section className="contact-section" id="contact-support"><div className="container"><div className="support-box"><div className="support-glow"/><div className="support-icon"><Icon name="headphones"/></div><div className="support-copy"><span>{"STILL NEED A HAND?"}</span><h2><TextWithLinks k="help.page.support_title" params={{br:<br/>}}/></h2><p>{"Didn't find your answer? Send our team a message and we'll reply in your account."}</p><div className="support-actions"><Link className="support-primary" to="/contact-us">{"Contact us"} <Icon name="arrow-up-right"/></Link><a className="support-secondary" href="/community-guidelines">{"Safety guidelines"} <Icon name="arrow-right"/></a></div></div></div></div></section>
 </main>
 </div>
}

