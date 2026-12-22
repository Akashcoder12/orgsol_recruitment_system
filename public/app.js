const $ = (s) => document.querySelector(s);
let currentUser = null;
let activePage = "dashboard";
let cache = {};
const labels = { Candidates:"Candidates", Clients:"Clients", Jobs:"Jobs", Followups:"Follow-ups", Tasks:"Tasks" };
const fields = {
  Candidates: [
    ["name","Candidate name","text",true],["phone","Phone number","tel",true],["email","Email","email"],["location","Location","text"],["experience","Experience","text"],["skills","Skills","text"],["resumeUrl","Resume URL","url"],["status","Status","select",false,["New","Contacted","Screened","Shortlisted","Interview","Selected","Joined","Rejected"]],["notes","Notes","textarea"],["assignedTo","Assigned to (intern email)","email"]
  ],
  Clients: [["company","Company name","text",true],["contactName","HR contact name","text"],["phone","Phone number","tel"],["email","Email","email"],["location","Location","text"],["notes","Notes","textarea"]],
  Jobs: [["clientId","Client ID","text"],["title","Job title","text",true],["location","Location","text"],["salary","Salary range","text"],["vacancies","Vacancies","number"],["status","Status","select",false,["Open","On hold","Closed"]],["description","Job description","textarea"]],
  Tasks: [["title","Task title","text",true],["description","Description","textarea"],["assignedTo","Assign to (intern email)","email",true],["dueDate","Due date","date"],["priority","Priority","select",false,["Low","Medium","High"]],["status","Status","select",false,["Pending","In progress","Completed"]]],
  Followups: [["candidateId","Candidate ID","text",true],["dueAt","Follow-up date and time","datetime-local",true],["outcome","Call outcome","text"],["notes","Notes","textarea"],["assignedTo","Assigned to (intern email)","email"],["status","Status","select",false,["Pending","Completed"]]]
};
async function api(path, options={}) {
  const res = await fetch(`/api${path}`, { credentials:"same-origin", headers:{"Content-Type":"application/json",...(options.headers||{})}, ...options });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function showLogin() { $("#loginView").classList.remove("hidden"); $("#appView").classList.add("hidden"); }
function showApp(user) {
  currentUser=user; $("#loginView").classList.add("hidden"); $("#appView").classList.remove("hidden");
  $("#userName").textContent=user.name; $("#userRole").textContent=user.role; $("#userAvatar").textContent=(user.name||"O").slice(0,1).toUpperCase();
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",user.role!=="admin"));
  loadPage("dashboard");
}
$("#loginForm").addEventListener("submit", async e=>{
  e.preventDefault(); $("#loginMessage").textContent="Signing in…";
  try { const data=await api("/login",{method:"POST",body:JSON.stringify({email:$("#email").value,password:$("#password").value})}); $("#loginMessage").textContent=""; showApp(data.user); }
  catch(err){$("#loginMessage").textContent=err.message;}
});
$("#logoutBtn").addEventListener("click",async()=>{await api("/logout",{method:"POST"}).catch(()=>{});currentUser=null;showLogin();});
$("#nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(!b)return;document.querySelectorAll(".nav-item").forEach(x=>x.classList.remove("active"));b.classList.add("active");loadPage(b.dataset.page);});
$("#quickAdd").addEventListener("click",()=>openRecord("Candidates"));
$("#closeDialog").onclick=$("#cancelDialog").onclick=()=>$("#recordDialog").close();

async function loadPage(page) {
  activePage=page; $("#pageTitle").textContent=page==="dashboard"?"Dashboard":(labels[page]||"Team");
  if(page==="dashboard"){renderDashboard();return;}
  if(page==="team"){renderTeam();return;}
  try { const data=await api(`/data/${page}`);cache[page]=data.rows||[];renderTable(page,cache[page]); }
  catch(e){$("#content").innerHTML=`<div class="panel empty">${escapeHtml(e.message)}</div>`;}
}
function renderDashboard(){
  const c=cache.Candidates||[], t=cache.Tasks||[], f=cache.Followups||[];
  $("#content").innerHTML=`<div class="welcome"><h2>Good ${new Date().getHours()<12?"morning":"afternoon"}, ${escapeHtml(currentUser.name.split(" ")[0])} 👋</h2><p class="muted">Here's what's happening across your recruitment workspace.</p></div>
  <div class="stats">
    ${stat("Total candidates",c.length,"♙","Candidate records")}
    ${stat("Active clients",(cache.Clients||[]).length,"▣","Company relationships")}
    ${stat("Open tasks",t.filter(x=>x.status!=="Completed").length,"☑","Tasks to complete")}
    ${stat("Pending follow-ups",f.filter(x=>x.status!=="Completed").length,"◷","Candidate callbacks")}
  </div>
  <div class="panel"><div class="panel-head"><h3>Getting started</h3><span class="pill">OrgSol workspace</span></div>
  <p class="muted">Use the left navigation to manage candidate records, client companies, job requirements, follow-ups and team tasks.</p>
  <div class="toolbar"><button class="primary" id="dashAdd">＋ Add candidate</button><button class="secondary" id="dashTasks">View tasks</button></div>
  <p class="tiny">Dashboard counts update as you add records. Refresh the page to load the latest data.</p></div>`;
  $("#dashAdd").onclick=()=>openRecord("Candidates");$("#dashTasks").onclick=()=>{document.querySelector('[data-page="Tasks"]').click();};
  ["Candidates","Tasks","Followups"].forEach(async tab=>{try{cache[tab]=(await api(`/data/${tab}`)).rows||[];if(activePage==="dashboard")renderDashboard();}catch{}});
  if(currentUser.role==="admin")api("/data/Clients").then(x=>{cache.Clients=x.rows||[];if(activePage==="dashboard")renderDashboard();}).catch(()=>{});
}
function stat(title,num,icon,note){return `<div class="stat"><div class="stat-top"><span>${title}</span><b>${icon}</b></div><div class="stat-number">${num}</div><div class="stat-note">${note}</div></div>`;}
function renderTable(type,rows){
  const columns={Candidates:["name","phone","email","location","status","assignedTo"],Clients:["company","contactName","phone","email","location"],Jobs:["title","location","salary","vacancies","status"],Tasks:["title","assignedTo","dueDate","priority","status"],Followups:["candidateId","dueAt","outcome","assignedTo","status"]}[type];
  $("#content").innerHTML=`<div class="toolbar"><input id="tableSearch" class="search" placeholder="Search ${type.toLowerCase()}…"><span class="muted small-text">${rows.length} records</span><button class="primary" id="addRecord">＋ Add ${type==="Followups"?"follow-up":type.slice(0,-1).toLowerCase()}</button></div><div class="panel"><div class="table-wrap"><table><thead><tr>${columns.map(c=>`<th>${escapeHtml(c.replace(/[A-Z]/g,m=>" "+m).replace(/^./,m=>m.toUpperCase()))}</th>`).join("")}<th>Action</th></tr></thead><tbody id="tableBody"></tbody></table></div></div>`;
  const paint=(list)=>{$("#tableBody").innerHTML=list.length?list.map(r=>`<tr>${columns.map(c=>`<td>${c==="status"?`<span class="pill">${escapeHtml(r[c]||"—")}</span>`:escapeHtml(r[c]||"—")}</td>`).join("")}<td><button class="secondary edit-row" data-id="${escapeHtml(r.id)}">Edit</button></td></tr>`).join(""):`<tr><td colspan="${columns.length+1}" class="empty">No records yet. Add your first record.</td></tr>`;};
  paint(rows);$("#tableSearch").oninput=e=>paint(rows.filter(r=>JSON.stringify(r).toLowerCase().includes(e.target.value.toLowerCase())));
  $("#addRecord").onclick=()=>openRecord(type);
  $("#tableBody").onclick=e=>{const b=e.target.closest(".edit-row");if(b)openRecord(type,rows.find(r=>r.id===b.dataset.id));};
}
function openRecord(type,record=null){
  const schema=fields[type];if(!schema)return;
  $("#dialogTitle").textContent=(record?"Edit ":"Add ")+type;
  $("#formFields").innerHTML=schema.map(([key,label,kind,required,options])=>{
    const val=record?.[key]||"";
    let input=kind==="select"?`<select name="${key}">${options.map(o=>`<option ${val===o?"selected":""}>${o}</option>`).join("")}</select>`:kind==="textarea"?`<textarea name="${key}">${escapeHtml(val)}</textarea>`:`<input name="${key}" type="${kind}" value="${escapeHtml(val)}" ${required?"required":""}>`;
    return `<label class="field ${kind==="textarea"?"full-width":""}">${label}${input}</label>`;
  }).join("");
  $("#recordDialog").showModal();
  $("#recordForm").onsubmit=async e=>{
    e.preventDefault();const payload=Object.fromEntries(new FormData(e.target).entries());
    try{
      if(record)await api(`/data/${type}/${record.id}`,{method:"PATCH",body:JSON.stringify(payload)});
      else await api(`/data/${type}`,{method:"POST",body:JSON.stringify(payload)});
      $("#recordDialog").close();await loadPage(type);
    }catch(err){alert(err.message);}
  };
}
async function renderTeam(){
  if(currentUser.role!=="admin")return;
  try{
    const data=await api("/team");
    $("#content").innerHTML=`<div class="toolbar"><span class="muted small-text">${data.users.length} accounts</span><button class="primary" id="addMember">＋ Create intern account</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead><tbody>${data.users.map(u=>`<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td><span class="pill">${escapeHtml(u.role)}</span></td><td>${escapeHtml(u.active)}</td></tr>`).join("")}</tbody></table></div></div>`;
    $("#addMember").onclick=()=>openTeamForm();
  }catch(e){$("#content").innerHTML=`<div class="panel empty">${escapeHtml(e.message)}</div>`;}
}
function openTeamForm(){
  $("#dialogTitle").textContent="Create intern account";
  $("#formFields").innerHTML=`<label class="field">Full name<input name="name" required></label><label class="field">Email<input name="email" type="email" required></label><label class="field full-width">Temporary password (12+ characters)<input name="password" type="password" minlength="12" required></label>`;
  $("#recordDialog").showModal();
  $("#recordForm").onsubmit=async e=>{e.preventDefault();const payload=Object.fromEntries(new FormData(e.target).entries());try{await api("/team",{method:"POST",body:JSON.stringify(payload)});$("#recordDialog").close();renderTeam();alert("Account created. Share the login details securely with your intern.");}catch(err){alert(err.message);}};
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
(async()=>{try{const d=await api("/me");showApp(d.user);}catch{showLogin();}})();
