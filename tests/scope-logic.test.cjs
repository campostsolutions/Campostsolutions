// Dependency-free tests of the actual portal helper and submission handler.
// No live API calls, customer records or emails.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.join(__dirname,'..','portal');
const shared=fs.readFileSync(path.join(root,'scope.js'),'utf8');
const questionnaire=fs.readFileSync(path.join(root,'questionnaire.html'),'utf8');
const staff=fs.readFileSync(path.join(root,'index.html'),'utf8');
function slice(src,start,end){
 const a=src.indexOf(start),b=src.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a);
 return src.slice(a,b);
}

const ctx=vm.createContext({console});
vm.runInContext(shared,ctx);
const scope=vm.runInContext('CpsScope',ctx);
const valid={commissioning_mode:'remote',scope_requirements_complete:'yes',scope_acknowledged:'yes'};
assert.equal(scope.validationError(valid),'');
for(const commissioning_mode of ['',undefined,'unexpected'])assert.match(scope.validationError({...valid,commissioning_mode}),/select/);
assert.match(scope.validationError({...valid,commissioning_mode:'onsite'}),/address/);
assert.match(scope.validationError({...valid,commissioning_mode:'onsite',commissioning_site:'   '}),/address/);
assert.equal(scope.validationError({...valid,commissioning_mode:'onsite',commissioning_site:'Site, B1 1AA'}),'');
assert.equal(scope.validationError({...valid,commissioning_mode:'discuss'}),'');
for(const scope_requirements_complete of ['no','unsure',''])assert.match(scope.validationError({...valid,scope_requirements_complete}),/all required functionality/);
assert.match(scope.validationError({...valid,scope_acknowledged:''}),/acknowledge/);
assert.equal(scope.submissionRecorded(valid),false);
assert.equal(scope.submissionRecorded({...valid,_meta:{scope_confirmed_at:'2026-12-18T09:00:00Z'}}),true);
assert.match(scope.modeLabel({}),/Not recorded/);
assert.match(scope.quoteText({reference:'CPS-TEST',stage1_data:{...valid,commissioning_mode:'discuss'}}),/must be agreed before acceptance/);
assert.match(scope.quoteText({reference:'CPS-TEST'}),/Confirm outstanding scope/);
assert.match(scope.quoteText({reference:'CPS-TEST',stage1_data:{...valid,commissioning_mode:'onsite',commissioning_site:'Site'}}),/return mileage and accommodation/);

// Exercise real updateScopeControls and validateCurrent with a minimal DOM.
// Each function comes directly from the production HTML.
const elements={};
for(const name of ['commissioningAttendancePolicy','developmentScopePolicy','scopeGateStatus','submitBtn','questionnaire','signedInPanel','projectPicker'])elements[name]={};
const ack={checked:false,disabled:false};
let answers={commissioning_mode:'',scope_requirements_complete:'',commissioning_site:''};
const toggles={},alerts=[],updates=[],notifications=[];
Object.assign(ctx,{
 formLocked:false,submitting:false,currentStep:10,totalSteps:10,activeUploads:0,
 currentUser:{email:'test@example.invalid'},currentProjectId:'test',
 currentProjectStatus:'draft',currentProjectRow:null,
 saveQueue:Promise.resolve(),saveTimer:null,clearTimeout:()=>{},
 value:n=>n==='scope_acknowledged'?(ack.checked&&!ack.disabled?['yes']:[]):answers[n]||'',
 document:{getElementById:n=>elements[n],querySelector:s=>s.includes('scope_acknowledged')?ack:{querySelectorAll:()=>[]}},
 toggle:(n,b)=>toggles[n]=b,alert:t=>alerts.push(t),
 setAccountMessage:()=>{},setSaveStatus:()=>{},
 setStage1Editability:s=>{ctx.formLocked=s==='submitted';elements.submitBtn.disabled=ctx.formLocked;},
 ensureProject:async()=>ctx.currentProjectId,
 projectPayload:s=>({stage1_status:s,stage1_data:{...answers,scope_acknowledged:ack.checked?'yes':'',_meta:{form_version:scope.FORM_VERSION}}}),
 refreshProjectPicker:async()=>{},
 sb:{
   from:()=>({update:payload=>{updates.push(payload);return {eq:()=>({select:()=>({single:async()=>({data:{reference:'CPS-TEST'},error:null})})})}}}),
   functions:{invoke:async(n,p)=>{notifications.push(p.body);return {data:{},error:null};}}
 }
});
vm.runInContext(slice(questionnaire,'function scopeInputData(){','function changeStep(delta){'),ctx);
vm.runInContext(slice(questionnaire,'async function submitStage1(){','async function homePhotoSelected(input){'),ctx);
const run=code=>vm.runInContext(code,ctx);
run('updateScopeControls()');
assert.equal(elements.submitBtn.disabled,true);
answers.commissioning_mode='remote';answers.scope_requirements_complete='no';run('updateScopeControls()');
assert.equal(toggles.scopeClarification,true);assert.equal(ack.disabled,true);
answers.scope_requirements_complete='unsure';run('updateScopeControls()');assert.equal(elements.submitBtn.disabled,true);
answers.scope_requirements_complete='yes';run('updateScopeControls()');assert.equal(elements.submitBtn.disabled,true);
ack.checked=true;run('updateScopeControls()');assert.equal(elements.submitBtn.disabled,false);
answers.commissioning_mode='onsite';run('updateScopeControls()');assert.equal(toggles.onsiteCommissioningDetails,true);assert.equal(elements.submitBtn.disabled,true);
answers.commissioning_site='Test site';run('clearScopeAcknowledgement()');assert.equal(ack.checked,false);
ack.checked=true;run('updateScopeControls()');assert.equal(elements.submitBtn.disabled,false);

(async()=>{
 // Trying to call the actual submission handler directly with a rejected
 // choice must not write anything, regardless of the disabled UI button.
 answers.scope_requirements_complete='no';await run('submitStage1()');assert.equal(updates.length,0);
 answers.scope_requirements_complete='yes';ack.checked=true;run('updateScopeControls()');
 ctx.activeUploads=1;await run('submitStage1()');assert.equal(updates.length,0);
 ctx.activeUploads=0;await run('submitStage1()');assert.equal(updates.length,1);
 const submitted=updates[0];
 assert.equal(submitted.stage1_status,'submitted');
 assert.equal(submitted.stage1_data.commissioning_mode,'onsite');
 assert.equal(submitted.stage1_data._meta.scope_confirmed_at,submitted.stage1_submitted_at);
 assert.equal(submitted.stage1_data._meta.scope_policy,scope.POLICY);
 assert.equal(notifications.length,1);assert.equal(elements.submitBtn.disabled,true);
 await run('submitStage1()');assert.equal(updates.length,1);

 // Staff snapshot: preserve full answers in the existing private-file
 // location, idempotent when the same submission is reopened.
 const uploads=[],files=[];
 const project={id:'p',owner_user_id:'owner',reference:'CPS-TEST',...submitted};
 Object.assign(ctx,{isStaff:true,File,safeName:s=>s.replace(/[^a-zA-Z0-9._-]/g,'_')});
 class Q{
   constructor(){this.filters=[];}
   select(){return this;} eq(k,v){this.filters.push([k,v]);return this;} maybeSingle(){this.one=true;return this;}
   insert(row){files.push(row);return this;}
   then(res,rej){const rows=files.filter(f=>this.filters.every(([k,v])=>f[k]===v));return Promise.resolve({data:this.one?(rows[0]||null):rows,error:null}).then(res,rej);}
 }
 ctx.sb={from:()=>new Q(),storage:{from:()=>({upload:async(p,f)=>{uploads.push({p,body:await f.text()});return {error:null};},remove:async()=>({error:null})})}};
 ctx.project=project;
 vm.runInContext(slice(staff,'async function archiveStage1Submission(project){','let scopeActionInProgress=false;'),ctx);
 await run('archiveStage1Submission(project)');
 await run('archiveStage1Submission(project)');
 assert.equal(uploads.length,1);
 assert.match(uploads[0].p,/owner\/p\/project-files\/commercial_scope\//);
 assert.equal(JSON.parse(uploads[0].body).stage1_data.scope_acknowledged,'yes');
 assert.equal(files[0].stage,'project');
 console.log('PASS: validation, branch controls, direct submission guard, timestamps, repeated-submit protection, quotation wording, legacy handling and staff snapshot.');
})().catch(e=>{console.error(e);process.exitCode=1;});
