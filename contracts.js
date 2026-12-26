// @ts-check
/** @typedef {{id:string,name:string,kind:string,server:string,category?:string,private?:number}} Room */
/** @typedef {{id:string,name:string,server:string,room:string|null,voice:boolean,voiceRoom?:string|null,muted:boolean,sharing?:boolean,serverMuted?:boolean,serverDeafened?:boolean}} User */
/** @typedef {{id:string,name:string,author:string,room:string,body:string,time:number,attachment?:string|null,reactions?:{emoji:string,count:number}[]}} Message */
/** @typedef {{url:string,sha256:string,size:number,signature?:string}} UpdateAsset */
/** @typedef {{version:string,assets:Record<string,UpdateAsset>}} UpdateRelease */
/** @typedef {{description:{type:'offer'|'answer',sdp:string},candidate?:never}|{candidate:{candidate:string,sdpMid?:string|null,sdpMLineIndex?:number|null,usernameFragment?:string|null},description?:never}} SignalData */
/** @typedef {{exec:(sql:string)=>Promise<void>,columns:(table:string)=>Promise<string[]>,prepare:(sql:string)=>{get:(...args:any[])=>Promise<any>,all:(...args:any[])=>Promise<any[]>,run:(...args:any[])=>Promise<{changes:number}>},transaction:<T>(work:()=>Promise<T>)=>Promise<T>}} Database */
/** @typedef {{io:import('socket.io').Server,db:Database,users:Map<string,User>,rooms:Room[],defaults:Room[],canManage:(id:string,name:string)=>Promise<any>,canModerate:(id:string,name:string)=>Promise<any>,isMember:(id:string,name:string)=>Promise<boolean>,publishServers:(name:string)=>Promise<any>,snapshot:(id:string)=>Promise<any>,serverList:(name:string)=>Promise<any>,publish:(id:string)=>void,profile:(name:string)=>Promise<any>,settings:(name:string)=>Promise<any>,social:{publish:(name:string)=>Promise<any>,connected:(socket:import("socket.io").Socket)=>Promise<any>},moderationTools:{banned:(server:string,name:string)=>Promise<boolean>,decorate:(user:User)=>Promise<User>},changeRooms:<T>(work:()=>Promise<T>)=>Promise<T>,lockAuthor:(name:string)=>Promise<void>}} ModuleContext */
export {};
