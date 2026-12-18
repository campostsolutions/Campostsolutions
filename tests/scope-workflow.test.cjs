// Run with Node and Playwright installed. All URLs are intercepted;
// no authenticated session, production database, email or storage is used.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const ROOT = join(__dirname,'..');

const draft={
  id:'project-test',reference:'CPS-TEST',owner_user_id:'customer-test',
  stage1_status:'draft',development_status:'not_started',
  stage2_status:'not_started',stage3_status:'not_started',
  updated_at:'2026-12-18T09:00:00Z',
  stage1_data:{company:'Test engineering',contact:'Test contact',email:'test@example.invalid',project_scope:'Post only',project_type:'New post processor',machine_type:'Milling / machining centre'}
};

function mockSupabase(initial, staff){
  window.mock={project:structuredClone(initial),files:[],uploads:[],updates:[],notifications:[],failUpload:false};
  const session={user:{id:staff?'staff-test':'customer-test',email:'test@example.invalid'}};
  class Query{
    constructor(table){this.table=table;this.op='select';this.filters=[];}
    select(){return this;} order(){return this;} in(){return this;}
    eq(k,v){this.filters.push([k,v]);return this;}
    insert(v){this.op='insert';this.payload=v;return this;}
    update(v){this.op='update';this.payload=v;return this;}
    delete(){this.op='delete';return this;}
    single(){this.one=true;return this;} maybeSingle(){this.one=true;return this;}
    then(resolve,reject){
      let data=[];
      const m=window.mock;
      if(this.table==='projects'){
        if(this.op==='update'){
          m.updates.push(structuredClone(this.payload));
          Object.assign(m.project,this.payload);
        }
        data=[m.project];
      }
      if(this.table==='cps_staff'&&staff)data=[{user_id:'staff-test'}];
      if(this.table==='project_files'){
        if(this.op==='insert')m.files.push({id:'file-'+m.files.length,...this.payload});
        data=m.files.filter(f=>this.filters.every(([k,v])=>f[k]===v));
      }
      return Promise.resolve({data:this.one?(data[0]||null):data,error:null}).then(resolve,reject);
    }
  }
  const client={
    auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>{}},
    from:(table)=>new Query(table),
    functions:{invoke:async(_name,p)=>{window.mock.notifications.push(p.body);return {data:{},error:null};}},
    storage:{from:()=>({
      upload:async(path,file)=>{if(window.mock.failUpload)return {error:{message:'Mock storage failure'}};window.mock.uploads.push({path,content:await file.text()});return {error:null};},
      remove:async()=>({error:null})
    })}
  };
  window.supabase={createClient:()=>client};
}

async function open(browser,file,project,staff=false,width=1100){
  const context=await browser.newContext({viewport:{width,height:850}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('dialog',d=>d.type()==='prompt'?d.accept('Please clarify extra functions'):d.accept());
  await page.addInitScript(({project,staff})=>{window.testFixture={project,staff};},{project,staff});
  // The CDN stub initializes after fixture injection. All other external
  // traffic is aborted.
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:'('+mockSupabase.toString()+')(window.testFixture.project,window.testFixture.staff)'});
    if(u.hostname!=='cps.test')return route.abort();
    try{
      const body=readFileSync(join(ROOT,u.pathname));
      return route.fulfill({body,contentType:u.pathname.endsWith('.js')?'application/javascript':'text/html'});
    }catch{return route.fulfill({status:404,body:'not found'});}
  });
  await page.goto('https://cps.test/portal/'+file+'?project='+project.id);
  return {page,context,errors};
}
async function step10(page){
  await page.waitForFunction(()=>typeof currentProjectId!=='undefined'&&currentProjectId==='project-test'&&document.querySelector('[name="company"]').value==='Test engineering');
  await page.evaluate(()=>{
    document.querySelectorAll('.step').forEach(s=>s.classList.toggle('active',s.dataset.step==='10'));
    currentStep=10;updateNav();buildSummary();
  });
}
const radio=(p,name,value)=>p.locator('input[name="'+name+'"][value="'+value+'"]');
const ack=p=>p.locator('[name="scope_acknowledged"]');
async function choose(p,name,value){await radio(p,name,value).check();}
async function disabled(p){return p.locator('#submitBtn').isDisabled();}
async function run(){
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  try{
    const {page:p,context,errors}=await open(browser,'questionnaire.html',draft);
    await step10(p);
    assert.equal(await disabled(p),true);
    assert.equal(await p.locator('[name="commissioning_mode"]:checked').count(),0);
    await choose(p,'commissioning_mode','remote');
    await choose(p,'scope_requirements_complete','no');
    assert.equal(await p.locator('#scopeClarification').isVisible(),true);
    assert.equal(await disabled(p),true);
    await choose(p,'scope_requirements_complete','unsure');
    assert.equal(await disabled(p),true);
    await choose(p,'scope_requirements_complete','yes');
    assert.equal(await disabled(p),true);
    await ack(p).check();
    assert.equal(await disabled(p),false);
    await p.locator('[name="final_notes"]').fill('Extra requirements clarified');
    assert.equal(await ack(p).isChecked(),false);
    await choose(p,'commissioning_mode','onsite');
    await ack(p).check();
    assert.equal(await disabled(p),true);
    await p.locator('[name="commissioning_site"]').fill('Test site, B1 1AA');
    assert.equal(await ack(p).isChecked(),false);
    await ack(p).check();
    assert.equal(await disabled(p),false);
    await choose(p,'commissioning_mode','discuss');
    await ack(p).check();
    assert.equal(await disabled(p),false);
    assert.equal(await p.evaluate(()=>Object.hasOwn(formDataObject(),'commissioning_site')),false);
    await choose(p,'commissioning_mode','onsite');
    await ack(p).check();
    if(process.env.CPS_TEST_SCREENSHOT)await p.screenshot({path:process.env.CPS_TEST_SCREENSHOT,fullPage:true});
    await p.locator('#submitBtn').click();
    await p.waitForFunction(()=>mock.project.stage1_status==='submitted'&&mock.notifications.length===1);
    const submitted=await p.evaluate(()=>mock.project);
    assert.equal(submitted.stage1_data.commissioning_mode,'onsite');
    assert.equal(submitted.stage1_data.scope_acknowledged,'yes');
    assert.equal(submitted.stage1_data.scope_requirements_complete,'yes');
    assert.equal(submitted.stage1_data._meta.scope_confirmed_at,submitted.stage1_submitted_at);
    assert.equal(submitted.stage1_data._meta.form_version,'CPS Customer Portal v5.2');
    assert.ok(submitted.stage1_data._meta.scope_policy.includes('additional quotation'));
    assert.equal(await disabled(p),true);
    await p.evaluate(()=>changeStep(-1));
    await p.evaluate(()=>changeStep(1));
    assert.equal(await ack(p).isDisabled(),true);
    assert.equal(await disabled(p),true);
    assert.deepEqual(errors,[]);
    await context.close();

    // Submitted customer sees recorded answers, but cannot edit; requested
    // revisions require a new acknowledgement; legacy data never defaults remote.
    const reopened={...submitted,stage1_status:'changes_requested'};
    const c=await open(browser,'questionnaire.html',reopened,false,390);
    await step10(c.page);
    assert.equal(await ack(c.page).isChecked(),false);
    assert.equal(await disabled(c.page),true);
    assert.equal(await radio(c.page,'commissioning_mode','onsite').isChecked(),true);
    assert.deepEqual(c.errors,[]);
    await c.context.close();

    const staff=await open(browser,'index.html',submitted,true);
    await staff.page.waitForFunction(()=>document.getElementById('quotationScopeText').value.includes('CPS-TEST'));
    assert.match(await staff.page.locator('#quotationScopeText').inputValue(),/Onsite commissioning/);
    await staff.page.evaluate(()=>{mock.failUpload=true});
    await staff.page.evaluate(()=>lockSpecification());
    assert.equal(await staff.page.evaluate(()=>mock.project.stage1_status),'submitted');
    await staff.page.evaluate(()=>{mock.failUpload=false});
    await staff.page.evaluate(()=>lockSpecification());
    assert.equal(await staff.page.evaluate(()=>mock.project.stage1_status),'reviewed');
    assert.equal(await staff.page.evaluate(()=>mock.uploads.length),1);
    const snapshot=await staff.page.evaluate(()=>JSON.parse(mock.uploads[0].content));
    assert.equal(snapshot.stage1_data.scope_acknowledged,'yes');
    assert.equal(snapshot.stage1_data.commissioning_mode,'onsite');
    await staff.page.evaluate(()=>requestChanges());
    assert.equal(await staff.page.evaluate(()=>mock.project.stage1_status),'changes_requested');
    assert.equal(await staff.page.evaluate(()=>mock.uploads.length),1,'same submission archived once');
    assert.deepEqual(staff.errors,[]);
    await staff.context.close();

    const legacy=await open(browser,'index.html',{...draft,stage1_status:'submitted'},true);
    await legacy.page.waitForFunction(()=>document.getElementById('quotationScopeText').value.includes('CPS-TEST'));
    assert.match(await legacy.page.locator('#quotationScopeText').inputValue(),/Not recorded/);
    assert.deepEqual(legacy.errors,[]);
    await legacy.context.close();

    console.log('PASS: mandatory branching, acknowledgement, edits, final submission, history, storage failure, legacy, read-only and mobile.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
