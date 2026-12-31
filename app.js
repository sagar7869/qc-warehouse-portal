import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, getDocs, setDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();

const authScreen = document.getElementById("authScreen");
const signInButton = document.getElementById("googleSignIn");
const authMessage = document.getElementById("authMessage");

signInButton?.addEventListener("click", async () => {
  signInButton.disabled = true;
  authMessage.textContent = "Opening Google sign-in…";
  try {
    await signInWithPopup(auth, googleProvider);
    authMessage.textContent = "Sign-in successful.";
  } catch (error) {
    console.error("Google sign-in failed:", error);
    showPortalError("Google sign-in failed",error,"Firebase Authentication");
    authMessage.textContent = error.code === "auth/unauthorized-domain"
      ? "This website domain is not authorized in Firebase Authentication."
      : (error.message || "Sign-in failed. Please try again.");
  } finally {
    signInButton.disabled = false;
  }
});

onAuthStateChanged(auth, async user => {
  if (user) {
    authScreen.hidden = true;
    document.querySelector(".app-shell")?.classList.add("authenticated");
    console.info("QC Portal signed in:", user.uid, user.email);
    try {
      await initializeCloud(user);
      render();
    } catch (error) {
      console.error("Firestore connection failed:", error);
      showPortalError("Workspace initialization failed",error,"Firebase sign-in completed but workspace loading failed");
      alert("Google login successful, but workspace connection failed. Details app error panel mein dikh rahe hain: " + (error.message || error.code || "Unknown error")); render();
    }
  } else {
    if (cloudUnsubscribe) cloudUnsubscribe();
    if (sheetAutoSyncTimer) clearInterval(sheetAutoSyncTimer);
    if (sheetOtherSyncTimer) clearInterval(sheetOtherSyncTimer);
    sheetAutoSyncTimer=null; sheetOtherSyncTimer=null; sheetInwardSyncBusy=false; sheetOtherSyncBusy=false;
    cloudUnsubscribe = null; cloudUser = null; cloudReady = false;
    authScreen.hidden = false;
    document.querySelector(".app-shell")?.classList.remove("authenticated");
  }
});

const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const storeKey = "qc-warehouse-portal-v1";
const todayISO = () => {const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const DATE_FIELDS = new Set(["Date","Inward Date","Invoice Date","Manufacturing Date","Expiry Date","Movement Date","Record Date","Return Date","Replacement Date","Status Updated Date","Inspection Date","Received At Warehouse"]);
function formatDateDisplay(value,withTime=false){
 if(value===null||value===undefined||value==="")return "";
 const s=String(value).trim();
 const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{2}):(\d{2}))?/);
 if(m)return String(m[3]).padStart(2,"0")+"-"+String(m[2]).padStart(2,"0")+"-"+m[1]+(withTime&&m[4]?" "+m[4]+":"+m[5]:"");
 const dmy=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
 if(dmy)return dmy[1].padStart(2,"0")+"-"+dmy[2].padStart(2,"0")+"-"+dmy[3];
 return s;
}
function normalizeDateValue(value){
 const s=String(value??"").trim();if(!s)return "";
 let m=s.match(/^(\d{8})$/);
 if(m){const raw=m[1],d=raw.slice(0,2),mo=raw.slice(2,4),y=raw.slice(4,8),key=inwardDateKey(d+"-"+mo+"-"+y);return key||s;}
 m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
 if(m){const key=inwardDateKey(m[1]+"-"+m[2]+"-"+m[3]);return key||s;}
 m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
 if(m){const key=inwardDateKey(m[3]+"-"+m[2]+"-"+m[1]);return key||s;}
 return s;
}
function formatCompactDateInput(input){
 const raw=String(input??"").trim(),digits=raw.replace(/\D/g,"");
 if(digits.length!==8||raw.includes("-"))return null;
 const d=digits.slice(0,2),mo=digits.slice(2,4),y=digits.slice(4,8);
 return inwardDateKey(d+"-"+mo+"-"+y)?d+"-"+mo+"-"+y:null;
}
function inwardDateKey(value){
 if(value===null||value===undefined||value==="")return "";
 if(value instanceof Date&&!Number.isNaN(value.getTime()))return [value.getFullYear(),String(value.getMonth()+1).padStart(2,"0"),String(value.getDate()).padStart(2,"0")].join("-");
 const s=String(value).trim();if(!s)return "";
 let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
 let y,mo,d;
 if(m){y=Number(m[1]);mo=Number(m[2]);d=Number(m[3]);}
 else{
  m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:$|[T\s])/);
  if(!m)return "";
  d=Number(m[1]);mo=Number(m[2]);y=Number(m[3]);
 }
 const check=new Date(Date.UTC(y,mo-1,d));
 if(check.getUTCFullYear()!==y||check.getUTCMonth()!==mo-1||check.getUTCDate()!==d)return "";
 return String(y).padStart(4,"0")+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0");
}
const EMPTY_PORTAL_STATE = {"inward":[],"inspections":[],"movements":[],"issues":[],"batches":[],"returnMaterials":[],"structureReturns":[],"otherMaterialReturns":[],"warehouseDamage":[],"vendorDamage":[],"damageMaterialOptions":[],"activity":[],"elTests":[],"kitting":[],"deletedRecords":[],"restoredDeletedIds":[]};
let stateLoadError = null, stateBackupCreated = false, stateLoadWarningShown = false;
function loadPortalState(){
  let raw = null;
  try { raw = localStorage.getItem(storeKey); } catch(error) { stateLoadError = error; return JSON.parse(JSON.stringify(EMPTY_PORTAL_STATE)); }
  if(!raw) return JSON.parse(JSON.stringify(EMPTY_PORTAL_STATE));
  try {
    const parsed = JSON.parse(raw);
    if(!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Saved portal data is not an object.");
    for(const key of Object.keys(EMPTY_PORTAL_STATE)) if(parsed[key] !== undefined && !Array.isArray(parsed[key])) throw new Error("Saved portal data has an invalid "+key+" register.");
    return {...JSON.parse(JSON.stringify(EMPTY_PORTAL_STATE)),...parsed};
  } catch(error) {
    stateLoadError = error;
    try {
      const backupKey=storeKey+".corruptBackup";
      if(!localStorage.getItem(backupKey)) localStorage.setItem(backupKey,raw);
      stateBackupCreated=!!localStorage.getItem(backupKey);
    } catch(backupError) { console.error("Could not create local data recovery copy:",backupError); }
    console.error("Saved portal data could not be parsed. Original data was preserved in the recovery backup key when browser storage allowed it.",error);
    return JSON.parse(JSON.stringify(EMPTY_PORTAL_STATE));
  }
}
let state = loadPortalState();
function recordTimestamp(record){
  const value=Date.parse(record?.updatedAt||record?.["Last Updated"]||record?.createdAt||"");
  return Number.isFinite(value)?value:0;
}
function mergeRecordsByNewest(cloudRecords,localRecords){
  const map=new Map();
  for(const record of cloudRecords||[]) if(record?.id) map.set(String(record.id),record);
  for(const record of localRecords||[]){
    if(!record?.id) continue;
    const key=String(record.id),existing=map.get(key);
    if(!existing||recordTimestamp(record)>=recordTimestamp(existing)) map.set(key,record);
  }
  return [...map.values()];
}
let cloudUser = null, cloudUnsubscribe = null, cloudReady = false;
const pendingRecords = new Map();
let sheetSyncInFlight = null;
const SHEET_TWO_WAY_BUCKETS = ["inward","movements","returnMaterials","structureReturns","otherMaterialReturns","warehouseDamage","vendorDamage","elTests","kitting"];
const RETURN_SHEET_ID_HEADERS = {inward:"Record ID",movements:"Movement Record ID",elTests:"EL Test Record ID",kitting:"Kitting Record ID",returnMaterials:"Module Record ID",structureReturns:"Structure Record ID",otherMaterialReturns:"Other Material Record ID",warehouseDamage:"Damage Record ID",vendorDamage:"Damage Record ID"};
const cloudBuckets = ["inspections","issues","batches",...SHEET_TWO_WAY_BUCKETS,"damageMaterialOptions","activity","deletedRecords"];
const BASE_DAMAGE_MATERIAL_OPTIONS = ["Module","Column","Rafter","Purlin","LA Bracing","Pipe","Inverter","ACDB","DCDB","Earthing Rod"];
function damageMaterialOptions(){const saved=(state.damageMaterialOptions||[]).find(r=>r.id==="damage-material-options")?.options||[];return [...new Set([...BASE_DAMAGE_MATERIAL_OPTIONS,...saved].map(v=>String(v||"").trim()).filter(Boolean))];}
function saveDamageMaterialOption(value){const name=String(value||"").trim();if(!name)return;const options=damageMaterialOptions();if(!options.some(v=>v.toLowerCase()===name.toLowerCase()))options.push(name);state.damageMaterialOptions=[{id:"damage-material-options",options,updatedAt:new Date().toISOString()}];ensureMasterDatalists();}
const SHEET_SYNC_URL = "https://script.google.com/macros/s/AKfycbxOXXFbKPfH_m6KBv42JnXwUZulJLETijO4ko78JGhqVdyetzFYU7r5loOPZxC38NAD/exec";
async function sheetApiGet(query){
  const user=auth.currentUser;
  if(!user) throw new Error("Google sign-in is required before reading Google Sheets.");
  const token=await user.getIdToken();
  const params=new URLSearchParams(query);
  params.set("authToken",token);
  return fetch(SHEET_SYNC_URL+"?"+params.toString(),{method:"GET",cache:"no-store"});
}
async function sheetApiPost(payload){
  const user=auth.currentUser;
  if(!user) throw new Error("Google sign-in is required before writing Google Sheets.");
  const token=await user.getIdToken();
  return fetch(SHEET_SYNC_URL,{method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...payload,authToken:token})});
}
const COMPANY_NAME_FIELDS = new Set(["Company","Company / Make","Vendor Name","Material Replacement Company","Replacement Company"]);
let companyNameOptions = [], itemNameOptions = [], warehouseNameOptions = [], kittingKitNameOptions = [];
function isCompanyNameField(label){return COMPANY_NAME_FIELDS.has(String(label||"").trim());}
function setDatalistOptions(id,values){
 const list=document.getElementById(id);if(!list)return;
 list.innerHTML=[...new Map(values.map(v=>String(v||"").trim()).filter(Boolean).map(name=>[name.toLowerCase(),name])).values()].map(name=>'<option value="'+escapeHTML(name)+'"></option>').join("");
}
function ensureMasterDatalists(){
 [["companyNameOptions",companyNameOptions],["itemNameOptions",[...damageMaterialOptions(),...itemNameOptions]],["warehouseNameOptions",warehouseNameOptions]].forEach(([id,values])=>{
  let list=document.getElementById(id);if(!list){list=document.createElement("datalist");list.id=id;document.body.appendChild(list);}
  setDatalistOptions(id,values);
 });
}
function refreshMasterFilterOptions(){
 const update=(select,values,firstLabel)=>{
  if(!select)return;const current=select.value;
  select.innerHTML='<option value="">'+firstLabel+'</option>'+[...new Set(values.filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b))).map(value=>'<option value="'+escapeHTML(value)+'">'+escapeHTML(value)+'</option>').join("");
  if([...select.options].some(option=>option.value===current))select.value=current;
 };
 update($("#movementFromFilter"),[...(state.movements||[]).map(r=>r["From Location"]),...warehouseNameOptions],"All warehouses");
 update($("#movementToFilter"),[...(state.movements||[]).map(r=>r["To Location"]),...warehouseNameOptions],"All warehouses");
 update($("#elTestWarehouseFilter"),[...(state.elTests||[]).map(r=>r.Warehouse),...warehouseNameOptions],"All warehouses");
 update($("#damageMaterialFilter"),[...damageMaterialOptions(),...itemNameOptions,...(state[currentDamageTab]||[]).map(r=>r["Material Name"])],"All materials");
}
async function loadCompanyNameOptions(){
 try{
  const response=await sheetApiGet({action:"list",bucket:"companyNames"});
  if(!response.ok)throw new Error("Master list read failed: "+response.status);
  const result=await response.json();
  if(!result.success||!Array.isArray(result.names)||!Array.isArray(result.itemNames)||!Array.isArray(result.warehouseNames))throw new Error("Master Apps Script ka latest version deploy nahi hai. Updated script ko existing deployment par New version ke saath deploy karein.");
  const unique=values=>[...new Map(values.map(v=>String(v||"").trim()).filter(Boolean).map(name=>[name.toLowerCase(),name])).values()];
  companyNameOptions=unique(result.names);itemNameOptions=unique(result.itemNames);warehouseNameOptions=unique(result.warehouseNames);
  ensureMasterDatalists();refreshMasterFilterOptions();
  if(result.missingHeaders?.length)showToast("Master Sheet Headings Missing",result.missingHeaders.join(", ")+" heading check karein.","warning");
 }catch(error){showPortalError("Master list load failed",error,"Company Name / Item Name / Warehouse Name dropdowns");if(typeof showToast==="function")showToast("Master List Not Loaded",error?.message||"Master list request failed.","warning");}
}

async function loadKittingKitNameOptions(){
 try{
  const response=await sheetApiGet({action:"list",bucket:"kittingNames",t:Date.now()});
  if(!response.ok)throw new Error("Kit Name master read failed: "+response.status);
  const result=await response.json();
  if(!result.success||!Array.isArray(result.names))throw new Error(result.error||"Kit Name master list unavailable.");
  kittingKitNameOptions=[...new Map(result.names.map(v=>String(v||"").trim()).filter(Boolean).map(v=>[v.toLowerCase(),v])).values()];
  let list=document.getElementById("kittingKitNameOptions");
  if(!list){list=document.createElement("datalist");list.id="kittingKitNameOptions";document.body.appendChild(list);}
  setDatalistOptions("kittingKitNameOptions",kittingKitNameOptions);
 }catch(error){showPortalError("Kitting master list load failed",error,"Kit Name dropdown");if(typeof showToast==="function")showToast("Kit Name List Not Loaded",error?.message||"Kit Name master request failed.","warning");}
}

function sheetRecord(record,bucket="inward"){
 if(bucket==="elTests") return {"Date":record["Date"]||"","Warehouse":record["Warehouse"]||"","No. of Module":record["No. of Module"]??"","Defected":record["Defected"]??"","Remark":record["Remark"]||"","Data Link":record["Data Link"]||"","EL Test Record ID":record["EL Test Record ID"]||record.id,"Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString()};
 if(bucket==="kitting") return {"Date":record["Date"]||"","Kit Name":record["Kit Name"]||"","Total Qty":record["Total Qty"]??"","Total Bag":record["Total Bag"]??"","Checked":record["Checked"]??"","Damage/Defect":record["Damage/Defect"]??"","Defect Type":record["Defect Type"]||"","Hold":record["Hold"]??"","Reject":record["Reject"]??"","Remark":record["Remark"]||"","Photo/Video":record["Photo/Video"]||"","Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString(),"Kitting Record ID":record["Kitting Record ID"]||record.id};
 if(bucket==="movements") return {"Date":record["Movement Date"]||record["Date"]||"","From Location":record["From Location"]||"","To Location":record["To Location"]||"","Invoice / MTR Number":record["Invoice / MTR Number"]||record["MTR Number"]||record["Invoice Number"]||record["Challan Number"]||"","Material Name":record["Material Name"]||"","Quantity":record["Quantity"]??record["Dispatch Quantity"]??"","Invoice Date":record["Invoice Date"]||"","Vehicle Number":record["Vehicle Number"]||"","Dispatch Status":record["Dispatch Status"]||record["Loading Status"]||record["Status"]||"","Remarks":record["Remarks"]||record["Remark"]||"","Photo / Document Link":record["Photo / Document Link"]||record["Photo / Challan Drive Link"]||"","Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString(),"Shipment Type":record["Shipment Type"]||record["Movement Type"]||"","Movement Record ID":record["Movement Record ID"]||record.id};
 if(bucket==="warehouseDamage"||bucket==="vendorDamage") {const headers=bucket==="warehouseDamage"?["Damage ID","Date","Material Name","Company / Make","Model / Wattage / Size","Serial Number / Batch Number","Damage Quantity","Unit","Damage Type","Damage Reason / Details","Warehouse Location","Damage Identified At","Reference Invoice / MTR","Vehicle Number","Action Taken","Damage Status","Remarks","Photo / Document Link","Last Updated"]:["Damage ID","Date","Material Name","Company / Make","Model / Wattage / Size","Serial Number / Batch Number","Damage Quantity","Unit","Damage Type","Damage Reason / Details","Vendor Name","Vendor Invoice Number","Invoice Date","Vehicle Number","Received At Warehouse","Replacement / Return Details","Action Taken","Damage Status","Remarks","Photo / Document Link","Last Updated"];const mapped={};headers.forEach(key=>mapped[key]=record[key]??"");mapped["Damage ID"]=record["Damage ID"]||record.id;mapped["Last Updated"]=record.updatedAt||record["Last Updated"]||new Date().toISOString();mapped["Damage Record ID"]=record["Damage Record ID"]||record.id;return mapped;}
 if(bucket==="returnMaterials") return {"Return Code":record["Return Code"]||record.id,"Module Record ID":record["Module Record ID"]||record.id,"Return Date":record["Return Date"]||"","Return From":record["Return From"]||"","Site ID":record["Site ID"]||"","Material Category":record["Material Category"]||"","Material Name":record["Material Name"]||"","Company / Make":record["Company / Make"]||"","Wattage":record["Wattage"]||"","Original Serial Number":record["Original Serial Number"]||"","Return Quantity":record["Return Quantity"]||"","Unit":record["Unit"]||"","Return Reason":record["Return Reason"]||"","Condition on Arrival":record["Condition on Arrival"]||"","DRET ID":record["DRET ID"]||"","Replacement Done":record["Replacement Done"]||"","Material Replacement Company":record["Material Replacement Company"]||"","Replacement Wattage":record["Replacement Wattage"]||"","Replacement Quantity":record["Replacement Quantity"]||"","Replacement Serial Number":record["Replacement Serial Number"]||"","Replacement Unit":record["Replacement Unit"]||"","Replacement Date":record["Replacement Date"]||"","Replacement Approved By":record["Replacement Approved By"]||"","Return Material Status":record["Return Material Status"]||"","Hold Reason":record["Hold Reason"]||"","Status Updated Date":record["Status Updated Date"]||"","Remarks":record["Remarks"]||"","Photo / Document Link":record["Photo / Document Link"]||"","Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString()};
 if(bucket==="structureReturns") return {"Return Code":record["Return Code"]||"","Return Date":record["Return Date"]||"","Return From":record["Return From"]||"","Site ID":record["Site ID"]||"","Structure Item":record["Structure Item"]||"","Company / Make":record["Company / Make"]||"","Item Number / Size":record["Item Number / Size"]||"","Quantity":record["Quantity"]??record["Return Quantity"]??"","Unit":record["Unit"]||"","Defect Reason":record["Defect Reason"]||"","Condition on Arrival":record["Condition on Arrival"]||"","Replacement Done":record["Replacement Done"]||"","Replacement Company":record["Replacement Company"]||"","Replacement Item / Size":record["Replacement Item / Size"]||"","Replacement Quantity":record["Replacement Quantity"]||"","Replacement Unit":record["Replacement Unit"]||"","Replacement Date":record["Replacement Date"]||"","Replacement Approved By":record["Replacement Approved By"]||"","Return Material Status":record["Return Material Status"]||"","Hold Reason":record["Hold Reason"]||"","Status Updated Date":record["Status Updated Date"]||"","Remarks":record["Remarks"]||"","Photo / Document Link":record["Photo / Document Link"]||"","Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString(),"Structure Record ID":record["Structure Record ID"]||record.id};
 if(RETURN_SHEET_ID_HEADERS[bucket]){
  const idHeader=RETURN_SHEET_ID_HEADERS[bucket];
  return {...record,[idHeader]:record[idHeader]||record.id,"Last Updated":record.updatedAt||record["Last Updated"]||new Date().toISOString()};
 }
 const latest=(record.inspectionHistory||[]).slice(-1)[0]||{};
 const inward=bucket==="inward";
 return {
  "Date":inward?record["Inward Date"]:record["Movement Date"],
  "Record Type":inward?"INWARD":"LOADING",
  "Source Type":inward?(record["Source Type"]||"Vendor"):"Warehouse",
  "Company":record["Company"]||"",
  "Material Name":record["Material Name"]||"",
  "Quantity":inward?(record["Total Quantity"]??""):(record["Dispatch Quantity"]??""),
  "Material Quantity Detail":inward?(record["Material Quantity Detail"]||""):"",
  "Checked Quantity":inward?(record["Checked Quantity"]??""):"",
  "Accepted Quantity":inward?(record["Accepted Quantity"]??""):"",
  "Defective Quantity":inward?(record["Defective Quantity"]??""):"",
  "Hold Quantity":inward?(record["Hold Quantity"]??""):"",
  "Defect / Hold Reason":inward?(record["Defect / Hold Reason"]||latest["Defect / Hold Reason"]||""):"",
  "Action Taken":inward?(record["Action Taken"]||latest["Action Taken"]||""):"",
  "Remarks":[record["Remarks"],record["Remark"],latest["Remark"]].filter(Boolean).join(" | "),
  "Inspection Stage":inward?(record["Inspection Stage"]||latest["Inspection Stage"]||""):"",
  "From Location":record["From Location"]||"",
  "To Location":record["To Location"]||"",
  "Invoice / MTR Number":inward?(record["Invoice Number"]||""):(record["MTR Number"]||record["Invoice Number"]||record["Challan Number"]||""),
  "Invoice Date":record["Invoice Date"]||"",
  "Photo / Document Link":inward?(record["Photo / Document Link"]||""):(record["Photo / Challan Drive Link"]||""),
  "Vehicle Number":record["Vehicle Number"]||"",
  "Batch Number":record["Batch Number"]||"",
  "Manufacturing Date":record["Manufacturing Date"]||"",
  "Expiry Date":record["Expiry Date"]||"",
  "Loading Status":record["Loading Status"]||record["Status"]||"",
  "Last Updated":record.updatedAt||new Date().toISOString(),
  "Record ID":record.id
 };
}
async function syncSheetRecord(record,bucket="inward",action="upsert",verify=true){
 if(!record?.id)return false;
 const payload=action==="delete"?{action:"delete",id:record.id,bucket}:{action:"upsert",bucket,record:sheetRecord(record,bucket)};
 if(!verify){await sheetApiPost(payload);return true;}
 const expected=action!=="delete";
 let lastError=null;
 for(let round=0;round<3;round++){
  try{await sheetApiPost(payload);}catch(error){lastError=error;console.warn("Google Sheet POST attempt failed:",round+1,error);}
  for(let check=0;check<4;check++){
   if(check||round)await new Promise(resolve=>setTimeout(resolve,Math.min(400*Math.pow(2,round+check),4000)));
   try{
    const response=await sheetApiGet({action:"verify",bucket,id:record.id,t:Date.now()});
    if(!response.ok)continue;
    const result=await response.json();
    if(result.success&&result.verified===expected)return true;
     if(result.success===false&&result.error)lastError=new Error("Apps Script: "+result.error);
   }catch(error){lastError=error;}
  }
 }
 const message=action==="delete"?"Delete sheet par verify nahi hua.":"Record sheet par verify nahi hua.";
 throw new Error("Google Sheets "+action+" failed for bucket '"+bucket+"' (record "+record.id+"). "+message+(lastError?" Last verification error: "+(lastError.message||String(lastError)):"")+" POST uses no-cors, so its response is opaque; GET verification did not confirm the write.");
}
async function confirmSheetBucketInitialized(bucket){
 await sheetApiPost({action:"initialize",bucket,clientMergeComplete:true});
 for(let attempt=0;attempt<8;attempt++){
  if(attempt)await new Promise(resolve=>setTimeout(resolve,500));
  const response=await sheetApiGet({action:"list",bucket,t:Date.now()});
  if(!response.ok)continue;
  const result=await response.json();
  if(result.success&&result.initialized===true)return true;
 }
 throw new Error("Google Sheet initialization confirm nahi hua: "+bucket+". Is bucket ka sync safe mode mein rok diya gaya.");
}
const sheetMissingConfirmations = new Map();
// User-confirmed last valid Sheet entry: never delete, suppress, or clear this record.
function isProtectedBaselineRecord(bucket,id){
 return bucket==="inward"&&String(id||"").trim()==="INW-MYB7JCUS-RXF6";
}

function legacyInvoiceGroupId(record){
 const company=String(record["Company"]||record["Company / Make"]||record["Vendor Name"]||"").trim().toLowerCase();
 const invoice=String(record["Invoice Number"]||record["Invoice / MTR Number"]||"").trim().toLowerCase();
 const invoiceDate=inwardDateKey(record["Invoice Date"]||"");
 const inwardDate=inwardDateKey(record["Inward Date"]||record["Date"]||"");
 const key=invoice?["invoice",company,invoice,invoiceDate,inwardDate].join("|"):["record",String(record.id||"")].join("|");
 let hash=2166136261;
 for(let i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash=Math.imul(hash,16777619);}
 return "INV-"+(hash>>>0).toString(16).toUpperCase().padStart(8,"0");
}
function normalizeLegacyInwardRecord(source){
 const record={...source};let changed=false;
 if(!String(record.invoiceGroupId||"").trim()){record.invoiceGroupId=legacyInvoiceGroupId(record);changed=true;}
 const history=Array.isArray(source.inspectionHistory)?source.inspectionHistory:[];
 if(!history.length){
  const checked=Number(record["Checked Quantity"]||0),accepted=Number(record["Accepted Quantity"]||0);
  const rejected=Number(record["Defective Quantity"]??record["Reject Qty"]??0),hold=Number(record["Hold Quantity"]||0);
  const stage=String(record["Inspection Stage"]||"").trim();
  const date=record["Inspection Date"]||record["QC Date"]||record["Inward Date"]||record["Date"]||"";
  if(checked+accepted+rejected+hold>0&&date){
   const actualChecked=checked||accepted+rejected+hold,cleanStage=!stage||stage==="Legacy"?"QC":stage;
   const cumulative={checked:actualChecked,accepted,defect:rejected,hold};
   history.push({id:"QC-LEGACY-"+String(record.id||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(-48),"Inspection Date":normalizeDateValue(date),"Inspection Stage":cleanStage,"Quantity Update Type":"Legacy imported totals","Entered Checked Quantity":actualChecked,"Entered Accepted Quantity":accepted,"Entered Defective Quantity":rejected,"Entered Hold Quantity":hold,"Checked Quantity":actualChecked,"Accepted Quantity":accepted,"Defective Quantity":rejected,"Hold Quantity":hold,"Cumulative Totals":cumulative});
   changed=true;
  }
 }
 if(history.length&&(!Array.isArray(source.inspectionHistory)||source.inspectionHistory.length===0)){record.inspectionHistory=history;changed=true;}
 return {record,changed};
}
function refreshVisibleRegistersForBuckets(buckets){
 const pages={inward:["inward"],movements:["movement"],kitting:["kitting"],elTests:["elTest"],warehouseDamage:["damageMaterials"],vendorDamage:["damageMaterials"],returnMaterials:["returnMaterials"],structureReturns:["returnMaterials"]};
 if(!buckets.some(bucket=>(pages[bucket]||[]).includes(currentPage)))return;
 const wraps=[...document.querySelectorAll("#pageContent .table-wrap")].map(el=>({left:el.scrollLeft,top:el.scrollTop}));
 refreshCurrentFilteredResults();
 [...document.querySelectorAll("#pageContent .table-wrap")].forEach((el,index)=>{const saved=wraps[index];if(saved){el.scrollLeft=saved.left;el.scrollTop=saved.top;}});
}

async function reconcileSheetRowsWithPortal(bucket,result){
 if(!SHEET_TWO_WAY_BUCKETS.includes(bucket))throw new Error("Sheet sync bucket is not enabled: "+bucket);
 if(!result?.success||!Array.isArray(result.records))throw new Error(result?.error||"Google Sheet read failed; reconciliation cancelled.");
 const sheetRows=result.records;
 const initialized=result.initialized===true;
 const idHeader=RETURN_SHEET_ID_HEADERS[bucket];
 const getId=r=>String((idHeader&&r[idHeader])||r.id||r["Return Code"]||r["Damage ID"]||"").trim();
 // Deleted/recovered tombstones suppress their original IDs. They are never
 // automatically restored; only the explicit Restore button can recreate them.
 const activeDeletedEntries=(state.deletedRecords||[]).filter(item=>item.bucket===bucket&&item.originalId&&!isProtectedBaselineRecord(bucket,item.originalId));
 const deletedIds=new Set(activeDeletedEntries.map(item=>String(item.originalId||item.record?.id||"")));
 const cloudRows=(state[bucket]||[]).filter(record=>!deletedIds.has(getId(record)));
 const cloudById=new Map(cloudRows.map(r=>[getId(r),r]).filter(([id])=>id));
 const normalizedSheetRows=bucket==="inward"?sheetRows.map(row=>({...row,"Inward Date":row["Inward Date"]||row["Date"]||"","Invoice Number":row["Invoice Number"]||row["Invoice / MTR Number"]||"","Source Type":row["Source Type"]||"Vendor","id":row["Record ID"]||row.id})):bucket==="movements"?sheetRows.map(row=>({...row,"Movement Date":row["Date"]||"","Quantity":row["Quantity"]??"","Dispatch Quantity":row["Quantity"]??"","Dispatch Status":row["Dispatch Status"]||"","Movement Type":row["Shipment Type"]||"","Movement Record ID":row["Movement Record ID"]||row.id})):bucket==="warehouseDamage"||bucket==="vendorDamage"?sheetRows.map(row=>({...row,"Damage Record ID":row["Damage Record ID"]||row.id,"Damage ID":row["Damage ID"]||row.id})):bucket==="returnMaterials"?sheetRows.map(row=>{
  if(cloudById.has(getId(row)))return row;
  const code=String(row["Return Code"]||"").trim();
  const serial=String(row["Original Serial Number"]||"").trim().toLowerCase();
  if(!code||!serial)return row;
  const legacy=cloudRows.find(cloud=>String(cloud["Return Code"]||"").trim()===code&&String(cloud["Original Serial Number"]||"").trim().toLowerCase()===serial);
  return legacy?{...row,id:legacy.id,[idHeader]:legacy[idHeader]||legacy.id}:row;
 }):bucket==="structureReturns"?sheetRows.map(row=>({...row,"Material Category":"Structure",Quantity:row.Quantity??row["Return Quantity"]??"","Return Quantity":row["Return Quantity"]??row.Quantity??""})):sheetRows;
 for(const row of normalizedSheetRows){
  const rowId=getId(row);
  if(rowId&&deletedIds.has(rowId))syncSheetRecord({id:rowId},bucket,"delete").catch(error=>console.warn("Deleted Sheet row cleanup retry failed:",bucket,rowId,error));
 }
 const sheetById=new Map(normalizedSheetRows.map(r=>[getId(r),r]).filter(([id])=>id&&!deletedIds.has(id)));
 const merged=[];
 for(const [id,sheetRow] of sheetById){
  const cloud=cloudById.get(id);
  const sheetTime=Date.parse(sheetRow["Last Updated"]||"")||0;
  const cloudTime=Date.parse(cloud?.updatedAt||cloud?.["Last Updated"]||"")||0;
  if(cloud&&cloudTime>sheetTime){
   await syncSheetRecord(cloud,bucket,"upsert",true);
   merged.push(cloud);
  }else{
   const record={...(cloud||{}),...sheetRow,id,createdAt:cloud?.createdAt||new Date(sheetTime||Date.now()).toISOString(),updatedAt:new Date(sheetTime||cloudTime||Date.now()).toISOString()};
   if(bucket==="inward"&&cloud){for(const key of ["Inward Date","Invoice Number","Source Type","Company","Material Name"]){if((record[key]===undefined||record[key]===null||record[key]==="")&&cloud[key])record[key]=cloud[key];}}
   if(cloudUser&&cloudReady&&(!cloud||sheetTime>cloudTime||pendingRecords.has(id))){
    try{await setDoc(doc(userRecordsRef(),id),{bucket,record});pendingRecords.delete(id);}
    catch(error){pendingRecords.set(id,{bucket,record});console.error("Sheet record kept visible; Firestore save will retry:",bucket,id,error);}
   }
   merged.push(record);
  }
 }
 const cloudOnly=[];
 for(const [id,cloud] of cloudById){
  if(sheetById.has(id)){sheetMissingConfirmations.delete(bucket+":"+id);continue;}
  // A row missing from one Google Sheets response is NOT proof of user deletion.
  // Sheets can return partial/incomplete results during concurrent writes or transient sync issues.
  // Preserve the authoritative portal record and repair the missing Sheet row instead of
  // moving it to Recently Deleted or deleting its Firestore document.
  try{
   if(pendingRecords.has(id)){
    const pending=pendingRecords.get(id);
    if(cloudUser&&cloudReady)await setDoc(doc(userRecordsRef(),id),{bucket,record:pending.record});
    await syncSheetRecord(pending.record,bucket,"upsert",true);
    pendingRecords.delete(id);
    merged.push(pending.record);
   }else{
    await syncSheetRecord(cloud,bucket,"upsert",true);
    merged.push(cloud);
   }
   cloudOnly.push(id);
  }catch(error){
   console.warn("Missing Sheet row preserved in Portal; repair will retry:",bucket,id,error);
   merged.push(pendingRecords.get(id)?.record||cloud);
  }
 }
 if(!initialized)await confirmSheetBucketInitialized(bucket);
 const metadataWrites=[];
 if(bucket==="inward"){
  for(let i=0;i<merged.length;i++){
   const normalized=normalizeLegacyInwardRecord(merged[i]);
   if(!normalized.changed)continue;
   merged[i]=normalized.record;
   if(cloudUser&&cloudReady)metadataWrites.push(setDoc(doc(userRecordsRef(),normalized.record.id),{bucket,record:normalized.record}).catch(error=>{
    pendingRecords.set(normalized.record.id,{bucket,record:normalized.record});
    console.warn("Legacy inward metadata kept locally; cloud retry queued:",normalized.record.id,error);
   }));
  }
 }
 if(metadataWrites.length)await Promise.all(metadataWrites);
 const changed=JSON.stringify(state[bucket]||[])!==JSON.stringify(merged);
 state[bucket]=merged;
 localStorage.setItem(storeKey,JSON.stringify(state));
 if(changed&&document.querySelector(".app-shell")?.classList.contains("authenticated"))refreshVisibleRegistersForBuckets([bucket]);
 console.info("Two-way Google Sheet sync completed:",bucket,merged.length,"initial migration uploads:",cloudOnly.length);
 return merged.length;
}
async function reconcileSheetBucketWithPortal(bucket){
 if(!SHEET_TWO_WAY_BUCKETS.includes(bucket))throw new Error("Sheet sync bucket is not enabled: "+bucket);
 const response=await sheetApiGet({action:"list",bucket,t:Date.now()});
 if(!response.ok)throw new Error("Google Sheet read failed: "+response.status);
 return reconcileSheetRowsWithPortal(bucket,await response.json());
}
async function reconcileReturnMaterialsWithSheet(skipInward=false){
  if(sheetSyncInFlight)return sheetSyncInFlight;
  sheetSyncInFlight=(async()=>{
   const response=await sheetApiGet({action:"listAll",t:Date.now()});
   if(!response.ok)throw new Error("Google Sheets refresh failed: "+response.status);
   const result=await response.json();
   if(!result.success)throw new Error(result.error||"Google Sheets refresh failed.");
   const pairs=[];
   for(const bucket of SHEET_TWO_WAY_BUCKETS){
    if(skipInward&&bucket==="inward")continue;
    if(result.errors?.[bucket]){console.warn("Google Sheet bucket skipped:",bucket,result.errors[bucket]);pairs.push([bucket,null]);continue;}
    if(!result.records||!Array.isArray(result.records[bucket])){console.warn("Google Sheet bucket skipped because the response is incomplete:",bucket);pairs.push([bucket,null]);continue;}
    const bucketResult={success:true,records:result.records[bucket],initialized:result.initialized?.[bucket]===true};
    try{pairs.push([bucket,await reconcileSheetRowsWithPortal(bucket,bucketResult)]);}
    catch(error){showPortalError("Google Sheet bucket sync failed",error,bucket);pairs.push([bucket,null]);}
   }
   return Object.fromEntries(pairs);
  })();
  try{return await sheetSyncInFlight;}
  finally{sheetSyncInFlight=null;}
}
let sheetAutoSyncTimer=null;
let sheetOtherSyncTimer=null;
let sheetInwardSyncBusy=false;
let sheetOtherSyncBusy=false;
async function runPriorityInwardSync(){
 if(!cloudUser||!cloudReady||document.hidden||sheetInwardSyncBusy)return;
 sheetInwardSyncBusy=true;
 try{await reconcileSheetBucketWithPortal("inward");}
 catch(error){showPortalError("Daily Inward sync failed",error,"Automatic Google Sheet ↔ Portal sync");}
 finally{sheetInwardSyncBusy=false;}
}
async function runOtherBucketsSync(){
 if(!cloudUser||!cloudReady||document.hidden||sheetOtherSyncBusy)return;
 sheetOtherSyncBusy=true;
 try{await reconcileReturnMaterialsWithSheet(true);}
 catch(error){showPortalError("Other register sync failed",error,"Automatic Google Sheet ↔ Portal sync");}
 finally{sheetOtherSyncBusy=false;}
}
function startSheetAutoSync(){
 if(sheetAutoSyncTimer)clearInterval(sheetAutoSyncTimer);
 if(sheetOtherSyncTimer)clearInterval(sheetOtherSyncTimer);
 sheetAutoSyncTimer=setInterval(runPriorityInwardSync,15000);
 sheetOtherSyncTimer=setInterval(runOtherBucketsSync,60000);
}
document.addEventListener("visibilitychange",()=>{
 if(!document.hidden&&cloudUser&&cloudReady){
  runPriorityInwardSync();
  runOtherBucketsSync();
 }
});
function userRecordsRef(){ return collection(db, "users", cloudUser.uid, "records"); }
async function initializeCloud(user){
  cloudUser = user; cloudReady = false;
  if (cloudUnsubscribe) cloudUnsubscribe();
  const localState = state;
  const snapshot = await getDocs(userRecordsRef());
  const cloudSnapshot = Object.fromEntries(cloudBuckets.map(bucket => [bucket, []]));
  snapshot.forEach(item => {
    const value = item.data();
    if (cloudBuckets.includes(value.bucket) && value.record) cloudSnapshot[value.bucket].push(value.record);
  });
  const merged = Object.fromEntries(cloudBuckets.map(bucket => [bucket, []]));
  const uploads = [];
  for (const bucket of cloudBuckets) {
    merged[bucket] = mergeRecordsByNewest(cloudSnapshot[bucket], localState[bucket] || []);
    const cloudById = new Map((cloudSnapshot[bucket] || []).filter(r=>r?.id).map(r=>[String(r.id),r]));
    for (const record of (localState[bucket] || [])) {
      const cloudRecord = cloudById.get(String(record.id));
      if (!cloudRecord || recordTimestamp(record) > recordTimestamp(cloudRecord) || (recordTimestamp(record) === recordTimestamp(cloudRecord) && JSON.stringify(record) !== JSON.stringify(cloudRecord))) uploads.push(setDoc(doc(userRecordsRef(), record.id), {bucket, record}));
    }
  }
  const tombstoneMap=new Map([...(merged.deletedRecords||[]),...(localState.deletedRecords||[])].filter(item=>!(localState.restoredDeletedIds||[]).includes(item.id)).map(item=>[item.id,item]));
  const allTombstones=[...tombstoneMap.values()];
  // Legacy Recently Deleted records remain deleted until the user explicitly restores them.
  merged.deletedRecords=[...tombstoneMap.values()].sort((a,b)=>Date.parse(b.deletedAt||0)-Date.parse(a.deletedAt||0));
  for(const bucket of cloudBuckets){
    if(bucket==="deletedRecords")continue;
    const ids=new Set(merged.deletedRecords.filter(item=>item.bucket===bucket&&item.originalId&&!isProtectedBaselineRecord(bucket,item.originalId)).map(item=>String(item.originalId)));
    merged[bucket]=(merged[bucket]||[]).filter(record=>!ids.has(String(record.id||"")));
  }
  await Promise.all(uploads);
  state = merged;
  localStorage.setItem(storeKey, JSON.stringify(state));
  cloudReady = true;
  cloudUnsubscribe = onSnapshot(userRecordsRef(), snap => {
    const latest = Object.fromEntries(cloudBuckets.map(bucket => [bucket, []]));
    snap.forEach(item => {
      const value = item.data();
      if (cloudBuckets.includes(value.bucket) && value.record) latest[value.bucket].push(value.record);
    });
    for(const bucket of cloudBuckets) if(bucket!=="deletedRecords") latest[bucket]=mergeRecordsByNewest(latest[bucket],state[bucket]||[]);
    for(const [id,item] of pendingRecords){
      const list=latest[item.bucket]||(latest[item.bucket]=[]);
      const index=list.findIndex(record=>record.id===id);
      if(index>=0)list[index]=item.record;else list.unshift(item.record);
    }
    const tombstoneMap=new Map([...(latest.deletedRecords||[]),...(state.deletedRecords||[])].filter(item=>!(state.restoredDeletedIds||[]).includes(item.id)).map(item=>[item.id,item]));
    latest.deletedRecords=[...tombstoneMap.values()].sort((a,b)=>Date.parse(b.deletedAt||0)-Date.parse(a.deletedAt||0));
    for(const bucket of cloudBuckets){
      if(bucket==="deletedRecords")continue;
      const ids=new Set(latest.deletedRecords.filter(item=>item.bucket===bucket&&item.originalId&&!isProtectedBaselineRecord(bucket,item.originalId)).map(item=>String(item.originalId)));
      latest[bucket]=(latest[bucket]||[]).filter(record=>!ids.has(String(record.id||"")));
    }
    const changedBuckets=cloudBuckets.filter(bucket=>JSON.stringify(state[bucket]||[])!==JSON.stringify(latest[bucket]||[]));
    state = latest;
    localStorage.setItem(storeKey, JSON.stringify(state));
    if(document.querySelector(".app-shell")?.classList.contains("authenticated")&&changedBuckets.length)refreshVisibleRegistersForBuckets(changedBuckets);
  }, error => {showPortalError("Firebase live sync failed",error,"Firestore listener");});
  if(stateLoadError&&!stateLoadWarningShown){stateLoadWarningShown=true;showToast(stateBackupCreated?"Local Data Recovery Copy Created":"Local Data Needs Attention",stateBackupCreated?"Saved local data could not be read. A recovery copy was preserved; do not clear browser data.":"Saved local data could not be read and browser storage did not allow a backup. Do not clear browser data.", "warning");}
  reconcileReturnMaterialsWithSheet(true).catch(error=>showPortalError("Initial Sheet sync failed",error,"Other Google Sheet registers; automatic retry remains enabled"));
  runPriorityInwardSync();
  startSheetAutoSync();
  await loadCompanyNameOptions();
  await loadKittingKitNameOptions();
  console.info("QC Portal Firestore + all connected Google Sheet tabs sync ready for", user.uid);
}
let currentPage = "dashboard";
let currentKind = "";
let currentDamageTab = "warehouseDamage";
let editingRecordId = null;
const pageNames = {dashboard:"Dashboard",inward:"Daily Inward & QC Inspection",movement:"Material Movement",kitting:"Kitting Item",elTest:"EL Test",damageMaterials:"Damage Material",returnMaterials:"Return Material",issues:"Reject / Hold / Return",batches:"Batch & Expiry",reports:"Reports & Appraisal",activity:"Activity Log"};
const schemas = {
 inward:[["Inward Date","date",true],["Source Type","select",["Vendor","Warehouse","Other"]],["Company","text"],["Invoice Number","text",true],["Invoice Date","date"],["Material Name","text",true],["Total Quantity","number",true],["Material Quantity Detail","textarea"],["Unit","select",["Pcs","Kg","Box","Roll","Meter","Set","Ltr","Nos","Other"]],["From Location","text"],["To Location","text"],["Photo / Document Link","url"],["Vehicle Number","text"],["Batch Number","text"],["Manufacturing Date","date"],["Shelf Life (Months)","number"],["Expiry Date","date"],["Remarks","textarea"],["Inspection Stage","select",["Sample","Final","Re-inspection","Additional"]],["QC Quantity Update Type","select",["Cumulative Total (includes previous inspections)","Additional Quantity (add to previous total)"]],["Checked Quantity","number"],["Accepted Quantity","number"],["Reject Qty","number"],["Hold Quantity","number"],["Defect / Hold Reason","textarea"],["Action Taken","textarea"]],
 movement:[["Movement Date","date",true],["From Location","text",true],["To Location","text",true],["Invoice / MTR Number","text"],["Material Name","text",true],["Quantity","number",true],["Invoice Date","date"],["Vehicle Number","text"],["Dispatch Status","select",["Pending","Loading","Partially Loaded","Loaded","Dispatched","In Transit","Partially Received","Received","Difference Reported"]],["Remarks","textarea"],["Photo / Document Link","url"],["Shipment Type","select",["MTR","Midmile","WH to WH","Other"]]],
 elTest:[["Date","date",true],["Warehouse","text",true],["No. of Module","number",true],["Defected","number",true],["Remark","textarea"],["Data Link","url"]],
 kitting:[["Date","date",true],["Kit Name","text",true],["Total Qty","number",true],["Total Bag","number"],["Checked","number"],["Damage/Defect","number"],["Defect Type","text"],["Hold","number"],["Reject","number"],["Remark","textarea"],["Photo/Video","url"]],
 warehouseDamage:[["Date","date",true],["Material Name","select","damageMaterials"],["Company / Make","text"],["Model / Wattage / Size","text"],["Serial Number / Batch Number","text"],["Damage Quantity","number",true],["Unit","select",["Pcs","Nos","Kg","Meter","Bundle","Set","Box","Other"]],["Damage Type","select",["Physical Damage","Broken","Bent","Cracked","Burnt","Water Damage","Rust / Corrosion","Missing Parts","Other"]],["Damage Reason / Details","textarea",true],["Warehouse Location","text",true],["Damage Identified At","text"],["Reference Invoice / MTR","text"],["Vehicle Number","text"],["Action Taken","textarea"],["Damage Status","select",["Open","Under Review","Repair","Replacement","Scrap","Closed"]],["Remarks","textarea"],["Photo / Document Link","url"]],
 vendorDamage:[["Date","date",true],["Material Name","select","damageMaterials"],["Company / Make","text"],["Model / Wattage / Size","text"],["Serial Number / Batch Number","text"],["Damage Quantity","number",true],["Unit","select",["Pcs","Nos","Kg","Meter","Bundle","Set","Box","Other"]],["Damage Type","select",["Physical Damage","Broken","Bent","Cracked","Burnt","Water Damage","Rust / Corrosion","Missing Parts","Other"]],["Damage Reason / Details","textarea",true],["Vendor Name","text",true],["Vendor Invoice Number","text"],["Invoice Date","date"],["Vehicle Number","text"],["Received At Warehouse","date"],["Replacement / Return Details","textarea"],["Action Taken","textarea"],["Damage Status","select",["Open","Vendor Informed","Claim Raised","Replacement Pending","Replacement Received","Return Pending","Closed"]],["Remarks","textarea"],["Photo / Document Link","url"]],
 issues:[["Record Date","date",true],["Inward Item ID","text"],["Material Name","text",true],["Vendor Name","text"],["Category","select",["QC Rejected","Damaged","Expired","Near Expiry","Hold","Short / Excess","Vendor Return","Replacement"]],["Quantity","number",true],["Unit","select",["Pcs","Kg","Box","Roll","Meter","Set","Ltr","Nos","Other"]],["Reason","textarea",true],["Action Taken","textarea"],["Return Date","date"],["Hold Cleared Date","date"],["Approval Given By","text"],["Approval Date","date"],["Photo / Video Drive Link","url"],["Remark","textarea"]],
 batches:[["Material Name","text",true],["Vendor Name","text"],["Batch Number","text",true],["Manufacturing Date","date"],["Shelf Life (Months)","number"],["Expiry Date","date",true],["Received Quantity","number"],["Available Quantity","number"],["Unit","select",["Pcs","Kg","Box","Roll","Meter","Ltr","Other"]],["Warehouse Location","text"],["Inward Item ID","text"],["Photo / Label Drive Link","url"],["Remark","textarea"]],
 returnMaterials:[["Return Code","text"],["Return Date","date",true],["Return From","select",["Site","O&M Department","Customer","Other"]],["Site ID","text"],["Material Category","select",["Module","Structure","Cable","Earthing","Electrical","Other"]],["Material Name","text",true],["Company / Make","text"],["Wattage","number"],["Original Serial Number","textarea"],["Return Quantity","number",true],["Unit","select",["Pcs","Nos","Kg","Meter","Bundle","Set","Box","Other"]],["Return Reason","textarea",true],["Condition on Arrival","textarea"],["DRET ID","text"],["Replacement Done","select",["Yes","No","Pending"]],["Material Replacement Company","text"],["Replacement Wattage","number"],["Replacement Quantity","number"],["Replacement Serial Number","textarea"],["Replacement Unit","select",["Pcs","Nos","Kg","Meter","Bundle","Set","Box","Other"]],["Replacement Date","date"],["Replacement Approved By","text"],["Return Material Status","select",["Fresh","Scrap","O&M Warehouse","Hold"]],["Hold Reason","textarea"],["Status Updated Date","date"],["Remarks","textarea"],["Photo / Document Link","url"],["Last Updated","text"]]
};
function save(){
 // Persist locally; sync only the records changed by the current operation.
 localStorage.setItem(storeKey,JSON.stringify(state));
}
// Persistent on-page diagnostics: operational errors remain visible until dismissed.
const portalErrorLog=[];
function showPortalError(title,error,context=""){
 const message=String(error?.message||error||"Unknown error");
 const entry={id:Date.now()+"-"+Math.random().toString(36).slice(2,7),time:new Date().toLocaleString(),title:String(title||"Application error"),message,context:String(context||"")};
 portalErrorLog.unshift(entry);
 if(portalErrorLog.length>30)portalErrorLog.length=30;
 renderPortalErrorPanel();
 console.error("[QC Portal]",entry.title,entry.context,entry.message,error);
}
function renderPortalErrorPanel(){
 let host=document.getElementById("portalErrorPanel");
 if(!host){
  host=document.createElement("section");host.id="portalErrorPanel";host.className="portal-error-panel";
  host.setAttribute("role","region");host.setAttribute("aria-label","Application errors");
  document.body.appendChild(host);
 }
 if(!portalErrorLog.length){host.hidden=true;host.innerHTML="";return;}
 host.hidden=false;
 host.innerHTML='<div class="portal-error-head"><b>⚠ App errors ('+portalErrorLog.length+')</b><div><button type="button" data-error-action="copy">Copy details</button><button type="button" data-error-action="clear">Clear</button><button type="button" data-error-action="hide" aria-label="Hide errors">−</button></div></div><div class="portal-error-list">'+portalErrorLog.map(item=>'<article class="portal-error-item"><b>'+escapeHTML(item.title)+'</b><time>'+escapeHTML(item.time)+'</time><p>'+escapeHTML(item.message)+'</p>'+(item.context?'<small>'+escapeHTML(item.context)+'</small>':'')+'</article>').join("")+'</div>';
}
document.addEventListener("click",event=>{
 const action=event.target.closest("[data-error-action]")?.dataset.errorAction;
 if(!action)return;
 if(action==="copy")GenUICopyPortalErrors();
 if(action==="clear"){portalErrorLog.length=0;renderPortalErrorPanel();}
 if(action==="hide"){const panel=document.getElementById("portalErrorPanel");if(panel)panel.hidden=true;}
});
function GenUICopyPortalErrors(){
 const details=portalErrorLog.map(item=>item.time+" | "+item.title+" | "+item.context+" | "+item.message).join("\n");
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(details).then(()=>showToast("Copied","Error details copied."));
 else showToast("Copy unavailable","Clipboard permission is not available.","warning");
}
window.addEventListener("error",event=>showPortalError("JavaScript error",event.message||"Script error",((event.filename||"")+" "+(event.lineno||"")).trim()));
window.addEventListener("unhandledrejection",event=>showPortalError("Uncaught async error",event.reason));
const portalErrorStyle=document.createElement("style");
portalErrorStyle.textContent='#portalErrorPanel{position:fixed;z-index:99999;right:14px;bottom:14px;width:min(520px,calc(100vw - 28px));max-height:48vh;display:flex;flex-direction:column;background:#fff;border:1px solid #e3a2a2;border-radius:10px;box-shadow:0 8px 30px #102a4330;color:#263746;font:12px/1.4 system-ui,sans-serif}#portalErrorPanel[hidden]{display:none!important}.portal-error-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#fff3f2;border-bottom:1px solid #f0d1cf;border-radius:10px 10px 0 0}.portal-error-head b{color:#a22b27}.portal-error-head div{display:flex;gap:5px}.portal-error-head button{border:1px solid #d8b4b1;background:#fff;border-radius:5px;padding:4px 7px;font-size:11px;cursor:pointer}.portal-error-list{overflow:auto;padding:5px 9px}.portal-error-item{padding:7px 2px;border-bottom:1px solid #edf0f2}.portal-error-item:last-child{border:0}.portal-error-item>b{color:#a22b27}.portal-error-item time{float:right;color:#788896;font-size:10px}.portal-error-item p{margin:3px 0;white-space:pre-wrap;overflow-wrap:anywhere}.portal-error-item small{color:#607482;overflow-wrap:anywhere}@media(max-width:600px){#portalErrorPanel{right:7px;bottom:7px;width:calc(100vw - 14px);max-height:42vh}}';
document.head.appendChild(portalErrorStyle);
function showToast(title,message,tone="success"){
 let host=document.getElementById("toastHost");
 if(!host){host=document.createElement("div");host.id="toastHost";host.className="toast-host";document.body.appendChild(host);}
 const toast=document.createElement("div");toast.className="toast "+tone;
 const heading=document.createElement("b");heading.textContent=title;
 const detail=document.createElement("span");detail.textContent=message;
 toast.append(heading,detail);host.appendChild(toast);
 window.setTimeout(()=>{toast.classList.add("toast-hide");window.setTimeout(()=>toast.remove(),250);},4200);
}
async function finishRecordSave(records,bucket,sheetBucket=null){
 const saved=(records||[]).filter(Boolean);
 saved.forEach(record=>pendingRecords.set(record.id,{bucket,record}));
 localStorage.setItem(storeKey,JSON.stringify(state));
 const optionRecord=(state.damageMaterialOptions||[]).find(record=>record.id==="damage-material-options");
 $("#entryDialog").close();editingRecordId=null;render();
 showToast("Saving record","Checking cloud and Google Sheet sync…","warning");
 const tasks=[];
 if(cloudUser&&cloudReady){
  const writes=saved.map(record=>setDoc(doc(userRecordsRef(),record.id),{bucket,record}));
  if(optionRecord)writes.push(setDoc(doc(userRecordsRef(),optionRecord.id),{bucket:"damageMaterialOptions",record:optionRecord}));
  for(const activityRecord of (state.activity||[]).slice(0,saved.length))writes.push(setDoc(doc(userRecordsRef(),activityRecord.id),{bucket:"activity",record:activityRecord}));
  tasks.push(Promise.all(writes));
 }else{
  tasks.push(Promise.reject(new Error("Firebase connection is not ready.")));
 }
 if(sheetBucket)tasks.push((async()=>{
  // Apps Script/Sheets writes are serialized to avoid concurrent append/update races
  // when one invoice contains multiple material rows.
  for(const record of saved)await syncSheetRecord(record,sheetBucket,"upsert",true);
 })());
 const results=await Promise.allSettled(tasks);
 const cloudResult=results[0];
 const sheetResult=sheetBucket?results[1]:null;
 if(cloudResult?.status==="fulfilled"&&(!sheetBucket||sheetResult?.status==="fulfilled"))saved.forEach(record=>pendingRecords.delete(record.id));
 if(cloudResult?.status==="rejected"){
  showPortalError("Firebase save failed",cloudResult.reason,"Register: "+bucket+" | Record(s): "+saved.map(r=>r.id).join(", "));
  showToast("Cloud Sync Failed",cloudResult.reason?.message||"Firebase sync verify nahi hua. Details app error panel mein hain.","warning");
 }
 if(sheetResult?.status==="rejected"){
  showPortalError("Google Sheet save failed",sheetResult.reason,"Sheet bucket: "+sheetBucket+" | Record(s): "+saved.map(r=>r.id).join(", "));
  showToast("Google Sheet Update Failed",sheetResult.reason?.message||"Sheet update verify nahi hua. Details app error panel mein hain.","warning");
 }
 if(cloudResult?.status==="fulfilled"&&(!sheetBucket||sheetResult?.status==="fulfilled")){
  showToast("Data Saved & Verified",sheetBucket?"Firebase aur Google Sheet dono mein record verify ho gaya.":"Firebase mein record verify ho gaya.");
 }
}
function log(action,kind,id,details){state.activity.unshift({id:crypto.randomUUID(),at:new Date().toISOString(),action,kind,recordId:id,details});}
function uid(prefix){return prefix+"-"+Date.now().toString(36).toUpperCase()+"-"+Math.random().toString(36).slice(2,6).toUpperCase();}
function escapeHTML(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function allRecords(){return [...state.inward,...state.inspections,...state.movements,...state.issues,...state.batches];}
function inspectionRows(){return [...state.inward.flatMap(r=>(r.inspectionHistory||[])),...(state.inspections||[])];}
function totals(){const legacy=state.inspections||[];return {inward:state.inward.reduce((a,x)=>a+Number(x["Total Quantity"]||0),0),checked:state.inward.reduce((a,x)=>a+Number(x["Checked Quantity"]||0),0)+legacy.reduce((a,x)=>a+Number(x["Checked Quantity"]||0),0),defect:state.inward.reduce((a,x)=>a+Number(x["Defective Quantity"]||0),0)+legacy.reduce((a,x)=>a+Number(x["Defective Quantity"]||0),0),hold:state.inward.reduce((a,x)=>a+Number(x["Hold Quantity"]||0),0)+legacy.reduce((a,x)=>a+Number(x["Hold Quantity"]||0),0)};}
function daysUntilExpiry(date){
 if(!date)return null;
 const parts=String(date).split("-").map(Number);
 if(parts.length!==3||parts.some(Number.isNaN))return null;
 const target=new Date(parts[0],parts[1]-1,parts[2]);target.setHours(0,0,0,0);
 const today=new Date();today.setHours(0,0,0,0);
 return Math.round((target-today)/86400000);
}
function expiryLabel(days){
 if(days===null)return "No expiry date";
 if(days<0)return `Expired ${Math.abs(days)} day(s) ago`;
 if(days===0)return "Expires today";
 if(days<=7)return `Expires in ${days} day(s)`;
 return `Expires in ${days} day(s)`;
}
function recentlyDeletedPanel(){
 const items=(state.deletedRecords||[]).filter(item=>item.bucket&&item.originalId&&!item.purged&&!isProtectedBaselineRecord(item.bucket,item.originalId)).slice().sort((a,b)=>Date.parse(b.deletedAt||0)-Date.parse(a.deletedAt||0));
 const rows=items.map(item=>{
  const record=item.record||{},inward=item.bucket==="inward";
  const inwardDate=inward?(record["Inward Date"]||record["Date"]||"—"):"—";
  const invoiceNumber=inward?(record["Invoice Number"]||record["Invoice / MTR Number"]||"—"):"—";
  const material=inward?(record["Material Name"]||"—"):(record["Material Name"]||record["Return Code"]||record["Damage ID"]||item.originalId||"Record");
  const company=inward?(record["Company"]||"—"):(record["Company / Make"]||record["Vendor Name"]||"—");
  const groupId=inward?(record.invoiceGroupId||"—"):"—";
  const lastUpdated=record.updatedAt||record["Last Updated"]||"—";
  const restoreAction=record&&Object.keys(record).length?'<button class="secondary small" data-restore-deleted="'+escapeHTML(item.id)+'">Restore</button>':'<span class="muted">Restore unavailable</span>';
  const clearAction='<button type="button" class="danger small" data-clear-deleted="'+escapeHTML(item.id)+'">Clear</button>';
  const detailRows=Object.entries(record).map(([key,value])=>{
   const shown=value&&typeof value==="object"?JSON.stringify(value):String(value??"");
   return '<tr><th>'+escapeHTML(key)+'</th><td>'+escapeHTML(shown).replace(/\r?\n/g,"<br>")+'</td></tr>';
  }).join("");
  const fullLog=detailRows?'<details class="recent-delete-details"><summary>Full form log</summary><div class="table-wrap"><table><tbody>'+detailRows+'</tbody></table></div></details>':'<span class="muted">No saved form data</span>';
  return '<tr><td>'+escapeHTML(inward?record.id||item.originalId:material)+'</td><td>'+escapeHTML(groupId)+'</td><td>'+escapeHTML(formatDateDisplay(inwardDate,true))+'</td><td>'+escapeHTML(invoiceNumber)+'</td><td>'+escapeHTML(material)+'</td><td>'+escapeHTML(company)+'</td><td>'+escapeHTML(formatDateDisplay(lastUpdated,true))+'</td><td>'+escapeHTML(formatDateDisplay(item.deletedAt,true))+'</td><td><div class="toolbar">'+restoreAction+clearAction+'</div></td></tr><tr class="recent-delete-detail-row"><td colspan="9">'+fullLog+'</td></tr>';
 }).join("");
 return '<div class="panel"><div class="panel-head"><h3>Recently Deleted</h3><div class="toolbar"><span class="tag">'+items.length+' saved</span>'+(items.length?'<button type="button" class="secondary small" data-clear-recently-deleted>Clear list</button>':"")+'</div></div><div class="muted" style="margin:-5px 0 12px">Complete original form data is retained here, including Invoice Group ID and QC history. Restore brings back the same record ID and saved values. Use Clear on one row to permanently clear only that record, or Clear list to clear all.</div>'+(items.length?'<div class="table-wrap"><table><thead><tr><th>Record ID</th><th>Invoice Group ID</th><th>Inward Date</th><th>Invoice Number</th><th>Material Name</th><th>Company</th><th>Last Updated</th><th>Deleted At</th><th>Action</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty">No recently deleted entries.</div>')+'</div>';
}
function dashboard(){
 const t=totals();
 const expiring=state.batches.map(x=>({...x,daysLeft:daysUntilExpiry(x["Expiry Date"])})).filter(x=>x.daysLeft!==null&&x.daysLeft<=30).sort((a,b)=>a.daysLeft-b.daysLeft);
 const expired=expiring.filter(x=>x.daysLeft<0).length;
 const urgent=expiring.filter(x=>x.daysLeft>=0&&x.daysLeft<=7).length;
 const upcoming=expiring.filter(x=>x.daysLeft>7&&x.daysLeft<=30).length;
 const expiryRows=expiring.length?expiring.map(x=>`<tr><td>${escapeHTML(x["Material Name"]||"—")}</td><td>${escapeHTML(x["Batch Number"]||"—")}</td><td>${escapeHTML(x["Expiry Date"]||"—")}</td><td>${escapeHTML(x["Available Quantity"]||"—")} ${escapeHTML(x["Unit"]||"")}</td><td><span class="tag ${x.daysLeft<0?"red":x.daysLeft<=7?"amber":"green"}">${expiryLabel(x.daysLeft)}</span></td></tr>`).join(""):`<tr><td colspan="5">No expiry alerts within the next 30 days.</td></tr>`;
 return `<div class="welcome"><div><div class="eyebrow">WORK OVERVIEW</div><h2>Good day. Here's your QC activity.</h2><div class="muted">Track inward material, inspection, movements and quality issues in one place.</div></div></div>
 <div class="stats">
 ${stat("Total inward quantity",t.inward,"All inward records")}
 ${stat("Total inspected",t.checked,"Inspection entries")}
 ${stat("Defective quantity",t.defect,"Recorded in QC inspections","red")}
 ${stat("Hold quantity",t.hold,"Awaiting / recorded hold","amber")}
 </div>
 ${cloudReady ? `<div class="success-note">Google sign-in active · Firestore cloud sync enabled for your account. Records sync across devices when online.</div>` : `<div class="notice">Google login active, but Firestore connection is not confirmed. Do not enter production records until cloud sync is working.</div>`}
 <div class="module-grid">
 ${tile("＋","Daily Inward & QC Inspection","Invoice, material receipt and QC in one record","inward")}
 ${tile("⇄","Material Movement","MTR, Midmile and WH-to-WH","movement")}
 ${tile("↩","Return Material","Site, O&M and customer returns, replacement and status tracking","returnMaterials")}
 ${tile("⚠","Damage Material","Warehouse damage and vendor damage tracking","damageMaterials")}
 ${tile("◷","Batch & Expiry","MFG, expiry and 30-day watchlist","batches")}
 ${tile("▤","Reports & Appraisal","Monthly summaries and six-month export","reports")}
 ${tile("↺","Activity Log","Created and updated record history","activity")}
 </div>
 <div class="panel"><div class="panel-head"><h3>Expiry alerts</h3><button class="secondary" data-goto="batches">View batches</button></div><div class="stats"><div class="stat"><div class="stat-label">Expired</div><div class="stat-value" style="color:var(--red)">${expired}</div><div class="stat-note">Immediate action</div></div><div class="stat"><div class="stat-label">Due in 7 days</div><div class="stat-value" style="color:var(--amber)">${urgent}</div><div class="stat-note">Urgent watch</div></div><div class="stat"><div class="stat-label">Due in 8–30 days</div><div class="stat-value">${upcoming}</div><div class="stat-note">Upcoming expiry</div></div></div><div class="table-wrap"><table><thead><tr><th>Material</th><th>Batch</th><th>Expiry Date</th><th>Available Qty</th><th>Status</th></tr></thead><tbody>${expiryRows}</tbody></table></div></div>
 ${recentlyDeletedPanel()}<div class="panel"><div class="panel-head"><h3>Recent inward entries</h3><button class="secondary" data-goto="inward">View all</button></div>${tableFor("inward",state.inward.slice(0,5))}</div>`;
}
function stat(label,value,note,tone=""){return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value" ${tone==="red"?'style="color:var(--red)"':tone==="amber"?'style="color:var(--amber)"':""}>${Number(value).toLocaleString("en-IN")}</div><div class="stat-note">${note}</div></div>`;}
function tile(icon,title,desc,page){return `<button class="module-card" data-goto="${page}"><div class="module-icon">${icon}</div><b>${title}</b><small>${desc}</small></button>`;}
function damageFilterOptions(bucket,field){const master=field==="Material Name"?itemNameOptions:[];return [...new Set([...(state[bucket]||[]).map(r=>r[field]||""),...master].filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b))).map(value=>`<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join("");}
function filteredDamageRows(bucket){
 const from=$("#damageDateFrom")?.value||"",to=$("#damageDateTo")?.value||"",material=$("#damageMaterialFilter")?.value||"",type=$("#damageTypeFilter")?.value||"",status=$("#damageStatusFilter")?.value||"",extra=$("#damageExtraFilter")?.value||"",term=($("#damageSearch")?.value||"").trim().toLowerCase();
 if(from&&to&&from>to)return [];
 const extraField=bucket==="warehouseDamage"?"Warehouse Location":"Vendor Name";
 return (state[bucket]||[]).filter(r=>{
  const date=inwardDateKey(r["Date"]),dateMatch=(!from&&!to)||!!date&&(!from||date>=from)&&(!to||date<=to);
  return dateMatch&&(!material||r["Material Name"]===material)&&(!type||r["Damage Type"]===type)&&(!status||r["Damage Status"]===status)&&(!extra||r[extraField]===extra)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term)));
 }).sort((a,b)=>Date.parse(b.createdAt||b.updatedAt||b["Last Updated"]||0)-Date.parse(a.createdAt||a.updatedAt||a["Last Updated"]||0));
}
function damageMaterialPage(){const bucket=currentDamageTab,warehouse=bucket==="warehouseDamage",rows=filteredDamageRows(bucket),extraLabel=warehouse?"Warehouse Location":"Vendor Name",totalQty=rows.reduce((sum,r)=>sum+Number(r["Damage Quantity"]||0),0);return `<div class="welcome"><div><div class="eyebrow">DAMAGE REGISTER</div><h2>Damage Material</h2><div class="muted">Track warehouse-side and vendor-side material damage separately.</div></div><div class="top-actions"><button class="secondary" data-return-sync>↻ Sync Sheet</button><button class="secondary" data-export-kind="${bucket}">↓ Export filtered data</button><button class="primary" data-add="${bucket}">＋ Add ${warehouse?"warehouse":"vendor"} damage</button></div></div><div class="damage-inline-stats"><span class="damage-inline-metric"><small>${warehouse?"Warehouse qty":"Vendor qty"}</small><b id="damageQtyCount">${totalQty}</b></span><span class="damage-inline-metric"><small>Damage entries</small><b id="damageCount">${rows.length}</b></span></div><div class="panel"><div class="toolbar"><button class="${warehouse?"primary":"secondary"}" data-damage-tab="warehouseDamage">Warehouse Damage (${(state.warehouseDamage||[]).length})</button><button class="${!warehouse?"primary":"secondary"}" data-damage-tab="vendorDamage">Vendor Damage (${(state.vendorDamage||[]).length})</button></div><div class="form-grid"><div class="field"><label>From Date</label><input type="date" id="damageDateFrom"></div><div class="field"><label>To Date</label><input type="date" id="damageDateTo"></div><div class="field"><label>Material Name</label><select id="damageMaterialFilter"><option value="">All materials</option>${damageFilterOptions(bucket,"Material Name")}</select></div><div class="field"><label>Damage Type</label><select id="damageTypeFilter"><option value="">All types</option>${damageFilterOptions(bucket,"Damage Type")}</select></div><div class="field"><label>Damage Status</label><select id="damageStatusFilter"><option value="">All statuses</option>${damageFilterOptions(bucket,"Damage Status")}</select></div><div class="field"><label>${extraLabel}</label><select id="damageExtraFilter"><option value="">All ${extraLabel.toLowerCase()}s</option>${damageFilterOptions(bucket,extraLabel)}</select></div><div class="field full"><label>Search damage records</label><input class="search" id="damageSearch" placeholder="Search material, serial / batch, invoice, vendor, reason…"></div></div><div class="toolbar"><span class="tag" id="damageCount">${rows.length} records</span></div><div id="registerTable">${tableFor(bucket,rows)}</div></div>`;}
function refreshDamageRegister(){const rows=filteredDamageRows(currentDamageTab),host=$("#registerTable");if(host)host.innerHTML=tableFor(currentDamageTab,rows);const count=$("#damageCount"),qty=$("#damageQtyCount");if(count)count.textContent=rows.length;if(qty)qty.textContent=rows.reduce((sum,r)=>sum+Number(r["Damage Quantity"]||0),0);}
function movementFilterOptions(field){
 const master=(field==="From Location"||field==="To Location")?warehouseNameOptions:[];
 return [...new Set([...(state.movements||[]).map(r=>r[field]||""),...master].filter(Boolean))]
  .sort((a,b)=>String(a).localeCompare(String(b)))
  .map(value=>'<option value="'+escapeHTML(value)+'">'+escapeHTML(value)+'</option>').join("");
}
function filteredMovementRows(){
 const from=$("#movementDateFrom")?.value||"",to=$("#movementDateTo")?.value||"";
 const fromLoc=$("#movementFromFilter")?.value||"",toLoc=$("#movementToFilter")?.value||"";
 const shipment=$("#movementShipmentFilter")?.value||"",status=$("#movementStatusFilter")?.value||"";
 const term=($("#filterTable")?.value||"").trim().toLowerCase();
 if(from&&to&&from>to)return [];
 return (state.movements||[]).filter(r=>{
  const date=inwardDateKey(r["Movement Date"]||r["Date"]);
  const dateMatch=(!from&&!to)||((!from||date>=from)&&(!to||date<=to));
  const type=r["Shipment Type"]||r["Movement Type"]||"";
  const dispatch=r["Dispatch Status"]||r["Loading Status"]||r["Status"]||"";
  const matches=(!fromLoc||r["From Location"]===fromLoc)&&(!toLoc||r["To Location"]===toLoc)&&(!shipment||type===shipment)&&(!status||dispatch===status);
  const search=!term||Object.values(r).some(value=>String(value??"").toLowerCase().includes(term));
  return dateMatch&&matches&&search;
 }).sort((a,b)=>Date.parse(b.createdAt||b.updatedAt||b["Last Updated"]||0)-Date.parse(a.createdAt||a.updatedAt||a["Last Updated"]||0));
}
function refreshMovementRegister(){
 const rows=filteredMovementRows(),host=$("#registerTable");
 if(host)host.innerHTML=tableFor("movements",rows);
 const count=$("#movementCount");if(count)count.textContent=rows.length+" records";
}
function movementSectionHTML(title,desc,rows){
 return '<div class="welcome"><div><div class="eyebrow">REGISTER</div><h2>'+escapeHTML(title)+'</h2><div class="muted">'+escapeHTML(desc)+'</div></div><div class="top-actions"><button class="secondary" data-export-kind="movements">↓ Export filtered data</button><button class="primary" data-add="movement">＋ Add record</button></div></div>'+
 '<div class="panel inward-filter-panel"><div class="form-grid">'+
 '<div class="field"><label>From Date</label><input type="date" id="movementDateFrom"></div>'+
 '<div class="field"><label>To Date</label><input type="date" id="movementDateTo"></div>'+
 '<div class="field"><label>From Warehouse</label><select id="movementFromFilter"><option value="">All locations</option>'+movementFilterOptions("From Location")+'</select></div>'+
 '<div class="field"><label>To Warehouse</label><select id="movementToFilter"><option value="">All locations</option>'+movementFilterOptions("To Location")+'</select></div>'+
 '<div class="field"><label>Shipment Type</label><select id="movementShipmentFilter"><option value="">All types</option><option>MTR</option><option>Midmile</option><option>WH to WH</option><option>Other</option></select></div>'+
 '<div class="field"><label>Dispatch Status</label><select id="movementStatusFilter"><option value="">All statuses</option><option>Pending</option><option>Loading</option><option>Partially Loaded</option><option>Loaded</option><option>Dispatched</option><option>In Transit</option><option>Partially Received</option><option>Received</option><option>Difference Reported</option></select></div>'+
 '<div class="field full"><label>Search movement records</label><input class="search" id="filterTable" placeholder="Search invoice / MTR, material, vehicle…"></div>'+
 '</div><div class="toolbar"><span class="tag" id="movementCount">'+rows.length+' records</span></div></div>'+
 '<div id="registerTable">'+tableFor("movements",rows)+'</div>';
}
const columns={warehouseDamage:["Damage ID","Date","Material Name","Company / Make","Model / Wattage / Size","Serial Number / Batch Number","Damage Quantity","Unit","Damage Type","Damage Reason / Details","Warehouse Location","Damage Identified At","Reference Invoice / MTR","Vehicle Number","Action Taken","Damage Status","Remarks","Photo / Document Link","Last Updated"],vendorDamage:["Damage ID","Date","Material Name","Company / Make","Model / Wattage / Size","Serial Number / Batch Number","Damage Quantity","Unit","Damage Type","Damage Reason / Details","Vendor Name","Vendor Invoice Number","Invoice Date","Vehicle Number","Received At Warehouse","Replacement / Return Details","Action Taken","Damage Status","Remarks","Photo / Document Link","Last Updated"],inward:["ID","Invoice Group ID","Inward Date","Source Type","Company","Invoice Number","Material Name","Total Quantity","Unit","To Location","Batch Number","Inspection Stage","QC History","Checked Quantity","Accepted Quantity","Reject Qty","Hold Quantity","Last Updated"],movements:["Date","From Location","To Location","Invoice / MTR Number","Material Name","Quantity","Invoice Date","Vehicle Number","Dispatch Status","Remarks","Photo / Document Link","Last Updated","Shipment Type"],elTests:["Date","Warehouse","No. of Module","Defected","Remark","Data Link"],kitting:["Date","Kit Name","Total Qty","Total Bag","Checked","Damage/Defect","Defect Type","Hold","Reject","Remark","Photo/Video"],issues:["ID","Record Date","Material Name","Vendor Name","Category","Quantity","Reason","Return Date","Hold Cleared Date"],batches:["ID","Material Name","Vendor Name","Batch Number","Manufacturing Date","Expiry Date","Available Quantity","Warehouse Location"],returnMaterials:["Return Code","Module Record ID","Return Date","Return From","Site ID","Material Category","Material Name","Company / Make","Wattage","Original Serial Number","Return Quantity","Unit","Return Reason","Condition on Arrival","DRET ID","Replacement Done","Material Replacement Company","Replacement Wattage","Replacement Quantity","Replacement Serial Number","Replacement Unit","Replacement Date","Replacement Approved By","Return Material Status","Hold Reason","Status Updated Date","Remarks","Photo / Document Link","Last Updated"],structureReturns:["Return Code","Return Date","Return From","Site ID","Structure Item","Company / Make","Item Number / Size","Quantity","Unit","Defect Reason","Condition on Arrival","Replacement Done","Replacement Company","Replacement Item / Size","Replacement Quantity","Replacement Unit","Replacement Date","Replacement Approved By","Return Material Status","Hold Reason","Status Updated Date","Remarks","Photo / Document Link","Last Updated","Structure Record ID"],activity:["at","action","kind","recordId","details"]};
function batchExpiryRecords(){
 const rows=[],key=r=>[String(r["Material Name"]||"").trim().toLowerCase(),String(r["Batch Number"]||"").trim().toLowerCase()].join("|"),known=new Set();
 (state.batches||[]).forEach(r=>{const k=key(r);if(String(r["Batch Number"]||"").trim())known.add(k);const inwardMatch=(state.inward||[]).find(x=>key(x)===k),exp=inwardDateKey(r["Expiry Date"]),days=exp?daysUntilExpiry(exp):null;rows.push({...r,"Inward Date":r["Inward Date"]||inwardMatch?.["Inward Date"]||"","Company":r.Company||inwardMatch?.Company||"",sourceType:"BATCH",sourceRecordId:r.id,daysLeft:days,expiryStatus:!exp?"No expiry date":days<0?"Expired":days<=30?"Expiring within 30 days":"OK","Received Quantity":r["Received Quantity"]??"","Available Quantity":r["Available Quantity"]??r["Received Quantity"]??""});});
 (state.inward||[]).forEach(r=>{const mfg=inwardDateKey(r["Manufacturing Date"]),exp=inwardDateKey(r["Expiry Date"]);if(!mfg&&!exp)return;const k=key(r);if(String(r["Batch Number"]||"").trim()&&known.has(k))return;const days=exp?daysUntilExpiry(exp):null;rows.push({...r,sourceType:"INWARD",sourceRecordId:r.id,daysLeft:days,expiryStatus:!exp?"No expiry date":days<0?"Expired":days<=30?"Expiring within 30 days":"OK","Received Quantity":r["Total Quantity"]??"","Available Quantity":r["Total Quantity"]??"","Warehouse Location":r["To Location"]||""});});
 return rows.sort((a,b)=>(a.daysLeft??999999)-(b.daysLeft??999999));
}
function batchExpiryRowsHTML(rows){
 if(!rows.length)return '<tr><td colspan="13" class="empty">No matching records.</td></tr>';
 return rows.map(r=>{const src=r.sourceType==="INWARD"?"Daily Inward":"Batch Register",status=r.daysLeft===null?'<span class="tag">MFG only / No expiry</span>':r.daysLeft<0?'<span class="tag red">Expired '+Math.abs(r.daysLeft)+' day(s) ago</span>':r.daysLeft===0?'<span class="tag amber">Expires today</span>':r.daysLeft<=30?'<span class="tag amber">Expires in '+r.daysLeft+' day(s)</span>':'<span class="tag green">'+r.daysLeft+' day(s) left · OK</span>',kind=r.sourceType==="INWARD"?"inward":"batches";return '<tr><td><input type="checkbox" class="row-select" data-select-record="'+kind+'" data-id="'+escapeHTML(r.sourceRecordId)+'" aria-label="Select record"></td><td>'+escapeHTML(formatDateDisplay(r["Inward Date"]||r.Date)||"—")+'</td><td>'+escapeHTML(r["Material Name"]||"—")+'</td><td>'+escapeHTML(r["Vendor Name"]||r.Company||"—")+'</td><td>'+escapeHTML(r["Batch Number"]||"—")+'</td><td>'+escapeHTML(formatDateDisplay(r["Manufacturing Date"])||"—")+'</td><td>'+escapeHTML(formatDateDisplay(r["Expiry Date"])||"—")+'</td><td>'+status+'</td><td>'+escapeHTML(r["Received Quantity"]||"—")+'</td><td>'+escapeHTML(r["Available Quantity"]||"—")+' '+escapeHTML(r.Unit||"")+'</td><td>'+escapeHTML(r["Warehouse Location"]||r["To Location"]||"—")+'</td><td><span class="tag">'+src+'</span></td><td><button class="secondary small" data-edit="'+kind+'" data-id="'+escapeHTML(r.sourceRecordId)+'">Edit</button></td></tr>';}).join("");
}
function batchExpiryPage(){
 const rows=batchExpiryRecords(),watch=rows.filter(r=>r.daysLeft!==null&&r.daysLeft<=30),expired=watch.filter(r=>r.daysLeft<0).length,near=watch.filter(r=>r.daysLeft>=0).length;
 return '<div class="welcome"><div><div class="eyebrow">BATCH CONTROL</div><h2>Batch & Expiry</h2><div class="muted">Daily Inward se manufacturing / expiry dates wale records automatically yahan dikhte hain.</div></div><div class="top-actions"><button class="secondary" id="downloadBatchExpiry">↓ Download Excel</button><button class="secondary" id="downloadBatchTemplate">↓ Editable Excel</button><label class="primary" for="importBatchExpiry" style="cursor:pointer">↑ Import Updated Excel</label><input id="importBatchExpiry" type="file" accept=".xlsx,.xls" hidden><button class="primary" data-add="batches">＋ Add batch</button></div></div>'+
 '<div class="stats">'+stat("Total tracked batches",rows.length,"Inward + batch register")+stat("Expiring within 30 days",near,"Action required","amber")+stat("Already expired",expired,"Immediate action","red")+stat("Manufacturing date tracked",rows.filter(r=>inwardDateKey(r["Manufacturing Date"])).length,"Records with MFG date")+'</div>'+
 (watch.length?'<div class="notice expiry-alert-banner"><b>Expiry alert:</b> '+watch.length+' batch(es) need attention. '+expired+' already expired; '+near+' due within 30 days.</div>':'<div class="success-note">No batches are expired or due within the next 30 days.</div>')+
 '<div class="panel"><div class="toolbar"><button class="secondary small" data-delete-selected>Delete Selected</button><span class="tag" data-selection-count>0 selected</span><input class="search" id="batchExpirySearch" placeholder="Search material, batch, vendor, location…"><select id="batchExpiryStatus"><option value="">All statuses</option><option>Expired</option><option>Expiring within 30 days</option><option>OK</option><option>No expiry date</option></select><span class="tag">'+rows.length+' records</span></div><div class="table-wrap"><table><thead><tr><th><input type="checkbox" data-select-all aria-label="Select all visible records"></th><th>Inward Date</th><th>Material</th><th>Vendor / Company</th><th>Batch Number</th><th>Manufacturing Date</th><th>Expiry Date</th><th>Remaining Days / Status</th><th>Received Qty</th><th>Available Qty</th><th>Warehouse</th><th>Source</th><th>Action</th></tr></thead><tbody>'+batchExpiryRowsHTML(rows)+'</tbody></table></div></div>'+
 '<div class="muted batch-excel-help">Editable Excel download karein, Source Type aur Source Record ID ko change na karein. Data update karke Import Updated Excel se upload karein.</div>';
}
function exportBatchExpiryExcel(template=false){
 if(!window.XLSX){alert("Excel library load nahi hui. Page refresh karke try karein.");return;}
 const headers=["Source Type","Source Record ID","Material Name","Vendor Name","Batch Number","Manufacturing Date","Expiry Date","Received Quantity","Available Quantity","Unit","Warehouse Location","Inward Item ID","Photo / Label Drive Link","Remark"];
 const rows=batchExpiryRecords().map(r=>[r.sourceType,r.sourceRecordId,r["Material Name"]||"",r["Vendor Name"]||r.Company||"",r["Batch Number"]||"",formatDateDisplay(r["Manufacturing Date"]),formatDateDisplay(r["Expiry Date"]),r["Received Quantity"]??"",r["Available Quantity"]??"",r.Unit||"",r["Warehouse Location"]||r["To Location"]||"",r.sourceType==="INWARD"?r.id:r["Inward Item ID"]||"",r["Photo / Label Drive Link"]||r["Photo / Document Link"]||"",r.Remark||r.Remarks||""]);
 const ws=XLSX.utils.aoa_to_sheet([headers,...rows]);styleExcelWorksheet(ws,0);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Batch Expiry Register");
 const guide=XLSX.utils.aoa_to_sheet([["Batch & Expiry Excel Update Guide"],["Keep Source Type and Source Record ID unchanged."],["Update material, vendor, batch, MFG / expiry dates, quantities, unit, warehouse, photo and remark."],["Date format: DD-MM-YYYY."],["Upload the updated workbook using Import Updated Excel in the portal."],["Existing rows are updated by Source Type + Source Record ID; blank cells are left unchanged."]]);styleExcelWorksheet(guide,0);XLSX.utils.book_append_sheet(wb,guide,"Instructions");XLSX.writeFile(wb,template?"Batch_Expiry_Editable_Update.xlsx":"Batch_Expiry_Report_"+todayISO()+".xlsx");
}
async function importBatchExpiryExcel(file){
 if(!file||!window.XLSX)return;
 try{const wb=XLSX.read(await file.arrayBuffer(),{type:"array"}),ws=wb.Sheets["Batch Expiry Register"]||wb.Sheets[wb.SheetNames[0]],rows=XLSX.utils.sheet_to_json(ws,{defval:"",raw:false});let updated=0,skipped=0;const changedRecords=[],now=new Date().toISOString();
 for(const row of rows){const source=String(row["Source Type"]||"").trim().toUpperCase(),id=String(row["Source Record ID"]||"").trim();if(!id||(source!=="INWARD"&&source!=="BATCH")){skipped++;continue;}const list=source==="INWARD"?state.inward:state.batches,record=list.find(x=>x.id===id);if(!record){skipped++;continue;}
 const put=(k,v)=>{if(v!==""&&v!==null&&v!==undefined)record[k]=v;};put("Material Name",row["Material Name"]);put(source==="INWARD"?"Company":"Vendor Name",row["Vendor Name"]);put("Batch Number",row["Batch Number"]);put("Manufacturing Date",normalizeDateValue(row["Manufacturing Date"]));put("Expiry Date",normalizeDateValue(row["Expiry Date"]));
 if(source==="INWARD"){if(row["Received Quantity"]!=="")record["Total Quantity"]=Number(row["Received Quantity"])||0;put("Unit",row.Unit);put("To Location",row["Warehouse Location"]);put("Photo / Document Link",row["Photo / Label Drive Link"]);put("Remarks",row.Remark);record.updatedAt=now;}
 else{if(row["Received Quantity"]!=="")record["Received Quantity"]=Number(row["Received Quantity"])||0;if(row["Available Quantity"]!=="")record["Available Quantity"]=Number(row["Available Quantity"])||0;put("Unit",row.Unit);put("Warehouse Location",row["Warehouse Location"]);put("Photo / Label Drive Link",row["Photo / Label Drive Link"]);put("Remark",row.Remark);record.updatedAt=now;record["Last Updated"]=now;}
 updated++;changedRecords.push({bucket:source==="INWARD"?"inward":"batches",record});log("UPDATED",source==="INWARD"?"inward":"batches",id,"Batch & Expiry Excel import");}
 if(!updated){alert("Koi matching record update nahi hua. Source Type aur Source Record ID check karein.");return;}
 save();
 if(cloudUser&&cloudReady)Promise.all(changedRecords.map(({bucket,record})=>setDoc(doc(userRecordsRef(),record.id),{bucket,record}))).catch(error=>{showPortalError("Batch import Firebase sync failed",error,"Imported records remain local; cloud retry required");showToast("Cloud Sync Failed","Updated data local app mein saved hai; Firebase sync retry karein.","warning");});
 changedRecords.filter(item=>item.bucket==="inward").forEach(({record})=>syncSheetRecord(record,"inward","upsert",false).catch(error=>showPortalError("Batch import Sheet sync failed",error,"Inward records imported from Excel")));
 render();alert(updated+" record(s) updated. "+skipped+" row(s) skipped.");
 }catch(error){showPortalError("Batch Excel import failed",error,"Batch / register import");alert("Excel import nahi ho paya: "+(error?.message||String(error)));}
}
function tableFor(kind,rows){
 if(!rows.length)return `<div class="empty">No records added yet. Use “Add record” to get started.</div>`;
 const orderedRows=rows.slice().sort((a,b)=>Date.parse(b.createdAt||b.updatedAt||b["Last Updated"]||0)-Date.parse(a.createdAt||a.updatedAt||a["Last Updated"]||0));
 const cols=columns[kind]||Object.keys(orderedRows[0]);
 const canEdit=["inward","movements","elTests","kitting","issues","batches","returnMaterials","structureReturns","warehouseDamage","vendorDamage"].includes(kind);
 const selectionHeader=canEdit?'<th><input type="checkbox" data-select-all aria-label="Select all visible records"></th>':"";
 return `${canEdit?'<div class="bulk-toolbar"><button class="secondary small" data-delete-selected>Delete Selected</button><span class="tag" data-selection-count>0 selected</span></div>':""}<div class="table-wrap${kind==="inward"?" inward-table-wrap":""}"><table><thead><tr>${selectionHeader}${cols.map(c=>`<th>${escapeHTML(c)}</th>`).join("")}${canEdit?"<th>Action</th>":""}</tr></thead><tbody>${orderedRows.map((r,rowIndex)=>`<tr data-record-index="${rowIndex}">${canEdit?`<td><input type="checkbox" class="row-select" data-select-record="${kind}" data-id="${escapeHTML(r.id)}" aria-label="Select record"></td>`:""}${cols.map(c=>`<td>${(c==="Data Link"||c==="Photo/Video")&&/^https?:\/\/\S+$/i.test(String(r[c]||""))?'<a href="'+escapeHTML(r[c])+'" target="_blank" rel="noopener">Open Link</a>':c==="Expiry Date"?expiryCell(r[c]):c==="at"?escapeHTML(formatDateDisplay(r[c],true)):DATE_FIELDS.has(c)?escapeHTML(formatDateDisplay(r[c])):c==="Last Updated"?escapeHTML(formatDateDisplay(r[c],true)):c==="Invoice Group ID"?escapeHTML(r.invoiceGroupId||"—"):c==="QC History"?((r.inspectionHistory||[]).length?escapeHTML((r.inspectionHistory||[]).map(h=>`${formatDateDisplay(h["Inspection Date"])||"date n/a"} – ${(h["Inspection Stage"]||"QC")==="Legacy"?"QC":(h["Inspection Stage"]||"QC")}: ${h["Cumulative Totals"]?.checked??h["Checked Quantity"]??0} checked, ${h["Cumulative Totals"]?.defect??h["Defective Quantity"]??0} rejected`).join(" | ")):"—"):c==="Reject Qty"?escapeHTML(r["Defective Quantity"]??"—"):kind==="returnMaterials"&&["Original Serial Number","Return Reason","Condition on Arrival","Replacement Serial Number"].includes(c)?escapeHTML(r[c]??"—").replace(/\r?\n/g,"<br>"):escapeHTML(r[c]??"—")}</td>`).join("")}${canEdit?`<td><button class="secondary small" data-edit="${kind}" data-id="${escapeHTML(r.id)}">Edit</button> <button class="secondary small" data-delete="${kind}" data-id="${escapeHTML(r.id)}">Delete</button></td>`:""}</tr>`).join("")}</tbody></table></div>`;
}
function expiryCell(date){if(!date)return "—";const days=daysUntilExpiry(date);return `<span class="tag ${days<0?"red":days<=7?"amber":days<=30?"amber":"green"}">${escapeHTML(formatDateDisplay(date))} · ${expiryLabel(days)}</span>`;}
function section(kind,title,desc){const rows=state[kind]||[];if(kind==="movements")return movementSectionHTML(title,desc,filteredMovementRows());if(kind==="inward")return `<div class="welcome"><div><div class="eyebrow">REGISTER</div><h2>${title}</h2><div class="muted">${desc}</div></div><div class="top-actions"><button class="secondary" data-export-kind="inward">↓ Export filtered data</button><button class="primary" data-add="inward">＋ Add record</button></div></div><div class="panel inward-filter-panel"><div class="form-grid"><div class="field"><label>From Date</label><input type="date" id="inwardDateFrom"></div><div class="field"><label>To Date</label><input type="date" id="inwardDateTo"></div><div class="field"><label>Source Type</label><select id="inwardSourceFilter"><option value="">All sources</option><option>Vendor</option><option>Warehouse</option><option>Other</option></select></div><div class="field"><label>Inspection Stage</label><select id="inwardStageFilter"><option value="">All stages</option><option>Sample</option><option>Final</option><option>Re-inspection</option><option>Additional</option></select></div><div class="field"><label>Material Name</label><input id="inwardMaterialSearch" list="itemNameOptions" autocomplete="off" placeholder="Type material name…"></div><div class="field"><label>Company Name</label><input id="inwardCompanySearch" list="companyNameOptions" autocomplete="off" placeholder="Type company name…"></div><div class="field full"><label>Other Search</label><input class="search" id="filterTable" placeholder="Search invoice, vehicle, batch, remarks…"></div></div><div class="toolbar"><span class="tag" id="inwardCount">${rows.length} records</span></div></div><div id="registerTable">${tableFor("inward",rows)}</div>`;return `<div class="welcome"><div><div class="eyebrow">REGISTER</div><h2>${title}</h2><div class="muted">${desc}</div></div><div class="top-actions"><button class="secondary" data-export-kind="${kind}">↓ Export register</button><button class="primary" data-add="${kind}">＋ Add record</button></div></div><div class="toolbar"><input class="search" id="filterTable" placeholder="Search this register…"><span class="tag">${rows.length} records</span></div><div id="registerTable">${tableFor(kind,rows)}</div>`;}
function reports(){const t=totals();const month=todayISO().slice(0,7);return `<div class="welcome"><div><div class="eyebrow">PERFORMANCE</div><h2>Reports & appraisal</h2><div class="muted">Month-wise Excel workbook with separate register tabs.</div></div><button class="secondary" id="exportCsv">↓ Backup all registers (CSV)</button></div><div class="stats">${stat("Inward quantity",t.inward,"Across all dates")}${stat("Inspected quantity",t.checked,"Across all inspections")}${stat("Defective quantity",t.defect,"Across all inspections","red")}${stat("Hold quantity",t.hold,"Across all inspections","amber")}</div><div class="panel"><h3>Monthly Excel report</h3><p class="muted">Select a month. The workbook will contain a summary and separate sheets for inward, QC, movement, issues, batches and activity.</p><div class="toolbar"><label for="reportMonth">Report month</label><input id="reportMonth" type="month" value="${month}"><button class="primary" id="exportMonthlyExcel">↓ Download monthly Excel</button></div><p class="muted" id="reportHint">Only records dated in the selected month will be included.</p></div><div class="panel"><h3>Six-month appraisal checklist</h3><div class="report-grid"><div class="report-tile">01 <b>Inspection volume</b><small>Total checked and accepted quantities</small></div><div class="report-tile">02 <b>Quality findings</b><small>Defects, damage, expiry and rejection reasons</small></div><div class="report-tile">03 <b>Hold resolution</b><small>Hold dates, clearance dates and self-approval trail</small></div><div class="report-tile">04 <b>Vendor performance</b><small>Vendor-wise inward and quality issues</small></div><div class="report-tile">05 <b>Warehouse movement</b><small>MTR, Midmile and WH transfer quantities</small></div><div class="report-tile">06 <b>Returns & replacement</b><small>Returned quantity and replacement follow-up</small></div></div><p class="muted">The monthly workbook is a month-filtered operational report. Six-month appraisal analysis will be added separately.</p></div>`;}
function activity(){return section("activity","Activity history","Record creation and update timestamps. This first prototype logs newly created records.");}
function filteredInwardRows(){
 const from=$("#inwardDateFrom")?.value||"",to=$("#inwardDateTo")?.value||"",source=$("#inwardSourceFilter")?.value||"",stage=$("#inwardStageFilter")?.value||"",term=($("#filterTable")?.value||"").trim().toLowerCase(),material=($("#inwardMaterialSearch")?.value||"").trim().toLowerCase(),company=($("#inwardCompanySearch")?.value||"").trim().toLowerCase();
 if(from&&to&&from>to)return [];
 return (state.inward||[]).filter(r=>{
  const date=inwardDateKey(r["Inward Date"]);
  const dateMatch=(!from&&!to)||!!date&&(!from||date>=from)&&(!to||date<=to);
  const materialMatch=!material||String(r["Material Name"]||"").toLowerCase().includes(material);
  const companyValue=String(r["Company"]||r["Company / Make"]||r["Vendor Name"]||"").toLowerCase();
  const companyMatch=!company||companyValue.includes(company);
  return dateMatch&&(!source||r["Source Type"]===source)&&(!stage||r["Inspection Stage"]===stage)&&materialMatch&&companyMatch&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term)));
 }).sort((a,b)=>Date.parse(b.createdAt||b.updatedAt||0)-Date.parse(a.createdAt||a.updatedAt||0));
}
function refreshInwardRegister(){const rows=filteredInwardRows();const count=$("#inwardCount");if(count)count.textContent=rows.length+" records";const host=$("#registerTable");if(host)host.innerHTML=tableFor("inward",rows);}
function filteredELTestRows(){
 const from=$("#elTestDateFrom")?.value||"",to=$("#elTestDateTo")?.value||"",warehouse=$("#elTestWarehouseFilter")?.value||"",term=($("#elTestSearch")?.value||"").trim().toLowerCase();
 if(from&&to&&from>to)return [];
 return (state.elTests||[]).filter(r=>{const date=inwardDateKey(r["Date"]);const dateMatch=(!from&&!to)||!!date&&(!from||date>=from)&&(!to||date<=to);return dateMatch&&(!warehouse||String(r["Warehouse"]||"")===warehouse)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term)));}).sort((a,b)=>Date.parse(b.updatedAt||b["Last Updated"]||0)-Date.parse(a.updatedAt||a["Last Updated"]||0));
}
function refreshELTestRegister(){const rows=filteredELTestRows(),host=$("#registerTable");if(host)host.innerHTML=tableFor("elTests",rows);const count=$("#elTestCount");if(count)count.textContent=rows.length+" records";}
function filteredKittingRows(){
 const from=$("#kittingDateFrom")?.value||"",to=$("#kittingDateTo")?.value||"",kit=($("#kittingKitFilter")?.value||"").trim().toLowerCase(),defect=$("#kittingDefectFilter")?.value||"",term=($("#kittingSearch")?.value||"").trim().toLowerCase();
 if(from&&to&&from>to)return [];
 return (state.kitting||[]).filter(r=>{const date=inwardDateKey(r.Date);const dateMatch=(!from&&!to)||!!date&&(!from||date>=from)&&(!to||date<=to);return dateMatch&&(!kit||String(r["Kit Name"]||"").toLowerCase().includes(kit))&&(!defect||String(r["Defect Type"]||"")===defect)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term)));}).sort((a,b)=>Date.parse(b.updatedAt||b["Last Updated"]||0)-Date.parse(a.updatedAt||a["Last Updated"]||0));
}
function refreshKittingRegister(){const rows=filteredKittingRows(),host=$("#registerTable");if(host)host.innerHTML=tableFor("kitting",rows);const count=$("#kittingCount");if(count)count.textContent=rows.length+" records";}
function kittingPage(){const rows=filteredKittingRows(),kits=[...new Set([...(state.kitting||[]).map(r=>r["Kit Name"]),...kittingKitNameOptions].map(v=>String(v||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),defects=[...new Set((state.kitting||[]).map(r=>String(r["Defect Type"]||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));return '<div class="welcome"><div><div class="eyebrow">KITTING REGISTER</div><h2>Kitting Item</h2><div class="muted">Track kit-wise quantity, bag count, checking, damage, hold and rejection.</div></div><div class="top-actions"><button class="secondary" data-return-sync>↻ Sync Sheet</button><button class="secondary" data-export-kind="kitting">↓ Export filtered data</button><button class="primary" data-add="kitting">＋ Add Kitting Item</button></div></div><div class="panel inward-filter-panel"><div class="form-grid"><div class="field"><label>From Date</label><input type="date" id="kittingDateFrom"></div><div class="field"><label>To Date</label><input type="date" id="kittingDateTo"></div><div class="field"><label>Kit Name</label><input id="kittingKitFilter" list="kittingKitNameOptions" autocomplete="off" placeholder="All / type kit name"></div><div class="field"><label>Defect Type</label><select id="kittingDefectFilter"><option value="">All defect types</option>'+defects.map(v=>'<option value="'+escapeHTML(v)+'">'+escapeHTML(v)+'</option>').join("")+'</select></div><div class="field full"><label>Search Kitting records</label><input class="search" id="kittingSearch" placeholder="Search kit name, remark, defect…"></div></div><div class="toolbar"><span class="tag" id="kittingCount">'+rows.length+' records</span></div></div><div id="registerTable">'+tableFor("kitting",rows)+'</div>';}

function elTestPage(){const rows=filteredELTestRows(),warehouses=[...new Set([...(state.elTests||[]).map(r=>r.Warehouse),...warehouseNameOptions].filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b)));return '<div class="welcome"><div><div class="eyebrow">TEST REGISTER</div><h2>EL Test</h2><div class="muted">Warehouse-wise module EL test and defect tracking.</div></div><div class="top-actions"><button class="secondary" data-return-sync>↻ Sync Sheet</button><button class="secondary" data-export-kind="elTests">↓ Export filtered data</button><button class="primary" data-add="elTest">＋ Add EL Test</button></div></div><div class="panel inward-filter-panel"><div class="form-grid"><div class="field"><label>From Date</label><input type="date" id="elTestDateFrom"></div><div class="field"><label>To Date</label><input type="date" id="elTestDateTo"></div><div class="field"><label>Warehouse</label><select id="elTestWarehouseFilter"><option value="">All warehouses</option>'+warehouses.map(v=>'<option value="'+escapeHTML(v)+'">'+escapeHTML(v)+'</option>').join("")+'</select></div><div class="field full"><label>Search EL Test records</label><input class="search" id="elTestSearch" placeholder="Search warehouse, module count, defect, remark…"></div></div><div class="toolbar"><span class="tag" id="elTestCount">'+rows.length+' records</span></div></div><div id="registerTable">'+tableFor("elTests",rows)+'</div>';}
function filteredReturnMaterials(){const month=$("#returnMonth")?.value||"",category=$("#returnMaterialCategory")?.value||"",material=$("#returnMaterialName")?.value||"",status=$("#returnStatus")?.value||"",term=($("#returnSearch")?.value||"").trim().toLowerCase();return (state.returnMaterials||[]).filter(r=>(!month||String(r["Return Date"]||"").slice(0,7)===month)&&(!category||category==="Structure"||r["Material Category"]===category)&&(!material||r["Material Name"]===material)&&(!status||r["Return Material Status"]===status)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term))));}
function filteredStructureReturns(){const month=$("#returnMonth")?.value||"",category=$("#returnMaterialCategory")?.value||"",material=$("#returnMaterialName")?.value||"",status=$("#returnStatus")?.value||"",term=($("#returnSearch")?.value||"").trim().toLowerCase();if(category&&category!=="Structure")return [];return (state.structureReturns||[]).filter(r=>(!month||String(r["Return Date"]||"").slice(0,7)===month)&&(!material||String(r["Structure Item"]||"").trim()===material)&&(!status||r["Return Material Status"]===status)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term))));}
function updateReturnMaterialOptions(){const select=$("#returnMaterialName");if(!select)return;const category=$("#returnMaterialCategory")?.value||"",previous=select.value;let names=[];if(category==="Structure")names=[...(state.structureReturns||[]).map(r=>r["Structure Item"])];else if(category)names=[...(state.returnMaterials||[]).filter(r=>r["Material Category"]===category).map(r=>r["Material Name"])];else names=[...(state.returnMaterials||[]).map(r=>r["Material Name"]),...(state.structureReturns||[]).map(r=>r["Structure Item"])];names=[...new Set(names.map(v=>String(v||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));const label=category==="Structure"?"Structure Item":"Material Name";const labelNode=select.closest(".field")?.querySelector("label");if(labelNode)labelNode.textContent=label;select.innerHTML=`<option value="">All ${category==="Structure"?"structure items":"materials"}</option>${names.map(n=>`<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join("")}`;select.value=names.includes(previous)?previous:"";}
function refreshReturnRegister(){const category=$("#returnMaterialCategory")?.value||"",moduleRows=category==="Structure"?[]:filteredReturnMaterials(),structureRows=filteredStructureReturns();const count=category==="Structure"?structureRows.length:category?moduleRows.length:moduleRows.length+structureRows.length;$("#returnCount").textContent=count+" records";const host=$("#returnRegisterTable");if(!host)return;if(category==="Structure"){host.innerHTML=tableFor("structureReturns",structureRows);}else if(category){host.innerHTML=tableFor("returnMaterials",moduleRows);}else{host.innerHTML=`<div class="return-register-section"><h3>Module / Other Material Returns</h3>${tableFor("returnMaterials",moduleRows)}</div><div class="return-register-section" style="margin-top:16px"><h3>Structure Return Register</h3>${tableFor("structureReturns",structureRows)}</div>`;}}
function returnMaterialPage(){const rows=state.returnMaterials||[];return `<div class="welcome"><div><div class="eyebrow">RETURN REGISTER</div><h2>Return Material</h2><div class="muted">Track site, O&M and customer returns, replacement details, approvals and final material status.</div></div><div class="top-actions"><button class="secondary" data-return-sync>↻ Sync Sheet</button><button class="secondary" data-export-kind="returnMaterials">↓ Export register</button><button class="primary" data-add="returnMaterials">＋ Add return material</button></div></div><div class="panel"><div class="form-grid"><div class="field"><label>Month</label><input id="returnMonth" type="month"></div><div class="field"><label>Material Category</label><select id="returnMaterialCategory"><option value="">All categories</option><option>Module</option><option>Structure</option><option>Cable</option><option>Earthing</option><option>Electrical</option><option>Other</option></select></div><div class="field"><label>Material Name</label><select id="returnMaterialName"><option value="">All materials</option>${[...new Set(rows.map(r=>String(r["Material Name"]||"").trim()).filter(Boolean))].sort().map(n=>`<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join("")}</select></div><div class="field"><label>Return Material Status</label><select id="returnStatus"><option value="">All statuses</option><option>Fresh</option><option>Scrap</option><option>O&amp;M Warehouse</option><option>Hold</option></select></div><div class="field full"><label>Search return records</label><input id="returnSearch" placeholder="Search Return Code, Site ID, serial number, material, DRET ID…"></div></div><div class="toolbar"><span class="tag" id="returnCount">${rows.length+(state.structureReturns||[]).length} records</span></div><div id="returnRegisterTable"><div class="return-register-section"><h3>Module / Other Material Returns</h3>${tableFor("returnMaterials",rows)}</div><div class="return-register-section" style="margin-top:16px"><h3>Structure Return Register</h3>${tableFor("structureReturns",state.structureReturns||[])}</div></div></div>`;}
let lastRenderedPage = null;
let filterPanelOpen=false,filterPanelPage="";
function currentFilterIds(){
 return currentPage==="inward"?["inwardDateFrom","inwardDateTo","inwardSourceFilter","inwardStageFilter","inwardMaterialSearch","inwardCompanySearch","filterTable"]:
 currentPage==="movement"?["movementDateFrom","movementDateTo","movementFromFilter","movementToFilter","movementShipmentFilter","movementStatusFilter","filterTable"]:
 currentPage==="damageMaterials"?["damageDateFrom","damageDateTo","damageMaterialFilter","damageTypeFilter","damageStatusFilter","damageExtraFilter","damageSearch"]:
 currentPage==="returnMaterials"?["returnMonth","returnMaterialCategory","returnMaterialName","returnStatus","returnSearch"]:currentPage==="elTest"?["elTestDateFrom","elTestDateTo","elTestWarehouseFilter","elTestSearch"]:currentPage==="kitting"?["kittingDateFrom","kittingDateTo","kittingKitFilter","kittingDefectFilter","kittingSearch"]:[];
}
function hasActiveFilters(){
 return currentFilterIds().some(id=>{const el=$("#"+CSS.escape(id));return !!el&&String(el.value||"").trim()!=="";});
}
function updateFilterTools(){
 const anchor=$("#pageContent .filter-anchor"),button=anchor?.querySelector(".filter-toggle"),clear=anchor?.querySelector(".filter-clear");
 const active=hasActiveFilters();
 if(button){button.classList.toggle("is-active",active);button.textContent=filterPanelOpen?"✕ Hide Filters":active?"⌕ Filters • Active":"⌕ Filters";}
 if(clear)clear.hidden=!active;
}
function refreshCurrentFilteredResults(){
 if(currentPage==="inward")refreshInwardRegister();
 else if(currentPage==="movement")refreshMovementRegister();
 else if(currentPage==="damageMaterials")refreshDamageRegister();
 else if(currentPage==="returnMaterials")refreshReturnRegister();
 else if(currentPage==="elTest")refreshELTestRegister();
 else if(currentPage==="kitting")refreshKittingRegister();
 updateFilterTools();
}
function applyCurrentFilters(){
 refreshCurrentFilteredResults();
 filterPanelOpen=false;
 const panel=$("#pageContent .filter-popover");if(panel)panel.hidden=true;
 updateFilterTools();
}
function clearCurrentFilters(){
 currentFilterIds().forEach(id=>{const el=$("#"+CSS.escape(id));if(el)el.value="";});
 applyCurrentFilters();
}
function setupCompactFilterPanel(){
 let panel=$("#pageContent .inward-filter-panel"),fields=null,count=null;
 if(panel){
  fields=panel.querySelector(".form-grid");count=panel.querySelector("#inwardCount,#movementCount,#elTestCount,#kittingCount");
 }else if(currentPage==="damageMaterials"||currentPage==="returnMaterials"){
  const container=$("#pageContent .panel");fields=container?.querySelector(".form-grid");
  count=container?.querySelector("#damageCount,#returnCount");
  if(container&&fields){
   panel=document.createElement("div");panel.className="panel filter-popover";
   const tabs=container.querySelector("[data-damage-tab]")?.closest(".toolbar");
   if(tabs)tabs.after(panel);else container.insertBefore(panel,fields);
   panel.append(fields);
   if(currentPage!=="damageMaterials"){const countBar=document.createElement("div");countBar.className="toolbar";if(count){count.remove();countBar.append(count);}panel.append(countBar);}
  }
 }
 if(!panel||!fields)return;
 if(filterPanelPage!==currentPage){filterPanelPage=currentPage;filterPanelOpen=false;}
 const anchor=document.createElement("div");anchor.className="filter-anchor";
 const row=document.createElement("div");row.className="filter-tools";
 const button=document.createElement("button");button.type="button";button.className="secondary small filter-toggle";button.textContent=filterPanelOpen?"✕ Hide Filters":"⌕ Filters";
 const clear=document.createElement("button");clear.type="button";clear.className="secondary small filter-clear";clear.textContent="Clear Filter";clear.hidden=!hasActiveFilters();clear.addEventListener("click",clearCurrentFilters);
 if(currentPage==="damageMaterials"){const metrics=$("#pageContent .damage-inline-stats");if(metrics)row.appendChild(metrics);}else if(count)row.appendChild(count);
 button.addEventListener("click",()=>{filterPanelOpen=!filterPanelOpen;panel.hidden=!filterPanelOpen;updateFilterTools();});
 row.prepend(button);row.appendChild(clear);
 if(currentPage==="damageMaterials"){const bulk=$("#pageContent #registerTable .bulk-toolbar");if(bulk)row.appendChild(bulk);}
 const toolbar=panel.querySelector(".toolbar")||panel;
 let apply=panel.querySelector(".filter-apply");
 if(!apply){apply=document.createElement("button");apply.type="button";apply.className="primary small filter-apply";apply.textContent="Apply Filters";apply.addEventListener("click",()=>applyCurrentFilters());toolbar.appendChild(apply);}
 panel.classList.add("filter-popover");
 panel.parentNode.insertBefore(anchor,panel);
 anchor.append(row,panel);
 panel.hidden=!filterPanelOpen;
 updateFilterTools();
 panel.querySelectorAll('input[type="date"]').forEach(input=>{
  const field=input.closest(".field");
  field?.addEventListener("click",()=>{
   if(typeof input.showPicker==="function"){try{input.showPicker();}catch(_){}}
  });
 });
}
function render(){
 const samePage = lastRenderedPage === currentPage;
 const activeFilterDate=document.activeElement?.matches?.('.filter-anchor input[type="date"]');
 if(samePage&&activeFilterDate)return;
 const preservedControls = samePage ? [...$("#pageContent").querySelectorAll("input,select,textarea")].map((el,index)=>({
  id:el.id||"",name:el.name||"",index,value:el.value,checked:el.checked,type:el.type
 })) : [];
 const preservedTableScroll = samePage ? [...$("#pageContent").querySelectorAll(".table-wrap")].map((el,index)=>({index,left:el.scrollLeft,top:el.scrollTop})) : [];
 const preservedSelections = samePage ? new Set([...$("#pageContent").querySelectorAll('input[data-select-record]:checked')].map(el=>el.dataset.selectRecord+":"+el.dataset.id)) : new Set();
 document.querySelector(".app-shell")?.classList.toggle("return-material-page",currentPage==="returnMaterials");
  document.querySelector(".app-shell")?.classList.toggle("damage-material-page",currentPage==="damageMaterials");
 $("#pageTitle").textContent=pageNames[currentPage];
 const content=currentPage==="dashboard"?dashboard():currentPage==="reports"?reports():currentPage==="activity"?activity():({
 inward:()=>section("inward","Daily Inward & QC Inspection","Enter invoice, vendor, each material, received quantity and its QC inspection together. Sample, final and re-inspection history stays linked to the same material record."),
 movement:()=>section("movements","Material movement","Track MTR, Midmile and warehouse-to-warehouse transfers."),
 kitting:()=>kittingPage(),
 elTest:()=>elTestPage(),
 issues:()=>section("issues","Reject / hold / return","Track QC rejection, damage, expiry, hold clearance, return and approval details."),
 returnMaterials:()=>returnMaterialPage(),
 damageMaterials:()=>damageMaterialPage(),
 batches:()=>batchExpiryPage()
}[currentPage]||dashboard)();
 $("#pageContent").innerHTML=content;
  setupCompactFilterPanel();
 if(samePage) preservedTableScroll.forEach(saved=>{const el=$("#pageContent").querySelectorAll(".table-wrap")[saved.index];if(el){el.scrollLeft=saved.left;el.scrollTop=saved.top;}});
 if(samePage) preservedControls.forEach(saved=>{
  let el=saved.id?$("#"+CSS.escape(saved.id)):null;
  if(!el&&saved.name)el=[...$("#pageContent").querySelectorAll("[name]")].filter(node=>node.name===saved.name)[saved.index]||null;
  if(!el)return;
  if(el.tagName==="SELECT"&&![...el.options].some(option=>option.value===saved.value))return;
  if(el.type==="checkbox"||el.type==="radio")el.checked=saved.checked;
  else el.value=saved.value;
 });
 if(samePage&&["inward","movement","damageMaterials","returnMaterials","elTest","kitting"].includes(currentPage))refreshCurrentFilteredResults();
 if(samePage){const boxes=[...$("#pageContent").querySelectorAll('input[data-select-record]')];boxes.forEach(cb=>cb.checked=preservedSelections.has(cb.dataset.selectRecord+":"+cb.dataset.id));$("#pageContent").querySelectorAll(".table-wrap").forEach(table=>{const rows=[...table.querySelectorAll('input[data-select-record]')],all=table.querySelector("[data-select-all]");if(all){all.checked=rows.length>0&&rows.every(cb=>cb.checked);all.indeterminate=rows.some(cb=>cb.checked)&&!all.checked;}});$("#pageContent").querySelectorAll("[data-selection-count]").forEach(el=>{const panel=el.closest(".panel")||$("#pageContent");el.textContent=panel.querySelectorAll('input[data-select-record]:checked').length+" selected";});}
 lastRenderedPage=currentPage;
 $$(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===currentPage));
}
function inwardFieldHTML(label,type,extra,name,value=""){
 const req=extra===true,opts=Array.isArray(extra)?extra:[];
 const safe=escapeHTML(value??"");
 let input=type==="textarea"?`<textarea name="${name}" ${req?"required":""}>${safe}</textarea>`:type==="select"?`<select name="${name}" ${req?"required":""}><option value="">Select…</option>${opts.map(o=>`<option ${String(value)===o?"selected":""}>${o}</option>`).join("")}</select>`:`<input name="${name}" type="${type}" ${type==="date"?"":""} ${label==="Material Name"?"list=\"itemNameOptions\" autocomplete=\"off\"":""} value="${type==="date"?(normalizeDateValue(value)||(label==="Inward Date"?todayISO():"")):safe}" ${req?"required":""}>`;
 const displayLabel=label==="Vendor Name"?"Vendor / Sending Warehouse":label;
 return `<div class="field ${type==="textarea"?"full":""}"><label>${displayLabel}${req?" *":""}</label>${input}</div>`;
}
const inwardCommonFields=["Inward Date","Source Type","Company","Invoice Number","Invoice Date","From Location","To Location","Photo / Document Link","Vehicle Number","Remarks"];
const inwardItemFields=schemas.inward.filter(([label])=>!inwardCommonFields.includes(label));
function renderInwardItem(index,record=null){
 const hasPriorQC=Boolean(record&&((record.inspectionHistory||[]).length||Number(record["Checked Quantity"]||0)>0||Number(record["Accepted Quantity"]||0)>0||Number(record["Defective Quantity"]||0)>0||Number(record["Hold Quantity"]||0)>0));
 const vals=record?{...record,"Inspection Stage":"","QC Quantity Update Type":"Cumulative Total (includes previous inspections)","Checked Quantity":"","Accepted Quantity":"","Reject Qty":"","Hold Quantity":"","Defect / Hold Reason":"","Action Taken":""}:{};
 const fields=inwardItemFields.filter(([label])=>label!=="QC Quantity Update Type"||hasPriorQC);
 return `<div class="panel inward-material-card" data-material-index="${index}" style="margin-top:14px">
  <div class="panel-head"><h3>Material ${index+1}</h3>${index?'<button type="button" class="secondary small" data-remove-material>Remove</button>':""}</div>
  <div class="form-grid">${fields.map(([label,type,extra])=>inwardFieldHTML(label,type,extra,`item${index}_${label}`,vals[label]??"")).join("")}</div>
 </div>`;
}
document.getElementById("entryDialog")?.addEventListener("keydown",event=>{
 if(event.key==="Enter"&&event.target instanceof HTMLSelectElement){event.preventDefault();try{event.target.showPicker();}catch(_){event.target.focus();event.target.click();}return;}
 if(event.key==="Enter"&&event.target instanceof HTMLElement&&!event.target.matches("textarea,button,select,[type=submit]")){event.preventDefault();return;}
 if(event.key!=="ArrowDown"&&event.key!=="ArrowUp")return;
 const target=event.target;
 if(target instanceof HTMLElement&&(target.matches("input,textarea,select,[contenteditable='true']")||target.closest("[contenteditable='true']")))return;
 const scroller=document.getElementById("dialogFields");
 if(!scroller)return;
 event.preventDefault();
 scroller.scrollBy({top:event.key==="ArrowDown"?72:-72,behavior:"auto"});
});
function openInwardForm(record=null){
 currentKind="inward";editingRecordId=record?.id||null;
 $("#dialogTitle").textContent=record?"Edit inward & QC record":"New invoice – Inward & QC";
 const common=record||{};
 $("#entryDialog").classList.add("inward-qc-dialog");
 $("#entryDialog .dialog-head .eyebrow").textContent="INWARD & QUALITY CONTROL";
 $("#dialogFields").innerHTML=`
  <div class="panel inward-common-panel"><div class="panel-head"><h3>Invoice & inward details</h3><span class="muted">Shared details for this invoice</span></div><div class="form-grid">${inwardCommonFields.map(label=>{const def=schemas.inward.find(x=>x[0]===label);return inwardFieldHTML(label,def[1],def[2],label,common[label]??(label==="Inward Date"?todayISO():""));}).join("")}</div></div>
  <div id="inwardMaterials">${renderInwardItem(0,record)}</div>
  <div class="toolbar inward-add-toolbar"><button type="button" class="secondary" id="addInwardMaterial">＋ Add another material</button><span class="muted">Add each material separately. Quantity and QC details are recorded per material.</span></div>`;
 $("#saveRecord").textContent=record?"Update record":"Save invoice & materials";
 $("#entryDialog").showModal();
}
const returnCommonFields=["Return Code","Return Date","Return From","Site ID","Material Category","Material Name","Company / Make","Wattage","Return Quantity","Unit","DRET ID","Photo / Document Link"];
const returnModuleFields=["Original Serial Number","Return Reason","Condition on Arrival","Return Material Status","Hold Reason","Replacement Done","Material Replacement Company","Replacement Wattage","Replacement Quantity","Replacement Serial Number","Replacement Unit","Replacement Date","Replacement Approved By","Remarks"];
function returnFieldHTML(label,value="",required=false,extraClass=""){
 const def=schemas.returnMaterials.find(x=>x[0]===label)||[label,"text"],type=def[1],opts=Array.isArray(def[2])?def[2]:[],safe=escapeHTML(value??"");
 let input="";
 if(type==="textarea")input='<textarea name="'+label+'" '+(required?"required":"")+'>'+safe+'</textarea>';
 else if(type==="select")input='<select name="'+label+'" '+(required?"required":"")+'><option value="">Select…</option>'+opts.map(o=>'<option value="'+escapeHTML(o)+'" '+(String(value)===o?"selected":"")+'>'+escapeHTML(o)+'</option>').join("")+'</select>';
 else input='<input name="'+label+'" type="'+type+'" '+(type==="date"?"":"")+' value="'+(type==="date"?(normalizeDateValue(value)||todayISO()):safe)+'" '+(required?"required":"")+'>';
 return '<div class="field '+(type==="textarea"?"full ":"")+(extraClass||"")+'"><label>'+label+(required?" *":"")+'</label>'+input+'</div>';
}
function returnModuleCard(index,record={}){
 const yes=record["Replacement Done"]==="Yes",hold=record["Return Material Status"]==="Hold";
 return '<section class="return-module-card"><div class="return-module-title"><b>Module / Item '+(index+1)+'</b><span>Module details</span></div>'+
 '<div class="return-module-grid"><div class="return-serial-field">'+returnFieldHTML("Original Serial Number",record["Original Serial Number"]??"")+'</div>'+
 returnFieldHTML("Return Reason",record["Return Reason"]??"",true)+
 returnFieldHTML("Condition on Arrival",record["Condition on Arrival"]??"")+
 returnFieldHTML("Return Material Status",record["Return Material Status"]??"")+
 returnFieldHTML("Replacement Done",record["Replacement Done"]??"")+'</div>'+
 '<div class="return-hold-fields" '+(hold?"":"hidden")+'>'+returnFieldHTML("Hold Reason",record["Hold Reason"]??"",hold)+'</div>'+
 '<div class="return-replacement-fields" '+(yes?"":"hidden")+'><div class="return-module-grid">'+
 returnFieldHTML("Material Replacement Company",record["Material Replacement Company"]??"")+
 returnFieldHTML("Replacement Wattage",record["Replacement Wattage"]??"")+
 returnFieldHTML("Replacement Quantity",record["Replacement Quantity"]??"")+
 returnFieldHTML("Replacement Serial Number",record["Replacement Serial Number"]??"")+
 returnFieldHTML("Replacement Unit",record["Replacement Unit"]??"")+
 returnFieldHTML("Replacement Date",record["Replacement Date"]??"")+
 returnFieldHTML("Replacement Approved By",record["Replacement Approved By"]??"")+
 '</div></div><div class="return-module-remarks">'+returnFieldHTML("Remarks",record["Remarks"]??"")+'</div></section>';
}
function openReturnMaterialForm(record=null){
 currentKind="returnMaterials";editingRecordId=record?.id||null;
 $("#dialogTitle").textContent=record?(record["Material Category"]==="Structure"?"Edit structure return group":"Edit module record"):"New return material";
 const common=record||{},isIndividual=!!(record?.["Module Record ID"]||record?.id?.includes("-M"));
 $("#dialogFields").innerHTML='<section class="return-common-panel"><div class="return-section-heading"><b>Return details</b><span>Common information</span></div><div class="return-common-grid">'+
 returnCommonFields.map((k,index)=>returnFieldHTML(k,common[k]??(k==="Return Date"?todayISO():k==="Return Quantity"?"1":""),["Return Date","Material Name","Return Quantity"].includes(k),k==="Material Category"?"return-category-selector":index>4?"return-after-category":"")).join("")+
 '<div class="field"><label>Individual module details?</label><select name="Individual Mode" id="returnIndividualMode"><option value="No" '+(!isIndividual?"selected":"")+'>No – combined entry</option><option value="Yes" '+(isIndividual?"selected":"")+'>Yes – module-wise entry</option></select></div></div></section><div id="returnModuleRows"></div>';
 const code=$('[name="Return Code"]');code.value=record?.["Return Code"]||uid("RET");code.readOnly=true;
 $("#saveRecord").textContent=record?"Update module record":"Save return material";
 renderReturnModuleRows(record?[record]:[]);
 $("#entryDialog").showModal();
}
function renderReturnModuleRows(existingRows=null){
 const host=$("#returnModuleRows");if(!host)return;const category=$('[name="Material Category"]')?.value||"";
 const previous=existingRows||[...host.querySelectorAll(".return-module-card,.structure-group-card")].map(card=>{const v={};card.querySelectorAll("[name]").forEach(el=>v[el.name]=el.value);return v;});
 const grid=$(".return-common-grid"),hasCategory=!!category;
 if(host)host.hidden=!hasCategory;
 if(grid)grid.querySelectorAll(".field").forEach((f,index)=>{const label=(f.querySelector("label")?.textContent||"").replace(/\s*\*\s*$/,"").trim(),isAfterCategory=index>4,isModuleOnly=["Individual module details?","Material Name","Company / Make","Wattage","Return Quantity","Unit","DRET ID"].includes(label),hide=(!hasCategory&&isAfterCategory)||(category==="Structure"&&isModuleOnly)||(category!=="Module"&&label==="Individual module details?");f.hidden=hide;const c=f.querySelector("input,select,textarea");if(c&&["Return Date","Material Name","Return Quantity"].includes(label))c.required=!hide;});
 if(!hasCategory){host.innerHTML="";return;}
 if(category==="Structure"){const old=previous.length?previous:[{}];host.innerHTML='<section class="return-common-panel"><div class="return-section-heading"><b>Structure Return Groups</b><span>Same item aur same defect ko ek group mein rakhein. Defect alag ho to naya group add karein.</span></div><div id="structureGroupList">'+old.map((r,i)=>renderStructureGroupCard(i,r)).join("")+'</div><button type="button" class="secondary" id="addStructureGroup">＋ Add Item Group</button></section>';return;}
 const individual=category==="Module"&&($('[name="Individual Mode"]')?.value==="Yes"),qty=individual?Math.min(500,Math.max(1,Number($('[name="Return Quantity"]').value)||1)):1;
 host.innerHTML=(category==="Module"?'<div class="field"><label>Individual module details?</label><select name="Individual Mode" id="returnIndividualMode"><option value="No" '+(!individual?"selected":"")+'>No – combined entry</option><option value="Yes" '+(individual?"selected":"")+'>Yes – module-wise entry</option></select></div>':"")+Array.from({length:qty},(_,i)=>returnModuleCard(i,previous[i]||{})).join("");
 host.querySelectorAll(".return-serial-field").forEach(el=>{el.hidden=category!=="Module";const input=el.querySelector("input,textarea");if(input)input.required=category==="Module";});
}
function renderStructureGroupCard(i,r={}){
 const opts=["Column","Rafter","Purline","LA Stand","Jointer","Bracing","Other"],item=r["Structure Item"]||"";
 const selected=item?(opts.includes(item)?item:"Other"):"",other=selected==="Other"&&item!=="Other"?item:"",yes=r["Replacement Done"]==="Yes",hold=r["Return Material Status"]==="Hold";
 return '<section class="return-module-card structure-group-card" data-structure-group="'+i+'"><div class="return-module-title"><b>Item Group '+(i+1)+'</b><button type="button" class="secondary small" data-remove-structure-group="'+i+'">Remove Group</button></div><div class="return-module-grid">'+
 '<div class="field"><label>Structure Item *</label><select name="Structure Item '+i+'" required><option value="">Select item…</option>'+opts.map(x=>'<option '+(selected===x?"selected":"")+'>'+x+'</option>').join("")+'</select></div>'+
 '<div class="field structure-other-field" '+(selected==="Other"?"":"hidden")+'><label>Other Item Name *</label><input name="Structure Other '+i+'" value="'+escapeHTML(other)+'" '+(selected==="Other"?"required":"")+'></div>'+
 '<div class="field"><label>Company / Make</label><input name="Structure Company '+i+'" value="'+escapeHTML(r["Company / Make"]||"")+'"></div>'+
 '<div class="field"><label>Item Number / Size</label><input name="Structure Size '+i+'" value="'+escapeHTML(r["Item Number / Size"]||"")+'" placeholder="e.g. 1620 / 1820"></div>'+
 '<div class="field"><label>Return Quantity *</label><input type="number" min="1" name="Structure Qty '+i+'" value="'+escapeHTML(r["Return Quantity"]??r.Quantity??"1")+'" required></div>'+
 '<div class="field"><label>Unit</label><select name="Structure Unit '+i+'">'+["Pcs","Nos","Set"].map(x=>'<option '+((r.Unit||"Pcs")===x?"selected":"")+'>'+x+'</option>').join("")+'</select></div>'+
 '<div class="field full"><label>Defect Reason *</label><textarea name="Structure Defect '+i+'" required>'+escapeHTML(r["Defect Reason"]||"")+'</textarea></div>'+
 '<div class="field full"><label>Condition on Arrival</label><textarea name="Structure Condition '+i+'">'+escapeHTML(r["Condition on Arrival"]||"")+'</textarea></div>'+
 '<div class="field"><label>Replacement Done</label><select name="Structure Replacement Done '+i+'"><option '+(!yes?"selected":"")+' value="No">No</option><option '+(yes?"selected":"")+' value="Yes">Yes</option><option '+(r["Replacement Done"]==="Pending"?"selected":"")+' value="Pending">Pending</option></select></div>'+
 '<div class="structure-replacement-fields" '+(yes?"":"hidden")+'><div class="structure-replacement-heading"><b>Replacement Details</b><span>Replacement ki information yahan alag fill karein</span></div><div class="return-module-grid"><div class="field"><label>Replacement Company</label><input name="Structure Replacement Company '+i+'" value="'+escapeHTML(r["Replacement Company"]||"")+'"></div><div class="field"><label>Replacement Item / Size</label><input name="Structure Replacement Item '+i+'" value="'+escapeHTML(r["Replacement Item / Size"]||"")+'"></div><div class="field"><label>Replacement Quantity</label><input type="number" min="0" name="Structure Replacement Qty '+i+'" value="'+escapeHTML(r["Replacement Quantity"]||"")+'"></div><div class="field"><label>Replacement Unit</label><input name="Structure Replacement Unit '+i+'" value="'+escapeHTML(r["Replacement Unit"]||"Pcs")+'"></div><div class="field"><label>Replacement Date</label><input name="Structure Replacement Date '+i+'" value="'+escapeHTML(formatDateDisplay(r["Replacement Date"]||""))+'" placeholder="DD-MM-YYYY"></div><div class="field"><label>Replacement Approved By</label><input name="Structure Replacement Approved '+i+'" value="'+escapeHTML(r["Replacement Approved By"]||"")+'"></div></div></div>'+
 '<div class="field"><label>Return Material Status</label><select name="Structure Status '+i+'">'+["Fresh","Scrap","O&M Warehouse","Hold"].map(x=>'<option '+((r["Return Material Status"]||"Fresh")===x?"selected":"")+'>'+x+'</option>').join("")+'</select></div>'+
 '<div class="field structure-hold-field" '+(hold?"":"hidden")+'><label>Hold Reason *</label><textarea name="Structure Hold Reason '+i+'" '+(hold?"required":"")+'>'+escapeHTML(r["Hold Reason"]||"")+'</textarea></div>'+
 '<div class="field"><label>Status Updated Date</label><input name="Structure Status Date '+i+'" value="'+escapeHTML(formatDateDisplay(r["Status Updated Date"]||todayISO()))+'" placeholder="DD-MM-YYYY"></div><div class="field full"><label>Remarks</label><textarea name="Structure Remarks '+i+'">'+escapeHTML(r.Remarks||"")+'</textarea></div></div></section>';
}
async function saveStructureReturnForm(form){
 if(!form.reportValidity())return;const common={};["Return Code","Return Date","Return From","Site ID","Material Category","Photo / Document Link"].forEach(k=>common[k]=form.elements.namedItem(k)?.value||"");
 const cards=[...form.querySelectorAll(".structure-group-card")],records=[],now=new Date().toISOString();if(!cards.length){alert("Add at least one Structure Item Group.");return;}
 for(const card of cards){const i=card.dataset.structureGroup,get=n=>card.querySelector('[name="'+n+'"]')?.value?.trim()||"",chosen=get("Structure Item "+i),item=chosen==="Other"?get("Structure Other "+i):chosen,qty=Number(get("Structure Qty "+i)),status=get("Structure Status "+i),replacement=get("Structure Replacement Done "+i);
  if(!item||qty<1){alert("Har group mein item name aur valid quantity required hai.");return;}if(!get("Structure Defect "+i)){alert("Har group ka Defect Reason bharna zaroori hai.");return;}if(status==="Hold"&&!get("Structure Hold Reason "+i)){alert("Hold status ke liye Hold Reason bharna zaroori hai.");return;}
  const id=uid("STR");records.push({...common,"Structure Item":item,"Company / Make":get("Structure Company "+i),"Item Number / Size":get("Structure Size "+i),"Return Quantity":qty,"Quantity":qty,"Unit":get("Structure Unit "+i),"Defect Reason":get("Structure Defect "+i),"Condition on Arrival":get("Structure Condition "+i),"Replacement Done":replacement,"Replacement Company":replacement==="Yes"?get("Structure Replacement Company "+i):"","Replacement Item / Size":replacement==="Yes"?get("Structure Replacement Item "+i):"","Replacement Quantity":replacement==="Yes"?get("Structure Replacement Qty "+i):"","Replacement Unit":replacement==="Yes"?get("Structure Replacement Unit "+i):"","Replacement Date":replacement==="Yes"?normalizeDateValue(get("Structure Replacement Date "+i)):"","Replacement Approved By":replacement==="Yes"?get("Structure Replacement Approved "+i):"","Return Material Status":status,"Hold Reason":status==="Hold"?get("Structure Hold Reason "+i):"","Status Updated Date":normalizeDateValue(get("Structure Status Date "+i))||todayISO(),"Remarks":get("Structure Remarks "+i),"Last Updated":now,id,"Structure Record ID":id,createdAt:now,updatedAt:now});
 }
 if(editingRecordId){const index=state.structureReturns.findIndex(r=>r.id===editingRecordId);if(index<0){alert("Structure record nahi mila. Refresh karke try karein.");return;}const previous=state.structureReturns[index];records[0]={...previous,...records[0],id:editingRecordId,"Structure Record ID":previous["Structure Record ID"]||editingRecordId,createdAt:previous.createdAt||now};state.structureReturns[index]=records[0];log("UPDATED","structureReturns",editingRecordId,records[0]["Structure Item"]||"Structure");}
 else records.forEach(r=>{state.structureReturns.unshift(r);log("CREATED","structureReturns",r.id,r["Structure Item"]||"Structure");});
 await finishRecordSave(records,"structureReturns","structureReturns");
}
async function saveReturnMaterialForm(form){
 if($('[name="Material Category"]')?.value==="Structure"){await saveStructureReturnForm(form);return;}
 if(!form.reportValidity())return;
 const data={};for(const [key,value] of new FormData(form).entries())data[key]=DATE_FIELDS.has(key)?normalizeDateValue(value):String(value).trim();
 const individual=data["Individual Mode"]==="Yes",qty=individual?Math.min(500,Math.max(1,Number(data["Return Quantity"])||1)):1,cards=[...$("#returnModuleRows").querySelectorAll(".return-module-card")];
 if(cards.length!==qty){alert("Return Quantity aur module detail rows match nahi kar rahe. Quantity check karein.");return;}
 const common={};returnCommonFields.forEach(k=>common[k]=data[k]??"");const now=new Date().toISOString(),records=[];
 cards.forEach((card,index)=>{
  const detail={};card.querySelectorAll("[name]").forEach(el=>detail[el.name]=DATE_FIELDS.has(el.name)?normalizeDateValue(el.value):String(el.value||"").trim());
  const id=editingRecordId||(individual?common["Return Code"]+"-M"+String(index+1).padStart(2,"0"):uid("RETROW")),previous=(state.returnMaterials||[]).find(x=>x.id===id);
  const record={...(previous||{}),...common,...detail,id,"Module Record ID":id,"Return Code":common["Return Code"],"Return Quantity":individual?"1":common["Return Quantity"],"Status Updated Date":detail["Status Updated Date"]||todayISO(),"Last Updated":now,createdAt:previous?.createdAt||now,updatedAt:now};
  if(detail["Return Material Status"]!=="Hold")record["Hold Reason"]="";
  if(detail["Replacement Done"]!=="Yes")["Material Replacement Company","Replacement Wattage","Replacement Quantity","Replacement Serial Number","Replacement Unit","Replacement Date","Replacement Approved By"].forEach(k=>record[k]="");
  records.push(record);
 });
 if(editingRecordId){const index=state.returnMaterials.findIndex(x=>x.id===editingRecordId);if(index<0){alert("Record not found. Refresh karke dobara try karein.");return;}state.returnMaterials[index]=records[0];log("UPDATED","returnMaterials",records[0].id,records[0]["Material Name"]||"");}
 else records.forEach(record=>{state.returnMaterials.unshift(record);log("CREATED","returnMaterials",record.id,record["Material Name"]||"");});
 await finishRecordSave(records,"returnMaterials","returnMaterials");
}
function openForm(kind, record=null){
 if(kind==="inward"){openInwardForm(record);return;}
 $("#entryDialog").classList.remove("inward-qc-dialog");$("#entryDialog .dialog-head .eyebrow").textContent="NEW RECORD";
 if(kind==="returnMaterials"){openReturnMaterialForm(record);return;}
 currentKind=kind;editingRecordId=record?.id||null;const schema=schemas[kind];if(!schema)return;
 $("#dialogTitle").textContent=record?"Edit record":({movement:"New material movement",elTest:"New EL Test entry",kitting:"New Kitting Item entry",issues:"New quality issue / hold / return",batches:"Add batch details",warehouseDamage:"New warehouse damage entry",vendorDamage:"New vendor damage entry"})[kind];
 const returnLineHints={
  "Original Serial Number":"Har module ka serial number alag line mein likhein. Example: MOD-001, next line MOD-002.",
  "Return Reason":"Serial Number ke same order mein har module ka reason alag line mein likhein.",
  "Condition on Arrival":"Serial Number ke same order mein condition likhein. Example: Defective, Scratch, Damaged.",
  "Replacement Serial Number":"Replacement serial numbers bhi module-wise, same order mein alag lines mein likhein."
 };
 $("#dialogFields").innerHTML=schema.map(([label,type,extra])=>{
 let req=extra===true||extra==="damageMaterials", opts=extra==="damageMaterials"?damageMaterialOptions():Array.isArray(extra)?extra:[];
 const hint=kind==="returnMaterials"?(returnLineHints[label]||""):"";
 let input=type==="textarea"?'<textarea name="'+label+'" '+(hint?'placeholder="Enter one module per line" ':"")+(req?"required":"")+'></textarea>':type==="select"?'<select name="'+label+'" '+(req?"required":"")+'><option value="">Select…</option>'+opts.map(o=>'<option>'+o+'</option>').join("")+'</select>':'<input name="'+label+'" type="'+type+'" '+(type==="date"?"":"")+' '+(req?"required":"")+'>';
 if(kind==="kitting"&&label==="Kit Name")input='<input name="Kit Name" type="text" list="kittingKitNameOptions" autocomplete="off" required placeholder="Select or type kit name">';
 if(kind==="movement"&&(label==="From Location"||label==="To Location"))input='<input name="'+label+'" type="text" list="warehouseNameOptions" required placeholder="Select or type warehouse">';
 if((kind==="warehouseDamage"||kind==="vendorDamage")&&label==="Material Name")input='<input name="Material Name" type="text" list="itemNameOptions" required placeholder="Select or type material name">';
 return '<div class="field '+(type==="textarea"?"full":"")+'"><label>'+label+(req?" *":"")+'</label>'+input+(hint?'<div class="muted">'+hint+'</div>':"")+'</div>';
 }).join("");
 if(record){for(const [key,value] of Object.entries(record)){const field=$('[name="'+CSS.escape(key)+'"]');if(field)field.value=DATE_FIELDS.has(key)?normalizeDateValue(value):value??"";}}
 $("#dialogFields").querySelectorAll('input[type="date"]').forEach(input=>{if(!input.value)input.value=todayISO();});
 if(kind==="returnMaterials"){$('[name="Return Code"]').value=uid("RET");$('[name="Return Date"]').value=formatDateDisplay(todayISO());$('[name="Status Updated Date"]').value=formatDateDisplay(todayISO());$('[name="Last Updated"]').value=new Date().toISOString();}
 if(kind==="returnMaterials"){$('[name="Return Code"]').readOnly=true;$('[name="Last Updated"]').readOnly=true;}
 ensureMasterDatalists();
 const materialInput=$('[name="Material Name"]');if(materialInput instanceof HTMLInputElement)materialInput.setAttribute("list","itemNameOptions");
 ["From Location","To Location"].forEach(name=>{const input=$('[name="'+name+'"]');if(input instanceof HTMLInputElement)input.setAttribute("list","warehouseNameOptions");});
 $("#saveRecord").textContent=record?"Update record":"Save record";
 $("#entryDialog").showModal();
}
async function saveInwardForm(form){
 if(!form.reportValidity())return;
 const formData=new FormData(form),common={};
 for(const label of inwardCommonFields)common[label]=DATE_FIELDS.has(label)?normalizeDateValue(formData.get(label)||""):String(formData.get(label)||"").trim();
 const items=[];
 for(const [name,value] of formData.entries()){
  const match=name.match(/^item(\d+)_(.+)$/);
  if(!match)continue;
  const idx=Number(match[1]);items[idx]??={};items[idx][match[2]]=DATE_FIELDS.has(match[2])?normalizeDateValue(value):String(value??"").trim();
 }
 const validItems=items.filter(x=>x&&String(x["Material Name"]||"").trim());
 if(!validItems.length){alert("Kam se kam ek Material Name bharna zaroori hai.");return;}
 for(const item of validItems){
  const stage=String(item["Inspection Stage"]||"").trim();
  if(stage){
   const checked=Number(item["Checked Quantity"]||0),accepted=Number(item["Accepted Quantity"]||0),defect=Number(item["Reject Qty"]||0),hold=Number(item["Hold Quantity"]||0);
   if(checked<=0){alert("QC stage ke liye Checked Quantity 0 se zyada honi chahiye.");return;}
   if(accepted+defect+hold>checked){alert("Accepted + Defective + Hold quantity cannot exceed Checked Quantity.");return;}
   const priorRecord=editingRecordId?state.inward.find(x=>x.id===editingRecordId):null;
   const oldHistory=priorRecord?.inspectionHistory||[];
   const oldTotals=oldHistory.length?(oldHistory[oldHistory.length-1]["Cumulative Totals"]||{checked:Number(priorRecord["Checked Quantity"]||0)}):{checked:Number(priorRecord?.["Checked Quantity"]||0)};
   const mode=item["QC Quantity Update Type"]||"Cumulative Total (includes previous inspections)";
   const projected=mode.startsWith("Additional")?oldTotals.checked+checked:checked;
   const received=Number(priorRecord?.["Total Quantity"]||common["Total Quantity"]||0);
   if(received&&projected>received){alert("Cumulative Checked Quantity inward Total Quantity se zyada nahi ho sakti.");return;}
  }
 }
 if(editingRecordId&&validItems.length!==1){alert("Existing record edit karte waqt ek hi material rakhein. Multiple materials ke liye naya invoice entry banayein.");return;}
 const now=new Date().toISOString();
 const previousEditing=editingRecordId?state.inward.find(x=>x.id===editingRecordId):null;
 const invoiceGroupId=previousEditing?.invoiceGroupId||uid("INV");
 const records=validItems.map(item=>{
  const id=editingRecordId||uid("INW");
  const previous=editingRecordId?state.inward.find(x=>x.id===editingRecordId):null;
  const history=[...(previous?.inspectionHistory||[])];
  const record={...(previous||{}),...common,...item,id,invoiceGroupId,updatedAt:now,createdAt:previous?.createdAt||now,inspectionHistory:history,"Record Type":"INWARD","Date":common["Inward Date"]||"","Invoice / MTR Number":common["Invoice Number"]||""};
  const stage=String(item["Inspection Stage"]||"").trim();
  if(stage){
   const mode=item["QC Quantity Update Type"]||"Cumulative Total (includes previous inspections)";
   const entered={checked:Number(item["Checked Quantity"]||0),accepted:Number(item["Accepted Quantity"]||0),defect:Number(item["Reject Qty"]||0),hold:Number(item["Hold Quantity"]||0)};
   const prior=history.length?history[history.length-1]["Cumulative Totals"]||{checked:Number(previous?.["Checked Quantity"]||0),accepted:Number(previous?.["Accepted Quantity"]||0),defect:Number(previous?.["Defective Quantity"]||0),hold:Number(previous?.["Hold Quantity"]||0)}:{checked:0,accepted:0,defect:0,hold:0};
   const cumulative=mode.startsWith("Additional")?{checked:prior.checked+entered.checked,accepted:prior.accepted+entered.accepted,defect:prior.defect+entered.defect,hold:prior.hold+entered.hold}:entered;
   
   record["Checked Quantity"]=cumulative.checked;record["Accepted Quantity"]=cumulative.accepted;record["Defective Quantity"]=cumulative.defect;record["Hold Quantity"]=cumulative.hold;
   record["Inspection Stage"]=stage;record["Defect / Hold Reason"]=item["Defect / Hold Reason"]||"";record["Action Taken"]=item["Action Taken"]||"";
   history.push({id:uid("QC"),"Inspection Date":todayISO(),"Inspection Stage":stage,"Quantity Update Type":mode,"Entered Checked Quantity":entered.checked,"Entered Accepted Quantity":entered.accepted,"Entered Defective Quantity":entered.defect,"Entered Hold Quantity":entered.hold,"Checked Quantity":cumulative.checked,"Accepted Quantity":cumulative.accepted,"Defective Quantity":cumulative.defect,"Hold Quantity":cumulative.hold,"Cumulative Totals":cumulative,"Defect / Hold Reason":item["Defect / Hold Reason"]||"","Action Taken":item["Action Taken"]||"",createdAt:now});
  } else if(previous){for(const k of ["Checked Quantity","Accepted Quantity","Defective Quantity","Hold Quantity"])record[k]=previous[k]||0;}
  return record;
 });
 for(const record of records){
  const duplicate=state.inward.find(x=>x.id!==record.id&&String(x["Company"]||"").trim().toLowerCase()===common["Company"].toLowerCase()&&String(x["Invoice Number"]||"").trim().toLowerCase()===common["Invoice Number"].toLowerCase()&&String(x["Material Name"]||"").trim().toLowerCase()===String(record["Material Name"]||"").trim().toLowerCase());
  if(duplicate){alert("Same Company + Invoice + Material record pehle se hai: "+record["Material Name"]);return;}
 }
 if(editingRecordId){
  const i=state.inward.findIndex(x=>x.id===editingRecordId);if(i<0){alert("Record nahi mila. Refresh karke try karein.");return;}
  state.inward[i]=records[0];log("UPDATED","inward",records[0].id,records[0]["Material Name"]+" "+common["Invoice Number"]);
 }else{
  for(const record of records){state.inward.unshift(record);log("CREATED","inward",record.id,record["Material Name"]+" "+common["Invoice Number"]);}
 }
 await finishRecordSave(records,"inward","inward");
}
async function saveForm(e){
 if(e.submitter?.value==="cancel"){e.preventDefault();$("#entryDialog").close();editingRecordId=null;return;}
 e.preventDefault();
 const form=$("#entryForm");
 if(currentKind==="inward"){await saveInwardForm(form);return;}
 if(currentKind==="returnMaterials"){await saveReturnMaterialForm(form);return;}
 if(!form.reportValidity())return;
 const data=Object.fromEntries(new FormData(form).entries());
 for(const [key,value] of Object.entries(data)){if(DATE_FIELDS.has(key))data[key]=normalizeDateValue(value);}
 if(currentKind==="movement")data.Date=data["Movement Date"];
 if(currentKind==="warehouseDamage"||currentKind==="vendorDamage"){saveDamageMaterialOption(data["Material Name"]);data["Damage ID"]=editingRecordId||uid(currentKind==="warehouseDamage"?"DMG-WH":"DMG-VEN");}
 const bucket=currentKind==="movement"?"movements":currentKind==="elTest"?"elTests":currentKind;
 const normalized=value=>String(value??"").trim().toLowerCase();
 let savedRecord=null;
 const duplicate=(state[bucket]||[]).find(existing=>{
  if(existing.id===editingRecordId)return false;
  if(currentKind==="movement")return data["Invoice / MTR Number"]&&normalized(existing["Invoice / MTR Number"]||existing["MTR Number"]||existing["Invoice Number"]||existing["Challan Number"])===normalized(data["Invoice / MTR Number"])&&normalized(existing["Material Name"])===normalized(data["Material Name"])&&normalized(existing["Shipment Type"]||existing["Movement Type"])===normalized(data["Shipment Type"]);
  if(currentKind==="batches")return normalized(existing["Batch Number"])===normalized(data["Batch Number"])&&normalized(existing["Material Name"])===normalized(data["Material Name"])&&normalized(existing["Vendor Name"])===normalized(data["Vendor Name"]);
  return false;
 });
 if(duplicate){alert("Possible duplicate record found. Check the existing register.");return;}
 if(editingRecordId){
  const index=state[bucket].findIndex(x=>x.id===editingRecordId);
  if(index<0){alert("Record not found. Refresh the page and try again.");return;}
  const previous=state[bucket][index],updated={...previous,...data,updatedAt:new Date().toISOString()};
  if(bucket==="returnMaterials"||bucket==="movements"||bucket==="elTests"||bucket==="kitting"||bucket==="warehouseDamage"||bucket==="vendorDamage"){updated["Last Updated"]=updated.updatedAt;if(bucket==="warehouseDamage"||bucket==="vendorDamage")updated["Damage ID"]=previous["Damage ID"]||previous.id;}
  state[bucket][index]=updated;savedRecord=updated;
  log("UPDATED",bucket,updated.id,data["Material Name"]||"");
 }else{
  const prefix={movement:"MOV",elTest:"ELT",kitting:"KIT",issues:"ISS",batches:"BAT",returnMaterials:"RET",warehouseDamage:"DMG-WH",vendorDamage:"DMG-VEN"}[currentKind];
  const now=new Date().toISOString();
  const returnCode=bucket==="returnMaterials"?(data["Return Code"]||uid("RET")):"";
  const record={id:bucket==="returnMaterials"?returnCode:(bucket==="warehouseDamage"||bucket==="vendorDamage"?data["Damage ID"]:uid(prefix)),...data,...(bucket==="returnMaterials"?{"Return Code":returnCode,"Last Updated":now}:bucket==="movements"||bucket==="kitting"||bucket==="warehouseDamage"||bucket==="vendorDamage"?{"Last Updated":now}:{}),createdAt:now,updatedAt:now};
  if(bucket==="warehouseDamage"||bucket==="vendorDamage")record["Damage ID"]=record.id;
  state[bucket].unshift(record);savedRecord=record;
  log("CREATED",bucket,record.id,data["Material Name"]||"");
 }
 await finishRecordSave([savedRecord],bucket,["movements","elTests","kitting","returnMaterials","warehouseDamage","vendorDamage"].includes(bucket)?bucket:null);
}
function monthOfRecord(bucket,record){
 const field={inward:"Inward Date",inspections:"Inspection Date",movements:"Movement Date",elTests:"Date",issues:"Record Date",batches:"Manufacturing Date",returnMaterials:"Return Date",warehouseDamage:"Date",vendorDamage:"Date"}[bucket];
 const date=field?(record[field]||(bucket==="batches"?record["Expiry Date"]:"")):record.at;
 return String(date||"").slice(0,7);
}
function styleExcelWorksheet(ws,headerRow=0){
 const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:""});
 const width=Math.max(0,...rows.map(row=>row.length));
 ws["!cols"]=Array.from({length:width},(_,col)=>{
  const longest=Math.max(10,...rows.map(row=>String(row[col]??"").replace(/\n/g," ").length));
  return {wch:Math.min(Math.max(longest+2,12),46)};
 });
 for(let col=0;col<width;col++){
  const address=XLSX.utils.encode_cell({r:headerRow,c:col});
  if(!ws[address])continue;
  ws[address].s={fill:{patternType:"solid",fgColor:{rgb:"EAF1F7"}},font:{bold:true,color:{rgb:"000000"}},alignment:{vertical:"center",horizontal:"left",wrapText:true},border:{bottom:{style:"thin",color:{rgb:"C8D4DF"}}}};
 }
 ws["!rows"]=ws["!rows"]||[];
 ws["!rows"][headerRow]={hpt:30};
 ws["!freeze"]={xSplit:0,ySplit:headerRow+1,topLeftCell:"A"+(headerRow+2),activePane:"bottomLeft",state:"frozen"};
 if(width>0&&rows.length>headerRow){
  ws["!autofilter"]={ref:`A${headerRow+1}:${XLSX.utils.encode_col(width-1)}${rows.length}`};
 }
}
function exportMonthlyExcel(){
 const month=$("#reportMonth")?.value;
 if(!month){alert("Please select report month.");return;}
 if(!window.XLSX){alert("Excel library load nahi hui. Internet check karke page refresh karein.");return;}
 const kinds=["inward","movements","elTests","issues","batches","returnMaterials","warehouseDamage","vendorDamage","activity"];
 const labels={inward:"Daily Inward & QC",movements:"Material Movement",issues:"Reject Hold Return",batches:"Batch Expiry",returnMaterials:"Return Material",warehouseDamage:"Warehouse Damage",vendorDamage:"Vendor Damage",activity:"Activity Log"};
 const filtered=Object.fromEntries(kinds.map(k=>[k,(state[k]||[]).filter(r=>monthOfRecord(k,r)===month)]));
 const wb=XLSX.utils.book_new();
 const combinedQC=filtered.inward.flatMap(r=>(r.inspectionHistory||[]).filter(h=>String(h["Inspection Date"]||"").slice(0,7)===month));
 const summary=[
  ["QC WAREHOUSE PORTAL - MONTHLY REPORT"],["Report Month",month],["Generated On",new Date().toLocaleString("en-IN")],[],
  ["Register","Records","Quantity Total"],
  ["Material Inward",filtered.inward.length,filtered.inward.reduce((n,r)=>n+Number(r["Total Quantity"]||0),0)],
  ["QC Inspection Stages",combinedQC.length,combinedQC.reduce((n,r)=>n+Number(r["Checked Quantity"]||0),0)],
  ["Material Movement",filtered.movements.length,filtered.movements.reduce((n,r)=>n+Number(r["Dispatch Quantity"]||0),0)],
  ["Reject / Hold / Return",filtered.issues.length,filtered.issues.reduce((n,r)=>n+Number(r["Quantity"]||0),0)],
  ["Batch & Expiry",filtered.batches.length,filtered.batches.reduce((n,r)=>n+Number(r["Available Quantity"]||0),0)],
  ["Activity Log",filtered.activity.length,""]
 ];
 const summaryWs=XLSX.utils.aoa_to_sheet(summary);styleExcelWorksheet(summaryWs,4);XLSX.utils.book_append_sheet(wb,summaryWs,"Summary");
 for(const k of kinds){
  const rows=filtered[k];
  const data=rows.length?rows.map(r=>Object.fromEntries(Object.entries(r).map(([key,value])=>[key,DATE_FIELDS.has(key)?formatDateDisplay(value):key==="Last Updated"||key==="at"?formatDateDisplay(value,true):value]))): [{Note:"No records for selected month"}];
  const ws=XLSX.utils.json_to_sheet(data);
  styleExcelWorksheet(ws,0);
  XLSX.utils.book_append_sheet(wb,ws,labels[k].slice(0,31));
 }
 XLSX.writeFile(wb,`QC_Monthly_Report_${month}.xlsx`);
}
function exportRegisterExcel(kind){
 const downloadCsv=(headers,rows,filename)=>{
  const csv=[headers.map(k=>JSON.stringify(String(k))).join(","),...rows.map(row=>headers.map(k=>JSON.stringify(String(row[k]??""))).join(","))].join("\r\n");
  const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename.replace(/\.xlsx$/i,".csv");document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 try{
  let sourceRows=state[kind]||[];
  if(kind==="inward"){
   sourceRows=filteredInwardRows();
   if(!sourceRows.length){alert("Filter ke according export karne ke liye koi record nahi hai.");return;}
   const headers=Object.keys(sheetRecord(sourceRows[0],"inward"));
   const matrix=[headers,...sourceRows.map(record=>{const mapped=sheetRecord(record,"inward");return headers.map(key=>key==="Last Updated"?formatDateDisplay(mapped[key],true):["Date","Invoice Date","Manufacturing Date","Expiry Date"].includes(key)?formatDateDisplay(mapped[key]):mapped[key]??"");})];
   const filename="QC_Daily_Inward_Filtered_"+todayISO()+".xlsx";
   if(!window.XLSX){downloadCsv(headers,matrix.slice(1).map(row=>Object.fromEntries(headers.map((key,i)=>[key,row[i]]))),filename);alert("Excel library load nahi hui, filtered data CSV mein download kiya gaya hai.");return;}
   const ws=window.XLSX.utils.aoa_to_sheet(matrix);
   styleExcelWorksheet(ws,0);
   const wb=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(wb,ws,"QC Daily Inward");
   window.XLSX.writeFile(wb,filename);return;
  }
  if(!window.XLSX){alert("Excel library load nahi hui. Internet check karke page refresh karein.");return;}
  // Export exactly the rows currently visible in the register table.
  if(kind==="returnMaterials"&&$("#returnMaterialCategory")?.value==="Structure"){
   kind="structureReturns";
   const filteredRows=filteredStructureReturns();
   const visibleRows=[...document.querySelectorAll("#returnRegisterTable tbody tr:not([hidden])")];
   sourceRows=visibleRows.map(row=>filteredRows[Number(row.dataset.recordIndex)]).filter(Boolean);
  }else if(kind==="returnMaterials"){
   const filteredRows=filteredReturnMaterials();
   const visibleRows=[...document.querySelectorAll("#returnRegisterTable tbody tr:not([hidden])")];
   sourceRows=visibleRows.map(row=>filteredRows[Number(row.dataset.recordIndex)]).filter(Boolean);
  }else if(kind==="movements"){
   const filteredRows=filteredMovementRows();
   const visibleRows=[...document.querySelectorAll("#registerTable tbody tr:not([hidden])")];
   sourceRows=visibleRows.map(row=>filteredRows[Number(row.dataset.recordIndex)]).filter(Boolean);
  }else if(kind==="warehouseDamage"||kind==="vendorDamage"){
   const filteredRows=filteredDamageRows(kind);
   const visibleRows=[...document.querySelectorAll("#registerTable tbody tr:not([hidden])")];
   sourceRows=visibleRows.map(row=>filteredRows[Number(row.dataset.recordIndex)]).filter(Boolean);
  }else{
   const visibleRows=[...document.querySelectorAll("#registerTable tbody tr:not([hidden])")];
   sourceRows=visibleRows.map(row=>sourceRows[Number(row.dataset.recordIndex)]).filter(Boolean);
  }
  if(!sourceRows.length){alert("Filter ke according export karne ke liye koi record nahi hai.");return;}
  const headers=columns[kind]||Object.keys(sourceRows[0]);
  const displayValue=(record,key)=>{
   if(key==="Invoice Group ID")return record.invoiceGroupId||"—";
   if(key==="QC History")return (record.inspectionHistory||[]).map(h=>String(formatDateDisplay(h["Inspection Date"])||"date n/a")+" – "+((h["Inspection Stage"]||"QC")==="Legacy"?"QC":(h["Inspection Stage"]||"QC"))+": "+(h["Cumulative Totals"]?.checked??h["Checked Quantity"]??0)+" checked, "+(h["Cumulative Totals"]?.defect??h["Defective Quantity"]??0)+" rejected").join(" | ");
   if(key==="Reject Qty")return record["Defective Quantity"]??"";
   if(key==="Last Updated"||key==="at")return formatDateDisplay(record[key],true);
   if(DATE_FIELDS.has(key))return formatDateDisplay(record[key]);
   return record[key]??"";
  };
  const matrix=[headers,...sourceRows.map(record=>headers.map(key=>displayValue(record,key)))];
  const ws=window.XLSX.utils.aoa_to_sheet(matrix);
  styleExcelWorksheet(ws,0);
  const wb=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(wb,ws,(pageNames[kind]||kind).slice(0,31));
  window.XLSX.writeFile(wb,"QC_"+kind+"_Filtered_"+todayISO()+".xlsx");
 }catch(error){
  showPortalError("Filtered export failed",error,"Excel export of current filtered rows");
  alert("Export nahi ho paya. Error: "+(error?.message||String(error)));
 }
}
function exportCsv(selectedKind=null){
 if(selectedKind){exportRegisterExcel(selectedKind);return;}
 const kinds=["inward","movements","kitting","issues","batches","returnMaterials","warehouseDamage","vendorDamage","activity"];const rows=[];
 for(const k of kinds){for(const r of state[k]){const formatted=Object.fromEntries(Object.entries(r).map(([key,value])=>[key,DATE_FIELDS.has(key)?formatDateDisplay(value):key==="Last Updated"||key==="at"?formatDateDisplay(value,true):value]));rows.push({Register:k,...formatted});}}
 if(!rows.length){alert("No data to export yet.");return;}
 const keys=[...new Set(rows.flatMap(Object.keys))];
 const csv=[keys.join(","),...rows.map(r=>keys.map(k=>"\""+String(r[k]??"").replace(/"/g,'""')+"\"").join(","))].join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));a.download="QC_Master_Backup_"+todayISO()+".csv";a.click();URL.revokeObjectURL(a.href);
}
async function moveSingleRecordToRecentlyDeleted(bucket,id){
 if(!cloudUser||!cloudReady){showToast("Cloud not ready","Wait for Firebase sync before deleting. No record was changed.","warning");return;}
 const record=(state[bucket]||[]).find(item=>item.id===id);if(!record)return;
 const entry={id:uid("DEL"),originalId:id,bucket,record,deletedAt:new Date().toISOString(),source:"Portal"};
 // Save the full recovery copy to Firestore before attempting any active-record delete.
 try{await setDoc(doc(userRecordsRef(),entry.id),{bucket:"deletedRecords",record:entry});}
 catch(error){console.error("Delete cancelled because recovery copy could not be saved:",error);showToast("Delete not completed","Recovery copy could not be saved. The active record was kept unchanged.","warning");return;}
 state.deletedRecords=[entry,...(state.deletedRecords||[])];
 state[bucket]=state[bucket].filter(item=>item.id!==id);
 log("DELETED",bucket,id,record["Material Name"]||record["Vendor Name"]||"Record");
 localStorage.setItem(storeKey,JSON.stringify(state));render();
 try{
  // Keep the complete recovery copy first. Only then remove the active database
  // document and verify the matching Google Sheet row is gone.
  await deleteDoc(doc(userRecordsRef(),id));
  if(SHEET_TWO_WAY_BUCKETS.includes(bucket))await syncSheetRecord({id},bucket,"delete",true);
  showToast("Moved to Recently Deleted","Original record removed from Firebase and Google Sheet. Full original data is saved for Restore.");
 }catch(error){
  console.error("Delete cleanup is incomplete; recovery copy remains safe:",error);
  showToast("Delete needs retry","The recovery copy is saved in Recently Deleted, but Firebase/Google Sheet cleanup was not fully verified: "+(error?.message||error),"warning");
 }
}
async function clearRecentlyDeletedRecord(deletedId){
 const entry=(state.deletedRecords||[]).find(item=>item.id===deletedId);
 if(!entry||entry.purged||!entry.bucket||!entry.originalId)return;
 if(isProtectedBaselineRecord(entry.bucket,entry.originalId)){showToast("Protected record","This confirmed baseline record cannot be cleared.","warning");return;}
 if(!cloudUser||!cloudReady){showToast("Cloud not ready","Sign in and wait for cloud sync before clearing. No record was changed.","warning");return;}
 if(!confirm("Record "+entry.originalId+" ko Recently Deleted se permanently clear karna hai? Iska original Google Sheet row aur Firebase record delete hoga. Restore ke liye saved form data available nahi rahega."))return;
 const button=$('[data-clear-deleted="'+CSS.escape(deletedId)+'"]');
 if(button){button.disabled=true;button.textContent="Clearing…";}
 try{
  const originalId=String(entry.originalId||entry.record?.id||"").trim();
  if(!originalId)throw new Error("Original Record ID is missing.");
  await deleteDoc(doc(userRecordsRef(),originalId));
  if(SHEET_TWO_WAY_BUCKETS.includes(entry.bucket))await syncSheetRecord({id:originalId},entry.bucket,"delete",true);
  const marker={...entry,source:"Portal",record:null,purged:true,purgedAt:new Date().toISOString()};
  await setDoc(doc(userRecordsRef(),entry.id),{bucket:"deletedRecords",record:marker});
  state.deletedRecords=(state.deletedRecords||[]).map(item=>item.id===entry.id?marker:item);
  localStorage.setItem(storeKey,JSON.stringify(state));
  render();
  showToast("Record permanently cleared",originalId+" removed from Firebase and Google Sheet; remaining Recently Deleted records were not changed.");
 }catch(error){
  console.error("Individual permanent clear incomplete; backup retained:",error);
  if(button?.isConnected){button.disabled=false;button.textContent="Clear";}
  showToast("Clear needs retry","Record backup is retained because Firebase/Google Sheet deletion was not fully verified: "+(error?.message||error),"warning");
 }
}
async function clearRecentlyDeletedRecords(){
 const entries=(state.deletedRecords||[]).filter(item=>item.bucket&&item.originalId&&!item.purged&&!isProtectedBaselineRecord(item.bucket,item.originalId));
 if(!entries.length)return;
 if(!cloudUser||!cloudReady){showToast("Cloud not ready","Sign in and wait for cloud sync before clearing. No record was changed.","warning");return;}
 if(!confirm(entries.length+" deleted/recovered record(s) permanently delete karne hain? Inke original rows Google Sheet aur Firebase se delete honge. Active records jinka deletion marker nahi hai, unhe touch nahi kiya jayega. Restore ke liye data available nahi rahega."))return;
 const button=$("[data-clear-recently-deleted]");if(button){button.disabled=true;button.textContent="Verifying deletes…";}
 const completed=[],failures=[];
 for(const entry of entries){
  const originalId=String(entry.originalId||entry.record?.id||"").trim();
  try{
   if(!originalId||!entry.bucket)throw new Error("Original Record ID or register bucket is missing.");
   await deleteDoc(doc(userRecordsRef(),originalId));
   if(SHEET_TWO_WAY_BUCKETS.includes(entry.bucket))await syncSheetRecord({id:originalId},entry.bucket,"delete",true);
   const marker={...entry,source:"Portal",record:null,purged:true,purgedAt:new Date().toISOString()};
   await setDoc(doc(userRecordsRef(),entry.id),{bucket:"deletedRecords",record:marker});
   completed.push(marker);
  }catch(error){failures.push({entry,error});console.error("Permanent delete could not be fully verified:",entry.bucket,originalId,error);}
 }
 if(completed.length){
  const completedMap=new Map(completed.map(item=>[item.id,item]));
  state.deletedRecords=(state.deletedRecords||[]).map(item=>completedMap.get(item.id)||item);
  localStorage.setItem(storeKey,JSON.stringify(state));
 }
 if(button?.isConnected){button.disabled=false;button.textContent="Clear list";}
 render();
 if(failures.length){
  const details=failures.map(({entry,error})=>(entry.originalId||entry.id)+": "+(error?.message||String(error))).join("; ");
  showToast("Some deletes need retry",completed.length+" permanently deleted; "+failures.length+" retained because deletion was not fully verified. "+details,"warning");
 }else showToast("Recently Deleted cleared",completed.length+" original record(s) deleted and Sheet absence verified. Hidden sync markers prevent old rows from returning.");
}
async function restoreDeletedRecord(deletedId){
 const entry=(state.deletedRecords||[]).find(item=>item.id===deletedId);if(!entry?.record||!entry.bucket)return;
 if(!cloudUser||!cloudReady){showToast("Cloud not ready","Wait for Firebase sync before restoring this record.","warning");return;}
 if((state[entry.bucket]||[]).some(record=>record.id===entry.originalId)){showToast("Already restored","This record is already in the register.","warning");return;}
 // Restore the exact saved payload and original ID; do not generate a new ID
 // or alter original fields such as Invoice Group ID / Last Updated.
 const record={...entry.record,id:entry.originalId};
 try{
  await setDoc(doc(userRecordsRef(),record.id),{bucket:entry.bucket,record});
  if(SHEET_TWO_WAY_BUCKETS.includes(entry.bucket))await syncSheetRecord(record,entry.bucket,"upsert",true);
 }catch(error){
  console.error("Restore did not complete; Recently Deleted recovery copy retained:",error);
  showToast("Restore needs retry","Original backup is still in Recently Deleted. Firebase/Google Sheet restore was not fully verified: "+(error?.message||error),"warning");
  return;
 }
 try{await deleteDoc(doc(userRecordsRef(),deletedId));}
 catch(error){console.error("Restored record saved but tombstone cleanup failed:",error);showToast("Restore partially completed","Active copy is saved; recovery copy was retained for safety.","warning");return;}
 state[entry.bucket]=[record,...(state[entry.bucket]||[])];
 state.deletedRecords=(state.deletedRecords||[]).filter(item=>item.id!==deletedId);
 state.restoredDeletedIds=[...(state.restoredDeletedIds||[]),deletedId].slice(-100);
 log("RESTORED",entry.bucket,record.id,record["Material Name"]||record["Vendor Name"]||"Record");
 localStorage.setItem(storeKey,JSON.stringify(state));render();
 showToast("Record Restored","Cloud and connected Sheet copies were verified before clearing the recovery entry.");
}
async function deleteSelectedRecords(){
 const selected=[...$("#pageContent").querySelectorAll('input[data-select-record]:checked')].map(el=>({bucket:el.dataset.selectRecord,id:el.dataset.id}));
 if(!selected.length){alert("Pehle kam se kam ek record select karein.");return;}
 if(!confirm(selected.length+" selected record(s) delete karke Recently Deleted mein rakhne hain? Deleted entries can be restored anytime."))return;
 if(!cloudUser||!cloudReady){showToast("Cloud not ready","Wait for Firebase sync before deleting. No record was changed.","warning");return;}
 const button=$("#pageContent [data-delete-selected]");if(button){button.disabled=true;button.textContent="Saving recovery copies…";}
 const now=new Date().toISOString(),removed=[];
 for(const item of selected){const record=(state[item.bucket]||[]).find(x=>x.id===item.id);if(!record)continue;const entry={id:uid("DEL"),originalId:item.id,bucket:item.bucket,record,deletedAt:now,source:"Portal"};removed.push({item,record,entry});}
 if(!removed.length){if(button){button.disabled=false;button.textContent="Delete Selected";}return;}
 // Persist every full recovery copy first. If any copy fails, do not delete anything.
 const backups=await Promise.allSettled(removed.map(({entry})=>setDoc(doc(userRecordsRef(),entry.id),{bucket:"deletedRecords",record:entry})));
 if(backups.some(result=>result.status==="rejected")){
  console.error("Bulk delete cancelled because not all recovery copies were saved:",backups);
  if(button?.isConnected){button.disabled=false;button.textContent="Delete Selected";}
  showToast("Delete not completed","At least one recovery copy could not be saved. All active records were kept unchanged.","warning");
  return;
 }
 state.deletedRecords=[...removed.map(x=>x.entry),...(state.deletedRecords||[])].sort((a,b)=>Date.parse(b.deletedAt)-Date.parse(a.deletedAt));
 for(const {item,record} of removed){state[item.bucket]=state[item.bucket].filter(x=>x.id!==item.id);log("DELETED",item.bucket,item.id,record["Material Name"]||record["Vendor Name"]||"Record");}
 localStorage.setItem(storeKey,JSON.stringify(state));render();
 if(button?.isConnected){button.disabled=true;button.textContent="Finishing delete…";}
 const failures=[];
 for(const {item} of removed){
  try{
   await deleteDoc(doc(userRecordsRef(),item.id));
   if(SHEET_TWO_WAY_BUCKETS.includes(item.bucket))await syncSheetRecord({id:item.id},item.bucket,"delete",true);
  }catch(error){
   failures.push({id:item.id,bucket:item.bucket,error});
   console.error("Bulk delete cleanup failed; full recovery copy retained:",item.id,error);
  }
 }
 if(button?.isConnected){button.disabled=false;button.textContent="Delete Selected";}
 if(failures.length){
  const detail=failures.map(x=>x.id+": "+(x.error?.message||x.error)).join("; ");
  showToast("Delete needs retry","Full recovery copies are safe in Recently Deleted. Firebase/Sheet cleanup failed for "+failures.length+" record(s): "+detail,"warning");
 }else showToast("Records moved to Recently Deleted",removed.length+" record(s) removed from Firebase and their Google Sheet rows verified deleted. Original data is restorable.");
}
document.addEventListener("change",e=>{
 if(e.target.matches("[data-select-all]")){const table=e.target.closest(".table-wrap");table?.querySelectorAll('input[data-select-record]').forEach(cb=>cb.checked=e.target.checked);}
 if(e.target.matches('input[data-select-record]')||e.target.matches("[data-select-all]")){
  const host=e.target.closest(".panel")||$("#pageContent"),count=host.querySelectorAll('input[data-select-record]:checked').length;
  host.querySelectorAll("[data-selection-count]").forEach(el=>el.textContent=count+" selected");
  const table=e.target.closest(".table-wrap"),all=table?.querySelector("[data-select-all]");
  if(all&&e.target.matches('input[data-select-record]')){const boxes=[...table.querySelectorAll('input[data-select-record]')];all.checked=boxes.length>0&&boxes.every(cb=>cb.checked);all.indeterminate=boxes.some(cb=>cb.checked)&&!all.checked;}
 }
});
document.addEventListener("click",e=>{
 const clearOneDeleted=e.target.closest("[data-clear-deleted]");if(clearOneDeleted){clearRecentlyDeletedRecord(clearOneDeleted.dataset.clearDeleted);return;}
 const clearDeleted=e.target.closest("[data-clear-recently-deleted]");if(clearDeleted){clearRecentlyDeletedRecords();return;}
 const restoreDeleted=e.target.closest("[data-restore-deleted]");if(restoreDeleted){restoreDeletedRecord(restoreDeleted.dataset.restoreDeleted);return;}
 const bulkDelete=e.target.closest("[data-delete-selected]");if(bulkDelete){deleteSelectedRecords();return;}
 const returnSync=e.target.closest("[data-return-sync]");if(returnSync){returnSync.disabled=true;returnSync.textContent="Syncing…";reconcileReturnMaterialsWithSheet().finally(()=>{if(returnSync.isConnected){returnSync.disabled=false;returnSync.textContent="↻ Sync Sheet";}});return;}
 const addStructure=e.target.closest("#addStructureGroup");if(addStructure){const list=$("#structureGroupList");list.insertAdjacentHTML("beforeend",renderStructureGroupCard(list.querySelectorAll(".structure-group-card").length,{}));return;}
 const removeStructure=e.target.closest("[data-remove-structure-group]");if(removeStructure){removeStructure.closest(".structure-group-card")?.remove();[...$("#structureGroupList").querySelectorAll(".structure-group-card")].forEach((card,i)=>{card.dataset.structureGroup=i;card.querySelector(".return-module-title b").textContent="Item Group "+(i+1);card.querySelectorAll("[name]").forEach(el=>el.name=el.name.replace(/ \d+$/," "+i));card.querySelector("[data-remove-structure-group]")?.setAttribute("data-remove-structure-group",i);});return;}
 const addMaterial=e.target.closest("#addInwardMaterial");if(addMaterial){const host=$("#inwardMaterials");const index=host.querySelectorAll(".inward-material-card").length;host.insertAdjacentHTML("beforeend",renderInwardItem(index));const card=host.lastElementChild;card?.scrollIntoView({behavior:"smooth",block:"start"});const firstField=card?.querySelector("input,select,textarea");if(firstField)setTimeout(()=>firstField.focus({preventScroll:true}),250);return;}
 const removeMaterial=e.target.closest("[data-remove-material]");if(removeMaterial){removeMaterial.closest(".inward-material-card")?.remove();return;}

 const damageTab=e.target.closest("[data-damage-tab]");if(damageTab){currentDamageTab=damageTab.dataset.damageTab;render();return;}
 const nav=e.target.closest("[data-page]");if(nav){currentPage=nav.dataset.page;$("#sidebar").classList.remove("open");render();return;}
 const go=e.target.closest("[data-goto]");if(go){currentPage=go.dataset.goto;render();return;}
 const add=e.target.closest("[data-add]");if(add){openForm(add.dataset.add);return;}
 const edit=e.target.closest("[data-edit]");if(edit){const bucket=edit.dataset.edit;const formKind=({inward:"inward",movements:"movement",elTests:"elTest",kitting:"kitting",issues:"issues",batches:"batches",returnMaterials:"returnMaterials",structureReturns:"returnMaterials",warehouseDamage:"warehouseDamage",vendorDamage:"vendorDamage"})[bucket];const record=(state[bucket]||[]).find(x=>x.id===edit.dataset.id);if(record&&formKind)openForm(formKind,record);return;}
 const del=e.target.closest("[data-delete]");if(del){const bucket=del.dataset.delete,id=del.dataset.id;const record=(state[bucket]||[]).find(x=>x.id===id);if(!record)return;if(!confirm("Delete this record? You can restore it from Recently Deleted on the home screen."))return;moveSingleRecordToRecentlyDeleted(bucket,id);return;}
 const exportKind=e.target.closest("[data-export-kind]");if(exportKind){exportCsv(exportKind.dataset.exportKind);return;}
 if(e.target.id==="exportCsv")exportCsv();
 if(e.target.id==="exportMonthlyExcel")exportMonthlyExcel();
 if(e.target.id==="downloadBatchExpiry")exportBatchExpiryExcel(false);
 if(e.target.id==="downloadBatchTemplate")exportBatchExpiryExcel(true);
 if(e.target.id==="importBatchExpiry")importBatchExpiryExcel(e.target.files?.[0]);
});
$("#pageContent").addEventListener("input",e=>{
 if(e.target.id==="batchExpirySearch"||e.target.id==="batchExpiryStatus"){const term=($("#batchExpirySearch")?.value||"").trim().toLowerCase(),status=$("#batchExpiryStatus")?.value||"",rows=batchExpiryRecords().filter(r=>(!status||r.expiryStatus===status)&&(!term||Object.values(r).some(v=>String(v??"").toLowerCase().includes(term))));const body=$("#pageContent table tbody");if(body)body.innerHTML=batchExpiryRowsHTML(rows);return;}
 if(["kittingSearch","kittingKitFilter","kittingDateFrom","kittingDateTo","kittingDefectFilter"].includes(e.target.id)){refreshKittingRegister();return;}if(e.target.id==="damageSearch"||e.target.id==="filterTable"||["inwardMaterialSearch","inwardCompanySearch"].includes(e.target.id))return;if(["returnSearch","returnMonth","returnMaterialCategory","returnMaterialName","returnStatus"].includes(e.target.id))refreshReturnRegister();});
$("#pageContent").addEventListener("change",e=>{if(e.target.id==="importBatchExpiry")importBatchExpiryExcel(e.target.files?.[0]);});
$("#pageContent").addEventListener("change",e=>{if(e.target.id==="returnMaterialCategory")updateReturnMaterialOptions();if(["kittingDateFrom","kittingDateTo","kittingDefectFilter"].includes(e.target.id))refreshKittingRegister();});
$("#entryForm").addEventListener("change",e=>{
 if(currentKind!=="returnMaterials"&&currentKind!=="warehouseDamage"&&currentKind!=="vendorDamage")return;
 if(e.target.name.startsWith("Structure Item ")){const card=e.target.closest(".structure-group-card"),box=card?.querySelector(".structure-other-field"),input=box?.querySelector("input");if(box){box.hidden=e.target.value!=="Other";if(input){input.required=e.target.value==="Other";if(e.target.value!=="Other")input.value="";}}}
 if(e.target.name.startsWith("Structure Replacement Done ")){const box=e.target.closest(".structure-group-card")?.querySelector(".structure-replacement-fields");if(box)box.hidden=e.target.value!=="Yes";}
 if(e.target.name.startsWith("Structure Status ")){const card=e.target.closest(".structure-group-card"),box=card?.querySelector(".structure-hold-field"),input=box?.querySelector("textarea");if(box)box.hidden=e.target.value!=="Hold";if(input){input.required=e.target.value==="Hold";if(e.target.value!=="Hold")input.value="";}}
 if((currentKind==="warehouseDamage"||currentKind==="vendorDamage")&&e.target.name==="Material Name"){const custom=$("#entryForm [name=\"Custom Material Name\"]");if(custom){const show=e.target.value==="__add_new__";custom.hidden=!show;custom.required=show;if(!show)custom.value="";}return;}
 if(e.target.id==="returnIndividualMode"||e.target.name==="Return Quantity"){renderReturnModuleRows();return;}
 if(e.target.name==="Material Category"){renderReturnModuleRows();return;}
 if(e.target.name==="Replacement Done"){const card=e.target.closest(".return-module-card"),box=card?.querySelector(".return-replacement-fields");if(box)box.hidden=e.target.value!=="Yes";if(e.target.value!=="Yes")card?.querySelectorAll(".return-replacement-fields input,.return-replacement-fields select,.return-replacement-fields textarea").forEach(el=>el.value="");}
 if(e.target.name==="Return Material Status"){const card=e.target.closest(".return-module-card"),box=card?.querySelector(".return-hold-fields");if(box)box.hidden=e.target.value!=="Hold";const reason=box?.querySelector('[name="Hold Reason"]');if(reason){reason.required=e.target.value==="Hold";if(e.target.value!=="Hold")reason.value="";}}
});
function addMonthsToISODate(value,months){
 const iso=inwardDateKey(value),count=Number(months);
 if(!iso||!Number.isInteger(count)||count<=0)return "";
 const [year,month,day]=iso.split("-").map(Number);
 const first=new Date(year,month-1+count,1);
 const lastDay=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
 const result=new Date(first.getFullYear(),first.getMonth(),Math.min(day,lastDay));
 return [result.getFullYear(),String(result.getMonth()+1).padStart(2,"0"),String(result.getDate()).padStart(2,"0")].join("-");
}
function updateCalculatedExpiry(field){
 const name=field?.name||"";
 const prefix=name.includes("_")?name.slice(0,name.lastIndexOf("_")+1):"";
 const base=prefix+"Manufacturing Date",life=prefix+"Shelf Life (Months)",expiry=prefix+"Expiry Date";
 if(![base,life].includes(name))return;
 const form=$("#entryForm"),mfg=form?.elements.namedItem(base),months=form?.elements.namedItem(life),exp=form?.elements.namedItem(expiry);
 if(!mfg||!months||!exp)return;
 const value=addMonthsToISODate(normalizeDateValue(mfg.value),months.value);
 if(value)exp.value=exp.type==="date"?value:formatDateDisplay(value);
}
$("#entryForm").addEventListener("input",e=>updateCalculatedExpiry(e.target));
$("#entryForm").addEventListener("change",e=>updateCalculatedExpiry(e.target));
$("#entryForm").addEventListener("input",e=>{
 const field=e.target;
 if(!field.name||!DATE_FIELDS.has(field.name))return;
 const formatted=formatCompactDateInput(field.value);
 if(formatted){field.value=formatted;try{field.setSelectionRange(formatted.length,formatted.length);}catch{}}
});
$("#entryForm").addEventListener("blur",e=>{
 const field=e.target;
 if(field.name&&DATE_FIELDS.has(field.name)){const formatted=formatCompactDateInput(field.value);if(formatted)field.value=formatted;}
},true);
$("#entryForm").addEventListener("submit",saveForm);
$("#entryDialog").querySelectorAll('[value="cancel"]').forEach(button=>button.addEventListener("click",e=>{e.preventDefault();$("#entryDialog").close();editingRecordId=null;}));
$("#entryDialog").querySelector(".dialog-head .icon-btn")?.addEventListener("click",e=>{e.preventDefault();$("#entryDialog").close();editingRecordId=null;});
$("#mobileMenu").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
// Sheet polling and visibility refresh are managed by startSheetAutoSync() above.
 $("#today").textContent=formatDateDisplay(todayISO());
let deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",event=>{
 event.preventDefault();deferredInstallPrompt=event;
 const button=$("#installAppButton");if(button)button.hidden=false;
});
$("#installAppButton")?.addEventListener("click",async()=>{
 if(!deferredInstallPrompt){alert("Chrome menu (⋮) खोलें और Install app / Add to Home screen चुनें.");return;}
 deferredInstallPrompt.prompt();
 await deferredInstallPrompt.userChoice;
 deferredInstallPrompt=null;
});
window.addEventListener("appinstalled",()=>{const button=$("#installAppButton");if(button)button.hidden=true;});
if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
ensureMasterDatalists();
$("#entryDialog").addEventListener("click",event=>{const field=event.target.closest?.(".field");const input=field?.querySelector('input[type="date"]');if(input&&event.target!==input&&typeof input.showPicker==="function"){try{input.showPicker();}catch(_){}}});
$("#entryDialog").addEventListener("focusin",event=>{
 const field=event.target;if(!(field instanceof HTMLInputElement))return;
 ensureMasterDatalists();
 if(isCompanyNameField(field.name))field.setAttribute("list","companyNameOptions");
 else if(field.name==="Material Name"||field.name.endsWith("_Material Name"))field.setAttribute("list","itemNameOptions");
 else if(field.name==="From Location"||field.name==="To Location")field.setAttribute("list","warehouseNameOptions");
 if(field.hasAttribute("list"))field.setAttribute("autocomplete","off");
});
render();
