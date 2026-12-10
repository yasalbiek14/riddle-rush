(() => {
 const db=window.supabase.createClient('https://evrribhfvuzhkpzvjxqp.supabase.co','sb_publishable_R4zRwT4wq8zWkGRsWb_30w_8agaKrFk');
 const auth=document.querySelector('#authScreen'),shell=document.querySelector('.shell'),form=document.querySelector('#authForm'),msg=document.querySelector('#authMessage');
 const toggle=document.querySelector('#authToggle'),heading=document.querySelector('#authHeading'),intro=document.querySelector('#authIntro'),submit=document.querySelector('#authSubmit');
 const name=document.querySelector('#authName'),nameLabel=document.querySelector('#authNameLabel'),email=document.querySelector('#authEmail'),password=document.querySelector('#authPassword');
 let creating=false,user=null,saveTimer=null;
 const keys=['riddleRush.v1','rrPuzzleHistory','rrDailyPuzzle','rrPracticeHistory'];
 function say(t,bad=false){msg.textContent=t;msg.style.color=bad?'#ff9caf':'#9fe9c8'}
 function mode(){heading.textContent=creating?'Create your account':'Welcome back!';intro.textContent=creating?'Your progress will follow you to every device.':'Sign in to continue your adventure.';name.classList.toggle('auth-hidden',!creating);nameLabel.classList.toggle('auth-hidden',!creating);name.required=creating;password.autocomplete=creating?'new-password':'current-password';submit.textContent=creating?'Create account':'Sign in';toggle.textContent=creating?'Already have an account? Sign in':'New player? Create an account';msg.textContent=''}
 toggle.onclick=()=>{creating=!creating;mode()};
 function localProgress(){const p={};keys.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)p[k]=v});return p}
 async function saveCloud(){if(!user)return;const {error}=await db.from('player_progress').upsert({user_id:user.id,progress:localProgress(),updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)console.error('Cloud save failed:',error.message)}
 function queueSave(){if(!user)return;clearTimeout(saveTimer);saveTimer=setTimeout(saveCloud,450)}
 async function loadCloud(){const {data,error}=await db.from('player_progress').select('progress').eq('user_id',user.id).maybeSingle();if(error)throw error;
  if(data?.progress){keys.forEach(k=>{if(typeof data.progress[k]==='string')localStorage.setItem(k,data.progress[k])})}else{
   let first={};try{first=JSON.parse(localStorage.getItem('riddleRush.v1')||'{}')}catch{}
   if(user.user_metadata?.display_name)first.name=user.user_metadata.display_name;
   localStorage.setItem('riddleRush.v1',JSON.stringify(first));await saveCloud();
  }
  let p={};try{p=JSON.parse(localStorage.getItem('riddleRush.v1')||'{}')}catch{}
  s.streak=Number(p.streak)||0;s.best=Number(p.best)||0;s.solved=Number(p.solved)||0;if(p.name)s.name=p.name;
  const input=document.querySelector('#playerName');if(input)input.value=s.name;stats();renderPuzzleMenu();
 }
 async function activate(u){user=u;try{await loadCloud();auth.classList.add('auth-hidden');shell.style.display='block';const accountEmail=document.querySelector('#accountEmail');if(accountEmail)accountEmail.textContent=u.email||'Signed in';show();}catch(e){user=null;shell.style.display='none';auth.classList.remove('auth-hidden');say('Cloud setup error: '+(e.message||'Unknown error')+'. Please tell the owner this exact message.',true);console.error('Riddle Rush cloud setup error:',e)}}
 form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;say(creating?'Creating account…':'Signing in…');try{
  if(creating){const {data,error}=await db.auth.signUp({email:email.value.trim(),password:password.value,options:{data:{display_name:name.value.trim().slice(0,16)||'Player'}}});if(error)throw error;if(data.session)await activate(data.user);else say('Account created. Check your email to confirm it, then sign in.')}
  else{const {data,error}=await db.auth.signInWithPassword({email:email.value.trim(),password:password.value});if(error)throw error;await activate(data.user)}
 }catch(e){say(e.message||'Could not sign in. Please try again.',true)}finally{submit.disabled=false}});
 const signOutButton=document.querySelector('#signOutButton');if(signOutButton)signOutButton.addEventListener('click',async()=>{await saveCloud();await db.auth.signOut();user=null;shell.style.display='none';auth.classList.remove('auth-hidden');form.reset();creating=false;mode();say('You have signed out.')});
 window.addEventListener('riddleRush:save',queueSave);window.addEventListener('pagehide',()=>{if(user)saveCloud()});
 db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session?.user&&!user)activate(session.user)});
 (async()=>{try{const {data,error}=await db.auth.getSession();if(error)throw error;if(data.session?.user)await activate(data.session.user);else{shell.style.display='none';auth.classList.remove('auth-hidden')}}catch(e){shell.style.display='none';auth.classList.remove('auth-hidden');say('Could not connect to sign-in. Refresh and try again.',true)}})();
})();