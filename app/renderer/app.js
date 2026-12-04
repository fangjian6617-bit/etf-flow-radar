(function(){
"use strict";
let D=window.ETF_DATA,L=window.IFIND_LIVE||null;
let dailyLast=D.daily.dates.length-1,dailyDate=D.daily.dates[dailyLast],latestDailyFlow=D.daily.netflow[dailyLast];
let saved={};try{saved=JSON.parse(sessionStorage.getItem("etfRadarPrefs")||"{}")||{};}catch(e){}
const $=id=>document.getElementById(id);
const reduced=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const charts={};
const state={sort:saved.sort||"amount",etfRows:L?L.quotes.map(r=>({code:r.code,name:r.name,price:r.price,pct:r.pct,amount:r.amount/1e8,time:r.time})):D.init.table.slice(),online:Boolean(L),quoteTime:L?L.meta.quoteTime:null,quoteStatus:L?"ok":"idle",auto:false,refreshing:false,liveMinute:L?L.minute:null,minuteStatus:L?"ok":"error"};
state.sortDir=saved.sortDir||"desc";state.query=saved.query||"";state.sparks=[];
let INDEX_LIST=D.indexUniverse&&Array.isArray(D.indexUniverse.indices)?D.indexUniverse.indices:[];
let INDEX_NAMES=new Set(INDEX_LIST.map(x=>x.name));
state.indexSelected=Object.fromEntries(INDEX_LIST.map(x=>[x.name,saved.indexSelected&&Object.prototype.hasOwnProperty.call(saved.indexSelected,x.name)?!!saved.indexSelected[x.name]:x.name==="上证指数"]));
function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function num(v,d){return Number(v).toLocaleString("zh-CN",{minimumFractionDigits:d==null?2:d,maximumFractionDigits:d==null?2:d});}
function signed(v,d){return (v>0?"+":"")+num(v,d);}
function pct(v,d){return v==null||!Number.isFinite(v)?"—":signed(v*100,d==null?2:d)+"%";}
function text(id,v){const el=$(id);if(el)el.textContent=v;}
function colorClass(el,v){if(!el)return;el.classList.remove("up","down","neutral");el.classList.add(v>0?"up":v<0?"down":"neutral");}
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),3600);}
function flash(id){const el=$(id);if(!el||reduced)return;el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash");}
function fmtDateTime(value,seconds){const d=value instanceof Date?value:new Date(value);if(!Number.isFinite(d.getTime()))return"—";const parts=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:seconds?"2-digit":undefined,hourCycle:"h23"}).formatToParts(d),p={};parts.forEach(x=>p[x.type]=x.value);return p.year+"-"+p.month+"-"+p.day+" "+p.hour+":"+p.minute+(seconds?":"+p.second:"");}
function latestQuoteStamp(rows){const stamps=rows.map(r=>Number(r&&r.f124)||0).filter(v=>v>1000000000);return stamps.length?Math.max.apply(null,stamps):null;}
echarts.registerTheme("flowResearch",{color:["#2962ff","#f23645","#089981","#ff9800","#787b86","#9c27b0","#00b8d9","#e91e63"],backgroundColor:"transparent",textStyle:{color:"#131722",fontFamily:'-apple-system,BlinkMacSystemFont,"Trebuchet MS",Roboto,Ubuntu,"PingFang SC","Microsoft YaHei",sans-serif'},tooltip:{backgroundColor:"rgba(255,255,255,.98)",borderColor:"#e0e3eb",borderWidth:1,textStyle:{color:"#131722",fontSize:12},extraCssText:"box-shadow:0 8px 24px rgba(19,23,34,.12);border-radius:6px"},categoryAxis:{axisLine:{lineStyle:{color:"#e0e3eb"}},axisTick:{lineStyle:{color:"#e0e3eb"}},axisLabel:{color:"#787b86",fontSize:11}},valueAxis:{axisLine:{show:false},axisTick:{show:false},axisLabel:{color:"#787b86",fontSize:11},splitLine:{lineStyle:{color:"#f0f3fa"}}}});
function chart(id){if(!charts[id])charts[id]=echarts.init($(id),"flowResearch",{renderer:"canvas"});return charts[id];}
function baseGrid(){return{top:22,left:12,right:18,bottom:58,containLabel:true};}
function legendGrid(){return Object.assign(baseGrid(),{top:48});}
function chartLegend(extra){return Object.assign({top:0,left:"center",itemWidth:16,itemHeight:10},extra||{});}
function zoomPalette(dark){return{borderColor:"transparent",backgroundColor:"transparent",fillerColor:dark?"rgba(64,120,255,.32)":"rgba(41,98,255,.16)",handleStyle:{color:dark?"#7aa2ff":"#2962ff",borderColor:"transparent",borderWidth:0,shadowBlur:2,shadowColor:"rgba(41,98,255,.35)"},moveHandleStyle:{opacity:0},dataBackground:{lineStyle:{color:dark?"#454b5c":"#c9cfdb",width:1},areaStyle:{color:dark?"rgba(140,150,170,.14)":"rgba(140,150,170,.10)",opacity:1}},selectedDataBackground:{lineStyle:{color:dark?"#7aa2ff":"#2962ff",width:1},areaStyle:{color:dark?"rgba(64,120,255,.20)":"rgba(41,98,255,.08)",opacity:1}},textStyle:{color:"transparent",fontSize:9}};}
/* 时间窗与时间轴合一：底部 12px 细条紧贴时间轴，透明无边框、无重复日期标签、细长把手；滚轮不缩放（只翻页面），区间调整用细条拖拽或图上按住拖拽平移 */
function zoom(){
  return [
    {type:"inside",xAxisIndex:0,zoomOnMouseWheel:false,moveOnMouseWheel:false,moveOnMouseMove:true,minValueSpan:12},
    Object.assign({type:"slider",xAxisIndex:0,height:12,bottom:10,minValueSpan:12,showDetail:false,brushSelect:false,handleIcon:"path://M-2.4,-6.5 L2.4,-6.5 Q3.6,-6.5 3.6,-5.2 L3.6,5.2 Q3.6,6.5 2.4,6.5 L-2.4,6.5 Q-3.6,6.5 -3.6,5.2 L-3.6,-5.2 Q-3.6,-6.5 -2.4,-6.5 Z",handleSize:"100%",emphasis:{moveHandleStyle:{opacity:0},handleStyle:{shadowBlur:4}}},zoomPalette(currentTheme()==="dark"))
  ];
}
function axisName(name){return{type:"value",name,nameTextStyle:{color:"#787b86",fontSize:11,align:"left"}};}
function indexAxis(){return{type:"value",name:"指数涨跌幅（%）",scale:true,splitLine:{show:false},axisLabel:{formatter:v=>signed(v,1)+"%"},nameTextStyle:{color:"#787b86",fontSize:11,align:"right"}};}
function alignSeries(target,source,values){const map=new Map();(source||[]).forEach((x,i)=>map.set(x,values[i]));return target.map(x=>map.has(x)?map.get(x):null);}
function makeIndexSeries(def,data,yAxisIndex,zeroLabel){const s={name:def.name,type:"line",yAxisIndex,data,connectNulls:false,showSymbol:false,lineStyle:{width:1.55,color:def.color},itemStyle:{color:def.color},emphasis:{focus:"series"}};if(def.code==="000001.SH"&&zeroLabel)s.markLine={symbol:"none",silent:true,lineStyle:{color:"#b0b7c3",type:"dashed",width:1},label:{show:true,position:"insideEndTop",color:"#787b86",fontSize:10,formatter:zeroLabel},data:[{yAxis:0}]};return s;}
function minuteIndexSeries(labels,day,yAxisIndex){
  const liveMap=L&&L.indexUniverse?L.indexUniverse:{};
  return INDEX_LIST.map(def=>{
    const live=liveMap[def.code],base=def.minute;
    const cand=live&&live.date===day?live:(base&&base.date===day?base:null);
    if(!cand||!Array.isArray(cand.labels)||!Array.isArray(cand.closes)||!(Number(cand.preClose)>0))return null;
    const preClose=Number(cand.preClose),rawValues=alignSeries(labels,cand.labels,cand.closes);
    const values=rawValues.map(v=>v==null||!Number.isFinite(Number(v))?null:{value:(Number(v)/preClose-1)*100,raw:Number(v)});
    return values.filter(Boolean).length>10?makeIndexSeries(def,values,yAxisIndex,"昨收 0.00%"):null;
  }).filter(Boolean);
}
function dailyIndexSeries(dates,yAxisIndex,baselineStart){return INDEX_LIST.map(def=>{const rawValues=def.code==="000001.SH"&&Array.isArray(D.daily.idx)&&D.daily.idx.length===dates.length?D.daily.idx.slice():alignSeries(dates,def.daily.dates,def.daily.closes),start=Math.max(0,Number(baselineStart)||0);let base=null;for(let i=start;i<rawValues.length;i++){if(Number(rawValues[i])>0){base=Number(rawValues[i]);break;}}if(!(base>0))return null;const values=rawValues.map(v=>v==null||!(Number(v)>0)?null:{value:(Number(v)/base-1)*100,raw:Number(v)});return makeIndexSeries(def,values,yAxisIndex,"基期 0.00%");}).filter(Boolean);}
function indexTooltipLines(ps){return ps.filter(p=>INDEX_NAMES.has(p.seriesName)).map(p=>{const raw=p.data&&p.data.raw,v=Number(p.value);return esc(p.seriesName)+"："+(raw==null||!Number.isFinite(v)?"本时段缺":num(raw,2)+" 点（"+signed(v,2)+"%）");});}
function bindIndexLegend(id){
  const inst=chart(id);if(inst.__indexLegendBound)return;inst.__indexLegendBound=true;
  inst.on("legendselectchanged",e=>{if(!INDEX_NAMES.has(e.name))return;state.indexSelected[e.name]=!!e.selected[e.name];savePrefs();});
}
function cumulativeValues(values){let s=0;return values.map(v=>s+=Number(v)||0);}

/* 盘中分钟：在线 20 只汇总，失败时明确回退历史 */
const thresholdByTime={};
(D.typ.slots||[]).forEach((t,i)=>{thresholdByTime[t]=D.typ.norP75[i];});
/* 盘中分钟只使用当日行情，不回退或选择历史分钟。 */
function drawMinute(){
  const m=state.liveMinute;
  if(!m||!Array.isArray(m.labels)||!m.labels.length){
    chart("minuteChart").setOption({animation:false,xAxis:{type:"category",data:[]},yAxis:{type:"value"},series:[],dataZoom:[],graphic:[{type:"text",left:"center",top:"middle",style:{text:"当日分钟暂不可用",fill:"#787b86",font:"14px sans-serif"}}]},{notMerge:true});
    text("minuteTotal","—");text("minutePeak","—");text("minuteHot","—");text("minuteChartTitle","当日分钟成交额");return;
  }
  const full=m.coverage===D.markets.length,canThreshold=full;
  const refs=m.labels.map(t=>canThreshold&&thresholdByTime[t]!=null?thresholdByTime[t]*1.5:null);
  const hot=m.values.map((v,i)=>refs[i]!=null&&Number(v)>refs[i]);
  const values=m.values.map((v,i)=>({value:v,itemStyle:{color:hot[i]?"#f23645":"#2962ff"}}));
  const day=String(m.times[m.times.length-1]||"").slice(0,10),idxSeries=minuteIndexSeries(m.labels,day,1),idxReady=idxSeries.length>0;
  chart("minuteChart").setOption({animation:!reduced,grid:legendGrid(),legend:chartLegend({data:["分钟成交额"].concat(idxSeries.map(s=>s.name)),selected:state.indexSelected}),tooltip:{trigger:"axis",confine:true,formatter:ps=>{const i=ps[0].dataIndex,ref=refs[i];return [esc(m.times[i]),"分钟成交额："+num(m.values[i],2)+" 亿"].concat(indexTooltipLines(ps)).concat([canThreshold?"历史同时段参考线："+(ref==null?"—":num(ref,2)+" 亿"):"数据不完整，不标记放量","状态："+(canThreshold?(hot[i]?"明显放量":"常见区间"):"部分汇总")]).join("<br>");}},xAxis:{type:"category",data:m.labels,axisLabel:{hideOverlap:true,interval:9}},yAxis:[Object.assign(axisName("亿元 / 分钟"),{min:0})].concat(idxReady?[indexAxis()]:[]),dataZoom:zoom(),series:[{name:"分钟成交额",type:"bar",data:values,barMaxWidth:18}].concat(idxSeries)},{notMerge:true});
  bindIndexLegend("minuteChart");
  const max=Math.max.apply(null,m.values),peak=m.values.indexOf(max),sum=m.values.reduce((s,v)=>s+v,0);
  text("minuteTotal",num(sum,2)+" 亿");text("minutePeak",m.labels[peak]+" · "+num(max,2)+" 亿");text("minuteHot",canThreshold?hot.filter(Boolean).length+" / "+hot.length+" 分钟":"数据不完整");
  text("minuteChartTitle","当日分钟成交额"+(m.latest?" · "+m.latest:""));
}
/* 累计成交、放量/常态结构、样本对比、原版宽基 */
function drawCum(){
  const m=state.liveMinute;
  let todayCum=null;
  if(m&&m.labels.length){let s=0;todayCum=m.labels.map((t,i)=>{s+=m.values[i];return s;});}
  if(!todayCum){
    chart("cumChart").setOption({animation:false,xAxis:{type:"category",data:[]},yAxis:{type:"value"},series:[],dataZoom:[],graphic:[{type:"text",left:"center",top:"middle",style:{text:"当日分钟暂不可用",fill:"#787b86",font:"14px sans-serif"}}]},{notMerge:true});
    return;
  }
  const slots=D.cum?D.cum.slots||[]:[];
  const cum20=D.cum?D.cum.avg20||[]:[];
  const labels=m.labels,day=String(m.times[m.times.length-1]||"").slice(0,10),idxSeries=minuteIndexSeries(labels,day,1);
  const series=[];
  if(todayCum)series.push({name:"当日累计",type:"line",data:todayCum,showSymbol:false,lineStyle:{width:2.2,color:"#f23645"},itemStyle:{color:"#f23645"}});
  if(cum20.length)series.push({name:"近20日均值",type:"line",data:cum20,showSymbol:false,lineStyle:{width:1.5,color:"#ff9800"},itemStyle:{color:"#ff9800"}});
  series.push(...idxSeries);
  chart("cumChart").setOption({animation:!reduced,grid:legendGrid(),legend:chartLegend({data:series.map(s=>s.name),selected:state.indexSelected}),tooltip:{trigger:"axis",confine:true,formatter:ps=>{const lines=ps.filter(p=>!INDEX_NAMES.has(p.seriesName)).map(p=>esc(p.seriesName)+"："+(p.value==null?"—":num(p.value,1)+" 亿"));return esc(ps[0].axisValue)+"<br>"+lines.concat(indexTooltipLines(ps)).join("<br>");}},xAxis:{type:"category",data:labels,axisLabel:{hideOverlap:true,interval:14}},yAxis:[axisName("累计亿元")].concat(idxSeries.length?[indexAxis()]:[]),dataZoom:zoom(),series},{notMerge:true});
  bindIndexLegend("cumChart");
}
/* 累计成交额无日期选择事件。 */
const typUI={mode:saved.typMode||"mean"};
function drawTypCompare(){
  const T=D.typ;if(!T||!T.slots)return;
  document.querySelectorAll(".typ-toggle").forEach(x=>x.classList.toggle("active",x.dataset.k===typUI.mode));
  const RED="#f23645",BLUE="#2962ff",ORANGE="#ff9800";
  const line=(name,data,color,width,dashed)=>({name,type:"line",data,showSymbol:false,connectNulls:false,lineStyle:{width:width||2,color,type:dashed?"dashed":"solid",opacity:dashed?.55:1},itemStyle:{color},emphasis:{focus:"none"}});
  const conf={mean:{sup:"supAmt",nor:"norAmt",label:"均值"},p75:{sup:"supP75",nor:"norP75",label:"上四分位"},p25:{sup:"supP25",nor:"norP25",label:"下四分位"}}[typUI.mode];
  const series=[line("放量日"+conf.label,T[conf.sup],RED,2.2),line("常态日"+conf.label,T[conf.nor],BLUE,2.2)];
  chart("typCompareChart").setOption({animation:!reduced,grid:legendGrid(),legend:chartLegend({type:"scroll"}),tooltip:{trigger:"axis",confine:true,valueFormatter:v=>v==null?"—":num(v,2)+" 亿"},xAxis:{type:"category",data:T.slots,axisLabel:{hideOverlap:true,interval:19}},yAxis:Object.assign(axisName("亿元 / 分钟"),{min:0}),dataZoom:zoom(),series},{notMerge:true});
}
document.querySelectorAll(".typ-toggle").forEach(b=>b.addEventListener("click",()=>{
  typUI.mode=b.dataset.k;
  document.querySelectorAll(".typ-toggle").forEach(x=>x.classList.toggle("active",x.dataset.k===typUI.mode));
  drawTypCompare();savePrefs();
}));
/* 分钟成交结构仅保留统计分位切换。 */
/* 「放量信号对比」图已按用户要求移除 */
function drawBroadTable(){
  const B=D.originalBroad;if(!B||!B.dates)return;
  const series=B.series;
  const keys=Object.keys(series||{});
  const table=$("originalBroadTable"),scroller=$("broadHeatScroll"),track=$("broadHeatTrack"),thumb=$("broadHeatThumb");
  if(table&&scroller&&track&&thumb){
    const lastDates=B.dates.slice(-20),start=B.dates.length-lastDates.length;
    const maxAbs=Math.max.apply(null,keys.flatMap(k=>series[k].slice(start).map(v=>Math.abs(v))))||1;
    let html="<colgroup><col style='width:100px'>"+lastDates.map(()=>"<col style='width:82px'>").join("")+"</colgroup><thead><tr><th>指数</th>"+lastDates.map(d=>"<th class='num'>"+esc(d.slice(5))+"</th>").join("")+"</tr></thead><tbody>";
    keys.forEach(k=>{html+="<tr><td>"+esc(k)+"</td>";lastDates.forEach((d,i)=>{const v=series[k][start+i];const a=.06+.55*Math.min(1,Math.abs(v)/maxAbs);const bg=v===0?"transparent":v>0?"rgba(242,54,69,"+a+")":"rgba(8,153,129,"+a+")";html+="<td class='num heat-cell' style='background:"+bg+"'>"+num(v,1)+"</td>";});html+="</tr>";});
    html+="<tr><td><strong>当日合计</strong></td>"+lastDates.map((d,i)=>{const v=(B.total||[])[start+i];return"<td class='num "+(v>0?"up":v<0?"down":"neutral")+"'><strong>"+signed(v,1)+"</strong></td>";}).join("")+"</tr></tbody>";
    table.innerHTML=html;table.style.minWidth=(100+lastDates.length*82)+"px";
    let drag=null;
    const maxScroll=()=>Math.max(0,scroller.scrollWidth-scroller.clientWidth);
    const syncHeatScroll=()=>{
      const max=maxScroll(),trackWidth=track.clientWidth;
      const thumbWidth=max>0?Math.min(trackWidth,Math.max(36,trackWidth*(scroller.clientWidth/scroller.scrollWidth))):trackWidth;
      const travel=Math.max(0,trackWidth-thumbWidth),x=max>0?travel*(scroller.scrollLeft/max):0;
      thumb.style.width=thumbWidth+"px";thumb.style.transform="translateX("+x+"px)";track.style.visibility=max>0?"visible":"hidden";
      const pct=max>0?Math.round(scroller.scrollLeft/max*100):0;track.setAttribute("aria-valuenow",String(pct));track.setAttribute("aria-valuetext",max>0?"已横向滚动 "+pct+"%":"全部日期已完整显示");
    };
    const moveHeatScroll=e=>{
      const rect=track.getBoundingClientRect(),thumbWidth=thumb.getBoundingClientRect().width,travel=Math.max(0,rect.width-thumbWidth),max=maxScroll();
      if(!travel||!max)return;
      const offset=drag?drag.offset:thumbWidth/2,x=e.clientX-rect.left-offset;
      scroller.scrollLeft=Math.max(0,Math.min(1,x/travel))*max;
    };
    thumb.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();const rect=thumb.getBoundingClientRect();drag={offset:e.clientX-rect.left,pointerId:e.pointerId};track.setPointerCapture(e.pointerId);};
    track.onpointerdown=e=>{if(e.button!==0||e.target===thumb)return;e.preventDefault();drag={offset:thumb.getBoundingClientRect().width/2,pointerId:e.pointerId};track.setPointerCapture(e.pointerId);moveHeatScroll(e);};
    track.onpointermove=e=>{if(drag&&e.pointerId===drag.pointerId)moveHeatScroll(e);};
    const endHeatDrag=e=>{if(drag&&e.pointerId===drag.pointerId){if(track.hasPointerCapture(e.pointerId))track.releasePointerCapture(e.pointerId);drag=null;}};
    track.onpointerup=endHeatDrag;track.onpointercancel=endHeatDrag;
    track.onkeydown=e=>{const page=Math.max(40,scroller.clientWidth*.8);if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();scroller.scrollLeft+=e.key==="ArrowLeft"?-40:40;}else if(e.key==="PageUp"||e.key==="PageDown"){e.preventDefault();scroller.scrollLeft+=e.key==="PageUp"?-page:page;}else if(e.key==="Home"||e.key==="End"){e.preventDefault();scroller.scrollLeft=e.key==="Home"?0:maxScroll();}};
    scroller.onscroll=syncHeatScroll;
    if(window.ResizeObserver){const observer=new ResizeObserver(syncHeatScroll);observer.observe(scroller);observer.observe(track);scroller._heatResizeObserver=observer;}else{window.addEventListener("resize",syncHeatScroll);}
    scroller.scrollLeft=0;syncHeatScroll();
  }
}
const dailyUI={which:saved.dailyWhich||"sub",days:0};
function drawDaily(){
  const isAmt=dailyUI.which==="amt",days=dailyUI.days,n=D.daily.dates.length;
  document.querySelectorAll("[data-daily]").forEach(b=>b.classList.toggle("active",b.dataset.daily===dailyUI.which));
  const data=(isAmt?D.daily.amount:D.daily.netflow).map(v=>({value:v,itemStyle:{color:isAmt?"#2962ff":(v>=0?"#f23645":"#089981")}}));
  const cumulative=cumulativeValues(D.daily.netflow),idxSeries=dailyIndexSeries(D.daily.dates,2,days?Math.max(0,n-days):0),barName=isAmt?"成交额":"日度净申购";
  const cumLine={name:"累计净申购",type:"line",yAxisIndex:1,data:cumulative,showSymbol:false,lineStyle:{width:1.8,color:"#2962ff"},itemStyle:{color:"#2962ff"},z:3};
  const cumAxis={type:"value",name:"累计亿元",position:"right",scale:true,splitLine:{show:false},axisLabel:{formatter:v=>num(v,0)},nameTextStyle:{color:"#787b86",fontSize:11,align:"right"}};
  // 指数涨跌幅竖轴按用户要求隐藏（指数叠加线保留，数值经 tooltip 展示）；axis 级 show:false 只隐藏渲染，containLabel 仍会测量标签，必须连 axisLabel 等子组件一并关闭，否则右侧留白一个车道
  const pctAxis=Object.assign(indexAxis(),{name:"",position:"right",offset:0,show:false,axisLabel:{show:false},axisLine:{show:false},axisTick:{show:false},nameGap:0});
  chart("dailyChart").setOption({animation:!reduced,grid:Object.assign(legendGrid(),{right:12}),legend:chartLegend({type:"scroll",data:[barName,"累计净申购"].concat(idxSeries.map(s=>s.name)),selected:state.indexSelected}),tooltip:{trigger:"axis",confine:true,formatter:ps=>{const i=ps[0].dataIndex;return[esc(D.daily.dates[i]),"成交额："+num(D.daily.amount[i],2)+" 亿","净申购："+signed(D.daily.netflow[i],2)+" 亿","累计净申购："+num(cumulative[i],2)+" 亿"].concat(indexTooltipLines(ps)).join("<br>");}},xAxis:{type:"category",data:D.daily.dates,axisLabel:{hideOverlap:true}},yAxis:[Object.assign(axisName("亿元"),isAmt?{min:0}:{},{position:"left"}),cumAxis,pctAxis],dataZoom:zoom(),series:[{name:barName,type:"bar",data,barMaxWidth:12},cumLine].concat(idxSeries)},{notMerge:true});
  bindIndexLegend("dailyChart");
  const start=days?Math.max(0,(n-days)/n*100):0;chart("dailyChart").dispatchAction({type:"dataZoom",start,end:100});
}
function drawSpark(cell,values,upward,bucket){
  const color=upward?"#f23645":"#089981";
  const w=cell.clientWidth||118,h=cell.clientHeight||38;
  const inst=echarts.init(cell,null,{renderer:"canvas",width:w,height:h});
  inst.setOption({animation:false,grid:{left:2,right:2,top:2,bottom:2},xAxis:{type:"category",show:false,data:values.map((v,i)=>i)},yAxis:{type:"value",show:false,min:Math.min.apply(null,values),max:Math.max.apply(null,values)},series:[{type:"line",data:values,showSymbol:false,lineStyle:{width:1.4,color},itemStyle:{color},areaStyle:{opacity:.1,color}}]});
  (bucket||state.sparks).push(inst);
}
function renderETFTable(){
  state.sparks.forEach(s=>{try{s.dispose();}catch(e){}});state.sparks=[];
  const closes=L&&L.minute&&L.minute.closes?L.minute.closes:null;
  const flowMap=new Map(netflowRows().map(r=>[r.code,r.value]));
  const q=(state.query||"").trim().toLowerCase();
  let rows=state.etfRows.map(r=>Object.assign({},r,{netflow:flowMap.has(r.code)?flowMap.get(r.code):null}));
  if(q)rows=rows.filter(r=>String(r.code).indexOf(q)>=0||String(r.name).toLowerCase().indexOf(q)>=0);
  const mul=state.sortDir==="asc"?1:-1;
  rows.sort((a,b)=>{
    if(state.sort==="name")return mul*String(a.name||"").localeCompare(String(b.name||""),"zh-CN");
    if(state.sort==="price")return mul*((a.price||0)-(b.price||0));
    if(state.sort==="pct")return mul*((a.pct||0)-(b.pct||0));
    if(state.sort==="netflow")return mul*((a.netflow==null?-Infinity:a.netflow)-(b.netflow==null?-Infinity:b.netflow));
    return mul*((a.amount||0)-(b.amount||0));
  });
  const total=state.etfRows.reduce((s,r)=>s+r.amount,0),max=Math.max.apply(null,state.etfRows.map(r=>r.amount));
  if(!rows.length){
    $("etfTable").innerHTML="<tr><td colspan='8' class='empty'>没有匹配「"+esc(state.query||"")+"」的 ETF。<button type='button' class='link-btn' id='btnClearQuery'>清空搜索，查看全部 20 只</button></td></tr>";
    const cb=$("btnClearQuery");if(cb)cb.addEventListener("click",()=>{state.query="";const ms=$("rankModalSearch");if(ms)ms.value="";renderETFTable();savePrefs();});
  }else{
  $("etfTable").innerHTML=rows.map(r=>{
    const flat=Math.abs(r.pct)<1e-9,cls=flat?"flat":r.pct>0?"up":"down";
    const series=closes&&closes[r.code]&&closes[r.code].length>1?closes[r.code]:null;
    const share=total?r.amount/total*100:0;
    const t=String(r.time||state.quoteTime||"");
    const hhmm=t.length>=16?t.slice(11,16):"—";
    const flowCls=r.netflow>0?"up":r.netflow<0?"down":"neutral";
    const flowText=r.netflow==null?"—":signed(r.netflow,2);
    return "<tr><td class='cell-symbol'><span class='code'>"+esc(r.code)+"</span><span class='name' title='"+esc(r.name)+"'>"+esc(r.name)+"</span></td><td><span class='spark"+(series?"":" spark-none")+"'>"+(series?"":"无当日走势")+"</span></td><td class='num'>"+num(r.price,3)+"</td><td class='num'><span class='chg "+cls+"'>"+signed(r.pct,2)+"%</span></td><td class='num'>"+num(r.amount,2)+"</td><td class='num'><span class='"+flowCls+"'>"+flowText+"</span></td><td class='num'>"+num(share,1)+"%</td><td class='num' title='"+esc(t)+"'>"+esc(hhmm)+(r.amount===max?"<span class='chip hot'>最高</span>":"")+"</td></tr>";
  }).join("");
  const trs=$("etfTable").querySelectorAll("tr");
  rows.forEach((r,i)=>{const el=trs[i]&&trs[i].querySelector("td .spark");if(el&&closes&&closes[r.code]&&closes[r.code].length>1)drawSpark(el,closes[r.code],r.pct>=0);});
  }
  const up=state.etfRows.filter(r=>r.pct>0).length,down=state.etfRows.filter(r=>r.pct<0).length;
  text("minuteBreadth",up+" / "+down);
  text("kpiAmount",num(total,2)+" 亿");text("kpiAmountLabel",state.online?"盘中成交额":"历史成交额");
}
function setSortKey(key){
  if(state.sort===key)state.sortDir=state.sortDir==="asc"?"desc":"asc";
  else{state.sort=key;state.sortDir="desc";}
  syncSortHeaders();renderETFTable();savePrefs();
}
function syncSortHeaders(){
  document.querySelectorAll("th.sortable").forEach(th=>{
    const on=th.dataset.sort===state.sort;
    th.classList.toggle("sorted",on);
    th.classList.toggle("desc",on&&state.sortDir==="desc");
    th.classList.toggle("asc",on&&state.sortDir==="asc");
  });
}
document.querySelectorAll("th.sortable").forEach(th=>th.addEventListener("click",()=>setSortKey(th.dataset.sort)));
/* 当日分钟为固定视图，无历史切换或日期事件。 */

/* 行业与宽基联动模块已按用户要求移除（页面上无对应展示板块，行业指数取数也已从管道移除） */
function drawBroad(){
  const rows=D.broad.rows.slice().sort((a,b)=>a.value-b.value);
  chart("broadChart").setOption({animation:!reduced,grid:{top:18,left:8,right:28,bottom:34,containLabel:true},tooltip:{trigger:"axis",axisPointer:{type:"shadow"},confine:true,formatter:ps=>esc(ps[0].name)+"<br>净申购："+signed(ps[0].value,2)+" 亿"},xAxis:{type:"value",name:"亿元",splitLine:{lineStyle:{color:"#f0f3fa"}}},yAxis:{type:"category",data:rows.map(r=>r.cat),axisLabel:{width:78,overflow:"truncate"}},series:[{type:"bar",data:rows.map(r=>({value:r.value,itemStyle:{color:r.value>=0?"#f23645":"#089981"}})),barMaxWidth:18}]},{notMerge:true});
  const desc=rows.slice().sort((a,b)=>b.value-a.value),top=desc[0],bottom=desc[desc.length-1];
  const first=top.value>=0?top.cat+"净申购最多（"+signed(top.value,2)+" 亿）":"各类均为净赎回，"+top.cat+"净赎回最少（"+signed(top.value,2)+" 亿）";
  const last=bottom.value<0?bottom.cat+"净赎回较多（"+signed(bottom.value,2)+" 亿）":bottom.cat+"净申购较少（"+signed(bottom.value,2)+" 亿）";
  text("broadReading",first+"；"+last+"。数据截至 "+D.broad.date+"，只汇总本页 20 只 ETF，不与盘中行业榜混用。");
}

/* 日度区间控制 */
/* 日图区间按钮已移除（固定展示全部，滚轮缩放/拖拽平移） */
document.querySelectorAll("[data-daily]").forEach(btn=>btn.addEventListener("click",()=>{dailyUI.which=btn.dataset.daily;drawDaily();savePrefs();}));

/* 门户首屏：ETF 胶囊选择 + 大分时面积图 + 市场广度 + 三栏榜单 */
const PORTAL_CODES=["510300","588000","159915","510500","510050","563360"];
let portalCode=String(saved.portalCode||"510300").slice(0,6);
function portalRow(code){return state.etfRows.find(r=>r.code===code)||null;}
function renderPortalChips(){
  const wrap=$("etfChips");if(!wrap)return;
  const rows=PORTAL_CODES.map(portalRow).filter(Boolean);
  wrap.innerHTML=rows.map(r=>"<button type='button' class='etf-chip"+(r.code===portalCode?" active":"")+"' data-code='"+r.code+"' role='tab' aria-selected='"+(r.code===portalCode)+"'><span class='chip-name'>"+esc(r.name)+"<small>"+r.code.slice(0,6)+"</small></span><span class='chip-quote'>"+num(r.price,3)+"<b class='"+(r.pct>0?"up":r.pct<0?"down":"neutral")+"'>"+signed(r.pct,2)+"%</b></span></button>").join("");
  wrap.querySelectorAll(".etf-chip").forEach(b=>b.addEventListener("click",()=>{portalCode=b.dataset.code;renderPortalChips();drawPortalChart();savePrefs();}));
}
function drawPortalChart(){
  const row=portalRow(portalCode)||state.etfRows[0];if(!row)return;
  portalCode=row.code;
  text("portalName",row.name);text("portalCode",row.code);
  text("portalPrice",num(row.price,3));colorClass($("portalPct"),row.pct);text("portalPct",signed(row.pct,2)+"%");
  const up=row.pct>=0,color=up?"#f23645":"#089981";
  const m=state.liveMinute,closes=L&&L.minute&&L.minute.closes?L.minute.closes[row.code]:null;
  const c=chart("portalChart");
  if(!m||!closes||closes.length<2){
    c.setOption({animation:false,xAxis:{type:"category",data:[]},yAxis:{type:"value",position:"right"},series:[],graphic:[{type:"text",left:"center",top:"middle",style:{text:"当日分钟收盘价暂不可用",fill:"#787b86",font:"14px sans-serif"}}]},{notMerge:true});
    text("portalChartTime","—");return;
  }
  const labels=m.labels,last=closes[closes.length-1],day=String(m.times[m.times.length-1]||"").slice(0,10),idxSeries=minuteIndexSeries(labels,day,1);
  text("portalChartTime",m.latest?String(m.latest).slice(0,16):(row.time||"—"));
  const etfSeries={name:row.name,type:"line",data:closes,showSymbol:false,lineStyle:{width:2,color},itemStyle:{color},areaStyle:{color:{type:"linear",x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color:up?"rgba(242,54,69,.22)":"rgba(8,153,129,.22)"},{offset:1,color:up?"rgba(242,54,69,.02)":"rgba(8,153,129,.02)"}]}},markPoint:{symbol:"rect",symbolSize:0,label:{show:true,position:"left",formatter:num(last,3),backgroundColor:color,color:"#fff",fontSize:12,padding:[4,6],borderRadius:4},data:[{coord:[closes.length-1,last]}]}};
  c.setOption({
    animation:!reduced,
    grid:{top:48,left:60,right:66,bottom:34},
    legend:chartLegend({data:[row.name].concat(idxSeries.map(s=>s.name)),selected:state.indexSelected}),
    tooltip:{trigger:"axis",confine:true,formatter:ps=>{const i=ps[0].dataIndex;return [esc(labels[i]),"收盘价："+num(closes[i],3)+" 元"].concat(indexTooltipLines(ps)).join("<br>");}},
    xAxis:{type:"category",data:labels,axisLabel:{hideOverlap:true,interval:Math.max(1,Math.ceil(labels.length/8))},axisTick:{show:false}},
    yAxis:[{type:"value",position:"right",scale:true,axisLabel:{formatter:v=>num(v,2)}},Object.assign(indexAxis(),{position:"left",name:""})],
    series:[etfSeries].concat(idxSeries),
    graphic:[]
  },{notMerge:true});
  bindIndexLegend("portalChart");
}
function renderPortalStats(){
  const up=state.etfRows.filter(r=>r.pct>0).length,down=state.etfRows.filter(r=>r.pct<0).length;
  text("portalBreadth",up+" / "+down);
  const total=Math.max(1,up+down);
  $("breadthUp").style.width=(up/total*100)+"%";$("breadthDown").style.width=(down/total*100)+"%";
}
function netflowRows(){
  const i=D.post.dates.length-1;
  return D.post.funds.map(f=>{const series=D.post.series[f.code]||[];return{code:f.code,name:f.name,value:Number(series[i])||0,values:series.slice(-20)};});
}
function boardRows(list){return list.map(r=>"<button type='button' class='board-row' data-code='"+r.code+"'><span class='b-main'><span class='b-name'>"+esc(r.name)+"</span></span><span class='b-spark' data-code='"+r.code+"'></span><span class='b-quote'><span class='b-pct "+(r.pct>0?"up":r.pct<0?"down":"neutral")+"'>"+signed(r.pct,2)+"%</span></span></button>").join("");}
function flowBoardRows(list){return list.map(r=>"<button type='button' class='board-row' data-code='"+r.code+"'><span class='b-main'><span class='b-name'>"+esc(r.name)+"</span></span><span class='b-spark' data-flow-code='"+r.code+"'></span><span class='b-quote'><span class='b-price "+(r.value>0?"up":r.value<0?"down":"neutral")+"'>"+signed(r.value,2)+"</span><span class='b-pct "+(r.value>0?"up":r.value<0?"down":"neutral")+"'>亿</span></span></button>").join("");}
function renderBoards(){
  if(state.boardSparks){state.boardSparks.forEach(s=>{try{s.dispose();}catch(e){}});}
  state.boardSparks=[];
  const rows=state.etfRows.slice(),flows=netflowRows();
  $("boardAmount").innerHTML=boardRows(rows.slice().sort((a,b)=>b.amount-a.amount).slice(0,5));
  $("boardPct").innerHTML=boardRows([...rows.slice().sort((a,b)=>b.pct-a.pct).slice(0,3),...rows.slice().sort((a,b)=>a.pct-b.pct).slice(0,2)]);
  $("boardNetflow").innerHTML=flowBoardRows(flows.slice().sort((a,b)=>b.value-a.value).slice(0,5));
  const closes=L&&L.minute&&L.minute.closes?L.minute.closes:null;
  document.querySelectorAll(".b-spark[data-code]").forEach(el=>{const code=el.dataset.code,row=portalRow(code);if(closes&&closes[code]&&closes[code].length>1)drawSpark(el,closes[code],!row||row.pct>=0,state.boardSparks);});
  document.querySelectorAll(".b-spark[data-flow-code]").forEach(el=>{const row=flows.find(r=>r.code===el.dataset.flowCode);if(row&&row.values.length>1)drawSpark(el,row.values,row.value>=0,state.boardSparks);});
  document.querySelectorAll(".board-row").forEach(b=>b.addEventListener("click",()=>{portalCode=b.dataset.code;renderPortalChips();drawPortalChart();savePrefs();window.scrollTo({top:0,behavior:reduced?"auto":"smooth"});}));
  document.querySelectorAll(".board-more").forEach(b=>b.addEventListener("click",()=>openRankModal(b.dataset.board)));
}
const rankModal=$("rankModal");
let rankModalTrigger=null;
function openRankModal(kind){
  if(!rankModal)return;
  const sortMap={amount:["amount","desc"],pctDesc:["pct","desc"],pctAsc:["pct","asc"],netflow:["netflow","desc"]};
  const next=sortMap[kind]||sortMap.amount;
  state.sort=next[0];state.sortDir=next[1];state.query="";
  text("rankModalTitle","20 只 ETF · 当日行情与净申购");
  rankModalTrigger=document.activeElement;
  rankModal.hidden=false;rankModal.setAttribute("aria-hidden","false");
  document.body.style.overflow="hidden";
  const ms=$("rankModalSearch");ms.value="";
  renderETFTable();syncSortHeaders();savePrefs();
}
const portalViewAll=$("portalViewAll");
if(portalViewAll)portalViewAll.addEventListener("click",()=>openRankModal("amount"));
function closeRankModal(){
  if(!rankModal||rankModal.hidden)return;
  if(rankModalTrigger&&document.contains(rankModalTrigger))rankModalTrigger.focus();
  else if(rankModal.contains(document.activeElement))document.activeElement.blur();
  rankModal.hidden=true;rankModal.setAttribute("aria-hidden","true");
  rankModalTrigger=null;
  document.body.style.overflow="";
}
if(rankModal){
  $("rankModalClose").addEventListener("click",closeRankModal);
  rankModal.querySelector("[data-close]").addEventListener("click",closeRankModal);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!rankModal.hidden){closeRankModal();e.stopPropagation();}},true);
  const ms=$("rankModalSearch");
  if(ms)ms.addEventListener("input",()=>{state.query=ms.value;renderETFTable();savePrefs();});
}

/* 尾盘成交形态（全部使用现有数据） */
function sumArr(a){let s=0;for(const v of a)s+=(+v||0);return s;}
const tailUI={start:saved.tailStart||"14:30",end:saved.tailEnd||"15:00"};
const tailPctState={labels:[],values:[],start:"",end:"",avg:null};
let tailPctRange=saved.tailPctRange||null,tailPctDrawing=false;
function tailLiveDate(){const m=state.liveMinute;return m&&m.latest?String(m.latest).slice(0,10):null;}
function normalizeTailWindow(changed){
  const slots=D.cum.slots||[];if(!slots.length)return;
  let si=slots.indexOf(tailUI.start),ei=slots.indexOf(tailUI.end);
  if(si<0)si=Math.max(0,slots.indexOf("14:30"));if(ei<0)ei=slots.length-1;
  if(si>=ei){
    if(changed==="start"){ei=Math.min(slots.length-1,si+1);if(si>=ei)si=Math.max(0,ei-1);}
    else{si=Math.max(0,ei-1);if(si>=ei)ei=Math.min(slots.length-1,si+1);}
  }
  tailUI.start=slots[si];tailUI.end=slots[ei];
}
function initTailControls(){
  normalizeTailWindow();
  chart("sessionHotChart").on("dataZoom",updateTailFromZoom);
  chart("tailPctChart").on("dataZoom",updateTailPctFromZoom);
}
function tailDataset(){
  const m=state.liveMinute,live=tailLiveDate();
  if(m&&live&&m.labels.length)return {date:live,labels:m.labels.slice(),values:m.values.map(v=>+v||0)};
  return null;
}
function tailWindowMetrics(labels,values,start,end){
  const entries=[],total=sumArr(values);
  labels.forEach((t,i)=>{if(t<start||t>end)return;const value=+values[i]||0,ref=thresholdByTime[t];entries.push({time:t,value,ref,hot:ref!=null&&value>ref*1.5});});
  const amount=sumArr(entries.map(e=>e.value));
  return {entries,total,amount,pct:entries.length&&total?amount/total*100:null,hot:entries.length?entries.filter(e=>e.hot).length:null};
}
function tailPctOfCum(arr,start,end){
  const slots=D.cum.slots||[],total=+arr[arr.length-1]||0;if(!total||arr.length!==slots.length)return null;
  let first=-1,last=-1;slots.forEach((t,i)=>{if(t>=start&&t<=end){if(first<0)first=i;last=i;}});
  if(first<0)return null;const before=first>0?+arr[first-1]||0:0,through=+arr[last]||0;
  return (through-before)/total*100;
}
function tailAllEntries(selected){
  if(!selected)return[];
  return selected.labels.map((time,i)=>{const value=+selected.values[i]||0,ref=thresholdByTime[time];return{time,value,ref,hot:ref!=null&&value>ref*1.5};});
}
function updateTailFromZoom(params){
  const entries=tailAllEntries(tailDataset());if(entries.length<2)return;
  const z=params.batch&&params.batch[0]||params,last=entries.length-1;
  let si=Number.isFinite(z.startValue)?Math.round(z.startValue):Math.round((z.start||0)/100*last);
  let ei=Number.isFinite(z.endValue)?Math.round(z.endValue):Math.round((z.end==null?100:z.end)/100*last);
  si=Math.max(0,Math.min(last-1,si));ei=Math.max(si+1,Math.min(last,ei));
  const start=entries[si].time,end=entries[ei].time;
  if(start===tailUI.start&&end===tailUI.end)return;
  tailUI.start=start;tailUI.end=end;drawTail();savePrefs();
}
function tailPctAverage(si,ei){
  const values=tailPctState.values.slice(si,ei+1).filter(v=>v!=null&&Number.isFinite(v));
  return values.length?sumArr(values)/values.length:null;
}
function tailPctMeanLine(avg){
  return {symbol:"none",silent:true,lineStyle:{color:"#ff9800",type:"dashed"},label:{formatter:avg==null?"":"均值 "+num(avg,1)+"%",position:"insideEndTop",fontSize:11,color:"#c77700"},data:avg==null?[]:[{yAxis:avg}]};
}
function updateTailPctFromZoom(params){
  if(tailPctDrawing||!tailPctState.labels.length)return;
  const z=params.batch&&params.batch[0]||params,last=tailPctState.labels.length-1;
  let si=Number.isFinite(z.startValue)?Math.round(z.startValue):Math.round((z.start||0)/100*last);
  let ei=Number.isFinite(z.endValue)?Math.round(z.endValue):Math.round((z.end==null?100:z.end)/100*last);
  si=Math.max(0,Math.min(last,si));ei=Math.max(si,Math.min(last,ei));
  const avg=tailPctAverage(si,ei);tailPctState.avg=avg;
  tailPctRange={startDate:tailPctState.labels[si],endDate:tailPctState.labels[ei],followEnd:ei===last};
  text("tailAvg",avg==null?"—":num(avg,1)+"%");
  chart("tailPctChart").setOption({series:[{markLine:tailPctMeanLine(avg)}]});
  savePrefs();
}
function drawTail(){
  const live=tailLiveDate();
  normalizeTailWindow();const start=tailUI.start,end=tailUI.end;
  const days=Object.keys(D.cumDays).sort(),histByDate={};
  days.forEach(d=>{histByDate[d]=tailPctOfCum(D.cumDays[d],start,end);});
  const selected=tailDataset(),metrics=selected?tailWindowMetrics(selected.labels,selected.values,start,end):{entries:[],pct:null,hot:null};
  if(live&&metrics.pct!=null)histByDate[live]=metrics.pct;
  const labels=Object.keys(histByDate).sort(),values=labels.map(d=>histByDate[d]),last=labels.length-1;
  let rangeStart=Math.max(0,labels.length-60),rangeEnd=last;
  if(tailPctRange){
    const si=labels.indexOf(tailPctRange.startDate),ei=labels.indexOf(tailPctRange.endDate);
    if(si>=0&&(ei>=0||tailPctRange.followEnd)){
      rangeStart=si;rangeEnd=tailPctRange.followEnd?last:ei;
    }
  }
  rangeStart=Math.max(0,Math.min(last,rangeStart));rangeEnd=Math.max(rangeStart,Math.min(last,rangeEnd));
  tailPctRange={startDate:labels[rangeStart],endDate:labels[rangeEnd],followEnd:rangeEnd===last};
  Object.assign(tailPctState,{labels,values,start,end});
  const avg=tailPctAverage(rangeStart,rangeEnd);tailPctState.avg=avg;
  text("tailToday",metrics.pct==null?"—":num(metrics.pct,1)+"%");text("tailHot",metrics.hot==null?"—":metrics.hot+" 分钟");
  text("tailAvg",avg==null?"—":num(avg,1)+"%");
  const pctZoom=zoom().map(z=>Object.assign(z,{startValue:rangeStart,endValue:rangeEnd,minValueSpan:0}));
  tailPctDrawing=true;
  chart("tailPctChart").setOption({
    animation:!reduced,grid:{top:30,left:8,right:20,bottom:58,containLabel:true},dataZoom:pctZoom,
    tooltip:{trigger:"axis",confine:true,formatter:ps=>{const i=ps[0].dataIndex;return labels[i]+"<br>"+start+"–"+end+" 成交占比："+(values[i]==null?"暂无数据":num(values[i],1)+"%")+(tailPctState.avg!=null?"<br>所选区间均值："+num(tailPctState.avg,1)+"%":"");}},
    xAxis:{type:"category",data:labels,axisLabel:{hideOverlap:true,fontSize:11}},yAxis:{type:"value",name:"%",scale:true},
    series:[{type:"line",data:values.map((v,i)=>({value:v,itemStyle:{color:labels[i]===live?"#ff9800":"#2962ff"},symbolSize:labels[i]===live?8:5})),showSymbol:true,connectNulls:false,lineStyle:{width:2,color:"#2962ff"},itemStyle:{color:"#2962ff"},areaStyle:{opacity:.08,color:"#2962ff"},markLine:tailPctMeanLine(avg)}]
  },{notMerge:true});
  tailPctDrawing=false;
  const s=chart("sessionHotChart"),entries=tailAllEntries(selected);
  if(!entries.length){s.setOption({xAxis:{type:"category",data:[]},yAxis:{type:"value"},series:[],dataZoom:[],graphic:[{type:"text",left:"center",top:"middle",style:{text:"当日暂无分钟数据",fill:"#787b86",font:"14px sans-serif"}}]},{notMerge:true});return;}
  const startIndex=entries.findIndex(e=>e.time>=start);let endIndex=-1;entries.forEach((e,i)=>{if(e.time<=end)endIndex=i;});
  const windowZoom=zoom().map(z=>Object.assign(z,{startValue:startIndex<0?0:startIndex,endValue:endIndex<0?entries.length-1:endIndex}));
  const idxSeries=minuteIndexSeries(entries.map(e=>e.time),live,1);
  s.setOption({
    animation:!reduced,grid:legendGrid(),legend:chartLegend({data:["分钟成交额"].concat(idxSeries.map(x=>x.name)),selected:state.indexSelected}),dataZoom:windowZoom,graphic:[],
    tooltip:{trigger:"axis",confine:true,axisPointer:{type:"shadow"},formatter:ps=>{const e=entries[ps[0].dataIndex];return [(live||"当日")+" "+e.time,"成交额："+num(e.value,2)+" 亿","放量阈值："+(e.ref==null?"缺失":num(e.ref*1.5,2)+" 亿"),(e.hot?"高于阈值":"未高于阈值")].concat(indexTooltipLines(ps)).join("<br>");}},
    xAxis:{type:"category",data:entries.map(e=>e.time),axisLabel:{fontSize:11,hideOverlap:true,interval:Math.max(0,Math.ceil(entries.length/8)-1)}},yAxis:[Object.assign(axisName("亿元/分钟"),{min:0})].concat(idxSeries.length?[indexAxis()]:[]),
    series:[{name:"分钟成交额",type:"bar",data:entries.map(e=>({value:e.value,itemStyle:{color:e.hot?"#f23645":"#2962ff"}})),barMaxWidth:12}].concat(idxSeries)
  },{notMerge:true});
  bindIndexLegend("sessionHotChart");
}

/* 盘中日期选择器已全部移除。 */

/* 本机后台取数与推送：页面不直接请求行情源，不刷新整页 */
function savePrefs(){try{sessionStorage.setItem("etfRadarPrefs",JSON.stringify({auto:state.auto,sort:state.sort,sortDir:state.sortDir,query:state.query,portalCode:portalCode,typMode:typUI.mode,tailStart:tailUI.start,tailEnd:tailUI.end,tailPctRange:tailPctRange,dailyWhich:dailyUI.which,indexSelected:state.indexSelected,activeView:location.hash.slice(1),scrollY:window.scrollY}));}catch(e){}}
function clientError(response){const error=new Error(response&&response.error&&response.error.message||"本机后台调用失败");error.code=response&&response.error&&response.error.code;return error;}
async function reloadNow(manual){
  if(state.refreshing)return;
  const api=window.etfClient;if(!api){toast("静态页面不能取数，请先运行 npm run dev 启动本地预览。");return;}
  state.refreshing=true;const rb=$("btnRefresh");if(rb)rb.classList.add("loading");updateAutoLabel();
  try{
    const response=await api.syncIntraday();if(!response.ok)throw clientError(response);
    const result=response.result||{};text("tagUpdate","已同步 "+(result.quoteTime||"最新行情"));$("tagUpdate").className="tag ok";
  }catch(error){
    text("tagUpdate","同步失败 · 保留最近成功数据");$("tagUpdate").className="tag warn";toast(String(error.message||error)+"；当前画面未改写。");
  }finally{state.refreshing=false;if(rb)rb.classList.remove("loading");updateAutoLabel();}
}
function updateAutoLabel(){
  text("tagAuto",state.refreshing?"正在手动同步…":"手动刷新模式");$("tagAuto").className="tag"+(state.refreshing?" ok":"");
}
function applyLiveSnapshot(snapshot){
  if(!snapshot||!snapshot.meta||!Array.isArray(snapshot.quotes)||!snapshot.minute)return;
  L=snapshot;state.online=true;state.quoteTime=snapshot.meta.quoteTime;state.quoteStatus="ok";state.liveMinute=snapshot.minute;state.minuteStatus="ok";
  state.etfRows=snapshot.quotes.map(r=>({code:r.code,name:r.name,price:r.price,pct:r.pct,amount:r.amount/1e8,time:r.time}));
  drawMinute();drawCum();renderETFTable();drawPortalChart();renderPortalStats();renderBoards();drawTail();applyDatabaseMeta();
}
function applyDailySnapshot(next){
  if(!next||!next.daily||!Array.isArray(next.daily.dates))return;
  D=next;dailyLast=D.daily.dates.length-1;dailyDate=D.daily.dates[dailyLast];latestDailyFlow=D.daily.netflow[dailyLast];
  INDEX_LIST=D.indexUniverse&&Array.isArray(D.indexUniverse.indices)?D.indexUniverse.indices:[];INDEX_NAMES=new Set(INDEX_LIST.map(x=>x.name));
  INDEX_LIST.forEach(x=>{if(!Object.prototype.hasOwnProperty.call(state.indexSelected,x.name))state.indexSelected[x.name]=x.name==="上证指数";});
  applyDailyMeta();drawBroadTable();drawDaily();renderBoards();renderETFTable();renderPortalStats();
  text("tagDaily","日度已更新至 "+dailyDate);toast("日度数据已更新至 "+dailyDate+"，页面已局部刷新。");
}
function applyClientStatus(status){
  if(!status)return;state.auto=false;state.refreshing=Boolean(status.intraday&&status.intraday.running);updateAutoLabel();
}
function connectClient(){
  const api=window.etfClient;if(!api){text("tagAuto","静态预览 · 手动刷新不可用");return;}
  api.onEvent(event=>{if(!event)return;if(event.type==="live")applyLiveSnapshot(event.snapshot);else if(event.type==="daily")applyDailySnapshot(event.data);else if(event.type==="status")applyClientStatus(event.status);});
  api.getStatus().then(response=>{if(response.ok)applyClientStatus(response.result);}).catch(()=>{});
}
function applyDailyMeta(){
  text("kpiDailyFlow",signed(latestDailyFlow,2)+" 亿");colorClass($("kpiDailyFlow"),latestDailyFlow);
  flash("kpiDailyFlow");
}
function applyDatabaseMeta(){
  if(!L){$("liveDot").classList.remove("online");text("modeBadge","历史数据");text("tagQuote","ETF 历史行情 "+D.init.date);text("tagUpdate","暂时没有盘中行情");$("tagUpdate").className="tag err";return;}
  $("liveDot").classList.add("online");text("modeBadge","公开行情 "+L.meta.quoteCoverage+" 只");
  text("tagQuote","ETF 行情 "+L.meta.quoteCoverage+" 只 · "+L.meta.quoteTime.slice(11,16));
  const stamp=fmtDateTime(L.meta.updatedAt||L.meta.capturedAt,true);
  let stale=false;
  try{const d=new Date(),day=d.getDay(),mins=d.getHours()*60+d.getMinutes();const trading=day>=1&&day<=5&&((mins>=570&&mins<=690)||(mins>=780&&mins<=900));const age=(Date.now()-new Date(L.meta.updatedAt||L.meta.capturedAt).getTime())/60000;stale=trading&&Number.isFinite(age)&&age>5;}catch(e){}
  text("tagUpdate","更新 "+stamp.slice(11)+(stale?" · 点击刷新":""));$("tagUpdate").className="tag "+(stale?"warn":"ok");
  flash("kpiAmount");
}
/* 主题：集中 Token + ECharts 同步补丁（不重建实例，不触碰 dataZoom/图例/筛选状态） */
const THEME_KEY="etfRadarTheme";
function currentTheme(){return document.documentElement.dataset.theme==="dark"?"dark":"light";}
function chartTheme(){const cs=getComputedStyle(document.documentElement),v=n=>cs.getPropertyValue(n).trim();return{text:v("--text-primary"),secondary:v("--text-secondary"),muted:v("--text-muted"),line:v("--border-subtle"),strong:v("--border-strong"),soft:v("--line-soft"),elevated:v("--bg-elevated"),accent:v("--accent"),shadow:v("--overlay-shadow")};}
function applyChartTheme(){
  const t=chartTheme(),dark=currentTheme()==="dark";
  Object.keys(charts).forEach(id=>{
    const inst=charts[id];if(!inst||!inst.getOption)return;
    let opt;try{opt=inst.getOption();}catch(e){return;}
    if(!opt)return;
    const patch={animation:false,textStyle:{color:t.text}};
    if(opt.tooltip&&opt.tooltip.length)patch.tooltip={backgroundColor:t.elevated,borderColor:t.strong,borderWidth:1,textStyle:{color:t.text,fontSize:12},extraCssText:"box-shadow:"+t.shadow+";border-radius:6px;"};
    if(opt.legend&&opt.legend.length)patch.legend={textStyle:{color:t.secondary,fontSize:12},pageTextStyle:{color:t.secondary},pageIconColor:t.secondary,pageIconInactiveColor:t.muted};
    const axis=()=>({axisLabel:{color:t.muted,fontSize:12},axisLine:{lineStyle:{color:t.strong}},axisTick:{lineStyle:{color:t.strong}},splitLine:{lineStyle:{color:t.soft}},nameTextStyle:{color:t.muted,fontSize:12}});
    if(opt.xAxis&&opt.xAxis.length)patch.xAxis=opt.xAxis.map(axis);
    if(opt.yAxis&&opt.yAxis.length)patch.yAxis=opt.yAxis.map(axis);
    if(opt.dataZoom&&opt.dataZoom.length)patch.dataZoom=opt.dataZoom.map(()=>zoomPalette(dark));
    try{inst.setOption(patch);}catch(e){}
  });
}
function updateThemeButton(){const dark=currentTheme()==="dark",b=$("btnTheme");if(b){const label=dark?"切换到浅色主题":"切换到深色主题";b.setAttribute("aria-label",label);b.title=label;}}
function setTheme(theme,persist){
  document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;
  if(persist){try{localStorage.setItem(THEME_KEY,theme);}catch(e){}}
  updateThemeButton();applyChartTheme();
}
$("btnTheme").addEventListener("click",()=>setTheme(currentTheme()==="dark"?"light":"dark",true));
if(window.matchMedia){const mq=matchMedia("(prefers-color-scheme: dark)");const onSys=e=>{let st=null;try{st=localStorage.getItem(THEME_KEY);}catch(err){}if(st!=="light"&&st!=="dark")setTheme(e.matches?"dark":"light",false);};if(mq.addEventListener)mq.addEventListener("change",onSys);}

/* 手机搜索层与 Esc 清空 */
function closeSearchLayer(){document.body.classList.remove("search-open");}
document.addEventListener("keydown",e=>{
  if(e.key!=="Escape")return;
  if(document.body.classList.contains("search-open")){closeSearchLayer();e.preventDefault();return;}
  const s=$("globalSearch");
  if(s&&s.value){s.value="";state.query="";renderETFTable();savePrefs();}
});

/* 刷新与设置按钮已移除（纯手动模式：只在手动执行管道时取数） */
document.addEventListener("visibilitychange",updateAutoLabel);
window.addEventListener("beforeunload",savePrefs);

/* 初始化 */
drawMinute();renderETFTable();drawCum();drawTypCompare();drawBroadTable();
drawDaily();
let resizeTimer=null;window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>Object.keys(charts).forEach(id=>charts[id].resize()),100);});
/* 顶部选项卡：单视图展示，避免跨章节长滚动 */
const viewIds=["overview","part1","part2","part4"],navLinks=[...document.querySelectorAll(".section-nav a")];
function activateView(id,updateHash){
  if(!viewIds.includes(id))id="overview";
  viewIds.forEach(viewId=>{const section=document.getElementById(viewId);if(section)section.hidden=viewId!==id;});
  navLinks.forEach(a=>{const active=a.getAttribute("href")==="#"+id;a.classList.toggle("active",active);a.setAttribute("aria-selected",String(active));if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  document.body.dataset.view=id;
  if(updateHash&&location.hash!=="#"+id)history.pushState(null,"","#"+id);
  window.scrollTo(0,0);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{Object.keys(charts).forEach(chartId=>{const el=document.getElementById(chartId);if(el&&!el.closest("[hidden]")&&charts[chartId])charts[chartId].resize();});}));
}
document.querySelectorAll('a[href="#overview"],a[href="#part1"],a[href="#part2"],a[href="#part4"]').forEach(a=>a.addEventListener("click",e=>{e.preventDefault();activateView(a.getAttribute("href").slice(1),true);}));
window.addEventListener("hashchange",()=>activateView(location.hash.slice(1),false));
window.addEventListener("popstate",()=>activateView(location.hash.slice(1),false));
window.__ETF_RADAR_READY__=true;
window.__ETF_LIVE_STATE__=state;window.__ETF_REFRESH__=reloadNow;window.__ETF_APPLY_LIVE__=applyLiveSnapshot;window.__ETF_APPLY_DAILY__=applyDailySnapshot;
applyDailyMeta();applyDatabaseMeta();updateAutoLabel();connectClient();
renderPortalChips();drawPortalChart();renderPortalStats();renderBoards();
initTailControls();drawTail();
syncSortHeaders();
updateThemeButton();applyChartTheme();
activateView(location.hash.slice(1)||saved.activeView||"overview",false);
/* 「放量信号对比」切换按钮已随图表一并移除 */
requestAnimationFrame(()=>window.scrollTo(0,0));
})();

