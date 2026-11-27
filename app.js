const $ = s => document.querySelector(s);
const modal = $('#authModal');
let mode = 'register';
function openModal(next) { mode = next; $('#registerForm').hidden = mode !== 'register'; $('#loginForm').hidden = mode !== 'login'; $('#authForms').hidden = false; $('#accountView').hidden = true; $('#authTitle').textContent = mode === 'register' ? 'Create account' : 'Log in'; $('#switchAuth').textContent = mode === 'register' ? 'Already have an account? Log in' : 'New to GlobalBet? Create account'; $('#formMessage').textContent = ''; modal.classList.add('open'); modal.setAttribute('aria-hidden','false'); }
function closeModal() { modal.classList.remove('open'); modal.setAttribute('aria-hidden','true'); }
['#loginOpen','#walletLogin'].forEach(s=>$(s).addEventListener('click',()=>openModal('login')));
['#registerOpen','#heroRegister','#walletRegister'].forEach(s=>$(s).addEventListener('click',()=>openModal('register')));
$('#modalClose').addEventListener('click',closeModal); modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});
$('#switchAuth').addEventListener('click',()=>openModal(mode==='register'?'login':'register'));
async function api(url, options={}) { const r=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},credentials:'same-origin'}); const data=await r.json().catch(()=>({})); if(!r.ok) throw new Error(data.error||'Request failed.'); return data; }
function showAccount(user) { $('#authForms').hidden=true;$('#accountView').hidden=false;$('#accountEmail').textContent=user.email;$('#accountInfo').textContent=`Country: ${user.country} · Identity status: ${user.kyc_status} · Account: ${user.role}`;$('#formMessage').textContent=''; }
$('#registerForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const country=f.get('country');if(country==='OTHER'){ $('#formMessage').textContent='Please contact support to confirm country availability.';return;}try{const d=await api('/api/auth/register',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password'),country})});showAccount(d.user);}catch(err){$('#formMessage').textContent=err.message;}});
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{const d=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password')})});showAccount(d.user);}catch(err){$('#formMessage').textContent=err.message;}});
$('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST'});closeModal();}catch(err){$('#formMessage').textContent=err.message;}});
$('#year').textContent=new Date().getFullYear();
api('/api/status').then(s=>{$('#bettingStatus').textContent=s.bettingAvailable?'Availability subject to eligibility':'Markets currently unavailable';}).catch(()=>{$('#bettingStatus').textContent='Service status unavailable';});
api('/api/me').then(d=>{if(d.user){$('#loginOpen').textContent='My account';$('#loginOpen').onclick=()=>{modal.classList.add('open');modal.setAttribute('aria-hidden','false');showAccount(d.user);};}}).catch(()=>{});
