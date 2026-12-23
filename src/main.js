import './style.css';
import { supabase, hasSupabaseConfig } from './supabase.js';

const app = document.querySelector('#app');
const state = {
  games: [],
  categories: [],
  user: null,
  admin: false,
  currentGame: null,
  selected: new Set(),
  adminTab: 'games',
  filters: { search: '', grade: '', chapter: '', lesson: '', status: 'all', badge: 'all' },
  homeFilters: { search: '', grade: '', chapter: '', lesson: '' },
  tvMode: localStorage.getItem('gameToanTvMode') === '1'
};

const DEMO = [
  {
    id:'demo-a', title:'Chinh phục vương quốc', description:'Vượt qua những thử thách Toán học để chinh phục năm vương quốc.',
    grade:'Toán 6', chapter:'Số học', lesson:'Số nguyên', category:'Phiêu lưu',
    thumbnail_url:'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900',
    game_url:'https://example.com', featured:true, is_new:true, published:true, plays_count:128, sort_order:1
  },
  {
    id:'demo-b', title:'Đại chiến hình học', description:'Giải mã các câu đố hình học và mở khóa thử thách mới.',
    grade:'Toán 8', chapter:'Tam giác', lesson:'Định lý Thales', category:'Giải đố',
    thumbnail_url:'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=900',
    game_url:'https://example.com', featured:false, is_new:false, published:true, plays_count:76, sort_order:2
  }
];

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

const slugSafe = s => String(s || 'thumbnail').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-|-$/g,'');

function toast(message, kind='info') {
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.textContent = message;
  document.body.append(node);
  setTimeout(() => node.remove(), 3600);
}

function markFocusable(root=document) {
  root.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]').forEach(el => {
    if (!el.disabled && el.getAttribute('tabindex') !== '-1') el.dataset.tvFocus = '1';
  });
}

function applyTvMode() {
  document.body.classList.toggle('tv-mode', state.tvMode);
}

function header() {
  return `
    <header class="topbar">
      <a class="brand" href="#" aria-label="Trang chủ">
        <span class="brand-icon">✦</span><span>GAME <b>TOÁN</b></span>
      </a>
      <nav class="top-actions">
        <a href="#" class="nav-link" id="home-link">Thư viện game</a>
        <button class="tv-toggle" id="tv-toggle" title="Bật/tắt chế độ Smart TV">${state.tvMode ? '▣ TV MODE ON' : '▣ CHẾ ĐỘ TV'}</button>
        <a href="#admin" class="admin-link" id="admin-link">Quản trị ↗</a>
      </nav>
    </header>`;
}

function bindHeader() {
  app.querySelector('#home-link')?.addEventListener('click', e => {
    e.preventDefault();
    state.admin = false; state.currentGame = null; location.hash = ''; render();
  });
  app.querySelector('#admin-link')?.addEventListener('click', e => {
    e.preventDefault();
    state.admin = true; state.currentGame = null; location.hash = '#admin'; render();
  });
  app.querySelector('#tv-toggle')?.addEventListener('click', () => {
    state.tvMode = !state.tvMode;
    localStorage.setItem('gameToanTvMode', state.tvMode ? '1' : '0');
    applyTvMode();
    app.querySelector('#tv-toggle').textContent = state.tvMode ? '▣ TV MODE ON' : '▣ CHẾ ĐỘ TV';
    toast(state.tvMode ? 'Đã bật giao diện Smart TV.' : 'Đã tắt giao diện Smart TV.');
  });
}

function footer() {
  return `<footer>
    <div>© ${new Date().getFullYear()} GAME TOÁN · Học mà chơi, chơi mà học</div>
    <div class="remote-hint">Điều khiển TV: ◀ ▲ ▼ ▶ di chuyển · OK chọn · BACK quay lại</div>
  </footer>`;
}

function shell(content) {
  app.innerHTML = `${header()}${content}${footer()}`;
  bindHeader();
  markFocusable(app);
  applyTvMode();
}

async function loadData() {
  if (!hasSupabaseConfig) {
    state.games = [...DEMO];
    state.categories = [
      { id:'cat-a', grade:'Toán 6', chapter:'Số học', lesson:'Số nguyên' },
      { id:'cat-b', grade:'Toán 8', chapter:'Tam giác', lesson:'Định lý Thales' }
    ];
    return;
  }
  let gamesQuery = supabase.from('games').select('*').order('sort_order', {ascending:true}).order('created_at', {ascending:false});
  if (!state.user) gamesQuery = gamesQuery.eq('published', true);
  const [gamesResult, catsResult] = await Promise.all([
    gamesQuery,
    supabase.from('game_categories').select('*').order('sort_order').order('grade').order('chapter').order('lesson')
  ]);
  if (gamesResult.error) throw gamesResult.error;
  if (catsResult.error) throw catsResult.error;
  state.games = gamesResult.data || [];
  state.categories = catsResult.data || [];
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi',{numeric:true}));
}

function availableChapters(grade, categories=state.categories) {
  return uniqueSorted(categories.filter(c=>!grade || c.grade===grade).map(c=>c.chapter));
}
function availableLessons(grade, chapter, categories=state.categories) {
  return uniqueSorted(categories.filter(c=>(!grade||c.grade===grade)&&(!chapter||c.chapter===chapter)).map(c=>c.lesson).filter(Boolean));
}

function gameCard(g) {
  const tags = [
    g.featured ? '<span class="tag featured">★ NỔI BẬT</span>' : '',
    g.is_new ? '<span class="tag fresh">MỚI</span>' : ''
  ].join('');
  const thumb = g.thumbnail_url
    ? `<img src="${esc(g.thumbnail_url)}" alt="" loading="lazy" onerror="this.style.display='none';this.parentElement.classList.add('no-image')">`
    : '';
  return `<article class="game-card">
    <button class="thumb-button tv-nav" data-play="${esc(g.id)}" aria-label="Chơi ${esc(g.title)}">
      ${thumb}<span class="thumb-fallback">∑</span><span class="play-overlay">▶</span>${tags}
    </button>
    <div class="card-body">
      <div class="card-meta"><span>${esc(g.grade)}</span><span>${esc(g.chapter || g.category || 'Toán học')}</span></div>
      <h3>${esc(g.title)}</h3>
      <p>${esc(g.description || 'Khám phá thử thách Toán học.')}</p>
      <div class="card-foot"><span>▶ ${Number(g.plays_count||0).toLocaleString('vi-VN')} lượt chơi</span><button class="play-btn tv-nav" data-play="${esc(g.id)}">CHƠI NGAY <span>↗</span></button></div>
    </div>
  </article>`;
}

function renderHome() {
  state.admin = false;
  const f = state.homeFilters;
  const visible = state.games.filter(g => {
    if (!g.published && !state.user) return false;
    if (f.grade && g.grade !== f.grade) return false;
    if (f.chapter && g.chapter !== f.chapter) return false;
    if (f.lesson && g.lesson !== f.lesson) return false;
    const search = f.search.trim().toLocaleLowerCase('vi');
    const haystack = `${g.title} ${g.description} ${g.grade} ${g.chapter} ${g.lesson} ${g.category}`.toLocaleLowerCase('vi');
    return !search || haystack.includes(search);
  });
  const featured = visible.filter(g=>g.featured);
  const fresh = visible.filter(g=>g.is_new && !g.featured);
  const ordered = [...featured, ...fresh, ...visible.filter(g=>!g.featured&&!g.is_new)];
  const grades = uniqueSorted(state.categories.map(c=>c.grade).concat(state.games.map(g=>g.grade)));
  const chapters = availableChapters(f.grade);
  const lessons = availableLessons(f.grade, f.chapter);

  shell(`
    <main class="container">
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow"><span class="pulse"></span> MỞ KHÓA THẾ GIỚI TOÁN HỌC</div>
          <h1>CHƠI TOÁN.<br><span>CHINH PHỤC</span> TRI THỨC.</h1>
          <p>Khám phá trò chơi Toán học, rèn tư duy, vượt thử thách và chinh phục từng cấp độ.</p>
          <a href="#library" class="primary-btn tv-nav">Khám phá game <span>→</span></a>
        </div>
        <div class="hero-art" aria-hidden="true">
          <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div>
          <div class="floating-symbol plus">+</div><div class="floating-symbol pi">π</div>
          <div class="floating-symbol sigma">Σ</div><div class="hero-cube">∑</div>
        </div>
      </section>
      <section class="library" id="library">
        <div class="section-heading">
          <div><div class="eyebrow">GAME CENTER</div><h2>Thư viện trò chơi</h2><p>Chọn lớp, chương, bài hoặc tìm tên trò chơi.</p></div>
          <div class="game-count"><b>${ordered.length}</b><span>TRÒ CHƠI</span></div>
        </div>
        <div class="toolbar">
          <div class="search-box"><span>⌕</span><input id="home-search" class="tv-nav" value="${esc(f.search)}" placeholder="Tìm tên game, chủ đề..." /></div>
          <div class="library-filters">
            <select id="home-grade" class="tv-nav"><option value="">Tất cả khối lớp</option>${grades.map(v=>`<option ${f.grade===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
            <select id="home-chapter" class="tv-nav"><option value="">Tất cả chương</option>${chapters.map(v=>`<option ${f.chapter===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
            <select id="home-lesson" class="tv-nav"><option value="">Tất cả bài</option>${lessons.map(v=>`<option ${f.lesson===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
            <button id="clear-home-filters" class="outline-btn tv-nav">Xóa lọc</button>
          </div>
        </div>
        ${ordered.length ? `<div class="game-grid">${ordered.map(gameCard).join('')}</div>` : `<div class="empty"><div>🎮</div><h3>Chưa tìm thấy trò chơi</h3><p>Hãy thử thay đổi từ khóa hoặc bộ lọc.</p></div>`}
        ${!hasSupabaseConfig ? `<div class="setup-notice">Đang ở chế độ xem trước. Hãy cấu hình Supabase để lưu game thật và bật quản trị.</div>` : ''}
      </section>
    </main>
  `);

  app.querySelector('#home-search').addEventListener('input', e => { f.search=e.target.value; renderHomeKeepSearch(e.target.selectionStart); });
  app.querySelector('#home-grade').addEventListener('change', e => { f.grade=e.target.value; f.chapter=''; f.lesson=''; renderHome(); });
  app.querySelector('#home-chapter').addEventListener('change', e => { f.chapter=e.target.value; f.lesson=''; renderHome(); });
  app.querySelector('#home-lesson').addEventListener('change', e => { f.lesson=e.target.value; renderHome(); });
  app.querySelector('#clear-home-filters').addEventListener('click',()=>{state.homeFilters={search:'',grade:'',chapter:'',lesson:''};renderHome();});
  app.querySelectorAll('[data-play]').forEach(btn=>btn.addEventListener('click',()=>openGame(btn.dataset.play)));
  markFocusable(app);
}

function renderHomeKeepSearch(position) {
  renderHome();
  const input=app.querySelector('#home-search');
  input.focus();
  input.setSelectionRange(position,position);
}

async function recordPlay(gameId) {
  if (!hasSupabaseConfig || String(gameId).startsWith('demo-')) return;
  try {
    const response = await fetch('/api/record-play', {
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({gameId})
    });
    if (!response.ok) return;
    const result = await response.json();
    if (result.counted) {
      const game=state.games.find(g=>g.id===gameId);
      if (game) game.plays_count=Number(game.plays_count||0)+1;
    }
  } catch { /* Thống kê không được làm gián đoạn việc chơi game. */ }
}

function openGame(gameId) {
  const game=state.games.find(g=>g.id===gameId);
  if(!game) return;
  state.currentGame=game;
  shell(`
    <main class="container player-page">
      <div class="player-top">
        <button class="back-btn tv-nav" id="back-library">← Thư viện game</button>
        <div><span class="player-grade">${esc(game.grade)} · ${esc(game.chapter||'')}</span><h1>${esc(game.title)}</h1></div>
        <button class="fullscreen-btn tv-nav" id="fullscreen">⛶ Toàn màn hình</button>
      </div>
      <div class="game-stage" id="game-stage">
        <div class="game-loading" id="game-loading"><div class="loader"></div><b>Đang tải trò chơi...</b><small>Nếu game không hiển thị, hãy kiểm tra quyền nhúng iframe của game.</small></div>
        <iframe id="game-frame" src="${esc(game.game_url)}" title="${esc(game.title)}"
          allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-forms allow-pointer-lock allow-downloads allow-same-origin"></iframe>
      </div>
      <div class="player-info">
        <div><h2>${esc(game.title)}</h2><p>${esc(game.description)}</p></div>
        <span class="live-pill">● ĐANG CHƠI</span>
      </div>
      <p class="player-help">Điều khiển bằng bàn phím/remote nếu game hỗ trợ. Nhấn BACK hoặc nút “Thư viện game” để quay lại.</p>
    </main>
  `);
  const frame=app.querySelector('#game-frame');
  const loading=app.querySelector('#game-loading');
  const hideLoading=()=>loading?.classList.add('hidden');
  frame.addEventListener('load',hideLoading,{once:true});
  setTimeout(()=>{ if (loading && !loading.classList.contains('hidden')) hideLoading(); },12000);
  app.querySelector('#back-library').addEventListener('click',exitGame);
  app.querySelector('#fullscreen').addEventListener('click',async()=>{
    try {
      if (frame.requestFullscreen) await frame.requestFullscreen();
      else toast('Trình duyệt này chưa hỗ trợ toàn màn hình.','error');
    } catch { toast('Không thể bật toàn màn hình. Hãy thử nút toàn màn hình trong game.','error'); }
  });
  recordPlay(gameId);
  app.querySelector('#back-library').focus();
  markFocusable(app);
}

function exitGame() {
  state.currentGame=null;
  location.hash='';
  renderHome();
}

function currentAdminGames() {
  const f=state.filters;
  return state.games.filter(g=>{
    if(f.grade && g.grade!==f.grade) return false;
    if(f.chapter && g.chapter!==f.chapter) return false;
    if(f.lesson && g.lesson!==f.lesson) return false;
    if(f.status==='published' && !g.published) return false;
    if(f.status==='hidden' && g.published) return false;
    if(f.badge==='featured' && !g.featured) return false;
    if(f.badge==='new' && !g.is_new) return false;
    const q=f.search.trim().toLocaleLowerCase('vi');
    return !q || `${g.title} ${g.description} ${g.grade} ${g.chapter} ${g.lesson} ${g.category}`.toLocaleLowerCase('vi').includes(q);
  });
}

function renderAdmin() {
  state.admin=true;
  if(!hasSupabaseConfig) {
    shell(`<main class="container admin-page"><div class="login-panel"><h1>Quản trị Game Toán</h1><p class="muted">Cần cấu hình Supabase để bật trang quản trị. Xem file README.md.</p><a class="primary-btn" href="#">Về trang chủ</a></div></main>`);
    return;
  }
  if(!state.user) {
    shell(`<main class="container admin-page"><form class="login-panel" id="login-form">
      <div class="eyebrow">ADMIN ACCESS</div><h1>Đăng nhập quản trị</h1>
      <p class="muted">Chỉ tài khoản được cấp quyền quản trị mới được thay đổi thư viện.</p>
      <label>Email<input type="email" name="email" required autocomplete="username"></label>
      <label>Mật khẩu<input type="password" name="password" required autocomplete="current-password"></label>
      <button class="primary-btn full tv-nav" type="submit">Đăng nhập →</button>
      <p id="login-error" class="form-error"></p><a href="#" class="back-home">← Quay lại thư viện</a>
    </form></main>`);
    app.querySelector('#login-form').addEventListener('submit',login);
    markFocusable(app);
    return;
  }

  const visible=currentAdminGames();
  const totalPlays=state.games.reduce((sum,g)=>sum+Number(g.plays_count||0),0);
  const canReorder=!state.filters.search&&!state.filters.grade&&!state.filters.chapter&&!state.filters.lesson&&state.filters.status==='all'&&state.filters.badge==='all';

  const gamePanel=`
    <div class="admin-toolbar"><div><h2>Danh sách trò chơi</h2><p class="muted">${visible.length} / ${state.games.length} trò chơi · Kéo thả dòng để sắp xếp khi không bật bộ lọc.</p></div><button class="primary-btn tv-nav" id="add-game">＋ Thêm game</button></div>
    <div class="admin-filters">
      <input id="admin-search" class="tv-nav" placeholder="Tìm tên, mô tả, chương, bài..." value="${esc(state.filters.search)}">
      <select id="admin-grade" class="tv-nav"><option value="">Tất cả lớp</option>${uniqueSorted(state.categories.map(c=>c.grade).concat(state.games.map(g=>g.grade))).map(v=>`<option ${state.filters.grade===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
      <select id="admin-chapter" class="tv-nav"><option value="">Tất cả chương</option>${availableChapters(state.filters.grade).map(v=>`<option ${state.filters.chapter===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
      <select id="admin-lesson" class="tv-nav"><option value="">Tất cả bài</option>${availableLessons(state.filters.grade,state.filters.chapter).map(v=>`<option ${state.filters.lesson===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
      <select id="admin-status" class="tv-nav"><option value="all">Mọi trạng thái</option><option value="published" ${state.filters.status==='published'?'selected':''}>Đang hiển thị</option><option value="hidden" ${state.filters.status==='hidden'?'selected':''}>Đang ẩn</option></select>
      <select id="admin-badge" class="tv-nav"><option value="all">Mọi nhãn</option><option value="featured" ${state.filters.badge==='featured'?'selected':''}>Nổi bật</option><option value="new" ${state.filters.badge==='new'?'selected':''}>Game mới</option></select>
      <button id="clear-admin-filters" class="outline-btn tv-nav">Xóa lọc</button>
    </div>
    ${state.selected.size ? `<div class="bulk-bar"><b>Đã chọn ${state.selected.size}</b>
      <button data-bulk="publish" class="tv-nav">Hiện</button><button data-bulk="hide" class="tv-nav">Ẩn</button>
      <button data-bulk="featured-on" class="tv-nav">Đánh dấu nổi bật</button><button data-bulk="featured-off" class="tv-nav">Bỏ nổi bật</button>
      <button data-bulk="new-on" class="tv-nav">Đánh dấu mới</button><button data-bulk="new-off" class="tv-nav">Bỏ nhãn mới</button>
      <button data-bulk="delete" class="danger tv-nav">Xóa đã chọn</button><button data-bulk="clear" class="outline-btn tv-nav">Bỏ chọn</button>
    </div>`:''}
    <div class="table-wrap"><table><thead><tr>
      <th><input id="select-visible" type="checkbox" aria-label="Chọn tất cả"></th><th>TRÒ CHƠI</th><th>LỚP / CHƯƠNG / BÀI</th><th>LƯỢT CHƠI</th><th>Nhãn</th><th>TRẠNG THÁI</th><th>THAO TÁC</th>
    </tr></thead><tbody id="games-tbody">
      ${visible.map(g=>`<tr data-row="${esc(g.id)}" draggable="${canReorder?'true':'false'}">
        <td><input type="checkbox" data-select="${esc(g.id)}" ${state.selected.has(g.id)?'checked':''} aria-label="Chọn ${esc(g.title)}"></td>
        <td><div class="table-game"><img src="${esc(g.thumbnail_url||'')}" onerror="this.style.display='none'"><div><b>${esc(g.title)}</b><small>${esc(g.category||'Toán học')}</small></div></div></td>
        <td>${esc(g.grade)}<small class="cell-sub">${esc(g.chapter||'—')} · ${esc(g.lesson||'—')}</small></td>
        <td class="plays-cell">${Number(g.plays_count||0).toLocaleString('vi-VN')}</td>
        <td>${g.featured?'<span class="tag featured">NỔI BẬT</span>':''} ${g.is_new?'<span class="tag fresh">MỚI</span>':''}</td>
        <td><span class="status ${g.published?'published':'hidden-status'}">${g.published?'Đang hiện':'Đang ẩn'}</span></td>
        <td><div class="row-actions"><button data-edit="${esc(g.id)}" class="tv-nav">Sửa</button><button data-toggle="${esc(g.id)}" class="tv-nav">${g.published?'Ẩn':'Hiện'}</button><button data-delete="${esc(g.id)}" class="danger tv-nav">Xóa</button></div></td>
      </tr>`).join('')}
    </tbody></table></div>
    <p class="table-note">Mẹo: kéo biểu tượng/đầu dòng bằng chuột để đổi thứ tự. Trên Smart TV, dùng phím mũi tên và OK.</p>
  `;

  const categoryPanel=`
    <div class="admin-toolbar"><div><h2>Danh mục lớp – chương – bài</h2><p class="muted">Tạo danh mục trước, sau đó chọn danh mục khi thêm hoặc sửa game.</p></div><button class="primary-btn tv-nav" id="add-category">＋ Thêm danh mục</button></div>
    <div class="table-wrap"><table><thead><tr><th>LỚP</th><th>CHƯƠNG</th><th>BÀI</th><th>SỐ GAME</th><th>THAO TÁC</th></tr></thead><tbody>
      ${state.categories.map(c=>`<tr><td><b>${esc(c.grade)}</b></td><td>${esc(c.chapter)}</td><td>${esc(c.lesson||'—')}</td><td>${state.games.filter(g=>g.category_id===c.id).length}</td><td><div class="row-actions"><button data-cat-edit="${esc(c.id)}" class="tv-nav">Sửa</button><button data-cat-delete="${esc(c.id)}" class="danger tv-nav">Xóa</button></div></td></tr>`).join('')}
    </tbody></table></div>
    <p class="table-note">Khi xóa danh mục đang có game, game vẫn được giữ nguyên nhưng sẽ không còn liên kết danh mục. Bạn có thể chọn lại danh mục trong phần sửa game.</p>
  `;

  shell(`
    <main class="container admin-page">
      <div class="admin-heading"><div><div class="eyebrow">CONTROL CENTER</div><h1>Quản trị Game Toán</h1><p class="muted">Xin chào ${esc(state.user.email || 'Admin')}.</p></div><button id="logout" class="outline-btn tv-nav">Đăng xuất</button></div>
      <div class="admin-stats">
        <div><b>${state.games.length}</b><span>TỔNG GAME</span></div>
        <div><b>${state.games.filter(g=>g.published).length}</b><span>ĐANG CÔNG KHAI</span></div>
        <div><b>${totalPlays.toLocaleString('vi-VN')}</b><span>TỔNG LƯỢT CHƠI</span></div>
        <div><b>${state.games.filter(g=>g.featured).length}</b><span>NỔI BẬT</span></div>
      </div>
      <div class="admin-tabs">
        <button class="${state.adminTab==='games'?'active':''} tv-nav" data-tab="games">🎮 Trò chơi</button>
        <button class="${state.adminTab==='categories'?'active':''} tv-nav" data-tab="categories">▦ Danh mục</button>
      </div>
      ${state.adminTab==='games'?gamePanel:categoryPanel}
      <div id="modal-root"></div>
    </main>
  `);

  app.querySelector('#logout').addEventListener('click',logout);
  app.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{state.adminTab=b.dataset.tab;renderAdmin();}));
  if(state.adminTab==='games') bindGameAdmin(canReorder);
  else bindCategoryAdmin();
  markFocusable(app);
}

async function login(e) {
  e.preventDefault();
  const form=new FormData(e.currentTarget);
  const {error}=await supabase.auth.signInWithPassword({email:form.get('email'),password:form.get('password')});
  if(error) {
    app.querySelector('#login-error').textContent='Đăng nhập thất bại. Kiểm tra thông tin hoặc quyền admin.';
    return;
  }
  await refreshUser();
  if(!state.user) {
    await supabase.auth.signOut();
    app.querySelector('#login-error').textContent='Tài khoản chưa được cấp quyền quản trị.';
    return;
  }
  await loadData();
  renderAdmin();
}

async function logout() {
  await supabase.auth.signOut();
  state.user=null; state.admin=false; state.selected.clear(); location.hash=''; renderHome();
}

async function refreshUser() {
  if(!supabase) { state.user=null; return; }
  const {data}=await supabase.auth.getUser();
  const user=data.user || null;
  if(!user) { state.user=null; return; }
  // Chỉ xem một phiên đăng nhập là admin khi UID có trong allowlist admin_users.
  const {data:adminRow,error}=await supabase.from('admin_users')
    .select('user_id').eq('user_id',user.id).maybeSingle();
  state.user=(!error && adminRow) ? user : null;
}

function bindGameAdmin(canReorder) {
  const search=app.querySelector('#admin-search');
  search.addEventListener('input',e=>{state.filters.search=e.target.value;renderAdminKeepSearch(e.target.selectionStart);});
  for(const [id,key] of [['admin-grade','grade'],['admin-chapter','chapter'],['admin-lesson','lesson'],['admin-status','status'],['admin-badge','badge']]) {
    app.querySelector(`#${id}`).addEventListener('change',e=>{
      state.filters[key]=e.target.value;
      if(key==='grade'){state.filters.chapter='';state.filters.lesson='';}
      if(key==='chapter') state.filters.lesson='';
      renderAdmin();
    });
  }
  app.querySelector('#clear-admin-filters').addEventListener('click',()=>{
    state.filters={search:'',grade:'',chapter:'',lesson:'',status:'all',badge:'all'};
    renderAdmin();
  });
  app.querySelector('#add-game').addEventListener('click',()=>showGameForm());
  app.querySelector('#select-visible').addEventListener('change',e=>{
    currentAdminGames().forEach(g=>e.target.checked?state.selected.add(g.id):state.selected.delete(g.id));
    renderAdmin();
  });
  app.querySelectorAll('[data-select]').forEach(el=>el.addEventListener('change',()=>{
    if(el.checked) state.selected.add(el.dataset.select); else state.selected.delete(el.dataset.select);
    renderAdmin();
  }));
  app.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>showGameForm(state.games.find(g=>g.id===b.dataset.edit))));
  app.querySelectorAll('[data-toggle]').forEach(b=>b.addEventListener('click',()=>toggleGame(b.dataset.toggle)));
  app.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>deleteGame(b.dataset.delete)));
  app.querySelectorAll('[data-bulk]').forEach(b=>b.addEventListener('click',()=>bulkAction(b.dataset.bulk)));

  if(canReorder) bindDragSort();
}

function renderAdminKeepSearch(position) {
  renderAdmin();
  const input=app.querySelector('#admin-search');
  if(input){input.focus();input.setSelectionRange(position,position);}
}

function bindDragSort() {
  const tbody=app.querySelector('#games-tbody');
  if(!tbody) return;
  let dragging=null;
  tbody.querySelectorAll('tr[draggable="true"]').forEach(row=>{
    row.addEventListener('dragstart',e=>{
      dragging=row;
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed='move';
      e.dataTransfer.setData('text/plain',row.dataset.row);
    });
    row.addEventListener('dragend',()=>{row.classList.remove('dragging');tbody.querySelectorAll('tr').forEach(r=>r.classList.remove('drop-target'));dragging=null;});
    row.addEventListener('dragover',e=>{
      e.preventDefault();
      if(!dragging||dragging===row) return;
      row.classList.add('drop-target');
      const rect=row.getBoundingClientRect();
      const after=e.clientY>rect.top+rect.height/2;
      tbody.insertBefore(dragging,after?row.nextSibling:row);
    });
    row.addEventListener('dragleave',()=>row.classList.remove('drop-target'));
    row.addEventListener('drop',e=>{e.preventDefault();row.classList.remove('drop-target');});
  });
  tbody.addEventListener('dragend',async()=>{
    const ordered=[...tbody.querySelectorAll('tr[data-row]')];
    const updates=ordered.map((row,index)=>supabase.from('games').update({sort_order:(index+1)*10,updated_at:new Date().toISOString()}).eq('id',row.dataset.row));
    const results=await Promise.all(updates);
    const failed=results.find(r=>r.error);
    if(failed) toast(failed.error.message,'error');
    else {
      ordered.forEach((row,index)=>{const game=state.games.find(g=>g.id===row.dataset.row);if(game)game.sort_order=(index+1)*10;});
      toast('Đã cập nhật thứ tự game.','success');
    }
  });
}

async function toggleGame(id) {
  const g=state.games.find(x=>x.id===id);
  const {error}=await supabase.from('games').update({published:!g.published,updated_at:new Date().toISOString()}).eq('id',id);
  if(error) return toast(error.message,'error');
  await loadData(); renderAdmin(); toast('Đã cập nhật trạng thái.','success');
}

async function deleteGame(id) {
  const g=state.games.find(x=>x.id===id);
  if(!confirm(`Xóa game "${g.title}"? Thao tác này không thể hoàn tác.`)) return;
  const {error}=await supabase.from('games').delete().eq('id',id);
  if(error) return toast(error.message,'error');
  state.selected.delete(id);
  await loadData(); renderAdmin(); toast('Đã xóa game.','success');
}

async function bulkAction(action) {
  const ids=[...state.selected];
  if(!ids.length) return;
  if(action==='clear'){state.selected.clear();renderAdmin();return;}
  if(action==='delete'&&!confirm(`Bạn chắc chắn muốn xóa ${ids.length} game đã chọn?`)) return;
  let result;
  const now=new Date().toISOString();
  if(action==='delete') result=await supabase.from('games').delete().in('id',ids);
  else {
    const update={updated_at:now};
    if(action==='publish') update.published=true;
    if(action==='hide') update.published=false;
    if(action==='featured-on') update.featured=true;
    if(action==='featured-off') update.featured=false;
    if(action==='new-on') update.is_new=true;
    if(action==='new-off') update.is_new=false;
    result=await supabase.from('games').update(update).in('id',ids);
  }
  if(result.error) return toast(result.error.message,'error');
  state.selected.clear();
  await loadData(); renderAdmin(); toast('Đã áp dụng thao tác hàng loạt.','success');
}

function modal(content) {
  const root=app.querySelector('#modal-root');
  root.innerHTML=`<div class="modal-backdrop"><div class="modal-card">${content}</div></div>`;
  root.querySelector('[data-close-modal]')?.addEventListener('click',()=>root.innerHTML='');
  root.querySelector('.modal-backdrop')?.addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))root.innerHTML='';});
  markFocusable(root);
  return root;
}

function categorySelectMarkup(selectedId='') {
  return state.categories.map(c=>`<option value="${esc(c.id)}" ${selectedId===c.id?'selected':''}>${esc(c.grade)} · ${esc(c.chapter)}${c.lesson?' · '+esc(c.lesson):''}</option>`).join('');
}

function showGameForm(game=null) {
  const isEdit=Boolean(game);
  const defaultOrder=state.games.reduce((m,g)=>Math.max(m,Number(g.sort_order)||0),0)+10;
  const g=game||{title:'',description:'',grade:'Toán 6',chapter:'',lesson:'',category:'Tổng hợp',category_id:'',game_url:'',thumbnail_url:'',featured:false,is_new:true,published:true,sort_order:defaultOrder};
  const root=modal(`
    <div class="modal-heading"><div><div class="eyebrow">GAME SETTINGS</div><h2>${isEdit?'Chỉnh sửa game':'Thêm trò chơi mới'}</h2></div><button class="close-modal" data-close-modal>×</button></div>
    <form id="game-form">
      <label>Tên game *<input name="title" required maxlength="120" value="${esc(g.title)}"></label>
      <label>Link game HTTPS *<div class="inline-input"><input name="game_url" type="url" required placeholder="https://ten-game.netlify.app" value="${esc(g.game_url)}"><button type="button" id="fetch-metadata" class="outline-btn tv-nav">Lấy thông tin</button></div><small>Nhấn “Lấy thông tin” để tự đọc tiêu đề, mô tả và ảnh Open Graph từ trang game.</small></label>
      <div id="metadata-status" class="metadata-status"></div>
      <label>Mô tả<textarea name="description" rows="3" maxlength="600">${esc(g.description)}</textarea></label>
      <label>Danh mục lớp – chương – bài
        <select name="category_id"><option value="">— Chọn danh mục —</option>${categorySelectMarkup(g.category_id||'')}</select>
      </label>
      <div class="form-grid">
        <label>Khối lớp<input name="grade" required value="${esc(g.grade)}" placeholder="Toán 6"></label>
        <label>Chương<input name="chapter" value="${esc(g.chapter)}" placeholder="Ví dụ: Số học"></label>
      </div>
      <div class="form-grid">
        <label>Bài<input name="lesson" value="${esc(g.lesson)}" placeholder="Ví dụ: Số nguyên"></label>
        <label>Thể loại<input name="category" value="${esc(g.category||'Tổng hợp')}" placeholder="Phiêu lưu, giải đố..."></label>
      </div>
      <label>Ảnh thumbnail
        <input name="thumbnail_file" id="thumbnail-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
        <small>Ảnh JPG, PNG, WebP hoặc GIF; tối đa 5 MB. Ảnh sẽ được tải lên Supabase Storage.</small>
      </label>
      <div class="thumb-preview" id="thumb-preview">${g.thumbnail_url?`<img src="${esc(g.thumbnail_url)}" alt="Ảnh xem trước">`:'<span>Chưa có ảnh thumbnail</span>'}</div>
      <label>Hoặc link ảnh HTTPS<input name="thumbnail_url" value="${esc(g.thumbnail_url)}" placeholder="https://..."></label>
      <div class="form-grid">
        <label>Thứ tự hiển thị<input name="sort_order" type="number" value="${Number(g.sort_order)||0}"></label>
        <label class="check-label"><input name="featured" type="checkbox" ${g.featured?'checked':''}> Game nổi bật</label>
      </div>
      <div class="check-row">
        <label class="check-label"><input name="is_new" type="checkbox" ${g.is_new?'checked':''}> Gắn nhãn game mới</label>
        <label class="check-label"><input name="published" type="checkbox" ${g.published?'checked':''}> Công khai</label>
      </div>
      <div class="modal-actions"><button type="button" class="outline-btn" data-close-modal>Hủy</button><button class="primary-btn tv-nav" type="submit">${isEdit?'Lưu thay đổi':'Thêm game'}</button></div>
      <p id="game-form-error" class="form-error"></p>
    </form>
  `);

  const form=root.querySelector('#game-form');
  const fileInput=root.querySelector('#thumbnail-file');
  const preview=root.querySelector('#thumb-preview');
  const imageUrlInput=form.elements.thumbnail_url;
  let uploadedFile=null;

  fileInput.addEventListener('change',()=>{
    uploadedFile=fileInput.files?.[0]||null;
    if(!uploadedFile) return;
    if(!['image/jpeg','image/png','image/webp','image/gif'].includes(uploadedFile.type)) {
      fileInput.value=''; uploadedFile=null; toast('Định dạng ảnh không được hỗ trợ.','error'); return;
    }
    if(uploadedFile.size>5*1024*1024) {
      fileInput.value=''; uploadedFile=null; toast('Ảnh phải nhỏ hơn 5 MB.','error'); return;
    }
    const localUrl=URL.createObjectURL(uploadedFile);
    preview.innerHTML=`<img src="${localUrl}" alt="Ảnh xem trước">`;
  });
  imageUrlInput.addEventListener('input',()=>{
    if(imageUrlInput.value.trim()) preview.innerHTML=`<img src="${esc(imageUrlInput.value.trim())}" alt="Ảnh xem trước" onerror="this.replaceWith(document.createTextNode('Không tải được ảnh'))">`;
  });

  form.elements.category_id.addEventListener('change',()=>{
    const category=state.categories.find(c=>c.id===form.elements.category_id.value);
    if(!category) return;
    form.elements.grade.value=category.grade;
    form.elements.chapter.value=category.chapter;
    form.elements.lesson.value=category.lesson || '';
  });

  root.querySelector('#fetch-metadata').addEventListener('click',async()=>{
    const url=form.elements.game_url.value.trim();
    const status=root.querySelector('#metadata-status');
    if(!url) {status.textContent='Hãy nhập link game trước.';return;}
    status.textContent='Đang đọc thông tin từ trang game...';
    const button=root.querySelector('#fetch-metadata');button.disabled=true;
    try {
      const response=await fetch('/api/preview-game',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Không đọc được thông tin.');
      if(data.title) form.elements.title.value=data.title;
      if(data.description) form.elements.description.value=data.description;
      if(data.image && !uploadedFile) {
        imageUrlInput.value=data.image;
        preview.innerHTML=`<img src="${esc(data.image)}" alt="Ảnh xem trước" onerror="this.replaceWith(document.createTextNode('Ảnh nguồn không tải được'))">`;
      }
      status.textContent=`Đã lấy thông tin từ ${data.source}. Bạn hãy kiểm tra lại trước khi lưu.`;
      status.className='metadata-status success';
    } catch(error) {
      status.textContent=error.message;
      status.className='metadata-status error';
    } finally {button.disabled=false;}
  });

  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const errorEl=root.querySelector('#game-form-error');
    const saveButton=form.querySelector('button[type="submit"]');
    saveButton.disabled=true;saveButton.textContent='Đang lưu...';
    try {
      let thumbnailUrl=imageUrlInput.value.trim();
      if(uploadedFile) {
        const extension=uploadedFile.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
        const path=`${Date.now()}-${crypto.randomUUID()}-${slugSafe(form.elements.title.value)}.${extension}`;
        const {error:uploadError}=await supabase.storage.from('game-thumbnails').upload(path,uploadedFile,{
          cacheControl:'3600',upsert:false,contentType:uploadedFile.type
        });
        if(uploadError) throw uploadError;
        thumbnailUrl=supabase.storage.from('game-thumbnails').getPublicUrl(path).data.publicUrl;
      }

      const gameUrl=form.elements.game_url.value.trim();
      if(!/^https:\/\//i.test(gameUrl)) throw new Error('Link game phải bắt đầu bằng https://');
      const selectedCategoryId=form.elements.category_id.value||null;
      const chosen=state.categories.find(c=>c.id===selectedCategoryId);
      const grade=chosen?.grade||form.elements.grade.value.trim();
      const chapter=chosen?.chapter||form.elements.chapter.value.trim()||'Chưa phân loại';
      const lesson=chosen?.lesson||form.elements.lesson.value.trim();
      if(!grade) throw new Error('Bạn cần nhập khối lớp hoặc chọn danh mục.');
      if(!selectedCategoryId) {
        const categoryResult=await supabase.from('game_categories').upsert({
          grade,chapter,lesson,updated_at:new Date().toISOString()
        },{onConflict:'grade,chapter,lesson'}).select('id').single();
        if(categoryResult.error) throw categoryResult.error;
        form.elements.category_id.value=categoryResult.data.id;
      }
      const categoryId=form.elements.category_id.value||null;
      const payload={
        title:form.elements.title.value.trim(),
        description:form.elements.description.value.trim(),
        game_url:gameUrl,
        thumbnail_url:thumbnailUrl,
        grade,chapter,lesson,
        category_id:categoryId,
        category:form.elements.category.value.trim()||'Tổng hợp',
        subject:'Toán học',
        sort_order:Number(form.elements.sort_order.value)||0,
        featured:form.elements.featured.checked,
        is_new:form.elements.is_new.checked,
        published:form.elements.published.checked,
        updated_at:new Date().toISOString()
      };
      if(!payload.title) throw new Error('Bạn cần nhập tên game.');
      const result=isEdit
        ? await supabase.from('games').update(payload).eq('id',game.id)
        : await supabase.from('games').insert(payload);
      if(result.error) throw result.error;
      await loadData();
      renderAdmin();
      toast(isEdit?'Đã cập nhật game.':'Đã thêm game vào thư viện.','success');
    } catch(error) {
      errorEl.textContent=error.message||'Không thể lưu game.';
      saveButton.disabled=false;saveButton.textContent=isEdit?'Lưu thay đổi':'Thêm game';
    }
  });
  form.elements.title.focus();
}

function showCategoryForm(category=null) {
  const isEdit=Boolean(category);
  const c=category||{grade:'Toán 6',chapter:'',lesson:'',sort_order:0};
  const root=modal(`
    <div class="modal-heading"><div><div class="eyebrow">CATEGORY SETTINGS</div><h2>${isEdit?'Sửa danh mục':'Thêm danh mục lớp – chương – bài'}</h2></div><button class="close-modal" data-close-modal>×</button></div>
    <form id="category-form">
      <label>Khối lớp *<input name="grade" required value="${esc(c.grade)}" placeholder="Toán 6"></label>
      <label>Chương *<input name="chapter" required value="${esc(c.chapter)}" placeholder="Ví dụ: Phân số"></label>
      <label>Bài<input name="lesson" value="${esc(c.lesson||'')}" placeholder="Ví dụ: So sánh phân số"></label>
      <label>Thứ tự<input name="sort_order" type="number" value="${Number(c.sort_order)||0}"></label>
      <div class="modal-actions"><button type="button" class="outline-btn" data-close-modal>Hủy</button><button class="primary-btn tv-nav" type="submit">Lưu danh mục</button></div>
      <p id="category-error" class="form-error"></p>
    </form>
  `);
  root.querySelector('#category-form').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const payload={grade:String(f.get('grade')).trim(),chapter:String(f.get('chapter')).trim(),lesson:String(f.get('lesson')).trim(),sort_order:Number(f.get('sort_order'))||0,updated_at:new Date().toISOString()};
    const result=isEdit
      ? await supabase.from('game_categories').update(payload).eq('id',category.id)
      : await supabase.from('game_categories').insert(payload);
    if(result.error){root.querySelector('#category-error').textContent=result.error.message;return;}
    await loadData();renderAdmin();toast('Đã lưu danh mục.','success');
  });
}

function bindCategoryAdmin() {
  app.querySelector('#add-category').addEventListener('click',()=>showCategoryForm());
  app.querySelectorAll('[data-cat-edit]').forEach(b=>b.addEventListener('click',()=>showCategoryForm(state.categories.find(c=>c.id===b.dataset.catEdit))));
  app.querySelectorAll('[data-cat-delete]').forEach(b=>b.addEventListener('click',async()=>{
    const id=b.dataset.catDelete;
    const c=state.categories.find(x=>x.id===id);
    if(!confirm(`Xóa danh mục ${c.grade} · ${c.chapter} · ${c.lesson||''}? Các game sẽ vẫn được giữ.`)) return;
    const {error}=await supabase.from('game_categories').delete().eq('id',id);
    if(error) return toast(error.message,'error');
    await loadData();renderAdmin();toast('Đã xóa danh mục.','success');
  }));
}

document.addEventListener('keydown',e=>{
  const target=e.target;
  const tag=target?.tagName?.toLowerCase();
  const isTyping=['input','textarea','select'].includes(tag) || target?.isContentEditable;
  if((e.key==='Escape'||e.key==='Backspace'||e.key==='BrowserBack') && !isTyping) {
    const modalOpen=app.querySelector('.modal-backdrop');
    if(modalOpen){modalOpen.remove();e.preventDefault();return;}
    if(state.currentGame){e.preventDefault();exitGame();return;}
    if(state.admin){e.preventDefault();location.hash='';state.admin=false;renderHome();return;}
  }
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key) || isTyping) return;
  const items=[...app.querySelectorAll('[data-tv-focus="1"]')].filter(el=>{
    const r=el.getBoundingClientRect();
    return !el.disabled && r.width>0 && r.height>0 && getComputedStyle(el).visibility!=='hidden';
  });
  if(!items.length) return;
  const current=items.includes(target)?target:document.activeElement;
  if(!items.includes(current)) { items[0].focus();e.preventDefault();return; }
  const a=current.getBoundingClientRect();
  const ax=a.left+a.width/2, ay=a.top+a.height/2;
  let best=null,bestScore=Infinity;
  for(const el of items) {
    if(el===current) continue;
    const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
    const dx=x-ax,dy=y-ay;
    const primary=e.key==='ArrowRight'?dx:e.key==='ArrowLeft'?-dx:e.key==='ArrowDown'?dy:-dy;
    if(primary<=2) continue;
    const cross=(e.key==='ArrowLeft'||e.key==='ArrowRight')?Math.abs(dy):Math.abs(dx);
    const score=primary+cross*2.2;
    if(score<bestScore){bestScore=score;best=el;}
  }
  if(best){best.focus();e.preventDefault();}
});

window.addEventListener('hashchange',async()=>{
  state.currentGame=null;
  state.admin=location.hash==='#admin';
  try { await refreshUser();await loadData();state.admin?renderAdmin():renderHome(); }
  catch(error){renderError(error);}
});

function renderError(error) {
  shell(`<main class="container"><div class="empty"><h2>Không tải được dữ liệu</h2><p>${esc(error.message||'Lỗi kết nối.')}</p><button id="retry" class="primary-btn tv-nav">Thử lại</button></div></main>`);
  app.querySelector('#retry').addEventListener('click',boot);
}

async function boot() {
  try {
    applyTvMode();
    await refreshUser();
    await loadData();
    if(location.hash==='#admin') renderAdmin();
    else renderHome();
  } catch(error) { renderError(error); }
}

boot();
