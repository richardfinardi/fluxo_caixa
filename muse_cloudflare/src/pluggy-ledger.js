import { DurableObject } from "cloudflare:workers";
import { backendUrl } from "./backend.generated.js";
import { importExisting,ready } from "./pluggy.js";
const WINDOW=60000, MAX_BATCH=100, RETENTION=7*86400000;
export class PluggyLedger extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.storage=ctx.storage;this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,type TEXT NOT NULL,received INTEGER NOT NULL,state TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stats(key TEXT PRIMARY KEY,value TEXT NOT NULL)");
  }
  setStat(k,v){this.sql.exec("INSERT OR REPLACE INTO stats VALUES (?,?)",k,JSON.stringify(v));}
  async fetch(request){
    if(request.method==="GET"){
      const stats=Object.fromEntries(this.sql.exec("SELECT * FROM stats").toArray().map(r=>[r.key,JSON.parse(r.value)]));
      const counts=this.sql.exec("SELECT state,count(*) AS total FROM events GROUP BY state").toArray();
      return Response.json({stats,counts});
    }
    const e=await request.json(),now=Date.now();
    const existing=this.sql.exec("SELECT id FROM events WHERE id=?",e.id).toArray()[0];
    if(existing){
      // Recover an alarm if an earlier delivery stored the event but could not schedule.
      if(this.sql.exec("SELECT id FROM events WHERE state='pending' LIMIT 1").toArray().length&&await this.storage.getAlarm()===null)await this.storage.setAlarm(now+WINDOW);
      return Response.json({accepted:true,duplicate:true}, {status:202});
    }
    this.storage.transactionSync(()=>{
      this.sql.exec("DELETE FROM events WHERE received<? AND state NOT IN ('pending','processing')",now-RETENTION);
      this.sql.exec("INSERT OR IGNORE INTO events VALUES(?,?,?,?)",e.id,e.type,now,e.import?"pending":"recorded");
      this.setStat("ultimo_evento",{tipo:e.type,data:new Date(now).toISOString()});
    });
    if(e.import && await this.storage.getAlarm()===null)await this.storage.setAlarm(now+WINDOW);
    return Response.json({accepted:true}, {status:202});
  }
  async alarm(){
    // A restarted alarm never automatically resends an uncertain in-flight batch.
    this.sql.exec("UPDATE events SET state='uncertain' WHERE state='processing'");
    if(!ready(this.env)){
      this.sql.exec("UPDATE events SET state='disabled' WHERE state='pending'");
      this.setStat("ultima_importacao",{status:"desativada",data:new Date().toISOString()});return;
    }
    const batch=this.storage.transactionSync(()=>{
      const rows=this.sql.exec("SELECT id FROM events WHERE state='pending' ORDER BY received LIMIT ?",MAX_BATCH).toArray();
      for(const r of rows)this.sql.exec("UPDATE events SET state='processing' WHERE id=?",r.id);
      return rows;
    });
    if(!batch.length)return;
    let result,state;
    try{result=await importExisting(backendUrl);state=result.erros?"partial":"done";}
    catch{result={};state="uncertain";}
    this.storage.transactionSync(()=>{
      for(const r of batch)this.sql.exec("UPDATE events SET state=? WHERE id=?",state,r.id);
      this.setStat("ultima_importacao",{status:state,data:new Date().toISOString(),eventos:batch.length,...result});
    });
    if(this.sql.exec("SELECT id FROM events WHERE state='pending' LIMIT 1").toArray().length)await this.storage.setAlarm(Date.now()+WINDOW);
  }
}
