const views = ['import','planner','diff'];
const toast = document.getElementById('toast');
function showToast(message){toast.querySelector('span').textContent=message;toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),1800)}
function setView(name){
  if(!views.includes(name)) name='import';
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  const url=new URL(location.href);url.searchParams.set('view',name);history.replaceState({},'',url);
  window.scrollTo({top:0,behavior:'smooth'});
}
document.querySelectorAll('[data-view]').forEach(el=>el.addEventListener('click',()=>setView(el.dataset.view)));
document.getElementById('dropzone').addEventListener('click',()=>{showToast('示例文件已导入');setTimeout(()=>setView('planner'),450)});
document.getElementById('demoBtn').addEventListener('click',()=>setView('planner'));
document.getElementById('promptBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText('请按照 TripSpec Schema v1 输出完整 JSON 行程。');showToast('提示词已复制')}catch{showToast('提示词已准备')}});
document.getElementById('shareBtn').addEventListener('click',()=>showToast('已生成本地分享文件'));
document.querySelectorAll('.day-tabs button').forEach(btn=>btn.addEventListener('click',e=>{document.querySelectorAll('.day-tabs button').forEach(b=>b.classList.remove('active'));e.currentTarget.classList.add('active');showToast(`已切换到 ${e.currentTarget.textContent}`)}));
document.querySelectorAll('.candidate-card .add-btn').forEach(btn=>btn.addEventListener('click',e=>{
  const card=e.currentTarget.closest('.candidate-card');
  const lane=document.getElementById('afternoonLane');
  const item=document.createElement('article');item.className='event-card';
  item.innerHTML=`<div class="event-time">16:30</div><div class="event-thumb ${card.querySelector('.thumb').classList[1]}"></div><div class="event-copy"><strong>${card.dataset.title}</strong><span>${card.dataset.type} · ${card.dataset.time}</span></div><span class="tag blue">新增</span>`;
  lane.appendChild(item);card.remove();showToast('已加入第一天下午');
}));
document.getElementById('addActivity').addEventListener('click',()=>showToast('可从候选池拖入活动'));
document.getElementById('acceptBtn').addEventListener('click',()=>{showToast('已合并所选变化');setTimeout(()=>setView('planner'),550)});
document.getElementById('rejectBtn').addEventListener('click',()=>showToast('已保留当前版本'));
setView(new URLSearchParams(location.search).get('view')||'import');
